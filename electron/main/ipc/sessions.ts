/**
 * Handlers IPC Édition des séances (P7b) — canaux `sessions:*`
 * (mutations) + `sessions:checkPlacement` (pré-validation UI, lecture).
 *
 * BR-24 : AUCUN `requireRole` — ADMIN et GESTIONNAIRE écrivent tous les
 * deux (le gestionnaire administre l'EDT au quotidien). Guards stricts
 * (`isId`/`isObject`) sur chaque payload sérialisé ; la validation métier
 * et la garde BR-10 vivent dans `session-edit.service`.
 */
import { ipcMain } from 'electron';
import type { DatabaseSync } from 'node:sqlite';
import type {
  PlacementQuery,
  SessionCreateInput,
  SessionMoveInput,
  SessionStatusInput,
  SheetEntryInput,
} from '../../../shared/types';
import { apiErr } from '../../../shared/types';
import {
  buildAttendanceSheetHtml,
  buildWeekSheetHtml,
} from '../db/attendance-sheet.service';
import { checkSessionPlacement } from '../db/conflict.service';
import { get } from '../db/connection';
import { isValidIsoDate } from '../db/date';
import {
  isPortalConfigured,
  pullFromPortal,
  pushSessionCreate,
  pushSessionDelete,
  pushSessionFixed,
  pushSessionMove,
  pushSessionStatus,
  type SessionMatch,
} from '../db/portal-sync.service';
import {
  changeSessionStatus,
  createSession,
  deleteSession,
  moveSession,
  setSessionFixed,
  setSessionGroups,
} from '../db/session-edit.service';
import { recordAttendanceSheet } from '../db/sheet-entry.service';
import { currentUserId, guard, isId, isObject, type DbGetter } from './helpers';
import { htmlToPdfFile } from './pdf';

/** group_ids : tableau d'ids (ou absent). */
function isIdArray(v: unknown): v is number[] {
  return Array.isArray(v) && v.every(isId);
}

/**
 * Créneau courant de la séance — sert de « match » pour rejouer la
 * mutation sur la base du portail cloud (les ids peuvent diverger).
 */
function matchOf(db: DatabaseSync, id: number): SessionMatch | undefined {
  return get<SessionMatch>(
    db,
    `SELECT master_module_id, date, start_min, room_id
     FROM session WHERE id = ?`,
    id,
  );
}

