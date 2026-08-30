/**
 * @file `buildAdvisorSnapshot.ts`
 * @since 1.4.1
 */

import { type MoveName } from '@smogon/calc';
import {
  type AdvisorCandidateSet,
  type AdvisorFieldSummary,
  type AdvisorMoveOutcome,
  type AdvisorPlayerSummary,
  type AdvisorPokemonSummary,
  type AdvisorSideSummary,
  type AdvisorSnapshot,
  type AdvisorStatMod,
  type AdvisorSwitchOutcome,
  type AdvisorUsageAlt,
} from '@showdex/interfaces/advisor';
import {
  type CalcdexBattleState,
  type CalcdexPlayer,
  type CalcdexPlayerKey,
  type CalcdexPokemon,
  type CalcdexPokemonAlt,
  type CalcdexPokemonPreset,
} from '@showdex/interfaces/calc';
import { type ShowdexSettings } from '@showdex/interfaces/app';
import { calcPokemonFinalStats } from '@showdex/utils/calc/calcPokemonFinalStats';
import { calcPokemonHpPercentage } from '@showdex/utils/calc/calcPokemonHp';
import { calcSmogonMatchup } from '@showdex/utils/calc/calcSmogonMatchup';
import { dedupeArray, nonEmptyObject } from '@showdex/utils/core';
import { getDexForFormat } from '@showdex/utils/dex';
import { detectUsageAlt } from '@showdex/utils/presets';

/**
 * How many switch-in candidates we run the calc against.
 *
 * * Each costs one `calcSmogonMatchup()` call per move the opponent might have, so this is bounded.
 * * 5 covers a full standard team minus the active.
 *
 * @since 1.4.1
 */
const MaxSwitchCandidates = 5;

/**
 * Cap on the opponent's inferred moves we bother calcing.
 *
 * @since 1.4.1
 */
const MaxOpponentMoves = 8;

/**
 * Cap on candidate sets sent per Pokemon.
 *
 * * Ordered best-guess first, so the tail is the least useful part & the cheapest thing to drop.
 *
 * @since 1.4.1
 */
const MaxCandidateSets = 4;

/**
 * Cap on usage alternatives (abilities/items/moves) sent per Pokemon.
 *
 * @since 1.4.1
 */
const MaxUsageAlts = 8;

/**
 * Resolves the index of a player's active Pokemon.
 *
 * * Prefers what's actually on the field over whatever the user has selected in the Calcdex UI -- the advice needs
 *   to be about the real battle, not whatever they're poking at in the calculator.
 *
 * @since 1.4.1
 */
const detectActiveIndex = (
  player: CalcdexPlayer,
): number => {
  const activeIndex = player?.activeIndices?.find((i) => (
    typeof i === 'number'
      && i > -1
      && !player.pokemon?.[i]?.fainted
  ));

  if (typeof activeIndex === 'number') {
    return activeIndex;
  }

  if (typeof player?.selectionIndex === 'number' && player.selectionIndex > -1) {
    return player.selectionIndex;
  }

  return player?.pokemon?.findIndex((p) => !p?.fainted) ?? -1;
};

/**
 * Flattens Showdex's `CalcdexPokemonAlt` union (a bare name, or a `[name, percent]` tuple) into objects whose field
 * names actually mean something inside a prompt.
 *
 * @since 1.4.1
 */
const flattenAlts = <T extends string>(
  alts: CalcdexPokemonAlt<T>[],
  limit = MaxUsageAlts,
): AdvisorUsageAlt[] => (alts || [])
  .filter(Boolean)
  .slice(0, limit)
  .map((alt) => (detectUsageAlt(alt)
    ? { name: alt[0], percent: Math.round(alt[1] * 1000) / 10 }
    : { name: alt as string }));

/**
 * Drops neutral/zero entries out of a stats-ish table so we only send what's actually set.
 *
 * @since 1.4.1
 */
const compactTable = (
  table: Record<string, number>,
  keepZero = false,
): Record<string, number> => {
  const output: Record<string, number> = {};

  Object.entries(table || {}).forEach(([key, value]) => {
    if (typeof value === 'number' && (keepZero || value !== 0)) {
      output[key] = value;
    }
  });

  return output;
};

/**
 * Converts Showdex's per-stat modifier records into something readable.
 *
 * @since 1.4.1
 */
