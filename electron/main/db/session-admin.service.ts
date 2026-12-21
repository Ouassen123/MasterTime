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
  setSessionFixed,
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

/** Fixe / libère le créneau d'une séance (migration 0014, match serveur). */
export function adminSessionSetFixed(
  db: DatabaseSync,
  match: SessionMatch,
  fixed: boolean,
): SessionEditResult {
  const s = findByMatch(db, match);
  if (!s) {
    return { ok: false, error: 'Séance introuvable sur le serveur.' };
  }
  return setSessionFixed(db, null, s.id, fixed === true);
}


// --- Lecture / mutations par identifiant (app mobile du responsable) ----------

/** Masters gérables : niveau M1/M2 + indicateur « temps aménagé ». */
export function listManagedMasters(db: DatabaseSync): Record<string, unknown>[] {
  return db
    .prepare(
      `SELECT m.id, m.code, m.name, m.temps_amenage,
              sem.ordinal AS semester_ordinal,
              CASE WHEN sem.ordinal <= 2 THEN 'M1' ELSE 'M2' END AS level
         FROM master m LEFT JOIN semester sem ON sem.id = m.semester_id
        WHERE m.status = 'ACTIF'
        ORDER BY m.temps_amenage, m.name`,
    )
    .all() as Record<string, unknown>[];
}

/** Séances d'un master pour la semaine commençant à `weekStart` (lundi). */
export function masterWeek(
  db: DatabaseSync,
  masterId: number,
  weekStart: string,
): Record<string, unknown>[] {
  const end = new Date(`${weekStart}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 6);
  return db
    .prepare(
      `SELECT s.id, s.date, s.start_min, s.end_min, s.status, s.room_id, s.is_fixed,
              mo.name AS module_name, p.full_name AS professor_name, r.name AS room_name
         FROM session s
         JOIN master_module mm ON mm.id = s.master_module_id
         JOIN module mo ON mo.id = mm.module_id
         JOIN professor p ON p.id = s.professor_id
         JOIN room r ON r.id = s.room_id
        WHERE mm.master_id = ? AND s.date BETWEEN ? AND ?
        ORDER BY s.date, s.start_min`,
    )
    .all(masterId, weekStart, end.toISOString().slice(0, 10)) as Record<string, unknown>[];
}

/** Modules d'un master (pour proposer une séance supplémentaire). */
export function listMasterModules(
  db: DatabaseSync,
  masterId: number,
): Record<string, unknown>[] {
  return db
    .prepare(
      `SELECT mm.id, mo.name AS module_name, p.full_name AS professor_name,
              mm.professor_id, mm.session_duration_min
         FROM master_module mm
         JOIN module mo ON mo.id = mm.module_id
         JOIN professor p ON p.id = mm.professor_id
        WHERE mm.master_id = ?
        ORDER BY mo.name`,
    )
    .all(masterId) as Record<string, unknown>[];
}

export function adminSessionMoveById(
  db: DatabaseSync,
  id: number,
  set: SessionMoveInput,
): SessionEditResult {
  const res = moveSession(db, null, id, set);
  if (res.ok) notifyTarget(db, id);
  return res;
}

export function adminSessionStatusById(
  db: DatabaseSync,
  id: number,
  set: SessionStatusInput,
): SessionEditResult {
  const res = changeSessionStatus(db, null, id, set);
  if (res.ok) notifyTarget(db, id);
  return res;
}

/** Fixe / libère par identifiant (app mobile du responsable). */
export function adminSessionSetFixedById(
  db: DatabaseSync,
  id: number,
  fixed: boolean,
): SessionEditResult {
  return setSessionFixed(db, null, id, fixed === true);
}
