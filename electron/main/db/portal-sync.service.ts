/**
 * Portal-sync — pousse les mutations de séances confirmées en local vers
 * le portail cloud (celui que l'app mobile et le site public consultent).
 *
 * Le desktop reste l'autorité de référence pour l'EDT : chaque création /
 * déplacement validé ici est rejoué côté serveur via les routes admin
 * `/api/admin/sessions/*`, qui appliquent la MÊME garde BR-10 sur la base
 * du serveur. Identifiants stockés dans `setting` :
 *   portal_url (défaut cloud), portal_login (défaut 'admin'), portal_password.
 *
 * Échec de push = avertissement remonté dans le résultat (jamais bloquant
 * pour l'écriture locale, déjà committée).
 */
import { DatabaseSync } from 'node:sqlite';
import type {
  PortalPublishInfo,
  SessionCreateInput,
  SessionMoveInput,
  SessionStatusInput,
} from '../../../shared/types';
import { get } from './connection';
import { applySnapshot, type Snapshot, type SyncReport } from './sync.service';

const DEFAULT_URL = 'https://mastertime.51.170.129.10.sslip.io';
const DEFAULT_LOGIN = 'admin';
const TIMEOUT_MS = 12_000;

export interface PortalConfig {
  url: string;
  login: string;
  password: string;
}

export function getPortalConfig(db: DatabaseSync): PortalConfig {
  const read = (k: string): string =>
    (get<{ value: string }>(db, 'SELECT value FROM setting WHERE key = ?', k)
      ?.value ?? '').trim();
  return {
    url: read('portal_url') || DEFAULT_URL,
    login: read('portal_login') || DEFAULT_LOGIN,
    password: read('portal_password'),
  };
}

