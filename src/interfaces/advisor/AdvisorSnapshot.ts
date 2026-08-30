/**
 * @file `AdvisorSnapshot.ts`
 * @since 1.4.1
 */

import { type GameType, type GenerationNum } from '@smogon/calc';

/**
 * A candidate value with the usage percentage backing it.
 *
 * * Mirrors `CalcdexPokemonUsageAlt`, flattened into an object so the field names carry meaning in the prompt.
 *
 * @example
 * ```ts
 * { name: 'Choice Specs', percent: 62.4 }
 * ```
 * @since 1.4.1
 */
export interface AdvisorUsageAlt {
  name: string;
  percent?: number;
}

/**
 * One EV spread the opponent might be running, with how often it shows up.
 *
 * @since 1.4.1
 */
export interface AdvisorSpread {
  nature?: string;
  evs?: Record<string, number>;
  ivs?: Record<string, number>;
  usage?: number;
}

/**
 * A full candidate set for a Pokemon whose actual set we can't see.
 *
 * * Sourced from Smogon sets, Showdown usage stats, randbats data, team sheets or the user's Teambuilder.
 * * This is the part that makes the damage numbers mean anything against an unrevealed opponent -- without it
 *   we'd be calculating against a guess & reporting it to 1 decimal place.
 *
 * @since 1.4.1
 */
export interface AdvisorCandidateSet {
  name?: string;

  /**
   * Where this set came from -- `'smogon'`, `'usage'`, `'sheet'`, `'server'`, `'storage'`, `'bundle'`, etc.
   *
   * * A `'sheet'` or `'server'` source is *known*, not inferred. The model is told to weight it accordingly.
   *
   * @since 1.4.1
   */
  source?: string;

  /**
   * How often this set is used, when known.
   *
   * @since 1.4.1
   */
  usage?: number;

  ability?: string;
  item?: string;
  nature?: string;
  teraTypes?: AdvisorUsageAlt[];
  moves?: string[];
  spreads?: AdvisorSpread[];
  evs?: Record<string, number>;
  ivs?: Record<string, number>;
  level?: number;
}

/**
 * A single applied stat modifier, i.e., *why* a stat is the number it is.
 *
 * @example
 * ```ts
 * { label: 'Choice Scarf', from: 'items', modifier: 1.5, prev: 328, value: 492 }
 * ```
 * @since 1.4.1
 */
export interface AdvisorStatMod {
  label?: string;
  from?: string;
  modifier?: number;
  swapped?: [string, string];
  prev?: number;
  value?: number;
}

/**
 * Damage & KO outcome for a single move in a single direction.
 *
 * * Every field here comes from `@smogon/calc` via `calcSmogonMatchup()` -- these are *facts*, not estimates.
 *
 * @since 1.4.1
 */
export interface AdvisorMoveOutcome {
  move: string;
  type?: string;
  category?: string;
  basePower?: number;
  priority?: number;
  accuracy?: number | true;

  /**
   * Percentage of the defender's max HP, as a range.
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
   * The calculator's own full description of the result.
   *
   * * Spells out every modifier the calc actually applied -- spreads, boosts, items, abilities, hazards.
   * * Handed to the model verbatim because it's the most information-dense thing we have.
   *
   * @example '252 Atk Weavile Knock Off (97.5 BP) vs. 252 HP / 0 Def Heatran: 144-169 (37.3 - 43.7%) -- guaranteed 2HKO after Stealth Rock'
   * @since 1.4.1
   */
  description?: string;

  recoil?: string;
  recovery?: string;

  /**
   * Whether this move has already been revealed in-battle.
   *
   * * `false` on an opponent's move means we inferred it from a set/usage stats rather than seeing it.
   *
   * @since 1.4.1
   */
  revealed?: boolean;

  /**
   * How often this move appears on this species, when inferred rather than revealed.
   *
   * @since 1.4.1
   */
  usage?: number;

