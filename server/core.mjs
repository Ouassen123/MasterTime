/**
 * MasterTime — Portail web public (P19).
 *
 * Gestionnaire HTTP pur Node (`node:http` + `node:sqlite`) — aucune
 * dépendance externe. Utilisé :
 *  - en-processus par l'app Electron (`webserver.service.ts`) : le site
 *    est joignable sur le réseau local de la faculté ;
 *  - en autonome via `server/index.mjs` : déploiement sur le serveur de
 *    la faculté (même fichier `mastertime.db`, WAL multi-processus).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PUBLIC = path.join(__dirname, '..', 'web', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

// --- Utilitaires -------------------------------------------------------------

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
  });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let buf = '';
    req.on('data', (c) => {
      buf += c;
      if (buf.length > 64 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(buf ? JSON.parse(buf) : {});
      } catch {
        reject(new Error('JSON invalide'));
      }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

const min2hm = (m) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function weekBounds(iso) {
  // Lundi de la semaine contenant `iso` → [lundi, dimanche].
  const d = new Date(`${iso}T00:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7; // 0=lundi
  const mon = new Date(d.getTime() - wd * 86400000);
  const fmt = (x) => x.toISOString().slice(0, 10);
  return [fmt(mon), fmt(new Date(mon.getTime() + 6 * 86400000))];
}

function addDays(iso, n) {
  return new Date(new Date(`${iso}T00:00:00Z`).getTime() + n * 86400000)
    .toISOString()
    .slice(0, 10);
}

// Date locale « YYYY-MM-DD » (et non UTC — évite le décalage minuit→1h).
function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// --- Mots de passe : scrypt « salt:hash » hex (même format côté admin) -------

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(password, salt, 64);
  const ref = Buffer.from(hash, 'hex');
  return test.length === ref.length && crypto.timingSafeEqual(test, ref);
}

// --- Handler -----------------------------------------------------------------

/**
 * @param {{ dbPath: string, publicDir?: string }} opts
 * @returns {(req: http.IncomingMessage, res: http.ServerResponse) => void}
 */