const summarizeStatMods = (
  recording: Record<string, unknown>,
): Record<string, AdvisorStatMod[]> => {
  const output: Record<string, AdvisorStatMod[]> = {};

  Object.entries(recording || {}).forEach(([stat, mods]) => {
    if (stat === 'stats' || !Array.isArray(mods) || !mods.length) {
      return;
    }

    const summarized = (mods as {
      label?: string;
      dict?: string;
      modifier?: number;
      swapped?: [string, string];
      prev?: number;
      value?: number;
    }[])
      // an unlabeled 1x modifier tells the model nothing
      .filter((mod) => !!mod?.label && (mod.modifier !== 1 || !!mod.swapped))
      .map((mod) => ({
        label: mod.label,
        from: mod.dict,
        modifier: mod.modifier,
        swapped: mod.swapped,
        prev: mod.prev,
        value: mod.value,
      }));

    if (summarized.length) {
      output[stat] = summarized;
    }
  });

  return output;
};

/**
 * Summarizes the candidate sets Showdex pulled for a Pokemon.
 *
 * * This is the part that makes damage numbers meaningful against an opponent whose set we can't see: rather than
 *   assuming a spread, we hand over the actual distribution & let the model reason about it.
 *
 * @since 1.4.1
 */
const summarizeSets = (
  presets: CalcdexPokemonPreset[],
): AdvisorCandidateSet[] => (presets || [])
  .filter((p) => !!p?.speciesForme)
  // most-used first, & sets with no usage data sort last
  .slice()
  .sort((a, b) => (b.usage || b.formeUsage || 0) - (a.usage || a.formeUsage || 0))
  .slice(0, MaxCandidateSets)
  .map((preset) => {
    const output: AdvisorCandidateSet = {
      name: preset.name,
      source: preset.source,
    };

    const usage = preset.usage || preset.formeUsage;

    if (typeof usage === 'number' && usage > 0) {
      output.usage = Math.round(usage * 1000) / 10;
    }

    if (preset.ability) {
      output.ability = preset.ability;
    }

    if (preset.item) {
      output.item = preset.item;
    }

    if (preset.nature) {
      output.nature = preset.nature;
    }

    if (preset.moves?.length) {
      output.moves = [...preset.moves];
    }

    if (preset.teraTypes?.length) {
      output.teraTypes = flattenAlts(preset.teraTypes, 4);
    }

    if (typeof preset.level === 'number') {
      output.level = preset.level;
    }

    const evs = compactTable(preset.evs as Record<string, number>);

    if (nonEmptyObject(evs)) {
      output.evs = evs;
    }

    // only send IVs when they're non-default -- a full 31 spread is noise
    const ivs = Object.entries(preset.ivs || {})
      .filter(([, value]) => typeof value === 'number' && value !== 31)
      .reduce((acc, [key, value]) => ({ ...acc, [key]: value }), {} as Record<string, number>);

    if (nonEmptyObject(ivs)) {
      output.ivs = ivs;
    }

    if (preset.spreads?.length) {
      output.spreads = preset.spreads.slice(0, 3).map((spread) => ({
        nature: spread.nature,
        evs: compactTable(spread.evs as Record<string, number>),
        usage: typeof spread.usage === 'number'
          ? Math.round(spread.usage * 1000) / 10
          : undefined,
      }));
    }

    return output;
  });

/**
 * Pulls a move's static data out of the dex so the model doesn't have to recall it.
 *
 * @since 1.4.1
 */
const describeMove = (
  format: string,
  move: MoveName,
): Partial<AdvisorMoveOutcome> => {
  const dex = getDexForFormat(format);
  const dexMove = dex?.moves?.get?.(move);

  if (!dexMove?.exists) {
    return {};
  }

  return {
    type: dexMove.type,
    category: dexMove.category,
    basePower: dexMove.basePower || undefined,
    priority: dexMove.priority || undefined,
    accuracy: dexMove.accuracy,
  };
};

/**
 * Everything Showdex knows about one Pokemon, flattened for the prompt.
 *
 * * `dirty*` fields (the user's manual overrides in the Calcdex UI) are collapsed into their effective value rather
 *   than sent alongside the originals -- handing the model two competing values for the same thing invites it to
 *   reason about the wrong one.
 *
 * @since 1.4.1
 */
