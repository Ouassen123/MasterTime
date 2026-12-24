/**
 * Exécute un changement de créneau (déplacer / reporter) confirmé dans le
 * SlotPickerModal. La garde BR-10 est re-vérifiée par le main ; la mutation est
 * ensuite publiée sur le portail cloud (app mobile) et le résultat affiché.
 */
import { message } from 'antd';
import { api, errorMessage } from '../api/client';
import type { PlacementConflict, ProposedSlot, SessionEditResult } from '../../shared/types';

function report(res: SessionEditResult, okText: string): boolean {
  if (!res.ok) {
    const n = (res as { conflicts?: PlacementConflict[] }).conflicts?.length ?? 0;
    void message.error(n > 0 ? `${errorMessage(res)} (${n} conflit${n > 1 ? 's' : ''})` : errorMessage(res));
    return false;
  }
  const portal = res.data.portal;
  if (portal?.published) void message.success(`${okText} — publié sur l'app mobile.`);
  else if (portal?.error) void message.warning(`${okText} en local — ${portal.error}`);
  else void message.success(okText);
  return true;
}

export async function applySessionSlot(
  mode: 'move' | 'postpone',
  session: { id: number; roomId: number },
  slot: ProposedSlot,
  reason: string,
): Promise<boolean> {
  const sessions = api().sessions;
  if (mode === 'move') {
    const res = await sessions.move(session.id, {
      date: slot.date,
      start_min: slot.start_min,
      end_min: slot.end_min,
      room_id: slot.room_id,
      reason: reason || 'Changement de créneau demandé par le responsable',
    });
    return report(res, 'Créneau modifié');
  }
  // Report : la salle choisie peut différer de l'actuelle → on la déplace d'abord,
  // puis la séance passe au statut « reportée » sur le nouveau créneau.
  if (slot.room_id !== session.roomId) {
    const moved = await sessions.move(session.id, {
      date: slot.date,
      start_min: slot.start_min,
      end_min: slot.end_min,
      room_id: slot.room_id,
      reason,
    });
    if (!moved.ok) return report(moved, '');
  }
  const res = await sessions.setStatus(session.id, {
    status: 'REPORTEE',
    reason,
    date: slot.date,
    start_min: slot.start_min,
    end_min: slot.end_min,
  });
  return report(res, 'Séance reportée');
}

/**
 * Fixe / libère un créneau puis affiche le résultat — avec les compteurs
 * de propagation hebdomadaire (migration 0017 : fixe → répliques sur les
 * semaines suivantes jusqu'à la fin de la période de cours ; défixe →
 * répliques automatiques retirées).
 */
export async function toggleSessionFixed(session: {
  id: number;
  is_fixed: number;
}): Promise<boolean> {
  const fixing = session.is_fixed !== 1;
  const res = await api().sessions.setFixed(session.id, fixing);
  if (!res.ok) {
    void message.error(errorMessage(res));
    return false;
  }
  const p = res.data.propagation;
  const n = fixing
    ? (p?.created ?? 0) + (p?.marked ?? 0)
    : (p?.removed ?? 0) + (p?.released ?? 0);
  const okText = fixing
    ? n > 0
      ? `Séance fixée — répétée sur ${n} semaine(s) suivante(s).`
      : 'Séance fixée : créneau gelé.'
    : n > 0
      ? `Séance libérée — ${n} réplique(s) retirée(s) des semaines suivantes.`
      : 'Séance libérée : créneau modifiable.';
  return report(res, okText);
}

/**
 * Suppression d'une séance depuis les listes (Agenda, Espace délégués,
 * EDT arabe) — les gardes (fixée / réalisée / passée) sont refusées par
 * le main avec leur message ; le succès mentionne la publication mobile.
 */
export async function removeSession(id: number): Promise<boolean> {
  const res = await api().sessions.remove(id);
  return report(res, 'Séance supprimée');
}

/** Une séance peut être supprimée tant qu'elle n'est ni fixée ni réalisée. */
export function isDeletable(s: { is_fixed: number; status: string }): boolean {
  return s.is_fixed !== 1 && s.status !== 'REALISEE';
}

/**
 * Suppression en lot (sélection multiple) : séquentielle — chaque suppression
 * est gardée et publiée individuellement ; une séance refusée n'arrête pas les
 * suivantes. Retourne les compteurs et affiche un bilan.
 */
export async function removeSessions(
  ids: number[],
): Promise<{ done: number; failed: number }> {
  let done = 0;
  let failed = 0;
  let lastError = '';
  for (const id of ids) {
    const res = await api().sessions.remove(id);
    if (res.ok) done++;
    else {
      failed++;
      lastError = errorMessage(res);
    }
  }
  if (failed === 0) void message.success(`${done} séance(s) supprimée(s).`);
  else void message.warning(`${done} supprimée(s), ${failed} refusée(s) — ${lastError}`);
  return { done, failed };
}
