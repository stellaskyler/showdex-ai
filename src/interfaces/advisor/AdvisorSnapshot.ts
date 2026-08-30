/**
 * @file `AdvisorSnapshot.ts`
 * @since 1.4.1
 */

import { type GameType, type GenerationNum } from '@smogon/calc';

/**
 * Damage & KO outcome for a single move in a single direction.
 *
 * * Every field here is derived from `@smogon/calc` via `calcSmogonMatchup()`, i.e., these are *facts*, not guesses.
 * * The advisor model is explicitly told to treat these as authoritative & never recompute them itself.
 *
 * @since 1.4.1
 */
export interface AdvisorMoveOutcome {
  /**
   * Name of the move.
   *
   * @example 'Close Combat'
   * @since 1.4.1
   */
  move: string;

  /**
   * Move's type, if resolvable from the dex.
   *
   * @example 'Fighting'
   * @since 1.4.1
   */
  type?: string;

  /**
   * Move's damage category.
   *
   * @example 'Physical'
   * @since 1.4.1
   */
  category?: string;

  /**
   * Percentage of the defender's max HP this move deals, as a range.
   *
   * * `'N/A'` when the move deals no damage (status moves, immunities).
   *
   * @example '84.2% - 99.4%'
   * @since 1.4.1
   */
  damageRange?: string;

  /**
   * Humanized KO chance.
   *
   * @example '56.3% 2HKO'
   * @since 1.4.1
   */
  koChance?: string;

  /**
   * Whether this move has *already* been revealed in-battle.
   *
   * * For the opponent's moves, `false` means we inferred it from a preset/usage stats rather than seeing it.
   *
   * @since 1.4.1
   */
  revealed?: boolean;
}

/**
 * Condensed description of a single Pokemon.
 *
 * @since 1.4.1
 */
export interface AdvisorPokemonSummary {
  /**
   * Species forme (not the nickname -- the model should reason about species, not nicknames).
   *
   * @example 'Great Tusk'
   * @since 1.4.1
   */
  species: string;

  /**
   * Remaining HP as a percentage of max.
   *
   * @example 62
   * @since 1.4.1
   */
  hpPercent: number;

  /**
   * Whether the Pokemon has fainted.
   *
   * @since 1.4.1
   */
  fainted?: boolean;

  /**
   * Current non-volatile status, if any.
   *
   * @example 'brn'
   * @since 1.4.1
   */
  status?: string;

  /**
   * Currently active types (accounts for Tera & type-changing effects).
   *
   * @since 1.4.1
   */
  types?: string[];

  /**
   * Tera type, when the Pokemon has already Terastallized.
   *
   * @since 1.4.1
   */
  teraType?: string;

  /**
   * Whether this Pokemon is currently Terastallized.
   *
   * @since 1.4.1
   */
  terastallized?: boolean;

  /**
   * Ability, when known.
   *
   * @since 1.4.1
   */
  ability?: string;

  /**
   * Held item, when known.
   *
   * @since 1.4.1
   */
  item?: string;

  /**
   * Level, when it isn't 100.
   *
   * @since 1.4.1
   */
  level?: number;

  /**
   * Active stat boosts/drops, omitting neutral stages.
   *
   * @example { atk: 2, spe: -1 }
   * @since 1.4.1
   */
  boosts?: Record<string, number>;

  /**
   * Final calculated stats, after boosts, items, abilities & field effects.
   *
   * @since 1.4.1
   */
  stats?: Record<string, number>;
}

/**
 * What the opponent's best move does to one of our benched Pokemon if we switch it in.
 *
 * @since 1.4.1
 */
export interface AdvisorSwitchOutcome {
  /**
   * The Pokemon being considered as a switch-in.
   *
   * @since 1.4.1
   */
  pokemon: AdvisorPokemonSummary;

  /**
   * Index of this Pokemon within the player's party, so the UI can map a recommendation back to a slot.
   *
   * @since 1.4.1
   */
  index: number;

  /**
   * The opponent's most damaging known move against this switch-in, with its damage.
   *
   * @since 1.4.1
   */
  worstCase?: AdvisorMoveOutcome;

  /**
   * Everything the opponent's active could do to this switch-in.
   *
   * @since 1.4.1
   */
  incoming?: AdvisorMoveOutcome[];
}

/**
 * Field conditions relevant to a decision.
 *
 * @since 1.4.1
 */
export interface AdvisorFieldSummary {
  weather?: string;
  terrain?: string;

  /**
   * Hazards & screens on *our* side (i.e., what hurts our switch-ins).
   *
   * @since 1.4.1
   */
  yourSide?: Record<string, number | boolean>;

  /**
   * Hazards & screens on the *opponent's* side.
   *
   * @since 1.4.1
   */
  theirSide?: Record<string, number | boolean>;
}

/**
 * A complete, deterministic picture of the current turn, assembled from the `CalcdexBattleState`.
 *
 * * This is the *entire* payload handed to the advisor model -- it never sees raw Showdown state.
 * * Deliberately compact: every field earns its token cost, since this gets sent once per turn.
 *
 * @since 1.4.1
 */
export interface AdvisorSnapshot {
  battleId: string;
  format: string;
  gen: GenerationNum;
  gameType: GameType;
  turn: number;

  /**
   * Notable clauses in effect (Sleep Clause, Species Clause, etc.).
   *
   * @since 1.4.1
   */
  rules?: string[];

  field: AdvisorFieldSummary;

  you: {
    name?: string;
    active: AdvisorPokemonSummary;
    /**
     * Pokemon still on the bench & not fainted.
     *
     * @since 1.4.1
     */
    bench: AdvisorPokemonSummary[];
    /**
     * Whether we still have a Tera available to use.
     *
     * @since 1.4.1
     */
    teraAvailable?: boolean;
  };

  them: {
    name?: string;
    active: AdvisorPokemonSummary;
    /**
     * Opponent Pokemon we've seen so far (excluding their active).
     *
     * @since 1.4.1
     */
    revealed: AdvisorPokemonSummary[];
    /**
     * How many Pokemon they have left that haven't fainted.
     *
     * @since 1.4.1
     */
    remaining?: number;
    teraAvailable?: boolean;
  };

  /**
   * What each of our active's moves does to their active.
   *
   * @since 1.4.1
   */
  offense: AdvisorMoveOutcome[];

  /**
   * What each of their active's moves does to our active.
   *
   * @since 1.4.1
   */
  defense: AdvisorMoveOutcome[];

  /**
   * Damage our benched Pokemon would take on the switch-in.
   *
   * @since 1.4.1
   */
  switches: AdvisorSwitchOutcome[];

  /**
   * Resolved speed comparison between the two actives.
   *
   * @since 1.4.1
   */
  speed: {
    yours?: number;
    theirs?: number;
    faster?: 'you' | 'them' | 'tie' | 'unknown';
  };
}