export const summarizePokemon = (
  state: CalcdexBattleState,
  pokemon: CalcdexPokemon,
  opponentPokemon?: CalcdexPokemon,
  player?: CalcdexPlayer,
  opponent?: CalcdexPlayer,
  options?: {
    withStats?: boolean;
    withSets?: boolean;
  },
): AdvisorPokemonSummary => {
  if (!pokemon?.speciesForme) {
    return null;
  }

  const { withStats, withSets } = options || {};

  const summary: AdvisorPokemonSummary = {
    species: pokemon.speciesForme,
    hpPercent: Math.round(calcPokemonHpPercentage(pokemon) * 100),
  };

  if (pokemon.name && pokemon.name !== pokemon.speciesForme) {
    summary.nickname = pokemon.name;
  }

  if (pokemon.transformedForme) {
    summary.transformedForme = pokemon.transformedForme;
  }

  if (typeof pokemon.level === 'number') {
    summary.level = pokemon.level;
  }

  if (pokemon.gender && pokemon.gender !== 'N') {
    summary.gender = pokemon.gender;
  }

  if (typeof pokemon.hp === 'number') {
    summary.hp = pokemon.hp;
  }

  if (typeof pokemon.maxhp === 'number') {
    summary.maxhp = pokemon.maxhp;
  }

  if (pokemon.fainted || !summary.hpPercent) {
    summary.fainted = true;
  }

  // dirtyStatus uses 'ok' to mean "explicitly no status"
  const status: string = pokemon.dirtyStatus || pokemon.status;

  if (status && status !== 'ok') {
    summary.status = status;
  }

  ([
    ['sleepCounter', pokemon.sleepCounter],
    ['toxicCounter', pokemon.toxicCounter],
    ['hitCounter', pokemon.hitCounter],
    ['faintCounter', pokemon.dirtyFaintCounter ?? pokemon.faintCounter],
    ['chainCounter', pokemon.chainCounter],
  ] as [keyof AdvisorPokemonSummary, number][]).forEach(([key, value]) => {
    if (typeof value === 'number' && value > 0) {
      (summary as unknown as Record<string, unknown>)[key] = value;
    }
  });

  if (pokemon.chainMove) {
    summary.chainMove = pokemon.chainMove;
  }

  const types = (pokemon.dirtyTypes?.length && pokemon.dirtyTypes) || pokemon.types;

  if (types?.length) {
    summary.types = [...types];
  }

  const teraType = pokemon.dirtyTeraType || pokemon.teraType;

  if (teraType) {
    summary.teraType = teraType;
  }

  if (pokemon.terastallized) {
    summary.terastallized = true;
  }

  const ability = pokemon.dirtyAbility || pokemon.ability;

  if (ability) {
    summary.ability = ability;
  }

  if (pokemon.baseAbility && pokemon.baseAbility !== ability) {
    summary.baseAbility = pokemon.baseAbility;
  }

  if (pokemon.abilityToggled) {
    summary.abilityToggled = true;
  }

  const item = pokemon.dirtyItem ?? pokemon.item;

  if (item) {
    summary.item = item;
  }

  if (pokemon.prevItem) {
    summary.prevItem = pokemon.prevItem;
  }

  if (pokemon.nature) {
    summary.nature = pokemon.nature;
  }

  const baseStats = compactTable(
    (pokemon.dirtyBaseStats || pokemon.baseStats) as Record<string, number>,
    true,
  );

  if (nonEmptyObject(baseStats)) {
    summary.baseStats = baseStats;
  }

  const evs = compactTable(pokemon.evs as Record<string, number>);

  if (nonEmptyObject(evs)) {
    summary.evs = evs;
  }

  const ivs = Object.entries(pokemon.ivs || {})
    .filter(([, value]) => typeof value === 'number' && value !== 31)
    .reduce((acc, [key, value]) => ({ ...acc, [key]: value }), {} as Record<string, number>);

  if (nonEmptyObject(ivs)) {
    summary.ivs = ivs;
  }

  const boosts = compactTable({ ...pokemon.boosts, ...pokemon.dirtyBoosts } as Record<string, number>);

  if (nonEmptyObject(boosts)) {
    summary.boosts = boosts;
  }

  if (pokemon.boostedStat || pokemon.dirtyBoostedStat) {
    summary.boostedStat = pokemon.dirtyBoostedStat || pokemon.boostedStat;
  }

  const autoBoosts = Object.entries(pokemon.autoBoostMap || {})
    .filter(([, effect]) => nonEmptyObject(effect?.boosts))
    .map(([name, effect]) => ({
      name,
      boosts: compactTable(effect.boosts as Record<string, number>),
      active: effect.active,
      turn: effect.turn,
    }));

  if (autoBoosts.length) {
    summary.autoBoosts = autoBoosts;
  }

  const volatiles = Object.keys(pokemon.volatiles || {}).filter(Boolean);

  if (volatiles.length) {
    summary.volatiles = volatiles;
  }

  if (pokemon.dmaxable) {
    summary.dmaxable = true;
  }

  if (pokemon.gmaxable) {
    summary.gmaxable = true;
  }

  if (pokemon.useMax) {
    summary.useMax = true;
  }

  if (pokemon.useZ) {
    summary.useZ = true;
  }

  if (pokemon.lastMove) {
    summary.lastMove = pokemon.lastMove;
  }

  // a set is *known* (not guessed) when it came off the server (our own team) or a posted team sheet
  summary.setKnown = pokemon.source === 'server'
    || pokemon.presetSource === 'server'
    || pokemon.presetSource === 'sheet';

  // moves we've actually seen, with the PP we've watched them burn
  const ppUsedByMove = new Map<string, number>(
    (pokemon.moveTrack || []).filter((entry) => !!entry?.[0]).map(([name, ppUsed]) => [name, ppUsed]),
  );

  const knownMoves = dedupeArray([
    ...(pokemon.transformedMoves?.length ? pokemon.transformedMoves : []),
    ...(pokemon.serverMoves || []),
    ...(pokemon.revealedMoves || []),
    ...(pokemon.moves || []),
  ].filter(Boolean));

  if (knownMoves.length) {
    const revealed = new Set(pokemon.revealedMoves || []);

    summary.moves = knownMoves.map((move) => {
      const entry: AdvisorMoveOutcome = { move };

      if (revealed.has(move)) {
        entry.revealed = true;
      }

      if (ppUsedByMove.has(move)) {
        entry.ppUsed = ppUsedByMove.get(move);
      }

      return entry;
    });
  }

  if (!summary.setKnown) {
    const possibleAbilities = flattenAlts(pokemon.altAbilities);
    const possibleItems = flattenAlts(pokemon.altItems);
    const possibleMoves = flattenAlts(pokemon.altMoves?.length ? pokemon.altMoves : pokemon.usageMoves);

    if (possibleAbilities.length > 1) {
      summary.possibleAbilities = possibleAbilities;
    }

    if (possibleItems.length > 1) {
      summary.possibleItems = possibleItems;
    }

    if (possibleMoves.length) {
      summary.possibleMoves = possibleMoves;
    }
  }

  // candidate sets only earn their tokens when we DON'T know the real set -- for our own team & sheet-revealed
  // Pokemon the actual spread is already above, so a list of what they might have been is pure noise
  if (withSets && !summary.setKnown && pokemon.presets?.length) {
    const sets = summarizeSets(pokemon.presets);

    if (sets.length) {
      summary.candidateSets = sets;
    }
  }

  // final stats are the expensive bit, so only for the Pokemon where speed order & bulk actually matter
  if (withStats && opponentPokemon?.speciesForme) {
    const recording = calcPokemonFinalStats(
      state.format,
      pokemon,
      opponentPokemon,
      player,
      opponent,
      state.field,
    );

    if (nonEmptyObject(recording?.stats)) {
      summary.stats = { ...recording.stats };

      const statMods = summarizeStatMods(recording as unknown as Record<string, unknown>);

      if (nonEmptyObject(statMods)) {
        summary.statMods = statMods;
      }
    }
  }

  return summary;
};

