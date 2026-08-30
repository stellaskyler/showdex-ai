/**
 * @file `advisorSlice.ts`
 * @since 1.4.1
 */

import {
  type Draft,
  type PayloadAction,
  createSlice,
} from '@reduxjs/toolkit';
import { type AdvisorEntry, type AdvisorRecommendation } from '@showdex/interfaces/advisor';
import { logger } from '@showdex/utils/debug';
import { useDispatch, useSelector } from './hooks';

/**
 * Advice state, keyed by battle ID.
 *
 * * Only ever holds the *current* turn's entry for each battle -- old advice is replaced, not accumulated, since
 *   advice from three turns ago is worse than useless (it's actively misleading).
 *
 * @since 1.4.1
 */
export interface AdvisorSliceState {
  [battleId: string]: AdvisorEntry;
}

/**
 * Reducer function definitions.
 *
 * @since 1.4.1
 */
export interface AdvisorSliceReducers {
  /**
   * Marks a battle's advice as in-flight for the given turn.
   *
   * @since 1.4.1
   */
  pending: (
    state: Draft<AdvisorSliceState>,
    action: PayloadAction<{
      battleId: string;
      turn: number;
      snapshotHash?: string;
    }>,
  ) => void;

  /**
   * Stores a successful recommendation.
   *
   * * Ignores results whose `turn` no longer matches what's in state, which happens when the battle advances while a
   *   request is still in flight.
   *
   * @since 1.4.1
   */
  resolved: (
    state: Draft<AdvisorSliceState>,
    action: PayloadAction<{
      battleId: string;
      turn: number;
      recommendation: AdvisorRecommendation;
      usage?: AdvisorEntry['usage'];
    }>,
  ) => void;

  /**
   * Stores a failure, with a message suitable for display.
   *
   * @since 1.4.1
   */
  failed: (
    state: Draft<AdvisorSliceState>,
    action: PayloadAction<{
      battleId: string;
      turn: number;
      error: string;
    }>,
  ) => void;

  /**
   * Clears a battle's advice entirely (e.g., when its Calcdex is destroyed).
   *
   * @since 1.4.1
   */
  destroy: (
    state: Draft<AdvisorSliceState>,
    action: PayloadAction<string>,
  ) => void;
}

const l = logger('@showdex/redux/store/advisorSlice');

export const advisorSlice = createSlice({
  name: 'advisor',

  initialState: {} as AdvisorSliceState,

  reducers: {
    pending: (state, action: PayloadAction<{
      battleId: string;
      turn: number;
      snapshotHash?: string;
    }>) => {
      const { battleId, turn, snapshotHash } = action?.payload || {};

      if (!battleId) {
        return;
      }

      state[battleId] = {
        battleId,
        turn,
        snapshotHash,
        status: 'pending',
        updated: Date.now(),
      };
    },

    resolved: (state, action: PayloadAction<{
      battleId: string;
      turn: number;
      recommendation: AdvisorRecommendation;
      usage?: AdvisorEntry['usage'];
    }>) => {
      const {
        battleId,
        turn,
        recommendation,
        usage,
      } = action?.payload || {};

      if (!battleId || !state[battleId]) {
        return;
      }

      // a newer turn started while this request was in flight -- the advice is stale, so drop it on the floor
      if (state[battleId].turn !== turn) {
        l.debug('Discarding stale advice for', battleId, 'turn', turn, '(now', state[battleId].turn, ')');

        return;
      }

      state[battleId] = {
        ...state[battleId],
        status: 'done',
        recommendation,
        usage,
        error: null,
        updated: Date.now(),
      };
    },

    failed: (state, action: PayloadAction<{
      battleId: string;
      turn: number;
      error: string;
    }>) => {
      const { battleId, turn, error } = action?.payload || {};

      if (!battleId || !state[battleId] || state[battleId].turn !== turn) {
        return;
      }

      state[battleId] = {
        ...state[battleId],
        status: 'error',
        error,
        recommendation: null,
        updated: Date.now(),
      };
    },

    destroy: (state, action: PayloadAction<string>) => {
      const battleId = action?.payload;

      if (battleId && battleId in state) {
        delete state[battleId];
      }
    },
  },
});

/**
 * Convenient hook to read the advice entry for a given battle.
 *
 * @since 1.4.1
 */
export const useAdvisorEntry = (
  battleId: string,
): AdvisorEntry => useSelector((s) => (battleId ? s?.advisor?.[battleId] : null));

/**
 * Convenient hook to access the `ShowdexAdvisorSettings` from the `ShowdexSettings` state.
 *
 * @since 1.4.1
 */
export const useAdvisorSettings = () => useSelector((s) => s?.showdex?.settings?.advisor);

/**
 * Convenient hook to dispatch advisor actions.
 *
 * @since 1.4.1
 */
export const useAdvisorDispatch = () => {
  const dispatch = useDispatch();

  return {
    pending: (payload: Parameters<AdvisorSliceReducers['pending']>[1]['payload']) => void dispatch(advisorSlice.actions.pending(payload)),
    resolved: (payload: Parameters<AdvisorSliceReducers['resolved']>[1]['payload']) => void dispatch(advisorSlice.actions.resolved(payload)),
    failed: (payload: Parameters<AdvisorSliceReducers['failed']>[1]['payload']) => void dispatch(advisorSlice.actions.failed(payload)),
    destroy: (battleId: string) => void dispatch(advisorSlice.actions.destroy(battleId)),
  };
};