export function registerSessionHandlers(getDb: DbGetter): void {
  ipcMain.handle('sessions:checkPlacement', (_e, query: unknown) =>
    !isObject(query) ||
    (query.groupIds !== undefined && !Array.isArray(query.groupIds))
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) =>
          checkSessionPlacement(db, query as unknown as PlacementQuery),
        ),
  );

  /**
   * Après chaque mutation confirmée localement, la même opération est
   * rejouée sur le portail cloud (`portal-sync`) pour l'app mobile et le
   * site public. Échec de push = champ `portal.error` dans le résultat —
   * l'écriture locale (déjà committée) n'est jamais annulée.
   */
  ipcMain.handle('sessions:create', async (_e, input: unknown) => {
    if (!isObject(input)) return apiErr('Paramètres invalides.');
    const createInput = input as unknown as SessionCreateInput;
    // Resynchronise d'abord : une séance créée depuis l'app mobile a pu prendre le
    // prochain identifiant ; on évite ainsi une collision d'ids entre PC et serveur.
    const db0 = getDb();
    if (db0 && isPortalConfigured(db0)) await pullFromPortal(db0).catch(() => undefined);
    const res = guard(getDb, (db) =>
      createSession(db, currentUserId(db), createInput),
    );
    if (!res.ok) return res;
    const db = getDb();
    const portal = db
      ? await pushSessionCreate(db, createInput)
      : undefined;
    // Ids différents entre PC et serveur (création simultanée côté mobile) : on garde
    // la version du serveur et on retire la copie locale pour éviter un doublon.
    if (db && portal?.serverId && portal.serverId !== res.data.sessionId) {
      const lid = res.data.sessionId;
      db.exec('BEGIN');
      for (const t of ['session_group', 'session_status_history'])
        db.prepare(`DELETE FROM ${t} WHERE session_id = ?`).run(lid);
      db.prepare('DELETE FROM session WHERE id = ?').run(lid);
      db.exec('COMMIT');
      await pullFromPortal(db).catch(() => undefined);
      return { ok: true, data: { sessionId: portal.serverId, portal } };
    }
    return { ok: true, data: { ...res.data, portal } };
  });

  ipcMain.handle('sessions:move', async (_e, id: unknown, input: unknown) => {
    if (!isId(id) || !isObject(input)) return apiErr('Paramètres invalides.');
    const moveInput = input as unknown as SessionMoveInput;
    const db = getDb();
    const match = db ? matchOf(db, id) : undefined;
    const res = guard(getDb, (db2) =>
      moveSession(db2, currentUserId(db2), id, moveInput),
    );
    if (!res.ok) return res;
    const portal =
      db && match ? await pushSessionMove(db, match, moveInput) : undefined;
    return { ok: true, data: { ...res.data, portal } };
  });

  ipcMain.handle(
    'sessions:setStatus',
    async (_e, id: unknown, input: unknown) => {
      if (!isId(id) || !isObject(input))
        return apiErr('Paramètres invalides.');
      const statusInput = input as unknown as SessionStatusInput;
      const db = getDb();
      const match = db ? matchOf(db, id) : undefined;
      const res = guard(getDb, (db2) =>
        changeSessionStatus(db2, currentUserId(db2), id, statusInput),
      );
      if (!res.ok) return res;
      const portal =
        db && match
          ? await pushSessionStatus(db, match, statusInput)
          : undefined;
      return { ok: true, data: { ...res.data, portal } };
    },
  );

  ipcMain.handle('sessions:setGroups', (_e, id: unknown, groupIds: unknown) =>
    !isId(id) || !isIdArray(groupIds)
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) =>
          setSessionGroups(db, currentUserId(db), id, groupIds),
        ),
  );

  ipcMain.handle('sessions:setFixed', async (_e, id: unknown, fixed: unknown) => {
    if (!isId(id) || typeof fixed !== 'boolean') {
      return apiErr('Paramètres invalides.');
    }
    const db = getDb();
    const match = db ? matchOf(db, id) : undefined;
    const res = guard(getDb, (db2) =>
      setSessionFixed(db2, currentUserId(db2), id, fixed),
    );
    if (!res.ok) return res;
    const portal =
      db && match ? await pushSessionFixed(db, match, fixed) : undefined;
    return { ok: true, data: { ...res.data, portal } };
  });

  ipcMain.handle('sessions:remove', async (_e, id: unknown) => {
    if (!isId(id)) return apiErr('Paramètre invalide.');
    const db = getDb();
    const match = db ? matchOf(db, id) : undefined;
    const res = guard(getDb, (db2) =>
      deleteSession(db2, currentUserId(db2), id),
    );
    if (!res.ok) return res;
    const portal = db && match ? await pushSessionDelete(db, match) : undefined;
    return { ok: true, data: { ...res.data, portal } };
  });

  /**
   * P14 — Feuille de présence imprimable : le main génère le HTML
   * (`attendance-sheet.service`) puis le rend en PDF via le chemin
   * partagé `htmlToPdfFile` (hidden BrowserWindow sandboxée + save
   * dialog — même mécanisme de sécurité que `reports:exportPdf`).
   * Pas de `requireRole` (BR-24) : le gestionnaire imprime aussi —
   * la feuille sert pendant la séance, sur tout statut.
   */
  ipcMain.handle('sessions:attendanceSheet', async (_e, id: unknown) => {
    if (!isId(id)) {
      return apiErr('Paramètre invalide.');
    }
    const db = getDb();
    if (!db) {
      return apiErr('Base de données non initialisée.');
    }
    try {
      const doc = buildAttendanceSheetHtml(db, id);
      if (!doc.ok) {
        return doc;
      }
      return await htmlToPdfFile({
        html: doc.data.html,
        dialogTitle: 'Enregistrer la feuille de présence',
        defaultPath: doc.data.suggestedName,
        landscape: false, // A4 portrait
      });
    } catch (err) {
      console.error('[ipc] attendanceSheet :', err);
      return apiErr('Échec de la génération de la feuille de présence.');
    }
  });

  /**
   * P17 — Feuille de présence hebdomadaire par Master : le main
   * normalise `week_start` au lundi de la semaine (un jour quelconque
   * est accepté), génère le HTML paysage puis le rend en PDF via le
   * même chemin partagé `htmlToPdfFile`. Pas de `requireRole` (BR-24).
   */
  ipcMain.handle('sessions:weekSheet', async (_e, input: unknown) => {
    if (
      !isObject(input) ||
      !isId(input.master_id) ||
      typeof input.week_start !== 'string' ||
      !isValidIsoDate(input.week_start.trim())
    ) {
      return apiErr('Paramètres invalides.');
    }
    const db = getDb();
    if (!db) {
      return apiErr('Base de données non initialisée.');
    }
    try {
      const doc = buildWeekSheetHtml(
        db,
        input.master_id,
        input.week_start.trim(),
      );
      if (!doc.ok) {
        return doc;
      }
      return await htmlToPdfFile({
        html: doc.data.html,
        dialogTitle: 'Enregistrer la feuille de présence hebdomadaire',
        defaultPath: doc.data.suggestedName,
        landscape: true, // A4 paysage
      });
    } catch (err) {
      console.error('[ipc] weekSheet :', err);
      return apiErr('Échec de la génération de la feuille hebdomadaire.');
    }
  });

  /**
   * P17 — Saisie groupée de la feuille : marque la séance REALISEE et
   * écrit les présences nominatives en UNE transaction (service
   * `sheet-entry` — PREVUE/REPORTEE seulement). Pas de `requireRole`
   * (BR-24) : le gestionnaire saisit aussi.
   */
  ipcMain.handle('sessions:recordSheet', (_e, id: unknown, input: unknown) =>
    !isId(id) || !isObject(input)
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) =>
          recordAttendanceSheet(
            db,
            currentUserId(db),
            id,
            input as unknown as SheetEntryInput,
          ),
        ),
  );
}