  /**
   * PP already spent on this move, when we've watched it being used.
   *
   * @since 1.4.1
   */
  ppUsed?: number;

  /**
   * Whether the move is currently unusable (Choice-locked, Taunted, Disabled, out of PP).
   *
   * @since 1.4.1
   */
  disabled?: boolean;
}

/**
 * Everything Showdex knows about one Pokemon.
 *
 * @since 1.4.1
 */
export interface AdvisorPokemonSummary {
  species: string;
  nickname?: string;

  /**
   * Forme it's currently transformed into (Transform / Imposter / Ditto).
   *
   * @since 1.4.1
   */
  transformedForme?: string;

  level?: number;
  gender?: string;

  hpPercent: number;
  hp?: number;
  maxhp?: number;
  fainted?: boolean;

  status?: string;

  /**
   * Turns spent asleep, for waking-up math.
   *
   * @since 1.4.1
   */
  sleepCounter?: number;

  /**
   * Toxic counter, for the escalating poison damage.
   *
   * @since 1.4.1
   */
  toxicCounter?: number;

  /**
   * Times this Pokemon has been hit, for Rage Fist / Retaliate style effects.
   *
   * @since 1.4.1
   */
  hitCounter?: number;

  /**
   * Allies already fainted, for Supreme Overlord / Last Respects.
   *
   * @since 1.4.1
   */
  faintCounter?: number;

  /**
   * Consecutive-use move & its counter (Rollout, Fury Cutter, Echoed Voice).
   *
   * @since 1.4.1
   */
  chainMove?: string;
  chainCounter?: number;

  types?: string[];
  teraType?: string;
  terastallized?: boolean;

  ability?: string;
  baseAbility?: string;

  /**
   * Whether a conditional ability is currently active (e.g., Flash Fire is lit, Unburden triggered).
   *
   * @since 1.4.1
   */
  abilityToggled?: boolean;

  /**
   * Abilities this species can have, with usage percentages when inferred.
   *
   * @since 1.4.1
   */
  possibleAbilities?: AdvisorUsageAlt[];

  item?: string;

  /**
   * Item it used to hold, when one was knocked off / consumed. Often more informative than the current item.
   *
   * @since 1.4.1
   */
  prevItem?: string;

  possibleItems?: AdvisorUsageAlt[];

  nature?: string;
  baseStats?: Record<string, number>;
  evs?: Record<string, number>;
  ivs?: Record<string, number>;

  /**
   * Final stats after every modifier -- boosts, items, abilities, field, status.
   *
   * @since 1.4.1
   */
  stats?: Record<string, number>;

  /**
   * Why those final stats are what they are, per stat.
   *
   * @since 1.4.1
   */
  statMods?: Record<string, AdvisorStatMod[]>;

  boosts?: Record<string, number>;

  /**
   * Boosts applied automatically by an ability/item (Intimidate, Download, Protosynthesis...).
   *
   * @since 1.4.1
   */
  autoBoosts?: {
    name: string;
    boosts?: Record<string, number>;
    active?: boolean;
    turn?: number;
  }[];

  /**
   * The stat Protosynthesis / Quark Drive is currently boosting.
   *
   * @since 1.4.1
   */
  boostedStat?: string;

  /**
   * Moves we know it has, with PP spent where we've been counting.
   *
   * @since 1.4.1
   */
  moves?: AdvisorMoveOutcome[];

  lastMove?: string;

  /**
   * Moves it might have, with usage percentages -- only populated when the real set isn't known.
   *
   * @since 1.4.1
   */
  possibleMoves?: AdvisorUsageAlt[];

  /**
   * Candidate sets, best-guess first.
   *
   * @since 1.4.1
   */
  candidateSets?: AdvisorCandidateSet[];

  /**
   * Active volatile conditions (Substitute, Leech Seed, confusion, Encore, Taunt...).
   *
   * @since 1.4.1
   */
  volatiles?: string[];

  dmaxable?: boolean;
  gmaxable?: boolean;
  useMax?: boolean;
  useZ?: boolean;

