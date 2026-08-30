/**
 * @file `hashAdvisorSnapshot.ts`
 * @since 1.4.1
 */

import { type AdvisorSnapshot } from '@showdex/interfaces/advisor';

/**
 * Produces a short, stable hash of the decision-relevant parts of a snapshot.
 *
 * * Used to avoid re-requesting advice when nothing that would change the answer has changed.
 * * Deliberately ignores fields that churn without affecting the decision (e.g., the opponent's bench ordering), &
 *   deliberately *includes* the turn number so every new turn is always a fresh question.
 * * Uses FNV-1a: not cryptographic, but this only needs to detect change, not resist tampering.
 *
 * @since 1.4.1
 */
export const hashAdvisorSnapshot = (
  snapshot: AdvisorSnapshot,
): string => {
  if (!snapshot) {
    return null;
  }

  const material = JSON.stringify([
    snapshot.battleId,
    snapshot.turn,
    snapshot.you?.active,
    snapshot.them?.active,
    snapshot.field,
    snapshot.offense,
    snapshot.defense,
    snapshot.switches?.map((s) => [s.index, s.pokemon?.hpPercent, s.worstCase?.damageRange]),

    // a newly-revealed opposing Pokemon (or one taking chip) changes the decision, so fingerprint both teams --
    // but only on the fields that can actually move the answer, not the whole summary
    snapshot.you?.team?.map((p) => [p.species, p.hpPercent, p.status]),
    snapshot.them?.team?.map((p) => [p.species, p.hpPercent, p.status]),
    snapshot.them?.remaining,
    snapshot.you?.teraUsed,
    snapshot.them?.teraUsed,
  ]);

  let hash = 0x811c9dc5;

  for (let i = 0; i < material.length; i++) {
    hash ^= material.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(16);
};
