/**
 * P24 — Périodes de libération des salles Licence.
 *
 * Pendant une pause (`external_occupancy_pause`), les blocages
 * `external_occupancy` sont ignorés : les salles occupées par la Licence
 * redeviennent proposables aux séances de master (créneaux libres,
 * gardes de placement, génération, résolution, conflits, rapports).
 *
 * La table n'est pas synchronisée : chaque ajout/suppression est écrit
 * en local puis rejoué sur le serveur via `pushOccupancyPause` (même
 * clé = start_date + end_date, indépendante des ids locaux).
 */
import { DatabaseSync } from 'node:sqlite';
import type {
  ApiResult,
  FieldError,
  OccupancyPause,
} from '../../../shared/types';
import { apiErr, apiOk } from '../../../shared/types';
import { all } from './connection';
import { isValidIsoDate } from './date';

export interface PauseRow {
  id: number;
  start_date: string;
  end_date: string;
  note: string;
}

/** Toutes les périodes déclarées (tri début croissant). */
export function loadOccupancyPauses(db: DatabaseSync): PauseRow[] {
  return all<PauseRow>(
    db,
    'SELECT id, start_date, end_date, note FROM external_occupancy_pause ORDER BY start_date',
  );
}

/** `date` (AAAA-MM-JJ) tombe-t-elle dans une période de libération ? */
export function isOccupancyPaused(pauses: PauseRow[], date: string): boolean {
  return pauses.some((p) => p.start_date <= date && date <= p.end_date);
}

export function listOccupancyPauses(
  db: DatabaseSync,
): ApiResult<OccupancyPause[]> {
  return apiOk(loadOccupancyPauses(db));
}

export function addOccupancyPause(
  db: DatabaseSync,
  input: { start_date?: unknown; end_date?: unknown; note?: unknown },
): ApiResult<OccupancyPause> {
  const errors: FieldError[] = [];
  const start = typeof input?.start_date === 'string' ? input.start_date.trim() : '';
  const end = typeof input?.end_date === 'string' ? input.end_date.trim() : '';
  const note = typeof input?.note === 'string' ? input.note.trim() : '';
  if (!isValidIsoDate(start)) {
    errors.push({ field: 'start_date', message: 'Début invalide (AAAA-MM-JJ).' });
  }
  if (!isValidIsoDate(end)) {
    errors.push({ field: 'end_date', message: 'Fin invalide (AAAA-MM-JJ).' });
  }
  if (errors.length === 0 && start > end) {
    errors.push({ field: 'end_date', message: 'La fin doit suivre le début.' });
  }
  if (errors.length > 0) return apiErr('Période invalide.', errors);
  db.prepare(
    `INSERT INTO external_occupancy_pause (start_date, end_date, note)
     VALUES (?, ?, ?)`,
  ).run(start, end, note.slice(0, 200));
  const row = db
    .prepare('SELECT * FROM external_occupancy_pause WHERE id = last_insert_rowid()')
    .get() as unknown as PauseRow;
  return apiOk(row);
}

/** Suppression par clé (start_date + end_date) — rejouable sur le serveur. */
export function removeOccupancyPause(
  db: DatabaseSync,
  input: { start_date?: unknown; end_date?: unknown },
): ApiResult<null> {
  const start = typeof input?.start_date === 'string' ? input.start_date.trim() : '';
  const end = typeof input?.end_date === 'string' ? input.end_date.trim() : '';
  if (!isValidIsoDate(start) || !isValidIsoDate(end)) {
    return apiErr('Période invalide.');
  }
  db.prepare(
    `DELETE FROM external_occupancy_pause
      WHERE start_date = ? AND end_date = ?`,
  ).run(start, end);
  return apiOk(null);
}
