/**
 * @file `ShowdexAdvisorSettings.ts`
 * @since 1.4.1
 */

/**
 * Effort levels the advisor model can run at.
 *
 * * Higher effort means the model thinks longer before committing to a line, at proportionally higher cost & latency.
 *
 * @since 1.4.1
 */
export type ShowdexAdvisorEffort =
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max';

/**
 * How much battle context gets sent to the model each turn.
 *
 * * `'full'` sends everything Showdex knows: candidate sets & usage percentages for every unrevealed Pokemon on
 *   both benches, per-stat modifier breakdowns, counters, volatiles & the calculator's full description strings.
 * * `'focused'` keeps all of that for the two active Pokemon & your switch-in options, but slims the benched
 *   Pokemon down to species/HP/status/known-moves. Roughly halves the per-turn token cost.
 *
 * @since 1.4.1
 */
export type ShowdexAdvisorContextDepth =
  | 'full'
  | 'focused';

/**
 * AI Advisor settings.
 *
 * @since 1.4.1
 */
export interface ShowdexAdvisorSettings {
  /**
   * Whether the advisor panel is shown at all.
   *
   * @default false
   * @since 1.4.1
   */
  enabled: boolean;

  /**
   * Anthropic API key, supplied by you.
   *
   * * Stored in extension storage on your device & sent only to `api.anthropic.com`.
   * * Note that the Calcdex bundle runs in Showdown's page context, so treat this like any key you'd paste into a
   *   web app: use a dedicated key with a spend limit rather than your main one.
   *
   * @default null
   * @since 1.4.1
   */
  apiKey: string;

  /**
   * Model to ask.
   *
   * @default 'claude-opus-5'
   * @since 1.4.1
   */
  model: string;

  /**
   * How hard the model should think before answering.
   *
   * @default 'medium'
   * @since 1.4.1
   */
  effort: ShowdexAdvisorEffort;

  /**
   * How much battle context to send each turn.
   *
   * * Trades token cost against how much the model knows. `'full'` is the default because the set-likelihood data
   *   is what makes the damage numbers trustworthy against an opponent you can't see.
   *
   * @default 'full'
   * @since 1.4.1
   */
  contextDepth: ShowdexAdvisorContextDepth;

  /**
   * Whether to automatically request advice as soon as a new turn starts.
   *
   * * When `false`, you tap the button in the panel to ask.
   * * Auto is convenient but costs a request every turn, including turns where the play is obvious.
   *
   * @default false
   * @since 1.4.1
   */
  autoAdvise: boolean;

  /**
   * Whether to show the model's full reasoning, or just the headline call.
   *
   * @default true
   * @since 1.4.1
   */
  showReasoning: boolean;

  /**
   * Whether to show the alternative lines the model considered & rejected.
   *
   * @default true
   * @since 1.4.1
   */
  showAlternatives: boolean;

  /**
   * Whether to show token usage for each request.
   *
   * @default false
   * @since 1.4.1
   */
  showUsage: boolean;
}