/**
 * Runs the calc for every move in one direction & returns the outcomes, most damaging first.
 *
 * @since 1.4.1
 */
const calcOutcomes = (
  state: CalcdexBattleState,
  moves: MoveName[],
  config: {
    attackerKey: CalcdexPlayerKey;
    attackerIndex: number;
    defenderKey: CalcdexPlayerKey;
    defenderIndex: number;
    attacker?: CalcdexPokemon;
    settings?: ShowdexSettings;

    /**
     * Skips the calc's full description string.
     *
     * * Used for the per-switch-in breakdowns, where we'd otherwise emit ~40 near-identical sentences that all
     *   restate the same attacker. The damage range & KO chance carry the decision; the prose doesn't.
     */
    terse?: boolean;
  },
): AdvisorMoveOutcome[] => {
  const {
    attackerKey,
    attackerIndex,
    defenderKey,
    defenderIndex,
    attacker,
    settings,
    terse,
  } = config;

  const revealed = new Set((attacker?.revealedMoves || []).filter(Boolean));

  const ppUsedByMove = new Map<string, number>(
    (attacker?.moveTrack || []).filter((entry) => !!entry?.[0]).map(([name, ppUsed]) => [name, ppUsed]),
  );

  const usageByMove = new Map<string, number>(
    (attacker?.altMoves?.length ? attacker.altMoves : attacker?.usageMoves || [])
      .filter((alt) => detectUsageAlt(alt))
      .map((alt) => [(alt as [string, number])[0], (alt as [string, number])[1]]),
  );

  return (moves || [])
    .filter(Boolean)
    .map((move) => {
      const matchup = calcSmogonMatchup(state, move, {
        playerKey: attackerKey,
        playerSelectionIndex: attackerIndex,
        opponentKey: defenderKey,
        opponentSelectionIndex: defenderIndex,
        settings,
      });

      const outcome: AdvisorMoveOutcome = {
        move,
        ...describeMove(state.format, move),
      };

      if (matchup?.damageRange && matchup.damageRange !== 'N/A') {
        outcome.damageRange = matchup.damageRange;
      }

      if (matchup?.koChance) {
        outcome.koChance = matchup.koChance;
      }

      // the calc's own description spells out every modifier it applied -- densest thing we can hand the model
      if (!terse && matchup?.description?.raw) {
        outcome.description = matchup.description.raw;
      }

      if (matchup?.description?.recoil) {
        outcome.recoil = matchup.description.recoil;
      }

      if (matchup?.description?.recovery) {
        outcome.recovery = matchup.description.recovery;
      }

      if (revealed.has(move)) {
        outcome.revealed = true;
      } else if (usageByMove.has(move)) {
        outcome.usage = Math.round(usageByMove.get(move) * 1000) / 10;
      }

      if (ppUsedByMove.has(move)) {
        outcome.ppUsed = ppUsedByMove.get(move);
      }

      return outcome;
    })
    .sort((a, b) => parseFloat(b.damageRange || '0') - parseFloat(a.damageRange || '0'));
};