export function createHandler({ dbPath, publicDir = DEFAULT_PUBLIC, adminOps = null, appDir = null }) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode=WAL');
  db.exec('PRAGMA foreign_keys=ON');
  db.exec('PRAGMA busy_timeout=3000');

  const q = (sql, ...args) => db.prepare(sql).all(...args);
  const q1 = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);

  function profFromReq(req) {
    const auth = req.headers.authorization ?? '';
    const token = auth.startsWith('Bearer ')
      ? auth.slice(7).trim()
      : parseCookies(req).mt_token;
    if (!token) return null;
    const s = q1(
      `SELECT ws.token, p.id, p.full_name
       FROM web_session ws JOIN professor p ON p.id = ws.professor_id
       WHERE ws.token = ? AND ws.expires_at > datetime('now')`,
      token,
    );
    if (!s) return null;
    run(
      `UPDATE web_session SET last_seen_at = datetime('now') WHERE token = ?`,
      token,
    );
    return s;
  }

  /** Créneaux + salles libres pour reporter `sessionId`
   *  (d'aujourd'hui jusqu'à ~4 semaines, borné par la fin du semestre). */
  function freeSlots(sessionId, { from = null, to = null, limit = 15 } = {}) {
    const s = q1(
      `SELECT s.id, s.date, s.start_min, s.end_min, s.professor_id,
              mm.master_id, m.name AS master_name, mm.sched_end,
              (SELECT COALESCE(SUM(size),0) FROM student_group g
                WHERE g.master_id = mm.master_id) AS effectif
       FROM session s
       JOIN master_module mm ON mm.id = s.master_module_id
       JOIN master m ON m.id = mm.master_id
       WHERE s.id = ?`,
      sessionId,
    );
    if (!s) return null;
    const dur = s.end_min - s.start_min;
    const today = localToday();
    const horizon = addDays(today, 27);
    let lastDay = s.sched_end && s.sched_end < horizon ? s.sched_end : horizon;
    if (to && to < lastDay) lastDay = to;
    const firstDay = from && from > today ? from : today;
    const out = [];
    for (let date = firstDay; date <= lastDay && out.length < limit; date = addDays(date, 1)) {
      const d = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
      if (d === 6) continue; // dimanche
      // Jour fermé (férié/examen/fermeture) → ignoré.
      const closed = q1(
        `SELECT 1 AS x FROM calendar_exception
         WHERE start_date <= ? AND end_date >= ?
           AND type IN ('FERIE','FERMETURE','EXAMEN') LIMIT 1`,
        date,
        date,
      );
      if (closed) continue;
      // Créneaux autorisés du jour pouvant contenir la durée.
      const slots = q(
        `SELECT start_min, end_min FROM time_slot
         WHERE weekday = ? AND (? <= end_min - start_min)
         ORDER BY start_min`,
        d,
        dur,
      );
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      for (const ts of slots) {
        const start = ts.start_min;
        const end = start + dur;
        if (end > ts.end_min) continue;
        if (date === s.date && start === s.start_min) continue; // créneau actuel
        if (date === today && start <= nowMin) continue; // déjà passé aujourd'hui
        // Prof libre : pas de séance ni indisponibilité ni absence.
        const profBusy = q1(
          `SELECT 1 AS x FROM session
           WHERE professor_id = ? AND date = ? AND status != 'ANNULEE'
             AND start_min < ? AND end_min > ? LIMIT 1`,
          s.professor_id, date, end, start,
        );
        if (profBusy) continue;
        const profIndispo = q1(
          `SELECT 1 AS x FROM professor_availability
           WHERE professor_id = ? AND weekday = ? AND kind = 'INDISPO'
             AND start_min < ? AND end_min > ?
             AND (effective_from IS NULL OR effective_from <= ?)
             AND (effective_to IS NULL OR effective_to >= ?) LIMIT 1`,
          s.professor_id, d, end, start, date, date,
        );
        if (profIndispo) continue;
        const profAbsent = q1(
          `SELECT 1 AS x FROM professor_absence
           WHERE professor_id = ? AND start_date <= ? AND end_date >= ?
           LIMIT 1`,
          s.professor_id, date, date,
        );
        if (profAbsent) continue;
        // Master libre.
        const masterBusy = q1(
          `SELECT 1 AS x FROM session s2
           JOIN master_module mm2 ON mm2.id = s2.master_module_id
           WHERE mm2.master_id = ? AND s2.date = ?
             AND s2.status != 'ANNULEE'
             AND s2.start_min < ? AND s2.end_min > ? LIMIT 1`,
          s.master_id, date, end, start,
        );
        if (masterBusy) continue;
        // Salles libres sur le créneau.
        const rooms = q(
          `SELECT r.id, r.name, r.capacity FROM room r
           WHERE r.is_active = 1
             AND r.capacity >= ?
             AND NOT EXISTS (
               SELECT 1 FROM session sx
               WHERE sx.room_id = r.id AND sx.date = ?
                 AND sx.status != 'ANNULEE'
                 AND sx.start_min < ? AND sx.end_min > ?)
             AND NOT EXISTS (
               SELECT 1 FROM external_occupancy eo
               WHERE eo.room_id = r.id AND eo.weekday = ?
                 AND eo.start_min < ? AND eo.end_min > ?
                 AND NOT EXISTS (
                   SELECT 1 FROM external_occupancy_pause p
                   WHERE ? BETWEEN p.start_date AND p.end_date))
           ORDER BY r.capacity, r.name`,
          s.effectif, date, end, start, d, end, start, date,
        );
        if (rooms.length > 0) {
          out.push({ date, weekday: d, start_min: start, end_min: end, rooms });
        }
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  // --- Push Expo : envoie les notifications app_notification non poussées ---
  async function dispatchPush() {
    const pending = q(
      `SELECT id, professor_id, audience, title_fr, title_ar, body_fr, body_ar, kind
       FROM app_notification WHERE pushed = 0 ORDER BY id LIMIT 50`,
    );
    for (const n of pending) {
      const tokens = q(
        n.audience === 'admin'
          ? `SELECT t.token, 'ar' AS locale FROM push_token t WHERE t.role = 'admin'`
          : `SELECT t.token, COALESCE(a.locale, 'ar') AS locale
             FROM push_token t
             LEFT JOIN web_professor_account a ON a.professor_id = t.professor_id
             WHERE t.role = 'prof' AND t.professor_id = ?`,
        ...(n.audience === 'admin' ? [] : [n.professor_id]),
      );
      run(`UPDATE app_notification SET pushed = 1 WHERE id = ?`, n.id);
      if (tokens.length === 0) continue;
      const messages = tokens.map((t) => ({
        to: t.token,
        sound: 'default',
        title: t.locale === 'fr' ? n.title_fr : n.title_ar || n.title_fr,
        body: t.locale === 'fr' ? n.body_fr : n.body_ar || n.body_fr,
        data: { kind: n.kind, notification_id: n.id },
      }));
      try {
        const r = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(messages),
        });
        const out = await r.json();
        (out.data ?? []).forEach((tk, i) => {
          if (tk.status === 'error' && tk.details?.error === 'DeviceNotRegistered') {
            run(`DELETE FROM push_token WHERE token = ?`, messages[i].to);
          }
        });
      } catch (err) {
        console.error('[push]', err.message);
      }
    }
  }
  if (!process.env.MT_NO_PUSH) {
    const timer = setInterval(() => {
      dispatchPush().catch((e) => console.error('[push]', e));
    }, 10_000);
    timer.unref();
  }

  // --- Admin mobile : opérations métier = bundle de la logique desktop ------
  let opsPromise = null;
  const getOps = () =>
    adminOps
      ? Promise.resolve(adminOps)
      : (opsPromise ??= import('./admin-ops.mjs').catch((e) => {
          console.error('[admin-ops]', e.message);
          return null;
        }));

  function adminFromReq(req) {
    const auth = req.headers.authorization ?? '';
    if (!auth.startsWith('Bearer ')) return null;
    const token = auth.slice(7).trim();
    const s = q1(
      `SELECT s.token, a.id, a.display_name, a.login, a.locale, a.must_change_password
       FROM admin_session s JOIN web_admin_account a ON a.id = s.admin_id
       WHERE s.token = ? AND s.expires_at > datetime('now') AND a.is_active = 1`,
      token,
    );
    if (!s) return null;
    run(`UPDATE admin_session SET last_seen_at = datetime('now') WHERE token = ?`, token);
    return s;
  }

  /** IP réelle du client : derrière le proxy, remoteAddress est toujours
   * l'IP du pont docker — sans XFF, tous les visiteurs partagent le même
   * compteur d'échecs et se bloquent mutuellement. */
  function clientIp(req) {
    const xff = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
    return xff || String(req.socket.remoteAddress ?? '');
  }

  /** Throttle commun (8 échecs / 10 min par identifiant ou IP). */
  function throttled(keys) {
    const f = q1(
      `SELECT COUNT(*) AS n FROM login_attempt
       WHERE key IN (?, ?) AND at > datetime('now', '-10 minutes')`,
      ...keys,
    );
    return !!f && f.n >= 8;
  }

  async function handleAdmin(req, res, p, url) {
    if (p === '/api/admin/login' && req.method === 'POST') {
      const b = await readBody(req);
      const login = String(b.login ?? '').trim().toLowerCase();
      const keys = [`a:${login}`, `i:${clientIp(req)}`];
      if (throttled(keys)) {
        return json(res, 429, { error: 'Trop de tentatives — réessayez dans quelques minutes' });
      }
      const acc = q1(
        `SELECT id, password_hash, display_name, locale, must_change_password
         FROM web_admin_account WHERE login = ? AND is_active = 1`,
        login,
      );
      if (!acc || !verifyPassword(String(b.password ?? ''), acc.password_hash)) {
        for (const k of keys) run(`INSERT INTO login_attempt (key) VALUES (?)`, k);
        return json(res, 401, { error: 'Identifiants incorrects' });
      }
      run(`DELETE FROM login_attempt WHERE key = ?`, keys[0]);
      const token = crypto.randomUUID();
      run(
        `INSERT INTO admin_session (token, admin_id, expires_at)
         VALUES (?, ?, datetime('now', '+60 days'))`,
        token, acc.id,
      );
      return json(res, 200, {
        ok: true, token, display_name: acc.display_name, locale: acc.locale,
        must_change_password: !!acc.must_change_password,
      });
    }

    const admin = adminFromReq(req);
    if (!admin) return json(res, 401, { error: 'Non connecté' });
    const out = (r) => (r.ok ? json(res, 200, r.data ?? { ok: true }) : json(res, 400, { error: r.error }));
    const ops = await getOps();
    const needOps = () => json(res, 501, { error: 'Opérations admin indisponibles sur ce serveur' });

    if (p === '/api/admin/logout' && req.method === 'POST') {
      run(`DELETE FROM admin_session WHERE token = ?`, admin.token);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/admin/me' && req.method === 'GET') {
      return json(res, 200, {
        display_name: admin.display_name, login: admin.login, locale: admin.locale,
        must_change_password: !!admin.must_change_password,
        pending_requests: q1(`SELECT COUNT(*) AS n FROM session_request WHERE status = 'pending'`).n,
      });
    }
    if (p === '/api/admin/change-password' && req.method === 'POST') {
      const b = await readBody(req);
      const acc = q1(`SELECT password_hash FROM web_admin_account WHERE id = ?`, admin.id);
      if (!verifyPassword(String(b.old_password ?? ''), acc.password_hash)) {
        return json(res, 400, { error: 'Mot de passe actuel incorrect' });
      }
      const np = String(b.new_password ?? '');
      if (np.length < 8) return json(res, 400, { error: 'Nouveau mot de passe trop court (8 caractères min)' });
      if (np === String(b.old_password)) return json(res, 400, { error: 'Le nouveau mot de passe doit être différent' });
      run(
        `UPDATE web_admin_account SET password_hash = ?, must_change_password = 0,
         updated_at = datetime('now') WHERE id = ?`,
        hashPassword(np), admin.id,
      );
      return json(res, 200, { ok: true });
    }
    if (p === '/api/admin/locale' && req.method === 'POST') {
      const b = await readBody(req);
      const locale = b.locale === 'fr' ? 'fr' : 'ar';
      run(`UPDATE web_admin_account SET locale = ? WHERE id = ?`, locale, admin.id);
      return json(res, 200, { ok: true, locale });
    }
    if (p === '/api/admin/push-token' && req.method === 'POST') {
      const b = await readBody(req);
      const tok = String(b.token ?? '');
      if (!/^(Expo|Exponent)PushToken\[[^\]]+\]$/.test(tok)) {
        return json(res, 400, { error: 'Jeton push invalide' });
      }
      run(
        `INSERT INTO push_token (token, professor_id, role, platform, app_version, build_stamp)
         VALUES (?, NULL, 'admin', ?, ?, ?)
         ON CONFLICT(token) DO UPDATE SET professor_id = NULL, role = 'admin',
           platform = excluded.platform, app_version = excluded.app_version,
           build_stamp = excluded.build_stamp, last_seen_at = datetime('now')`,
        tok, String(b.platform ?? '').slice(0, 20),
        String(b.app_version ?? '').slice(0, 20), Number(b.build_stamp) || 0,
      );
      return json(res, 200, { ok: true });
    }
    if (p === '/api/admin/device' && req.method === 'POST') {
      const b = await readBody(req);
      const did = String(b.device_id ?? '').slice(0, 64);
      if (did.length < 8) return json(res, 400, { error: 'Appareil invalide' });
      run(
        `INSERT INTO device (device_id, professor_id, role, platform, app_version, build_stamp)
         VALUES (?, NULL, 'admin', ?, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET professor_id = NULL, role = 'admin',
           platform = excluded.platform, app_version = excluded.app_version,
           build_stamp = excluded.build_stamp, last_seen_at = datetime('now')`,
        did, String(b.platform ?? '').slice(0, 20),
        String(b.app_version ?? '').slice(0, 20), Number(b.build_stamp) || 0,
      );
      return json(res, 200, { ok: true });
    }
    if (p === '/api/admin/notifications' && req.method === 'GET') {
      return json(res, 200, q(
        `SELECT id, kind, title_fr, title_ar, body_fr, body_ar, is_read, created_at
         FROM app_notification WHERE audience = 'admin' ORDER BY id DESC LIMIT 50`,
      ));
    }
    if (p === '/api/admin/notifications/read' && req.method === 'POST') {
      run(`UPDATE app_notification SET is_read = 1 WHERE audience = 'admin'`);
      return json(res, 200, { ok: true });
    }

    if (!ops) return needOps();

    if (p === '/api/admin/requests' && req.method === 'GET') {
      return out(ops.listPortalRequests(db, url.searchParams.get('status') ?? 'pending'));
    }
    if (p === '/api/admin/requests/approve' && req.method === 'POST') {
      const b = await readBody(req);
      const slot = b.slot && b.slot.date
        ? {
            date: String(b.slot.date), start_min: Number(b.slot.start_min),
            end_min: Number(b.slot.end_min), room_id: Number(b.slot.room_id),
          }
        : undefined;
      return out(ops.approvePortalRequest(db, null, Number(b.id), String(b.note ?? '').slice(0, 500), slot));
    }
    if (p === '/api/admin/requests/reject' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.rejectPortalRequest(db, Number(b.id), String(b.note ?? '').slice(0, 500)));
    }
    if (p === '/api/admin/free-slots' && req.method === 'GET') {
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      const ranged = /^\d{4}-\d{2}-\d{2}$/.test(from ?? '') && /^\d{4}-\d{2}-\d{2}$/.test(to ?? '');
      const slots = freeSlots(Number(url.searchParams.get('session_id')), ranged ? { from, to, limit: 80 } : {});
      return slots ? json(res, 200, slots) : json(res, 404, { error: 'Séance introuvable' });
    }
    if (p === '/api/admin/announcements' && req.method === 'GET') {
      return out(ops.listPortalAnnouncements(db));
    }
    if (p.startsWith('/api/admin/announcements/') && req.method === 'POST') {
      const b = await readBody(req);
      const input = {
        title_fr: String(b.title_fr ?? ''), title_ar: String(b.title_ar ?? ''),
        body_fr: String(b.body_fr ?? ''), body_ar: String(b.body_ar ?? ''),
        is_urgent: b.is_urgent === true,
      };
      const action = p.slice('/api/admin/announcements/'.length);
      if (action === 'create') return out(ops.createPortalAnnouncement(db, input));
      if (action === 'update') return out(ops.updatePortalAnnouncement(db, Number(b.id), input));
      if (action === 'delete') return out(ops.deletePortalAnnouncement(db, Number(b.id)));
      if (action === 'active') return out(ops.setAnnouncementActive(db, Number(b.id), b.active !== false));
    }
    if (p === '/api/admin/professors' && req.method === 'GET') {
      return out(ops.listProfessorsBrief(db));
    }
    if (p === '/api/admin/professor' && req.method === 'GET') {
      return out(ops.getProfessorPortal(db, Number(url.searchParams.get('id'))));
    }
    if (p === '/api/admin/professors/create' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.createProfessorPortal(db, {
        full_name: String(b.full_name ?? ''),
        internal_ref: b.internal_ref ?? null,
        email: b.email ?? null,
        phone: b.phone ?? null,
        is_active: b.is_active !== false,
      }));
    }
    if (p === '/api/admin/professors/update' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.updateProfessorPortal(db, Number(b.id), {
        full_name: String(b.full_name ?? ''),
        internal_ref: b.internal_ref ?? null,
        email: b.email ?? null,
        phone: b.phone ?? null,
        is_active: b.is_active !== false,
      }));
    }
    if (p === '/api/admin/sync/snapshot' && req.method === 'GET') {
      return json(res, 200, { ok: true, data: ops.exportSnapshot(db) });
    }
    if (p === '/api/admin/devices' && req.method === 'GET') {
      return out(ops.listDevices(db));
    }
    if (p === '/api/admin/notes' && req.method === 'GET') {
      return out(ops.listProfessorNotes(db, Number(url.searchParams.get('professor_id'))));
    }
    if (p === '/api/admin/notes' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.addProfessorNote(db, Number(b.professor_id),
        b.rating == null || b.rating === '' ? null : Number(b.rating), String(b.note ?? '')));
    }
    if (p === '/api/admin/accounts' && req.method === 'GET') {
      return out(ops.listPortalAccounts(db));
    }
    if (p === '/api/admin/accounts/bulk' && req.method === 'POST') {
      return out(ops.createAccountsForAllProfessors(db));
    }
    if (p === '/api/admin/accounts/create' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.createPortalAccount(db, Number(b.professor_id),
        String(b.login ?? ''), String(b.password ?? '')));
    }
    if (p === '/api/admin/accounts/reset' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.resetPortalPasswordToDefault(db, Number(b.id)));
    }
    if (p === '/api/admin/accounts/password' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.resetPortalPassword(db, Number(b.id), String(b.password ?? '')));
    }
    if (p === '/api/admin/accounts/toggle' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.setPortalAccountActive(db, Number(b.id), b.active !== false));
    }
    if (p === '/api/admin/notify' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.notifyProfessor(db, Number(b.professor_id), String(b.message ?? '')));
    }
    // Rejeu des mutations EDT confirmées sur le desktop (portal-sync) :
    // la séance est retrouvée par son créneau d'origine (`match`), les
    // mêmes gardes BR-10 sont appliquées sur la base du serveur.
    // --- Espace responsable de master (app mobile) : lecture + mutations par id ---
    if (p === '/api/admin/masters' && req.method === 'GET') {
      return json(res, 200, ops.listManagedMasters(db));
    }
    if (p === '/api/admin/master-week' && req.method === 'GET') {
      const week = url.searchParams.get('week') ?? '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return json(res, 400, { error: 'Semaine invalide' });
      return json(res, 200, ops.masterWeek(db, Number(url.searchParams.get('master_id')), week));
    }
    if (p === '/api/admin/master-modules' && req.method === 'GET') {
      return json(res, 200, ops.listMasterModules(db, Number(url.searchParams.get('master_id'))));
    }
    if (p === '/api/admin/suggest-slots' && req.method === 'POST') {
      return out(ops.suggestSessionSlots(db, await readBody(req)));
    }
    if (p === '/api/admin/session/move' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.adminSessionMoveById(db, Number(b.id), b.set ?? {}));
    }
    if (p === '/api/admin/session/status' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.adminSessionStatusById(db, Number(b.id), b.set ?? {}));
    }
    if (p === '/api/admin/session/fixed' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.adminSessionSetFixedById(db, Number(b.id), b.fixed === true));
    }
    if (p === '/api/admin/sessions/create' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.adminSessionCreate(db, b));
    }
    if (p === '/api/admin/sessions/move' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.adminSessionMove(db, b.match ?? {}, b.set ?? {}));
    }
    if (p === '/api/admin/sessions/status' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.adminSessionStatus(db, b.match ?? {}, b.set ?? {}));
    }
    if (p === '/api/admin/sessions/delete' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.adminSessionDelete(db, b.match ?? {}));
    }
    if (p === '/api/admin/sessions/fixed' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.adminSessionSetFixed(db, b.match ?? {}, b.fixed === true));
    }
    // Périodes « salles Licence libérées » — rejouées depuis le PC par clé
    // (start_date + end_date) ; les ids locaux/serveur peuvent diverger.
    if (p === '/api/admin/occupancy-pause' && req.method === 'POST') {
      const b = await readBody(req);
      const sd = String(b.start_date ?? '');
      const ed = String(b.end_date ?? '');
      const valid =
        /^\d{4}-\d{2}-\d{2}$/.test(sd) &&
        /^\d{4}-\d{2}-\d{2}$/.test(ed) &&
        sd <= ed;
      if (!valid) return json(res, 400, { error: 'Période invalide' });
      if (b.action === 'add') {
        run(
          `INSERT INTO external_occupancy_pause (start_date, end_date, note)
           SELECT ?, ?, ?
            WHERE NOT EXISTS (
              SELECT 1 FROM external_occupancy_pause
               WHERE start_date = ? AND end_date = ?)`,
          sd, ed, String(b.note ?? '').slice(0, 200), sd, ed,
        );
      } else if (b.action === 'remove') {
        run(
          `DELETE FROM external_occupancy_pause
            WHERE start_date = ? AND end_date = ?`,
          sd, ed,
        );
      } else {
        return json(res, 400, { error: 'Action invalide' });
      }
      return json(res, 200, { ok: true });
    }
    if (p === '/api/admin/site-settings' && req.method === 'GET') {
      return out(ops.getSiteSettings(db));
    }
    if (p === '/api/admin/site-settings' && req.method === 'POST') {
      const b = await readBody(req);
      return out(ops.updateSiteSettings(db, b));
    }
    return json(res, 404, { error: 'Introuvable' });
  }

  return async function handler(req, res) {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    // CORS : l'app mobile (et son mode web de test) utilise des jetons
    // Bearer, jamais de cookie → l'origine générique est sans risque.
    if (p.startsWith('/api/')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
      }
    }
    try {
      if (p.startsWith('/api/admin/')) return await handleAdmin(req, res, p, url);
      // --- API publique ----------------------------------------------------
      if (p === '/api/masters' && req.method === 'GET') {
        return json(res, 200, q(
          `SELECT m.id, m.code, m.name, m.responsible_name,
                  sem.ordinal AS semester_ordinal,
                  CASE WHEN sem.ordinal <= 2 THEN 'M1' ELSE 'M2' END AS level,
                  ay.label AS year_label
           FROM master m
           LEFT JOIN semester sem ON sem.id = m.semester_id
           LEFT JOIN academic_year ay ON ay.id = m.academic_year_id
           WHERE m.status = 'ACTIF'
           ORDER BY m.name`,
        ));
      }

      if (p === '/api/site-settings' && req.method === 'GET') {
        const rows = q('SELECT key, value FROM site_setting');
        return json(res, 200, Object.fromEntries(rows.map((r) => [r.key, r.value])));
      }

      if (p === '/api/edt' && req.method === 'GET') {
        const masterId = Number(url.searchParams.get('master_id'));
        const week = url.searchParams.get('week') ?? '';
        if (!Number.isInteger(masterId) || !/^\d{4}-\d{2}-\d{2}$/.test(week)) {
          return json(res, 400, { error: 'Paramètres invalides' });
        }
        const [wStart, wEnd] = weekBounds(week);
        const master = q1(
          `SELECT m.id, m.name, m.responsible_name, sem.ordinal AS semester_ordinal,
                  ay.label AS year_label
           FROM master m
           LEFT JOIN semester sem ON sem.id = m.semester_id
           LEFT JOIN academic_year ay ON ay.id = m.academic_year_id
           WHERE m.id = ?`,
          masterId,
        );
        if (!master) return json(res, 404, { error: 'Master introuvable' });
        const first = q1(
          `SELECT MIN(s.date) AS d FROM session s
           JOIN master_module mm ON mm.id = s.master_module_id
           WHERE mm.master_id = ? AND s.status != 'ANNULEE'`,
          masterId,
        );
        return json(res, 200, {
          weekStart: wStart,
          firstSessionDate: first?.d ?? null,
          master,
          sessions: q(
            `SELECT s.id, s.date, s.start_min, s.end_min, s.status,
                    mo.name AS module_name, p.full_name AS professor_name,
                    r.name AS room_name
             FROM session s
             JOIN master_module mm ON mm.id = s.master_module_id
             JOIN module mo ON mo.id = mm.module_id
             JOIN professor p ON p.id = s.professor_id
             JOIN room r ON r.id = s.room_id
             WHERE mm.master_id = ? AND s.date BETWEEN ? AND ?
             ORDER BY s.date, s.start_min`,
            masterId, wStart, wEnd,
          ),
        });
      }

      if (p === '/api/announcements' && req.method === 'GET') {
        return json(res, 200, q(
          `SELECT title_fr, title_ar, body_fr, body_ar, is_urgent, published_at
           FROM announcement WHERE is_active = 1
           ORDER BY is_urgent DESC, published_at DESC LIMIT 30`,
        ));
      }

      if (p === '/api/complaints' && req.method === 'POST') {
        const b = await readBody(req);
        const message = String(b.message ?? '').trim();
        if (message.length < 5 || message.length > 2000) {
          return json(res, 400, { error: 'Message invalide (5–2000 car.)' });
        }
        run(
          `INSERT INTO complaint (author_name, author_role, message)
           VALUES (?, ?, ?)`,
          String(b.name ?? '').slice(0, 100),
          ['etudiant', 'professeur', 'autre'].includes(b.role)
            ? b.role
            : 'etudiant',
          message,
        );
        return json(res, 201, { ok: true });
      }

      if (p === '/api/heartbeat' && req.method === 'POST') {
        const b = await readBody(req);
        const v = String(b.visitor ?? '').slice(0, 64);
        if (v) {
          run(
            `INSERT INTO web_visitor (token, last_seen_at)
             VALUES (?, datetime('now'))
             ON CONFLICT(token) DO UPDATE SET last_seen_at = datetime('now')`,
            v,
          );
        }
        const online = q1(
          `SELECT COUNT(*) AS n FROM web_visitor
           WHERE last_seen_at > datetime('now', '-2 minutes')`,
        ).n;
        return json(res, 200, { online });
      }

      // --- API professeur --------------------------------------------------
      if (p === '/api/prof/login' && req.method === 'POST') {
        const b = await readBody(req);
        const login = String(b.login ?? '').trim().toLowerCase();
        // Anti brute-force : 8 échecs / 10 min par identifiant ou par IP.
        const ip = clientIp(req);
        const keys = [`l:${login}`, `i:${ip}`];
        const fails = q1(
          `SELECT COUNT(*) AS n FROM login_attempt
           WHERE key IN (?, ?) AND at > datetime('now', '-10 minutes')`,
          ...keys,
        );
        if (fails && fails.n >= 8) {
          return json(res, 429, { error: 'Trop de tentatives — réessayez dans quelques minutes' });
        }
        const acc = q1(
          `SELECT a.id, a.professor_id, a.password_hash,
                  a.must_change_password, a.locale, pr.full_name
           FROM web_professor_account a
           JOIN professor pr ON pr.id = a.professor_id
           WHERE a.login = ? AND a.is_active = 1`,
          login,
        );
        if (!acc || !verifyPassword(String(b.password ?? ''), acc.password_hash)) {
          for (const k of keys) run(`INSERT INTO login_attempt (key) VALUES (?)`, k);
          return json(res, 401, { error: 'Identifiants incorrects' });
        }
        run(`DELETE FROM login_attempt WHERE key = ?`, keys[0]);
        const token = crypto.randomUUID();
        const mobile = b.client === 'mobile';
        run(
          `INSERT INTO web_session (token, professor_id, expires_at)
           VALUES (?, ?, datetime('now', ?))`,
          token,
          acc.professor_id,
          mobile ? '+60 days' : '+12 hours',
        );
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Set-Cookie': `mt_token=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`,
        });
        return res.end(JSON.stringify({
          ok: true,
          token: mobile ? token : undefined,
          must_change_password: !!acc.must_change_password,
          locale: acc.locale,
          full_name: acc.full_name,
        }));
      }

      if (p === '/api/prof/logout' && req.method === 'POST') {
        const bearer = (req.headers.authorization ?? '').replace(/^Bearer /, '').trim();
        const token = bearer || parseCookies(req).mt_token;
        if (token) run(`DELETE FROM web_session WHERE token = ?`, token);
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Set-Cookie': 'mt_token=; Path=/; HttpOnly; Max-Age=0',
        });
        return res.end('{"ok":true}');
      }

      if (p.startsWith('/api/prof/')) {
        const prof = profFromReq(req);
        if (!prof) return json(res, 401, { error: 'Non connecté' });

        if (p === '/api/prof/me' && req.method === 'GET') {
          const masters = q(
            `SELECT DISTINCT m.id, m.name FROM master m
             JOIN master_module mm ON mm.master_id = m.id
             LEFT JOIN session s ON s.master_module_id = mm.id
             WHERE mm.professor_id = ? OR s.professor_id = ?
             ORDER BY m.name`,
            prof.id, prof.id,
          );
          const acc = q1(
            `SELECT must_change_password, locale FROM web_professor_account
             WHERE professor_id = ?`,
            prof.id,
          );
          return json(res, 200, {
            id: prof.id,
            full_name: prof.full_name,
            masters,
            must_change_password: !!acc?.must_change_password,
            locale: acc?.locale ?? 'ar',
          });
        }

        if (p === '/api/prof/change-password' && req.method === 'POST') {
          const b = await readBody(req);
          const acc = q1(
            `SELECT id, password_hash FROM web_professor_account WHERE professor_id = ?`,
            prof.id,
          );
          if (!acc || !verifyPassword(String(b.old_password ?? ''), acc.password_hash)) {
            return json(res, 400, { error: 'Mot de passe actuel incorrect' });
          }
          const np = String(b.new_password ?? '');
          if (np.length < 8) {
            return json(res, 400, { error: 'Nouveau mot de passe trop court (8 caractères min)' });
          }
          if (np === String(b.old_password)) {
            return json(res, 400, { error: 'Le nouveau mot de passe doit être différent' });
          }
          run(
            `UPDATE web_professor_account
             SET password_hash = ?, must_change_password = 0, updated_at = datetime('now')
             WHERE id = ?`,
            hashPassword(np), acc.id,
          );
          return json(res, 200, { ok: true });
        }

        if (p === '/api/prof/locale' && req.method === 'POST') {
          const b = await readBody(req);
          const locale = b.locale === 'fr' ? 'fr' : 'ar';
          run(`UPDATE web_professor_account SET locale = ? WHERE professor_id = ?`, locale, prof.id);
          return json(res, 200, { ok: true, locale });
        }

        if (p === '/api/prof/push-token' && req.method === 'POST') {
          const b = await readBody(req);
          const tok = String(b.token ?? '');
          if (!/^(Expo|Exponent)PushToken\[[^\]]+\]$/.test(tok)) {
            return json(res, 400, { error: 'Jeton push invalide' });
          }
          run(
            `INSERT INTO push_token (token, professor_id, role, platform, app_version, build_stamp)
             VALUES (?, ?, 'prof', ?, ?, ?)
             ON CONFLICT(token) DO UPDATE SET professor_id = excluded.professor_id,
               platform = excluded.platform, app_version = excluded.app_version,
               build_stamp = excluded.build_stamp, last_seen_at = datetime('now')`,
            tok, prof.id, String(b.platform ?? '').slice(0, 20),
            String(b.app_version ?? '').slice(0, 20), Number(b.build_stamp) || 0,
          );
          return json(res, 200, { ok: true });
        }

        if (p === '/api/prof/device' && req.method === 'POST') {
          const b = await readBody(req);
          const did = String(b.device_id ?? '').slice(0, 64);
          if (did.length < 8) return json(res, 400, { error: 'Appareil invalide' });
          run(
            `INSERT INTO device (device_id, professor_id, role, platform, app_version, build_stamp)
             VALUES (?, ?, 'prof', ?, ?, ?)
             ON CONFLICT(device_id) DO UPDATE SET professor_id = excluded.professor_id,
               role = 'prof', platform = excluded.platform,
               app_version = excluded.app_version,
               build_stamp = excluded.build_stamp, last_seen_at = datetime('now')`,
            did, prof.id, String(b.platform ?? '').slice(0, 20),
            String(b.app_version ?? '').slice(0, 20), Number(b.build_stamp) || 0,
          );
          return json(res, 200, { ok: true });
        }

        if (p === '/api/prof/notifications' && req.method === 'GET') {
          return json(res, 200, q(
            `SELECT id, kind, title_fr, title_ar, body_fr, body_ar,
                    is_read, created_at
             FROM app_notification
             WHERE professor_id = ? AND audience = 'prof'
             ORDER BY id DESC LIMIT 50`,
            prof.id,
          ));
        }

        if (p === '/api/prof/notifications/read' && req.method === 'POST') {
          run(
            `UPDATE app_notification SET is_read = 1
             WHERE professor_id = ? AND audience = 'prof'`,
            prof.id,
          );
          return json(res, 200, { ok: true });
        }

        if (p === '/api/prof/notes' && req.method === 'GET') {
          return json(res, 200, q(
            `SELECT id, rating, note, created_at FROM professor_note
             WHERE professor_id = ? ORDER BY id DESC LIMIT 50`,
            prof.id,
          ));
        }

        if (p === '/api/prof/sessions' && req.method === 'GET') {
          const week = url.searchParams.get('week') ?? '';
          const from = url.searchParams.get('from') ?? '';
          const to = url.searchParams.get('to') ?? '';
          const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
          let wStart, wEnd;
          if (isDate(from) && isDate(to)) {
            if (to < from || addDays(from, 62) < to) {
              return json(res, 400, { error: 'Plage invalide' });
            }
            [wStart, wEnd] = [from, to];
          } else if (isDate(week)) {
            [wStart, wEnd] = weekBounds(week);
          } else {
            return json(res, 400, { error: 'Semaine invalide' });
          }
          return json(res, 200, {
            weekStart: wStart,
            sessions: q(
              `SELECT s.id, s.date, s.start_min, s.end_min, s.status,
                      mo.name AS module_name, r.name AS room_name,
                      m.name AS master_name,
                      (SELECT COUNT(*) FROM session_request sr
                        WHERE sr.session_id = s.id AND sr.status = 'pending')
                        AS pending_requests
               FROM session s
               JOIN master_module mm ON mm.id = s.master_module_id
               JOIN module mo ON mo.id = mm.module_id
               JOIN master m ON m.id = mm.master_id
               JOIN room r ON r.id = s.room_id
               WHERE (s.professor_id = ? OR mm.professor_id = ?)
                 AND s.date BETWEEN ? AND ?
               ORDER BY s.date, s.start_min`,
              prof.id, prof.id, wStart, wEnd,
            ),
          });
        }

        if (p === '/api/prof/free-slots' && req.method === 'GET') {
          const sid = Number(url.searchParams.get('session_id'));
          const from = url.searchParams.get('from');
          const to = url.searchParams.get('to');
          const owns = q1(
            `SELECT 1 AS x FROM session s
             JOIN master_module mm ON mm.id = s.master_module_id
             WHERE s.id = ? AND (s.professor_id = ? OR mm.professor_id = ?)`,
            sid, prof.id, prof.id,
          );
          if (!owns) return json(res, 404, { error: 'Séance introuvable' });
          const ranged = /^\d{4}-\d{2}-\d{2}$/.test(from ?? '') && /^\d{4}-\d{2}-\d{2}$/.test(to ?? '');
          const slots = freeSlots(sid, ranged ? { from, to, limit: 80 } : {});
          if (!slots) return json(res, 404, { error: 'Séance introuvable' });
          return json(res, 200, slots);
        }

        if (p === '/api/prof/requests' && req.method === 'GET') {
          return json(res, 200, q(
            `SELECT sr.*, s.date AS session_date, s.start_min, s.end_min,
                    mo.name AS module_name, m.name AS master_name,
                    pr.name AS proposed_room_name
             FROM session_request sr
             JOIN session s ON s.id = sr.session_id
             JOIN master_module mm ON mm.id = s.master_module_id
             JOIN module mo ON mo.id = mm.module_id
             JOIN master m ON m.id = mm.master_id
             LEFT JOIN room pr ON pr.id = sr.proposed_room_id
             WHERE sr.professor_id = ?
             ORDER BY sr.created_at DESC LIMIT 50`,
            prof.id,
          ));
        }

        if (p === '/api/prof/requests' && req.method === 'POST') {
          const b = await readBody(req);
          const sid = Number(b.session_id);
          const kind = b.kind === 'move' ? 'move' : 'cancel';
          const sess = q1(
            `SELECT s.id, s.status, s.date
             FROM session s JOIN master_module mm ON mm.id = s.master_module_id
             WHERE s.id = ? AND (s.professor_id = ? OR mm.professor_id = ?)`,
            sid, prof.id, prof.id,
          );
          const today = localToday();
          if (!sess || !['PREVUE', 'REPORTEE'].includes(sess.status) || sess.date < today) {
            return json(res, 400, { error: 'Séance invalide' });
          }
          const dup = q1(
            `SELECT 1 AS x FROM session_request
             WHERE session_id = ? AND status = 'pending' LIMIT 1`,
            sid,
          );
          if (dup) {
            return json(res, 400, { error: 'Demande déjà en attente' });
          }
          let pd = null, ps = null, pe = null, pr = null;
          if (kind === 'move' && b.proposed && b.proposed.date) {
            const prop = b.proposed;
            pd = String(prop.date ?? '');
            ps = Number(prop.start_min);
            pe = Number(prop.end_min);
            pr = Number(prop.room_id);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(pd) || !(ps < pe) || !Number.isInteger(pr) || pd < today) {
              return json(res, 400, { error: 'Créneau proposé invalide' });
            }
          }
          run(
            `INSERT INTO session_request
               (session_id, professor_id, kind, reason,
                proposed_date, proposed_start_min, proposed_end_min,
                proposed_room_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            sid, prof.id, kind, String(b.reason ?? '').slice(0, 500),
            pd, ps, pe, pr,
          );
          const reqId = q1(`SELECT last_insert_rowid() AS id`).id;
          const label = kind === 'cancel' ? ['Annulation', 'طلب إلغاء'] : ['Report', 'طلب تأجيل'];
          run(
            `INSERT INTO app_notification
               (professor_id, audience, kind, title_fr, title_ar, body_fr, body_ar, session_request_id)
             VALUES (NULL, 'admin', 'request', ?, ?, ?, ?, ?)`,
            `${label[0]} demandé(e)`, label[1],
            `${prof.full_name} — séance du ${sess.date}`,
            `${prof.full_name} — حصة ${sess.date}`,
            reqId,
          );
          return json(res, 201, { ok: true });
        }
      }

      // --- Fichiers statiques ----------------------------------------------
      if (req.method === 'GET') {
        // App mobile (build web Expo) : /app → mobile/dist, bundles sous /_expo.
        if (appDir && fs.existsSync(path.join(appDir, 'index.html'))) {
          const send = (f) => {
            const ext = path.extname(f).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
            return fs.createReadStream(f).pipe(res);
          };
          if (p === '/app' || p === '/app/') return send(path.join(appDir, 'index.html'));
          if (p.startsWith('/app/') || p.startsWith('/_expo/')) {
            const rel2 = p.startsWith('/app/') ? p.slice(4) : p;
            const file2 = path.join(appDir, path.normalize(rel2).replace(/^([/\\])+/, ''));
            if (!file2.startsWith(path.normalize(appDir))) {
              return json(res, 403, { error: 'Interdit' });
            }
            if (fs.existsSync(file2) && fs.statSync(file2).isFile()) return send(file2);
            // Route cliente Expo Router (rechargement sur un chemin profond)
            if (p.startsWith('/app/')) return send(path.join(appDir, 'index.html'));
          }
        }
        let rel = p === '/' ? '/index.html' : p;
        const file = path.join(publicDir, path.normalize(rel).replace(/^([/\\])+/, ''));
        if (!file.startsWith(path.normalize(publicDir))) {
          return json(res, 403, { error: 'Interdit' });
        }
        if (fs.existsSync(file) && fs.statSync(file).isFile()) {
          const ext = path.extname(file).toLowerCase();
          res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
          return fs.createReadStream(file).pipe(res);
        }
      }

      return json(res, 404, { error: 'Introuvable' });
    } catch (err) {
      console.error('[web]', err);
      return json(res, 500, { error: 'Erreur serveur' });
    }
  };
}
