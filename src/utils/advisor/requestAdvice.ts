/**
 * @file `requestAdvice.ts`
 * @since 1.4.1
 */

import Anthropic from '@anthropic-ai/sdk';
import { type AdvisorRecommendation, type AdvisorSnapshot } from '@showdex/interfaces/advisor';
import { type ShowdexAdvisorSettings } from '@showdex/interfaces/app';
import { env, runtimeFetch } from '@showdex/utils/core';
import { logger } from '@showdex/utils/debug';

const l = logger('@showdex/utils/advisor/requestAdvice()');

/**
 * Default model.
 *
 * * Opus is deliberately the default: the whole value of this feature is the *quality* of the decision, & a battle
 *   turn is a single short request, so the cost difference per turn is fractions of a cent.
 *
 * @since 1.4.1
 */
export const DefaultAdvisorModel = 'claude-opus-5';

/**
 * JSON Schema the model's response is constrained to.
 *
 * * Enforced server-side via structured outputs, so the UI can render the result without defensive parsing.
 *
 * @since 1.4.1
 */
const RecommendationSchema = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: ['move', 'switch'],
      description: 'Whether to use a move or switch out.',
    },
    target: {
      type: 'string',
      description: 'The exact move name to click (when action is "move"), or the exact species to switch to (when action is "switch"). Must be copied verbatim from the snapshot.',
    },
    terastallize: {
      type: 'boolean',
      description: 'Whether to Terastallize this turn alongside the action.',
    },
    confidence: {
      type: 'integer',
      minimum: 0,
      maximum: 100,
      description: 'How confident you are in this line, 0-100.',
    },
    summary: {
      type: 'string',
      description: 'One short sentence (under 100 chars) stating why this is the play.',
    },
    reasoning: {
      type: 'string',
      description: 'Two to four sentences of concrete justification, citing the damage numbers and speed order you were given.',
    },
    expectedOpponentPlay: {
      type: 'string',
      description: 'What you expect the opponent to do this turn.',
    },
    risk: {
      type: 'string',
      description: 'The single most likely way this play goes wrong.',
    },
    alternatives: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['move', 'switch'] },
          target: { type: 'string' },
          why: { type: 'string', description: 'Why this is worse than the primary line.' },
        },
        required: ['action', 'target', 'why'],
        additionalProperties: false,
      },
    },
  },
  required: [
    'action',
    'target',
    'terastallize',
    'confidence',
    'summary',
    'reasoning',
    'expectedOpponentPlay',
    'risk',
    'alternatives',
  ],
  additionalProperties: false,
} as const;

/**
 * System prompt.
 *
 * * Kept byte-stable & placed first so it caches cleanly across turns -- only the per-turn snapshot varies.
 *
 * @since 1.4.1
 */
const SystemPrompt = [
  'You are an elite competitive Pokemon player advising during a live Pokemon Showdown battle.',
  'Every turn you are given a complete JSON snapshot of the battle and you must decide the single best action.',
  '',
  '# The numbers are already computed for you',
  'The `offense`, `defense`, and `switches` arrays contain EXACT damage rolls and KO chances from the Pokemon Showdown damage calculator.',
  'Treat them as ground truth. Never recompute, second-guess, or estimate damage yourself -- you will get it wrong and the calculator will not.',
  '`offense` is what YOUR active does to THEIR active. `defense` is what THEIR active does to YOUR active.',
  '`switches[].incoming` is what THEIR active does to that benched Pokemon if you send it in this turn.',
  'Each outcome also carries `description`, the calculator\'s own full string naming every modifier it applied (spread, boosts, item, ability, hazards). When you justify a line, cite what that string actually says.',
  '',
  '# What is known vs. what is inferred',
  'This is the single most important distinction in the snapshot. Get it right.',
  '`setKnown: true` means that Pokemon\'s set is FACT -- it came off the server (your own team) or a revealed team sheet. Reason about it with confidence.',
  '`setKnown: false` means everything about its spread, item and ability is INFERENCE from usage statistics. In that case:',
  '- `candidateSets` lists the sets it plausibly has, best-guess first, with `usage` percentages.',
  '- `possibleAbilities`, `possibleItems`, `possibleMoves` give the per-option distribution, as percentages.',
  '- The calc used the single most likely spread. That means the damage numbers are a POINT ESTIMATE on an uncertain set, not a guarantee.',
  'So: a "guaranteed OHKO" against an inferred defensive set is only guaranteed if they are running that set. If a common alternative set (say 20%+ usage) survives, say so in `risk`.',
  'A move with `revealed: true` has actually been seen. A move with only a `usage` percentage has not. Never tell the player the opponent "has" a move you only inferred.',
  '',
  '# How to decide',
  '1. Check speed order first (`speed.faster`), and read `speed.caveat` if present -- an inferred spread means the speed tier is a guess, and a Choice Scarf in `possibleItems` can invert it outright.',
  '2. If you can KO them this turn and you are faster, that is almost always the play.',
  '3. If they can KO you this turn, you must either KO first, switch to something that survives, or accept the trade for a reason you can state.',
  '4. When switching, use `switches[].worstCase` -- the switch-in eats a hit on the way in. Account for hazards on your side (`field.yourSide`).',
  '5. Use the counters: `faintCounter` powers Supreme Overlord/Last Respects, `hitCounter` powers Rage Fist, `toxicCounter` escalates, `sleepCounter` tells you when they wake. `prevItem` tells you what they already lost.',
  '6. Check `volatiles` and `autoBoosts` before assuming a clean board -- a Substitute, an Encore, or a Protosynthesis boost changes the read.',
  '7. Prefer the line that keeps the most win conditions alive, not the line that maximizes damage this turn.',
  '8. Only recommend Terastallizing when it changes the outcome of THIS turn or unlocks a sweep; it is a one-time resource, and `teraUsed` tells you if it is already spent.',
  '',
  '# Uncertainty',
  'If the opponent has unrevealed Pokemon (`them.remaining` exceeds what is in `them.team`), assume they have a reasonable answer to your current active.',
  'Let your `confidence` actually track the uncertainty: a known-set, faster, guaranteed KO is 95+. A 50/50 prediction against an inferred set is 45-55. Do not report high confidence on a coinflip.',
  '',
  '# Output',
  'Pick exactly one action. `target` must be copied verbatim from the snapshot -- an exact move name from your active\'s `offense` list, or an exact species from `switches`.',
  'Be decisive. The player is going to click what you say. State the reason in terms of the actual numbers and probabilities you were given.',
].join('\n');