/**
 * Collects the moves we should assume the opponent's active might use.
 *
 * * Revealed moves first (we've watched them use these), then whatever the sets/usage data suggests.
 *
 * @since 1.4.1
 */
const inferOpponentMoves = (
  pokemon: CalcdexPokemon,
): MoveName[] => dedupeArray([
  ...(pokemon?.revealedMoves || []),
  ...(pokemon?.moves || []),
  ...((pokemon?.altMoves || [])
    .map((alt) => (detectUsageAlt(alt) ? alt[0] : alt))
    .filter(Boolean) as MoveName[]),
].filter(Boolean)).slice(0, MaxOpponentMoves);

/**
 * Summarizes hazards, screens & side-wide effects, dropping anything not set.
 *
 * @since 1.4.1
 */
const summarizeSide = (
  player: CalcdexPlayer,
): AdvisorSideSummary => {
  const side = player?.side;
  const output: AdvisorSideSummary = {};

  if (!side) {
    return output;
  }

  ([
    ['stealthRock', side.isSR],
    ['reflect', side.isReflect],
    ['lightScreen', side.isLightScreen],
    ['auroraVeil', side.isAuroraVeil],
    ['tailwind', side.isTailwind],
    ['leechSeed', side.isSeeded],
    ['saltCure', side.isSaltCured],
    ['protected', side.isProtected],
    ['friendGuard', side.isFriendGuard],
    ['battery', side.isBattery],
    ['powerSpot', side.isPowerSpot],
    ['firePledge', side.isFirePledge],
    ['grassPledge', side.isGrassPledge],
    ['waterPledge', side.isWaterPledge],
  ] as [keyof AdvisorSideSummary, boolean][]).forEach(([key, value]) => {
    if (value) {
      (output as Record<string, unknown>)[key] = true;
    }
  });

  if (side.spikes) {
    output.spikes = side.spikes;
  }

  // Sticky Web & Toxic Spikes aren't part of @smogon/calc's `Side`, so read them off the raw synced conditions.
  // each entry looks like [effectName, level, ...], e.g., ['Toxic Spikes', 2]
  const conditions = side.conditions || {};

  if ('stickyweb' in conditions) {
    output.stickyWeb = true;
  }

  const toxicSpikes = conditions.toxicspikes?.[1];

  if (toxicSpikes) {
    output.toxicSpikes = toxicSpikes;
  }

  const ruin = compactTable({
    beads: side.ruinBeadsCount,
    sword: side.ruinSwordCount,
    tablets: side.ruinTabletsCount,
    vessel: side.ruinVesselCount,
  });

  if (nonEmptyObject(ruin)) {
    output.ruin = ruin;
  }

  // anything else Showdown reported that we didn't explicitly break out above
  const known = new Set(['stealthrock', 'spikes', 'toxicspikes', 'stickyweb', 'reflect', 'lightscreen', 'auroraveil', 'tailwind']);
  const other = Object.keys(conditions).filter((key) => !known.has(key));

  if (other.length) {
    output.other = other;
  }

  return output;
};

