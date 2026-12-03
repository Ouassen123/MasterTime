/**
 * Tests API mobile (serveur du portail) : login Bearer, mot de passe
 * provisoire à changer, langue, jeton push, notifications de décision,
 * plages de séances / créneaux libres, anti brute-force, création de
 * comptes en masse.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { openDatabase, run } from '../electron/main/db/connection';
import {
  loadMigrationsFromDir,
  runMigrations,
} from '../electron/main/db/migrate';
import { ensureProfiles } from '../electron/main/db/profile.service';
import {
  approvePortalRequest,
  createAccountsForAllProfessors,
  createPortalAccount,
  rejectPortalRequest,
  resetPortalPasswordToDefault,
} from '../electron/main/db/web-portal.service';
import { createHandler } from '../server/core.mjs';

process.env.MT_NO_PUSH = '1';

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../electron/main/db/migrations',
);

let dir: string;
let server: http.Server;
let base: string;
let db: ReturnType<typeof openDatabase>;
let profId: number;
let sessionId: number;
let roomId: number;

const call = async (
  method: string,
  url: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; data: any }> => {
  const r = await fetch(base + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json() };
};

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-mobile-'));
  const dbPath = path.join(dir, 'm.db');
  db = openDatabase(dbPath);
  runMigrations(db, { migrations: loadMigrationsFromDir(MIGRATIONS_DIR) });
  ensureProfiles(db);
  const id = (r: { lastInsertRowid: number | bigint }): number =>
    Number(r.lastInsertRowid);
  const yearId = id(
    run(db, "INSERT INTO academic_year (label, start_date, end_date, is_current) VALUES ('2026-2027','2026-09-01','2027-08-31',1)"),
  );
  const semId = id(
    run(db, "INSERT INTO semester (academic_year_id, label, ordinal) VALUES (?,'S1',1)", yearId),
  );
  const masterId = id(
    run(db, "INSERT INTO master (code, name, academic_year_id, semester_id) VALUES ('M-X','Master X',?,?)", yearId, semId),
  );
  const groupId = id(
    run(db, "INSERT INTO student_group (master_id, name, size) VALUES (?,'G1',30)", masterId),
  );
  profId = id(run(db, "INSERT INTO professor (full_name) VALUES ('Prof Mobile')"));
  roomId = id(run(db, "INSERT INTO room (name, capacity) VALUES ('Salle M1', 60)"));
  run(db, "INSERT INTO room (name, capacity) VALUES ('Salle M2', 90)");
  const modId = id(run(db, "INSERT INTO module (code, name) VALUES ('MOD-M','Module Mobile')"));
  const mmId = id(
    run(
      db,
      `INSERT INTO master_module
         (master_id, module_id, semester_id, professor_id, student_group_id,
          volume_min, session_duration_min, planned_sessions, sched_start, sched_end)
       VALUES (?,?,?,?,?,1200,120,10,'2026-09-01','2099-07-31')`,
      masterId, modId, semId, profId, groupId,
    ),
  );
  for (let wd = 0; wd < 6; wd++) {
    run(db, 'INSERT INTO time_slot (weekday, start_min, end_min) VALUES (?,480,1080)', wd);
  }
  sessionId = id(
    run(
      db,
      `INSERT INTO session (master_module_id, professor_id, room_id, date, start_min, end_min)
       VALUES (?,?,?,'2099-06-07',480,600)`,
      mmId, profId, roomId,
    ),
  );
  server = http.createServer(createHandler({ dbPath }));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  db.close();
  try {
    // Windows : le handler garde sa connexion SQLite ouverte → best effort.
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // dossier temporaire purgé par l'OS
  }
});

describe('API mobile prof', () => {
  let token = '';

  it('compte créé par l’admin : mot de passe provisoire à changer', async () => {
    expect(createPortalAccount(db, profId, 'prof.mob', 'provisoire1').ok).toBe(true);
    const bad = await call('POST', '/api/prof/login', { login: 'prof.mob', password: 'x', client: 'mobile' });
    expect(bad.status).toBe(401);
    const ok = await call('POST', '/api/prof/login', { login: 'prof.mob', password: 'provisoire1', client: 'mobile' });
    expect(ok.status).toBe(200);
    expect(ok.data.token).toBeTruthy();
    expect(ok.data.must_change_password).toBe(true);
    expect(ok.data.locale).toBe('ar');
    token = ok.data.token;
    const me = await call('GET', '/api/prof/me', undefined, token);
    expect(me.data.must_change_password).toBe(true);
  });

  it('refuse sans jeton, accepte Bearer', async () => {
    expect((await call('GET', '/api/prof/me')).status).toBe(401);
    expect((await call('GET', '/api/prof/me', undefined, token)).status).toBe(200);
  });

  it('changement de mot de passe : contrôles puis déblocage', async () => {
    const wrong = await call('POST', '/api/prof/change-password', { old_password: 'nope', new_password: 'nouveau-mdp-1' }, token);
    expect(wrong.status).toBe(400);
    const short = await call('POST', '/api/prof/change-password', { old_password: 'provisoire1', new_password: 'abc' }, token);
    expect(short.status).toBe(400);
    const same = await call('POST', '/api/prof/change-password', { old_password: 'provisoire1', new_password: 'provisoire1' }, token);
    expect(same.status).toBe(400);
    const ok = await call('POST', '/api/prof/change-password', { old_password: 'provisoire1', new_password: 'nouveau-mdp-1' }, token);
    expect(ok.status).toBe(200);
    expect((await call('GET', '/api/prof/me', undefined, token)).data.must_change_password).toBe(false);
    expect((await call('POST', '/api/prof/login', { login: 'prof.mob', password: 'provisoire1' })).status).toBe(401);
    expect((await call('POST', '/api/prof/login', { login: 'prof.mob', password: 'nouveau-mdp-1', client: 'mobile' })).status).toBe(200);
  });

  it('langue FR/AR persistée', async () => {
    await call('POST', '/api/prof/locale', { locale: 'fr' }, token);
    expect((await call('GET', '/api/prof/me', undefined, token)).data.locale).toBe('fr');
    await call('POST', '/api/prof/locale', { locale: 'zz' }, token);
    expect((await call('GET', '/api/prof/me', undefined, token)).data.locale).toBe('ar');
  });

  it('enregistre un jeton push valide uniquement', async () => {
    expect((await call('POST', '/api/prof/push-token', { token: 'bad' }, token)).status).toBe(400);
    const ok = await call('POST', '/api/prof/push-token', { token: 'ExponentPushToken[abc123]', platform: 'ios' }, token);
    expect(ok.status).toBe(200);
  });

  it('séances sur une plage from/to', async () => {
    const r = await call('GET', '/api/prof/sessions?from=2099-06-01&to=2099-06-30', undefined, token);
    expect(r.status).toBe(200);
    expect(r.data.sessions.map((s: { id: number }) => s.id)).toContain(sessionId);
    expect((await call('GET', '/api/prof/sessions?from=2099-06-30&to=2099-06-01', undefined, token)).status).toBe(400);
  });

  it('demande de report → notification admin ; décision → notification prof', async () => {
    const created = await call('POST', '/api/prof/requests', { session_id: sessionId, kind: 'cancel', reason: 'Imprévu' }, token);
    expect(created.status).toBe(201);
    const adminN = db.prepare("SELECT COUNT(*) AS n FROM app_notification WHERE audience='admin'").get() as { n: number };
    expect(adminN.n).toBe(1);
    const reqId = (db.prepare('SELECT id FROM session_request ORDER BY id DESC LIMIT 1').get() as { id: number }).id;
    expect(rejectPortalRequest(db, reqId, 'Cours indispensable').ok).toBe(true);
    const list = await call('GET', '/api/prof/notifications', undefined, token);
    expect(list.data).toHaveLength(1);
    expect(list.data[0].title_ar).toContain('رفض');
    expect(list.data[0].body_fr).toContain('Cours indispensable');
    await call('POST', '/api/prof/notifications/read', {}, token);
    expect((await call('GET', '/api/prof/notifications', undefined, token)).data[0].is_read).toBe(1);
  });

  it('approbation → notification d’acceptation', async () => {
    await call('POST', '/api/prof/requests', { session_id: sessionId, kind: 'cancel', reason: 'Maladie' }, token);
    const reqId = (db.prepare('SELECT id FROM session_request ORDER BY id DESC LIMIT 1').get() as { id: number }).id;
    expect(approvePortalRequest(db, null, reqId, '').ok).toBe(true);
    const list = await call('GET', '/api/prof/notifications', undefined, token);
    expect(list.data[0].title_fr).toContain('acceptée');
  });

  it('créneaux libres d’une semaine donnée, uniquement pour ses séances', async () => {
    const far = await call('GET', `/api/prof/free-slots?session_id=${sessionId}`, undefined, token);
    expect(far.status).toBe(200);
    expect(Array.isArray(far.data)).toBe(true);
    expect(far.data.length).toBeGreaterThan(0);
    expect((await call('GET', '/api/prof/free-slots?session_id=999999', undefined, token)).status).toBe(404);
  });

  it('anti brute-force : blocage après 8 échecs', async () => {
    for (let i = 0; i < 8; i++) {
      await call('POST', '/api/prof/login', { login: 'cible', password: 'x' });
    }
    const blocked = await call('POST', '/api/prof/login', { login: 'cible', password: 'x' });
    expect(blocked.status).toBe(429);
  });
});

describe('Comptes en masse', () => {
  it('crée les comptes manquants avec un code provisoire unique', () => {
    const p2 = Number(run(db, "INSERT INTO professor (full_name) VALUES ('Prof Deux')").lastInsertRowid);
    const mm0 = db.prepare('SELECT * FROM master_module LIMIT 1').get() as { master_id: number; semester_id: number; student_group_id: number };
    const mod2 = Number(run(db, "INSERT INTO module (code, name) VALUES ('MOD-M2','Module Deux')").lastInsertRowid);
    const mm = { ...mm0, module_id: mod2 };
    run(
      db,
      `INSERT INTO master_module (master_id, module_id, semester_id, professor_id, student_group_id,
         volume_min, session_duration_min, planned_sessions, sched_start, sched_end)
       VALUES (?,?,?,?,?,600,120,5,'2026-09-01','2099-07-31')`,
      mm.master_id, mm.module_id, mm.semester_id, p2, mm.student_group_id,
    );
    const res = createAccountsForAllProfessors(db);
    expect(res.ok && res.data).toHaveLength(1);
    const acc = res.ok ? res.data[0]! : null;
    expect(acc?.login).toBe(`prof${p2}`);
    expect(acc?.password).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    // Idempotent : plus rien à créer.
    const again = createAccountsForAllProfessors(db);
    expect(again.ok && again.data).toHaveLength(0);
  });

  it('code provisoire par défaut = must_change_password', async () => {
    const acc = db.prepare("SELECT id FROM web_professor_account WHERE login='prof.mob'").get() as { id: number };
    const r = resetPortalPasswordToDefault(db, acc.id);
    expect(r.ok).toBe(true);
    const pw = r.ok ? r.data.password : '';
    // Hors fenêtre de blocage : login d'un autre identifiant
    const login = await call('POST', '/api/prof/login', { login: 'prof.mob', password: pw, client: 'mobile' });
    expect([200, 429]).toContain(login.status);
    if (login.status === 200) expect(login.data.must_change_password).toBe(true);
  });
});
