/**
 * IPC Portail web (P19) — pilotage du serveur embarqué et console admin :
 * demandes profs, comptes, réclamations, avis, présence en ligne.
 */
import { ipcMain, app } from 'electron';
import { apiErr, apiOk, type ApiResult } from '../../../shared/types';
import { guard, isObject, type DbGetter } from './helpers';
import {
  approvePortalRequest,
  createPortalAccount,
  createAccountsForAllProfessors,
  createPortalAnnouncement,
  deletePortalAnnouncement,
  listPortalAccounts,
  listPortalAnnouncements,
  listPortalComplaints,
  listPortalRequests,
  portalOnlineCount,
  rejectPortalRequest,
  resetPortalPassword,
  resetPortalPasswordToDefault,
  setAnnouncementActive,
  setComplaintStatus,
  setPortalAccountActive,
  updatePortalAnnouncement,
} from '../db/web-portal.service';
import {
  createAdminAccount,
  listAdminAccounts,
  resetAdminPassword,
} from '../db/admin-mobile.service';
import {
  getPortalConfig,
  pullFromPortal,
  setPortalConfig,
  testPortalConnection,
} from '../db/portal-sync.service';
import {
  startWebServer,
  stopWebServer,
  webServerStatus,
} from '../webserver.service';

/** Chemin du fichier DB — injecté par `main/index.ts`. */
export interface WebPortalDeps {
  getDbPath: () => string;
}