/**
 * Builds the complete picture of the current turn that gets handed to the advisor model.
 *
 * * Every damage number in here comes from `@smogon/calc` -- the model is never asked to estimate damage, only to
 *   *decide* given the numbers. That split is the whole point: calcs are exact, decisions are judgement.
 * * Where the opponent's set isn't known, the candidate sets & usage percentages Showdex already downloaded are
 *   passed through, so the model can reason about a distribution instead of a guess.
 * * Returns `null` when there isn't a real decision to make (spectating, battle over, no active Pokemon).
 *
 * @since 1.4.1
 */
export const buildAdvisorSnapshot = (
  state: CalcdexBattleState,
  settings?: ShowdexSettings,
): AdvisorSnapshot => {
  if (!state?.battleId || state.operatingMode !== 'battle') {
    return null;
  }

  // the advice is for *you*, so figure out which side you're actually playing
  const playerKey = state.authPlayerKey || state.playerKey;
  const opponentKey = playerKey === state.playerKey ? state.opponentKey : state.playerKey;

  const player = state[playerKey];
  const opponent = state[opponentKey];

  if (!player?.pokemon?.length || !opponent?.pokemon?.length) {
    return null;
  }

  const playerIndex = detectActiveIndex(player);
  const opponentIndex = detectActiveIndex(opponent);

  const playerActive = player.pokemon[playerIndex];
  const opponentActive = opponent.pokemon[opponentIndex];

  if (!playerActive?.speciesForme || !opponentActive?.speciesForme) {
    return null;
  }

  const playerMoves = dedupeArray([
    ...(playerActive.transformedMoves?.length ? playerActive.transformedMoves : []),
    ...(playerActive.serverMoves || []),
    ...(playerActive.moves || []),
  ].filter(Boolean));

  const opponentMoves = inferOpponentMoves(opponentActive);

  const offense = calcOutcomes(state, playerMoves, {
    attackerKey: playerKey,
    attackerIndex: playerIndex,
    defenderKey: opponentKey,
    defenderIndex: opponentIndex,
    attacker: playerActive,
    settings,
  });

  const defense = calcOutcomes(state, opponentMoves, {
    attackerKey: opponentKey,
    attackerIndex: opponentIndex,
    defenderKey: playerKey,
    defenderIndex: playerIndex,
    attacker: opponentActive,
    settings,
  });

  // for each thing we could switch to, how badly does their active punish it
  const switches: AdvisorSwitchOutcome[] = [];

  player.pokemon.forEach((pokemon, index) => {
    if (index === playerIndex || pokemon?.fainted || !pokemon?.speciesForme) {
      return;
    }

    if (switches.length >= MaxSwitchCandidates) {
      return;
    }

    const incoming = calcOutcomes(state, opponentMoves, {
      attackerKey: opponentKey,
      attackerIndex: opponentIndex,
      defenderKey: playerKey,
      defenderIndex: index,
      attacker: opponentActive,
      settings,
      terse: true,
    });

    // the worst case is the one that decides whether this switch is viable, so it keeps its full description
    const [worst] = calcOutcomes(state, (incoming[0]?.move ? [incoming[0].move] : []) as MoveName[], {
      attackerKey: opponentKey,
      attackerIndex: opponentIndex,
      defenderKey: playerKey,
      defenderIndex: index,
      attacker: opponentActive,
      settings,
    });

    switches.push({
      pokemon: summarizePokemon(state, pokemon, opponentActive, player, opponent, { withSets: true }),
      index,
      worstCase: worst || incoming[0],
      incoming,
    });
  });

  const you = summarizePokemon(state, playerActive, opponentActive, player, opponent, {
    withStats: true,
    withSets: true,
  });

  const them = summarizePokemon(state, opponentActive, playerActive, opponent, player, {
    withStats: true,
    withSets: true,
  });

  const yourSpeed = you?.stats?.spe;
  const theirSpeed = them?.stats?.spe;

  let faster: AdvisorSnapshot['speed']['faster'] = 'unknown';

  if (typeof yourSpeed === 'number' && typeof theirSpeed === 'number') {
    if (yourSpeed > theirSpeed) {
      faster = 'you';
    } else if (yourSpeed < theirSpeed) {
      faster = 'them';
    } else {
      faster = 'tie';
    }
  }

  // speed is only as trustworthy as the spread it was computed from
  const speedCaveat = them?.setKnown
    ? undefined
    : 'Their spread is inferred, not known -- treat the speed comparison as a best guess & check candidateSets for a faster spread or a Choice Scarf.';

  const field: AdvisorFieldSummary = {};

  const weather = state.field?.dirtyWeather ?? (state.field?.weather || state.field?.autoWeather);
  const terrain = state.field?.dirtyTerrain ?? (state.field?.terrain || state.field?.autoTerrain);

  if (weather) {
    field.weather = weather;
  }

  if (terrain) {
    field.terrain = terrain;
  }

  const yourSide = summarizeSide(player);
  const theirSide = summarizeSide(opponent);

  if (nonEmptyObject(yourSide)) {
    field.yourSide = yourSide;
  }

  if (nonEmptyObject(theirSide)) {
    field.theirSide = theirSide;
  }

  const rules = Object.entries(state.rules || {})
    .filter(([, enabled]) => !!enabled)
    .map(([rule]) => rule);

  // 'focused' keeps the full treatment for the two actives & our switch-in options, but slims the rest of both
  // benches -- that's where the token cost piles up & the least of it changes the current decision
  const fullContext = (settings?.advisor?.contextDepth ?? 'full') === 'full';

  const summarizeTeam = (
    target: CalcdexPlayer,
    activeIndex: number,
    versus: CalcdexPokemon,
    other: CalcdexPlayer,
  ): AdvisorPokemonSummary[] => target.pokemon
    .map((p, i) => (i === activeIndex || !p?.speciesForme
      ? null
      : summarizePokemon(state, p, versus, target, other, { withSets: fullContext })))
    .filter(Boolean);

  const you_: AdvisorPlayerSummary = {
    name: player.name,
    rating: player.rating || undefined,
    active: you,
    team: summarizeTeam(player, playerIndex, opponentActive, opponent),
    remaining: player.pokemon.filter((p) => !p?.fainted).length,
    teraUsed: player.usedTera,
    maxUsed: player.usedMax,
  };

  const them_: AdvisorPlayerSummary = {
    name: opponent.name,
    rating: opponent.rating || undefined,
    active: them,
    team: summarizeTeam(opponent, opponentIndex, playerActive, player),
    remaining: opponent.pokemon.filter((p) => !p?.fainted).length,
    teraUsed: opponent.usedTera,
    maxUsed: opponent.usedMax,
  };

  return {
    battleId: state.battleId,
    format: state.format,
    ...(state.subFormats?.length ? { subFormats: state.subFormats } : {}),
    gen: state.gen,
    gameType: state.gameType || 'Singles',
    turn: state.turn || 0,
    ...(state.legacy ? { legacy: true } : {}),
    ...(rules.length ? { rules } : {}),
    ...(state.sheets?.length ? { teamSheetsRevealed: true } : {}),

    field,
    you: you_,
    them: them_,

    offense,
    defense,
    switches,

    speed: {
      yours: yourSpeed,
      theirs: theirSpeed,
      faster,
      ...(speedCaveat ? { caveat: speedCaveat } : {}),
    },
  };
};