export function setPortalConfig(
  db: DatabaseSync,
  cfg: { url?: string; login?: string; password?: string },
): void {
  const upsert = db.prepare(
    `INSERT INTO setting (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  if (cfg.url !== undefined) upsert.run('portal_url', cfg.url.trim());
  if (cfg.login !== undefined) upsert.run('portal_login', cfg.login.trim());
  if (cfg.password !== undefined) upsert.run('portal_password', cfg.password);
}

/** Jeton admin mis en cache (re-login automatique sur 401 ou absence). */
let cachedToken: { token: string; url: string; login: string } | null = null;

async function post(
  url: string,
  path: string,
  token: string | null,
  body: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${url}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    const json = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    return { status: res.status, body: json };
  } finally {
    clearTimeout(t);
  }
}

async function token(cfg: PortalConfig): Promise<string> {
  if (!cfg.password) throw new Error('Mot de passe du portail non configuré');
  if (
    cachedToken &&
    cachedToken.url === cfg.url &&
    cachedToken.login === cfg.login
  ) {
    return cachedToken.token;
  }
  const r = await post(cfg.url, '/api/admin/login', null, {
    login: cfg.login,
    password: cfg.password,
  });
  const tok = typeof r.body?.token === 'string' ? r.body.token : '';
  if (r.status !== 200 || !tok) {
    const msg =
      typeof r.body?.error === 'string'
        ? r.body.error
        : `Connexion refusée (HTTP ${r.status})`;
    throw new Error(`Portail : ${msg}`);
  }
  cachedToken = { token: tok, url: cfg.url, login: cfg.login };
  return tok;
}

/** Test « Tester la connexion » depuis l'écran Paramètres du portail. */
export async function testPortalConnection(
  db: DatabaseSync,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = getPortalConfig(db);
  try {
    cachedToken = null;
    await token(cfg);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Vrai tant que des modifications de séances locales n'ont pas pu être publiées. */
export function isDirty(db: DatabaseSync): boolean {
  return (
    get<{ value: string }>(db, "SELECT value FROM setting WHERE key = 'portal_dirty'")
      ?.value === '1'
  );
}
export function markDirty(db: DatabaseSync, dirty: boolean): void {
  db.prepare(
    `INSERT INTO setting (key, value) VALUES ('portal_dirty', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(dirty ? '1' : '0');
}

async function push(
  db: DatabaseSync,
  path: string,
  body: unknown,
  track = true,
): Promise<PortalPublishInfo> {
  const cfg = getPortalConfig(db);
  try {
    const tok = await token(cfg);
    let r = await post(cfg.url, path, tok, body);
    if (r.status === 401) {
      cachedToken = null;
      r = await post(cfg.url, path, await token(cfg), body);
    }
    if (r.status === 200) {
      const sid = Number(r.body?.sessionId);
      return { published: true, serverId: Number.isInteger(sid) && sid > 0 ? sid : undefined };
    }
    const msg =
      typeof r.body?.error === 'string'
        ? r.body.error
        : `HTTP ${r.status}`;
    // Refus métier du serveur (ex. conflit) : pas de divergence « réseau », mais
    // le serveur n'a pas la modification → on le note comme non publiée.
    if (track) markDirty(db, true);
    return { published: false, error: `Portail : ${msg}` };
  } catch (e) {
    if (track) markDirty(db, true);
    return {
      published: false,
      error: `Portail injoignable : ${(e as Error).message}`,
    };
  }
}

/** Création confirmée localement → rejouée sur le serveur (mêmes champs). */
export function pushSessionCreate(
  db: DatabaseSync,
  input: SessionCreateInput,
): Promise<PortalPublishInfo> {
  return push(db, '/api/admin/sessions/create', {
    master_module_id: input.master_module_id,
    professor_id: input.professor_id ?? null,
    room_id: input.room_id,
    date: input.date,
    start_min: input.start_min,
    end_min: input.end_min,
    group_ids: input.group_ids ?? [],
    comment: input.comment ?? null,
  });
}

export interface SessionMatch {
  master_module_id: number;
  date: string;
  start_min: number;
  room_id: number;
}

/**
 * Déplacement confirmé localement → rejoué côté serveur. La séance cible
 * est retrouvée par son créneau d'ORIGINE (`match`) — les ids peuvent
 * diverger entre la base locale et la base serveur.
 */
export function pushSessionMove(
  db: DatabaseSync,
  match: SessionMatch,
  input: SessionMoveInput,
): Promise<PortalPublishInfo> {
  return push(db, '/api/admin/sessions/move', { match, set: input });
}

/** Changement de statut (annulation/report/réalisation) → idem serveur. */
export function pushSessionStatus(
  db: DatabaseSync,
  match: SessionMatch,
  input: SessionStatusInput,
): Promise<PortalPublishInfo> {
  return push(db, '/api/admin/sessions/status', { match, set: input });
}

/** Suppression confirmée localement → suppression côté serveur. */
export function pushSessionDelete(
  db: DatabaseSync,
  match: SessionMatch,
): Promise<PortalPublishInfo> {
  return push(db, '/api/admin/sessions/delete', { match });
}

/** Gel / libération du créneau (migration 0014) → rejoué côté serveur. */
export function pushSessionFixed(
  db: DatabaseSync,
  match: SessionMatch,
  fixed: boolean,
): Promise<PortalPublishInfo> {
  return push(db, '/api/admin/sessions/fixed', { match, fixed });
}

/**
 * Période « salles Licence libérées » → rejouée côté serveur par clé
 * (start_date + end_date — les ids locaux/serveur peuvent diverger).
 */
export function pushOccupancyPause(
  db: DatabaseSync,
  action: 'add' | 'remove',
  pause: { start_date: string; end_date: string; note?: string },
): Promise<PortalPublishInfo> {
  return push(db, '/api/admin/occupancy-pause', {
    action,
    start_date: pause.start_date,
    end_date: pause.end_date,
    note: pause.note ?? '',
  });
}

/**
 * Tire les données « vivantes » du serveur (comptes, demandes, avis…) dans la
 * base locale. Le serveur gagne en cas de divergence.
 */
export async function pullFromPortal(
  db: DatabaseSync,
  opts: { forceSessions?: boolean } = {},
): Promise<{ ok: true; report: SyncReport } | { ok: false; error: string }> {
  const cfg = getPortalConfig(db);
  const fetchSnap = async (tok: string): Promise<Response> => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 30_000);
    try {
      return await fetch(`${cfg.url}/api/admin/sync/snapshot`, {
        headers: { Authorization: `Bearer ${tok}` },
        signal: ctl.signal,
      });
    } finally {
      clearTimeout(t);
    }
  };
  try {
    let res = await fetchSnap(await token(cfg));
    if (res.status === 401) {
      cachedToken = null;
      res = await fetchSnap(await token(cfg));
    }
    const body = (await res.json()) as { ok?: boolean; data?: Snapshot; error?: string };
    if (!res.ok || !body.data) {
      return { ok: false, error: body.error ?? `HTTP ${res.status}` };
    }
    const hold = isDirty(db) && !opts.forceSessions;
    const report = applySnapshot(db, body.data, hold ? { skip: ['session'] } : {});
    if (hold) report.sessionsSkipped = true;
    else if (opts.forceSessions) markDirty(db, false);
    return { ok: true, report };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export function isPortalConfigured(db: DatabaseSync): boolean {
  return getPortalConfig(db).password.length > 0;
}

/** Décision (approuver / rejeter) d'une demande, exécutée sur le serveur. */
export function pushRequestDecision(
  db: DatabaseSync,
  action: 'approve' | 'reject',
  id: number,
  note: string,
  slot?: { date: string; start_min: number; end_min: number; room_id: number },
): Promise<PortalPublishInfo> {
  // Décision de demande : ne concerne pas l'EDT local → pas de drapeau « non publié ».
  return push(db, `/api/admin/requests/${action}`, { id, note, slot }, false);
}