export function registerWebPortalHandlers(
  getDb: DbGetter,
  deps: WebPortalDeps,
): void {
  ipcMain.handle('webportal:status', () => apiOk(webServerStatus()));

  ipcMain.handle(
    'webportal:start',
    async (_e, port: unknown): Promise<ApiResult<null>> => {
      const p = Number(port);
      if (!Number.isInteger(p) || p < 1024 || p > 65535) {
        return apiErr('Port invalide (1024–65535).');
      }
      try {
        // Packagé : server/ + web/ sont copiés dans resources/ (extraResources).
        const appRoot = app.isPackaged
          ? process.resourcesPath
          : app.getAppPath();
        await startWebServer(appRoot, deps.getDbPath(), p);
        // Persistance : le serveur redémarre automatiquement avec l'app.
        const db = getDb();
        db?.prepare(
          `INSERT INTO setting (key, value) VALUES ('webportal_enabled','1')
           ON CONFLICT(key) DO UPDATE SET value = '1'`,
        ).run();
        db?.prepare(
          `INSERT INTO setting (key, value) VALUES ('webportal_port', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        ).run(String(p));
        return apiOk(null);
      } catch (err) {
        return apiErr(
          `Démarrage impossible : ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
  );

  ipcMain.handle('webportal:stop', async (): Promise<ApiResult<null>> => {
    await stopWebServer();
    const db = getDb();
    db?.prepare(
      `INSERT INTO setting (key, value) VALUES ('webportal_enabled','0')
       ON CONFLICT(key) DO UPDATE SET value = '0'`,
    ).run();
    return apiOk(null);
  });

  ipcMain.handle('webportal:online', () =>
    guard(getDb, (db) => portalOnlineCount(db)),
  );

  ipcMain.handle('webportal:requests', (_e, status: unknown) =>
    guard(getDb, (db) =>
      listPortalRequests(db, typeof status === 'string' ? status : 'pending'),
    ),
  );

  ipcMain.handle(
    'webportal:approve',
    (_e, payload: { id?: unknown; note?: unknown; slot?: unknown }) => {
      const s = payload?.slot as
        | { date?: unknown; start_min?: unknown; end_min?: unknown; room_id?: unknown }
        | undefined;
      const slot =
        s &&
        typeof s.date === 'string' &&
        Number.isInteger(Number(s.start_min)) &&
        Number.isInteger(Number(s.end_min)) &&
        Number.isInteger(Number(s.room_id))
          ? {
              date: s.date,
              start_min: Number(s.start_min),
              end_min: Number(s.end_min),
              room_id: Number(s.room_id),
            }
          : undefined;
      return guard(getDb, (db) =>
        approvePortalRequest(
          db,
          null,
          Number(payload?.id),
          typeof payload?.note === 'string' ? payload.note : '',
          slot,
        ),
      );
    },
  );

  ipcMain.handle(
    'webportal:reject',
    (_e, payload: { id?: unknown; note?: unknown }) =>
      guard(getDb, (db) =>
        rejectPortalRequest(
          db,
          Number(payload?.id),
          typeof payload?.note === 'string' ? payload.note : '',
        ),
      ),
  );

  ipcMain.handle('webportal:complaints', () =>
    guard(getDb, (db) => listPortalComplaints(db)),
  );

  ipcMain.handle(
    'webportal:complaintStatus',
    (_e, payload: { id?: unknown; status?: unknown }) =>
      guard(getDb, (db) =>
        setComplaintStatus(
          db,
          Number(payload?.id),
          payload?.status === 'handled' ? 'handled' : 'read',
        ),
      ),
  );

  ipcMain.handle('webportal:accounts', () =>
    guard(getDb, (db) => listPortalAccounts(db)),
  );

  ipcMain.handle(
    'webportal:createAccount',
    (_e, payload: { professorId?: unknown; login?: unknown; password?: unknown }) =>
      guard(getDb, (db) =>
        createPortalAccount(
          db,
          Number(payload?.professorId),
          String(payload?.login ?? ''),
          String(payload?.password ?? ''),
        ),
      ),
  );

  ipcMain.handle(
    'webportal:resetPassword',
    (_e, payload: { id?: unknown; password?: unknown }) =>
      guard(getDb, (db) =>
        resetPortalPassword(db, Number(payload?.id), String(payload?.password ?? '')),
      ),
  );

  ipcMain.handle('webportal:adminAccounts', () =>
    guard(getDb, (db) => listAdminAccounts(db)),
  );

  ipcMain.handle(
    'webportal:createAdmin',
    (_e, p: { login?: unknown; name?: unknown; password?: unknown }) =>
      guard(getDb, (db) =>
        createAdminAccount(db, String(p?.login ?? ''), String(p?.name ?? ''), String(p?.password ?? '')),
      ),
  );

  ipcMain.handle(
    'webportal:resetAdmin',
    (_e, p: { id?: unknown; password?: unknown }) =>
      guard(getDb, (db) => resetAdminPassword(db, Number(p?.id), String(p?.password ?? ''))),
  );

  ipcMain.handle('webportal:bulkAccounts', () =>
    guard(getDb, (db) => createAccountsForAllProfessors(db)),
  );

  ipcMain.handle(
    'webportal:resetPasswordDefault',
    (_e, payload: { id?: unknown }) =>
      guard(getDb, (db) => resetPortalPasswordToDefault(db, Number(payload?.id))),
  );

  ipcMain.handle(
    'webportal:toggleAccount',
    (_e, payload: { id?: unknown; active?: unknown }) =>
      guard(getDb, (db) =>
        setPortalAccountActive(db, Number(payload?.id), payload?.active !== false),
      ),
  );

  ipcMain.handle('webportal:announcements', () =>
    guard(getDb, (db) => listPortalAnnouncements(db)),
  );

  ipcMain.handle(
    'webportal:announcementActive',
    (_e, payload: { id?: unknown; active?: unknown }) =>
      guard(getDb, (db) =>
        setAnnouncementActive(db, Number(payload?.id), payload?.active !== false),
      ),
  );

  const annInput = (p: unknown) => {
    const a = (p ?? {}) as Record<string, unknown>;
    return {
      title_fr: String(a.title_fr ?? ''),
      title_ar: String(a.title_ar ?? ''),
      body_fr: String(a.body_fr ?? ''),
      body_ar: String(a.body_ar ?? ''),
    };
  };

  ipcMain.handle(
    'webportal:announcementCreate',
    (_e, payload: unknown) =>
      guard(getDb, (db) => createPortalAnnouncement(db, annInput(payload))),
  );

  ipcMain.handle(
    'webportal:announcementUpdate',
    (_e, payload: { id?: unknown } & Record<string, unknown>) =>
      guard(getDb, (db) =>
        updatePortalAnnouncement(db, Number(payload?.id), annInput(payload)),
      ),
  );

  ipcMain.handle(
    'webportal:announcementDelete',
    (_e, payload: { id?: unknown }) =>
      guard(getDb, (db) => deletePortalAnnouncement(db, Number(payload?.id))),
  );

  // -- Portail cloud : identifiants utilisés par portal-sync pour rejouer
  //    les mutations de séances sur le serveur (app mobile / site). --

  ipcMain.handle('webportal:cloud:get', () =>
    guard(getDb, (db) =>
      apiOk({
        url: getPortalConfig(db).url,
        login: getPortalConfig(db).login,
        hasPassword: getPortalConfig(db).password.length > 0,
      }),
    ),
  );

  ipcMain.handle('webportal:cloud:set', (_e, payload: unknown) =>
    !isObject(payload)
      ? apiErr('Paramètres invalides.')
      : guard(getDb, (db) => {
          setPortalConfig(db, {
            url:
              typeof payload.url === 'string' ? payload.url : undefined,
            login:
              typeof payload.login === 'string' ? payload.login : undefined,
            // Mot de passe vide = conserver l'existant.
            password:
              typeof payload.password === 'string' && payload.password
                ? payload.password
                : undefined,
          });
          return apiOk(null);
        }),
  );

  ipcMain.handle('webportal:cloud:sync', async () => {
    const db = getDb();
    if (!db) return apiErr('Base de données non initialisée.');
    return pullFromPortal(db);
  });

  ipcMain.handle('webportal:cloud:test', async () => {
    const db = getDb();
    if (!db) return apiErr('Base de données non initialisée.');
    return testPortalConnection(db);
  });
}
