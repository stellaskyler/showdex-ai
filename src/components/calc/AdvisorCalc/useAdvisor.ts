/**
 * @file `useAdvisor.ts`
 * @since 1.4.1
 */

import * as React from 'react';
import { type AdvisorEntry, type AdvisorSnapshot } from '@showdex/interfaces/advisor';
import { type CalcdexBattleState } from '@showdex/interfaces/calc';
import { type ShowdexSettings } from '@showdex/interfaces/app';
import { useAdvisorDispatch, useAdvisorEntry, useAdvisorSettings } from '@showdex/redux/store';
import { buildAdvisorSnapshot, hashAdvisorSnapshot, requestAdvice } from '@showdex/utils/advisor';
import { logger } from '@showdex/utils/debug';

const l = logger('@showdex/components/calc/AdvisorCalc/useAdvisor()');

export interface UseAdvisorResult {
  /**
   * The current advice entry, or `null` when nothing's been asked yet.
   *
   * @since 1.4.1
   */
  entry: AdvisorEntry;

  /**
   * The deterministic snapshot the advice is (or would be) based on.
   *
   * * `null` when there isn't a decision to make -- e.g., spectating, or the battle's over.
   *
   * @since 1.4.1
   */
  snapshot: AdvisorSnapshot;

  /**
   * Whether a request is in flight.
   *
   * @since 1.4.1
   */
  pending: boolean;

  /**
   * Whether the current entry's advice is for a turn that's since passed.
   *
   * @since 1.4.1
   */
  stale: boolean;

  /**
   * Asks for advice on the current turn.
   *
   * @since 1.4.1
   */
  advise: () => void;
}

/**
 * Drives the advisor for a single battle.
 *
 * * Owns request lifecycle, in-flight cancellation & the auto-advise trigger.
 *
 * @since 1.4.1
 */
export const useAdvisor = (
  state: CalcdexBattleState,
  settings: ShowdexSettings,
): UseAdvisorResult => {
  const advisorSettings = useAdvisorSettings();
  const dispatch = useAdvisorDispatch();

  const battleId = state?.battleId;
  const entry = useAdvisorEntry(battleId);

  const abortRef = React.useRef<AbortController>(null);

  const snapshot = React.useMemo(() => {
    if (!advisorSettings?.enabled || !state?.active) {
      return null;
    }

    try {
      return buildAdvisorSnapshot(state, settings);
    } catch (error) {
      // a calc blowing up on some cursed format shouldn't take the whole Calcdex down with it
      l.warn('Failed to build the advisor snapshot', error);

      return null;
    }
  }, [
    advisorSettings?.enabled,
    settings,
    state,
  ]);

  const snapshotHash = React.useMemo(() => hashAdvisorSnapshot(snapshot), [snapshot]);

  const advise = React.useCallback(() => {
    if (!snapshot || !battleId) {
      return;
    }

    // supersede any in-flight request -- the newer question is the one worth answering
    abortRef.current?.abort();

    const controller = new AbortController();

    abortRef.current = controller;

    const { turn } = snapshot;

    dispatch.pending({ battleId, turn, snapshotHash });

    void (async () => {
      try {
        const { recommendation, usage } = await requestAdvice(snapshot, advisorSettings, controller.signal);

        dispatch.resolved({
          battleId,
          turn,
          recommendation,
          usage,
        });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        dispatch.failed({
          battleId,
          turn,
          error: (error as Error)?.message || 'Something went wrong asking for advice.',
        });
      }
    })();
  }, [
    advisorSettings,
    battleId,
    dispatch,
    snapshot,
    snapshotHash,
  ]);

  // auto-advise: fire once per distinct decision point, not once per render
  const lastAutoHash = React.useRef<string>(null);

  React.useEffect(() => {
    if (!advisorSettings?.enabled || !advisorSettings?.autoAdvise || !advisorSettings?.apiKey) {
      return;
    }

    if (!snapshotHash || snapshotHash === lastAutoHash.current) {
      return;
    }

    lastAutoHash.current = snapshotHash;
    advise();
  }, [
    advise,
    advisorSettings?.apiKey,
    advisorSettings?.autoAdvise,
    advisorSettings?.enabled,
    snapshotHash,
  ]);

  // don't leave a request hanging when the Calcdex unmounts
  React.useEffect(() => () => abortRef.current?.abort(), []);

  return {
    entry,
    snapshot,
    pending: entry?.status === 'pending',
    stale: !!entry?.recommendation
      && typeof snapshot?.turn === 'number'
      && entry.turn !== snapshot.turn,
    advise,
  };
};
