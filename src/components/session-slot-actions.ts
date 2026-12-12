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
