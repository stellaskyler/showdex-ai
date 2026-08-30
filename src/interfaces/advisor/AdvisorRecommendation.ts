/**
 * @file `AdvisorRecommendation.ts`
 * @since 1.4.1
 */

/**
 * The kind of action the advisor is telling you to take.
 *
 * @since 1.4.1
 */
export type AdvisorActionType =
  | 'move'
  | 'switch';

/**
 * A single candidate line the advisor considered.
 *
 * @since 1.4.1
 */
export interface AdvisorAlternative {
  action: AdvisorActionType;

  /**
   * Move name (when `action` is `'move'`) or species (when `action` is `'switch'`).
   *
   * @since 1.4.1
   */
  target: string;

  /**
   * Short reason this line is worse than the primary recommendation.
   *
   * @since 1.4.1
   */
  why?: string;
}

/**
 * The advisor's answer for a single turn.
 *
 * * Shape is enforced server-side via structured outputs, so these fields are guaranteed present & well-typed.
 *
 * @since 1.4.1
 */
export interface AdvisorRecommendation {
  action: AdvisorActionType;

  /**
   * The move to click, or the species to switch to.
   *
   * @example 'Headlong Rush'
   * @since 1.4.1
   */
  target: string;

  /**
   * Whether to Terastallize alongside this action.
   *
   * @since 1.4.1
   */
  terastallize?: boolean;

  /**
   * How sure the advisor is, 0-100.
   *
   * @since 1.4.1
   */
  confidence: number;

  /**
   * One-line summary of the play, shown as the headline under the action.
   *
   * @example 'Outspeeds & OHKOs after Stealth Rock chip.'
   * @since 1.4.1
   */
  summary: string;

  /**
   * The fuller explanation, a few sentences at most.
   *
   * @since 1.4.1
   */
  reasoning: string;

  /**
   * What the advisor expects the opponent to do.
   *
   * @since 1.4.1
   */
  expectedOpponentPlay?: string;

  /**
   * Lines that were considered & rejected.
   *
   * @since 1.4.1
   */
  alternatives?: AdvisorAlternative[];

  /**
   * The biggest way this recommendation could go wrong.
   *
   * @since 1.4.1
   */
  risk?: string;
}

/**
 * Everything the UI needs to render one turn's advice, including its lifecycle.
 *
 * @since 1.4.1
 */
export interface AdvisorEntry {
  battleId: string;

  /**
   * Turn number this advice was generated for.
   *
   * * Used to invalidate stale advice the moment the turn advances.
   *
   * @since 1.4.1
   */
  turn: number;

  /**
   * Hash of the snapshot the advice was generated from.
   *
   * * Lets us skip re-requesting when nothing decision-relevant changed.
   *
   * @since 1.4.1
   */
  snapshotHash?: string;

  status: 'idle' | 'pending' | 'done' | 'error';

  recommendation?: AdvisorRecommendation;

  /**
   * Human-readable failure reason, shown in the panel when `status` is `'error'`.
   *
   * @since 1.4.1
   */
  error?: string;

  /**
   * Unix epoch ms of when this entry was last updated.
   *
   * @since 1.4.1
   */
  updated?: number;

  /**
   * Token usage for the request, surfaced so you can see what the advice cost.
   *
   * @since 1.4.1
   */
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
}