  /**
   * Whether this Pokemon's set is *known* rather than inferred (your own team, a team sheet, or fully revealed).
   *
   * @since 1.4.1
   */
  setKnown?: boolean;
}

/**
 * Hazards, screens & side-wide effects on one side of the field.
 *
 * @since 1.4.1
 */
export interface AdvisorSideSummary {
  stealthRock?: boolean;
  spikes?: number;
  toxicSpikes?: number;
  stickyWeb?: boolean;
  reflect?: boolean;
  lightScreen?: boolean;
  auroraVeil?: boolean;
  tailwind?: boolean;
  leechSeed?: boolean;
  saltCure?: boolean;
  protected?: boolean;
  friendGuard?: boolean;
  battery?: boolean;
  powerSpot?: boolean;
  firePledge?: boolean;
  grassPledge?: boolean;
  waterPledge?: boolean;

  /**
   * Ruin-ability counts (Beads of Ruin, Sword of Ruin, Tablets of Ruin, Vessel of Ruin).
   *
   * @since 1.4.1
   */
  ruin?: Record<string, number>;

  /**
   * Anything else Showdown reported on this side that isn't broken out above.
   *
   * @since 1.4.1
   */
  other?: string[];
}

/**
 * Field conditions.
 *
 * @since 1.4.1
 */
export interface AdvisorFieldSummary {
  weather?: string;
  terrain?: string;
  yourSide?: AdvisorSideSummary;
  theirSide?: AdvisorSideSummary;
}

/**
 * What the opponent's active does to one of our benched Pokemon if we bring it in.
 *
 * @since 1.4.1
 */
export interface AdvisorSwitchOutcome {
  pokemon: AdvisorPokemonSummary;
  index: number;

  /**
   * Their most damaging option against this switch-in.
   *
   * @since 1.4.1
   */
  worstCase?: AdvisorMoveOutcome;

  incoming?: AdvisorMoveOutcome[];
}

/**
 * One player's full state.
 *
 * @since 1.4.1
 */
export interface AdvisorPlayerSummary {
  name?: string;

  /**
   * Ladder rating, when shown.
   *
   * @since 1.4.1
   */
  rating?: string | number;

  active: AdvisorPokemonSummary;

  /**
   * Everything else on the team we know about.
   *
   * @since 1.4.1
   */
  team: AdvisorPokemonSummary[];

  remaining?: number;
  teraUsed?: boolean;
  maxUsed?: boolean;
}

/**
 * Everything Showdex knows about the current turn, handed to the advisor model wholesale.
 *
 * @since 1.4.1
 */
export interface AdvisorSnapshot {
  battleId: string;
  format: string;
  subFormats?: string[];
  gen: GenerationNum;
  gameType: GameType;
  turn: number;
  legacy?: boolean;

  /**
   * Clauses in effect (Sleep Clause, Species Clause, Terastal, Endless Battle...).
   *
   * @since 1.4.1
   */
  rules?: string[];

  /**
   * Whether team sheets were revealed for this battle -- if so, both sides' sets are *known*, not guessed.
   *
   * @since 1.4.1
   */
  teamSheetsRevealed?: boolean;

  field: AdvisorFieldSummary;
  you: AdvisorPlayerSummary;
  them: AdvisorPlayerSummary;

  /**
   * What each of your active's moves does to their active.
   *
   * @since 1.4.1
   */
  offense: AdvisorMoveOutcome[];

  /**
   * What each of their active's moves does to your active.
   *
   * @since 1.4.1
   */
  defense: AdvisorMoveOutcome[];

  switches: AdvisorSwitchOutcome[];

  speed: {
    yours?: number;
    theirs?: number;
    faster?: 'you' | 'them' | 'tie' | 'unknown';

    /**
     * Note about why the speed order might not be reliable (unknown EVs, Choice Scarf possibility, Trick Room).
     *
     * @since 1.4.1
     */
    caveat?: string;
  };
}
