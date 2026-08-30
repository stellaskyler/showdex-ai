/**
 * @file `buildAdvisorSnapshot.ts`
 * @since 1.4.1
 */

import { type MoveName } from '@smogon/calc';
import {
  type AdvisorFieldSummary,
  type AdvisorMoveOutcome,
  type AdvisorPokemonSummary,
  type AdvisorSnapshot,
  type AdvisorSwitchOutcome,
} from '@showdex/interfaces/advisor';
import {
  type CalcdexBattleState,
  type CalcdexPlayer,
  type CalcdexPlayerKey,
  type CalcdexPokemon,
} from '@showdex/interfaces/calc';
import { type ShowdexSettings } from '@showdex/interfaces/app';
import { calcPokemonFinalStats } from '@showdex/utils/calc/calcPokemonFinalStats';
import { calcPokemonHpPercentage } from '@showdex/utils/calc/calcPokemonHp';
import { calcSmogonMatchup } from '@showdex/utils/calc/calcSmogonMatchup';
import { dedupeArray, nonEmptyObject } from '@showdex/utils/core';
import { getDexForFormat } from '@showdex/utils/dex';

/**
 * Number of switch-in candidates we'll run the calc against.
 *
 * * Each candidate costs `n` calls to `calcSmogonMatchup()`, where `n` is the number of moves the opponent's active
 *   might have, so this is capped to keep the per-turn cost bounded on a phone.
 *
 * @since 1.4.1
 */
const MaxSwitchCandidates = 5;

/**
 * Maximum number of moves we'll consider for the opponent's active.
 *
 * @since 1.4.1
 */
const MaxOpponentMoves = 6;

/**
 * Resolves the index of a player's active Pokemon.
 *
 * * Prefers what's actually on the field over what the user happens to have selected in the Calcdex UI, since the
 *   advice needs to be about the real battle, not whatever the user is poking at in the calculator.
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
 * Strips neutral stages out of a boosts table so we only send the model what's actually happening.
 *
 * @since 1.4.1
 */
const compactBoosts = (
  pokemon: CalcdexPokemon,
): Record<string, number> => {
  const boosts = { ...pokemon?.boosts, ...pokemon?.dirtyBoosts };
  const output: Record<string, number> = {};

  Object.entries(boosts).forEach(([stat, stage]) => {
    if (typeof stage === 'number' && stage !== 0) {
      output[stat] = stage;
    }
  });

  return output;
};

/**
 * Condenses a `CalcdexPokemon` down to the fields the advisor actually reasons over.
 *
 * @since 1.4.1
 */
export const summarizePokemon = (
  state: CalcdexBattleState,
  pokemon: CalcdexPokemon,
  opponentPokemon?: CalcdexPokemon,
  player?: CalcdexPlayer,
  opponent?: CalcdexPlayer,
  withStats?: boolean,
): AdvisorPokemonSummary => {
  if (!pokemon?.speciesForme) {
    return null;
  }

  const summary: AdvisorPokemonSummary = {
    species: pokemon.transformedForme || pokemon.speciesForme,
    hpPercent: Math.round(calcPokemonHpPercentage(pokemon) * 100),
  };

  if (pokemon.fainted || !summary.hpPercent) {
    summary.fainted = true;
  }

  // dirtyStatus is the user's override in the Calcdex UI & uses 'ok' to mean "explicitly no status"
  const status: string = pokemon.dirtyStatus || pokemon.status;

  if (status && status !== 'ok') {
    summary.status = status;
  }

  const types = (pokemon.dirtyTypes?.length && pokemon.dirtyTypes) || pokemon.types;

  if (types?.length) {
    summary.types = [...types];
  }

  if (pokemon.terastallized) {
    summary.terastallized = true;
    summary.teraType = pokemon.dirtyTeraType || pokemon.teraType;
  }

  const ability = pokemon.dirtyAbility || pokemon.ability;

  if (ability) {
    summary.ability = ability;
  }

  const item = pokemon.dirtyItem ?? pokemon.item;

  if (item) {
    summary.item = item;
  }

  if (typeof pokemon.level === 'number' && pokemon.level !== 100) {
    summary.level = pokemon.level;
  }

  const boosts = compactBoosts(pokemon);

  if (nonEmptyObject(boosts)) {
    summary.boosts = boosts;
  }

  // final stats are expensive-ish, so only compute them for the two actives (where speed ties actually matter)
  if (withStats && opponentPokemon?.speciesForme) {
    const { stats } = calcPokemonFinalStats(
      state.format,
      pokemon,
      opponentPokemon,
      player,
      opponent,
      state.field,
    ) || {};

    if (nonEmptyObject(stats)) {
      summary.stats = { ...stats };
    }
  }

  return summary;
};

/**
 * Pulls the move type & category out of the dex so the model doesn't have to recall them.
 *
 * @since 1.4.1
 */