/**
 * Wraps `runtimeFetch()` in a `fetch()`-compatible shape so the Anthropic SDK can use it.
 *
 * * This matters on Safari & Chrome: the Calcdex bundle runs in the *page* context, where a direct `fetch()` to
 *   `api.anthropic.com` would be a cross-origin request subject to the page's CSP.
 * * Routing through the background script instead means the request is made with the extension's `host_permissions`,
 *   which sidesteps CORS entirely.
 *
 * @since 1.4.1
 */
const createRuntimeFetch = (): typeof fetch => (async (
  input: RequestInfo | URL,
  init?: RequestInit,
) => {
  const url = typeof input === 'string' || input instanceof URL
    ? String(input)
    : input.url;

  const response = await runtimeFetch(url, init);

  return new Response(response.text(), {
    status: response.status,
    headers: response.headers,
  });
}) as typeof fetch;

export interface AdviceRequestResult {
  recommendation?: AdvisorRecommendation;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
}

/**
 * Asks Claude what to do this turn.
 *
 * * Throws on failure with a message suitable for showing directly in the panel.
 *
 * @since 1.4.1
 */
export const requestAdvice = async (
  snapshot: AdvisorSnapshot,
  settings: ShowdexAdvisorSettings,
  signal?: AbortSignal,
): Promise<AdviceRequestResult> => {
  if (!snapshot) {
    throw new Error('There\'s nothing to advise on right now.');
  }

  const apiKey = settings?.apiKey?.trim();

  if (!apiKey) {
    throw new Error('Add your Anthropic API key in Settings to get advice.');
  }

  const client = new Anthropic({
    apiKey,

    // the key is supplied by the user & lives only in their own extension storage; it's never sent anywhere but
    // api.anthropic.com. see the security note in the Advisor section of the README.
    dangerouslyAllowBrowser: true,

    fetch: createRuntimeFetch(),
    maxRetries: 1,
  });

  const model = settings?.model || DefaultAdvisorModel;

  try {
    const response = await client.messages.create({
      model,
      max_tokens: 4096,

      // adaptive thinking: the model decides how hard to think, which is exactly right here -- an obvious KO needs
      // no deliberation, a 50/50 endgame does.
      thinking: { type: 'adaptive' },

      output_config: {
        effort: settings?.effort || 'medium',
        format: {
          type: 'json_schema',
          schema: RecommendationSchema as unknown as Record<string, unknown>,
        },
      },

      system: [{
        type: 'text',
        text: SystemPrompt,
        cache_control: { type: 'ephemeral' },
      }],

      messages: [{
        role: 'user',
        content: `Turn ${snapshot.turn}. Here is the battle state:\n\n${JSON.stringify(snapshot)}\n\nWhat should I do?`,
      }],
    }, { signal });

    if (response.stop_reason === 'refusal') {
      throw new Error('The model declined to answer this one.');
    }

    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');

    if (!text) {
      throw new Error('Got an empty response from Claude.');
    }

    const recommendation = JSON.parse(text) as AdvisorRecommendation;

    return {
      recommendation,
      usage: {
        inputTokens: response.usage?.input_tokens,
        outputTokens: response.usage?.output_tokens,
      },
    };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      throw new Error('That API key was rejected. Double-check it in Settings.');
    }

    if (error instanceof Anthropic.RateLimitError) {
      throw new Error('Rate limited by the API -- wait a moment & try again.');
    }

    if (error instanceof Anthropic.APIConnectionError) {
      l.warn('Advisor request never reached the API', error);

      // on Chrome/Edge the request goes through the background service worker under host_permissions, so it can't
      // be blocked this way. on Firefox there's no background script & no host_permissions (MV2 strips both), so
      // this is a plain page-context fetch that Showdown's own CSP could refuse.
      throw new Error(
        env('build-target') === 'firefox'
          ? 'Couldn\'t reach the API. On Firefox the request is made from Showdown\'s page, so a content policy may be blocking it -- try Chrome or Edge.'
          : 'Couldn\'t reach the API. Check your connection & try again.',
      );
    }

    if (error instanceof Anthropic.APIError) {
      l.warn('Advisor request failed', error.status, error.message);

      throw new Error(`Claude API error (${error.status || '???'}). Try again.`);
    }

    if (error instanceof SyntaxError) {
      throw new Error('Couldn\'t parse the advice that came back.');
    }

    throw error;
  }
};
