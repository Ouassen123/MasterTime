/**
 * Session-admin (serveur) — mutations EDT exécutées PAR LE PORTAIL CLOUD
 * quand l'app desktop y rejoue une opération confirmée (portal-sync :
 * `/api/admin/sessions/*`).
 *
 * La séance cible est retrouvée par son créneau (`SessionMatch` :
 * master_module_id + date + start_min + salle AVANT mutation) car les ids
 * divergent entre la base locale du PC et la base du serveur. Les mêmes
 * services de mutation qu'en local sont appelés → même garde BR-10, même
 * historique, mêmes refus détaillés ; puis le professeur est notifié.
 */
import { DatabaseSync } from 'node:sqlite';
import type {
  SessionCreateInput,
  SessionEditResult,
  SessionMoveInput,
  SessionStatusInput,
} from '../../../shared/types';
import { get } from './connection';
import { notifyProfessor } from './admin-mobile.service';
import {
  changeSessionStatus,
  createSession,
  deleteSession,
  moveSession,
} from './session-edit.service';

/** Clé de repérage d'une séance entre les deux bases (avant mutation). */
export interface SessionMatch {
  master_module_id: number;
  date: string;
  start_min: number;
  room_id: number;
}

const NOTIFY_MSG =
  'Votre emploi du temps a été mis à jour / تم تحديث جدول حصصكم';

function findByMatch(
  db: DatabaseSync,
  m: SessionMatch,
): { id: number; professor_id: number } | undefined {
  return get<{ id: number; professor_id: number }>(
    db,
    `SELECT id, professor_id FROM session
     WHERE master_module_id = ? AND date = ? AND start_min = ? AND room_id = ?
     LIMIT 1`,
    Number(m?.master_module_id),
    String(m?.date ?? ''),
    Number(m?.start_min),
    Number(m?.room_id),
  );
}

function notifyTarget(db: DatabaseSync, sessionId: number): void {
  const s = get<{ professor_id: number }>(
    db,
    'SELECT professor_id FROM session WHERE id = ?',
    sessionId,
  );
  if (s) notifyProfessor(db, s.professor_id, NOTIFY_MSG);
}

export function adminSessionCreate(
  db: DatabaseSync,
  input: SessionCreateInput,
): SessionEditResult {
  const res = createSession(db, null, input);
  if (res.ok) notifyTarget(db, res.data.sessionId);
  return res;
}

export function adminSessionMove(
  db: DatabaseSync,
  match: SessionMatch,
  set: SessionMoveInput,
): SessionEditResult {
  const s = findByMatch(db, match);
  if (!s) {
    return { ok: false, error: 'Séance introuvable sur le serveur.' };
  }
  const res = moveSession(db, null, s.id, set);
  if (res.ok) notifyTarget(db, s.id);
  return res;
}

export function adminSessionStatus(
  db: DatabaseSync,
  match: SessionMatch,
  set: SessionStatusInput,
): SessionEditResult {
  const s = findByMatch(db, match);
  if (!s) {
    return { ok: false, error: 'Séance introuvable sur le serveur.' };
  }
  const res = changeSessionStatus(db, null, s.id, set);
  if (res.ok) notifyTarget(db, s.id);
  return res;
}

export function adminSessionDelete(
  db: DatabaseSync,
  match: SessionMatch,
): SessionEditResult {
  const s = findByMatch(db, match);
  if (!s) {
    // Déjà absente côté serveur → idempotent.
    return { ok: true, data: { sessionId: 0 } };
  }
  const res = deleteSession(db, null, s.id);
  if (res.ok) notifyProfessor(db, s.professor_id, NOTIFY_MSG);
  return res;
}