const describeMove = (
  format: string,
  move: MoveName,
): Pick<AdvisorMoveOutcome, 'type' | 'category'> => {
  const dex = getDexForFormat(format);
  const dexMove = dex?.moves?.get?.(move);

  if (!dexMove?.exists) {
    return {};
  }

  return {
    type: dexMove.type,
    category: dexMove.category,
  };
};

/**
 * Runs the calc for every `moves` entry in one direction & returns the outcomes, sorted most-damaging first.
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
    revealedMoves?: MoveName[];
    settings?: ShowdexSettings;
  },
): AdvisorMoveOutcome[] => {
  const {
    attackerKey,
    attackerIndex,
    defenderKey,
    defenderIndex,
    revealedMoves,
    settings,
  } = config;

  const revealed = new Set((revealedMoves || []).filter(Boolean));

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

      if (revealed.has(move)) {
        outcome.revealed = true;
      }

      return outcome;
    })
    // most damaging first -- the model reads top-down, so lead with what matters
    .sort((a, b) => parseFloat(b.damageRange || '0') - parseFloat(a.damageRange || '0'));
};

/**
 * Collects the moves we should assume the opponent's active might use.
 *
 * * Revealed moves come first (we've literally watched them use these), then whatever the preset/usage data suggests.
 *
 * @since 1.4.1
 */
const inferOpponentMoves = (
  pokemon: CalcdexPokemon,
): MoveName[] => {
  const revealed = (pokemon?.revealedMoves || []).filter(Boolean);
  const inferred = (pokemon?.moves || []).filter(Boolean);

  return dedupeArray([...revealed, ...inferred]).slice(0, MaxOpponentMoves);
};

/**
 * Summarizes hazards & screens on a side, dropping anything that isn't set.
 *
 * @since 1.4.1
 */
const summarizeSide = (
  player: CalcdexPlayer,
): Record<string, number | boolean> => {
  const side = player?.side;
  const output: Record<string, number | boolean> = {};

  if (!side) {
    return output;
  }

  if (side.spikes) {
    output.spikes = side.spikes;
  }

  ([
    ['stealthRock', side.isSR],
    ['reflect', side.isReflect],
    ['lightScreen', side.isLightScreen],
    ['auroraVeil', side.isAuroraVeil],
    ['tailwind', side.isTailwind],
    ['leechSeed', side.isSeeded],
    ['saltCure', side.isSaltCured],
  ] as [string, boolean][]).forEach(([key, value]) => {
    if (value) {
      output[key] = true;
    }
  });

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

  return output;
};

/**
 * Builds the deterministic, factual picture of the current turn that gets handed to the advisor model.
 *
 * * Every damage number in here comes from `@smogon/calc` -- the model is never asked to estimate damage, only to
 *   *decide* given the numbers. That split is the whole point: calcs are exact, decisions are judgment.
 * * Returns `null` when there isn't a real decision to make (no active Pokemon on one side, battle over, etc.).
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

  // the advice is for *you*, so we need to know which side you're actually playing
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
    settings,
  });

  const defense = calcOutcomes(state, opponentMoves, {
    attackerKey: opponentKey,
    attackerIndex: opponentIndex,
    defenderKey: playerKey,
    defenderIndex: playerIndex,
    revealedMoves: opponentActive.revealedMoves,
    settings,
  });

  // for each thing we could switch to, find out how badly their active punishes it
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
      revealedMoves: opponentActive.revealedMoves,
      settings,
    });

    switches.push({
      pokemon: summarizePokemon(state, pokemon, opponentActive, player, opponent),
      index,
      worstCase: incoming[0],
      incoming,
    });
  });

  const you = summarizePokemon(state, playerActive, opponentActive, player, opponent, true);
  const them = summarizePokemon(state, opponentActive, playerActive, opponent, player, true);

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

  return {
    battleId: state.battleId,
    format: state.format,
    gen: state.gen,
    gameType: state.gameType || 'Singles',
    turn: state.turn || 0,
    ...(rules.length ? { rules } : {}),
    field,

    you: {
      name: player.name,
      active: you,
      bench: player.pokemon
        .filter((p, i) => i !== playerIndex && !!p?.speciesForme && !p.fainted)
        .map((p) => summarizePokemon(state, p, opponentActive, player, opponent)),
      teraAvailable: !!state.rules?.tera && !player.usedTera,
    },

    them: {
      name: opponent.name,
      active: them,
      revealed: opponent.pokemon
        .filter((p, i) => i !== opponentIndex && !!p?.speciesForme)
        .map((p) => summarizePokemon(state, p, playerActive, opponent, player)),
      remaining: opponent.pokemon.filter((p) => !p?.fainted).length,
      teraAvailable: !!state.rules?.tera && !opponent.usedTera,
    },

    offense,
    defense,
    switches,

    speed: {
      yours: yourSpeed,
      theirs: theirSpeed,
      faster,
    },
  };
};
