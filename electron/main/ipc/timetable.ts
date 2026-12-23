/**
 * Handlers IPC Emplois du temps (P7a) — canaux `timetable:*` et
 * `sessions:get`. Lecture seule (aucune mutation de séance — P7b) :
 * pas de `requireRole`, ouvert aux profils ADMIN et GESTIONNAIRE.
 * Tous les handlers retournent `ApiResult<T>` via `guard`.
 */
import { ipcMain } from 'electron';
import type {
  AnnualFilter,
  ConflictFilter,
  ConflictItem,
  FreeRoomsParams,
  MonthFilter,
  OccupancyFilter,
  SlotCheckInput,
  SuggestSlotsInput,
  WeekFilter,
} from '../../../shared/types';
import { apiErr } from '../../../shared/types';
import {
  conflictSummary,
  detectConflicts,
  ignoreConflicts,
  resetIgnoredConflicts,
} from '../db/conflict.service';
import {
  applyReassignment,
  previewReassignment,
} from '../db/conflict-resolve.service';
import { freeRoomsGrid } from '../db/free-rooms.service';
import {
  slotAvailabilityForDay,
  suggestSessionSlots,
} from '../db/suggest-slots.service';
import {
  getSessionDetail,
  listAnnual,
  listOccupancyWeek,
  listSessionsMonth,
  listSessionsWeek,
} from '../db/session.service';
import { currentUserId, guard, isId, isObject, type DbGetter } from './helpers';

export function registerTimetableHandlers(getDb: DbGetter): void {
  ipcMain.handle('timetable:week', (_e, filter: unknown) =>
    !isObject(filter)
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) => listSessionsWeek(db, filter as unknown as WeekFilter)),
  );

  ipcMain.handle('timetable:month', (_e, filter: unknown) =>
    !isObject(filter)
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) => listSessionsMonth(db, filter as unknown as MonthFilter)),
  );

  ipcMain.handle('timetable:annual', (_e, filter: unknown) =>
    !isObject(filter) || !isId((filter as unknown as AnnualFilter).academicYearId)
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) => listAnnual(db, filter as unknown as AnnualFilter)),
  );

  ipcMain.handle('timetable:occupancy', (_e, filter: unknown) =>
    !isObject(filter)
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) =>
          listOccupancyWeek(db, filter as unknown as OccupancyFilter),
        ),
  );

  // P18 — grille des salles disponibles (lecture ; la création depuis une
  // case garde la garde BR-10 à l'écriture — sessions:create).
  ipcMain.handle('timetable:freeRooms', (_e, params: unknown) =>
    !isObject(params)
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) =>
          freeRoomsGrid(db, params as unknown as FreeRoomsParams),
        ),
  );

  // Créneaux où tout est libre (salle + prof + groupes) — ajout/déplacement
  // assisté. La garde BR-10 est re-vérifiée à l'écriture par sessions:*.
  ipcMain.handle('timetable:suggestSlots', (_e, input: unknown) =>
    !isObject(input)
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) =>
          suggestSessionSlots(db, input as unknown as SuggestSlotsInput),
        ),
  );

  // Jour + heure choisis d'abord : tous les créneaux candidats du jour
  // avec leurs salles libres (rooms vide = « non disponible »).
  ipcMain.handle('timetable:slotCheck', (_e, input: unknown) =>
    !isObject(input)
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) =>
          slotAvailabilityForDay(db, input as unknown as SlotCheckInput),
        ),
  );

  ipcMain.handle('timetable:conflicts', (_e, filter?: unknown) =>
    filter !== undefined && !isObject(filter)
      ? apiErr('Paramètre invalide.')
      : guard(getDb, (db) => detectConflicts(db, filter as unknown as ConflictFilter)),
  );

  ipcMain.handle('timetable:summary', (_e) =>
    guard(getDb, (db) => conflictSummary(db)),
  );

  // P16 — résolution assistée des conflits de salle (ROOM + EXTERNAL).
  // Pas de requireRole (BR-24) : la gestion des EDT est ouverte aux deux
  // profils — même surface d'écriture que sessions:move. `reassignApply`
  // écrit (UPDATE session.room_id + audit + historique) : il attribue
  // l'audit au profil courant.
  ipcMain.handle('conflicts:reassignPreview', () =>
    guard(getDb, (db) => previewReassignment(db)),
  );

  ipcMain.handle('conflicts:reassignApply', () =>
    guard(getDb, (db) => applyReassignment(db, currentUserId(db))),
  );

  // P25 — conflits assumés : exclus de la détection (ignore) / réaffichés
  // (reset). Écriture locale uniquement — pas poussée au serveur.
  ipcMain.handle('conflicts:ignore', (_e, items: unknown) =>
    !Array.isArray(items)
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) =>
          ignoreConflicts(db, items as unknown as ConflictItem[]),
        ),
  );

  ipcMain.handle('conflicts:resetIgnored', () =>
    guard(getDb, (db) => resetIgnoredConflicts(db)),
  );

  ipcMain.handle('sessions:get', (_e, id: number) =>
    !isId(id)
      ? apiErr('Paramètre invalide.')
      : guard(getDb, (db) => getSessionDetail(db, id)),
  );
}
