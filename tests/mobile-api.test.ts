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
import { createHandler, hashPassword } from '../server/core.mjs';
import * as adminOps from '../electron/main/db/admin-ops';
import { createAdminAccount } from '../electron/main/db/admin-mobile.service';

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
  server = http.createServer(createHandler({ dbPath, adminOps }));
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

describe('API mobile admin', () => {
  let tok = '';
  let reqId = 0;
  const profLogin = async (): Promise<string> => {
    // État connu quel que soit l'ordre : mot de passe fixé + compteur d'échecs purgé.
    db.prepare("UPDATE web_professor_account SET password_hash = ?, must_change_password = 0 WHERE login = 'prof.mob'").run(hashPassword('nouveau-mdp-1'));
    db.exec('DELETE FROM login_attempt');
    return (await call('POST', '/api/prof/login', { login: 'prof.mob', password: 'nouveau-mdp-1', client: 'mobile' })).data.token;
  };

  it('compte admin : login, provisoire à changer, jetons non interchangeables', async () => {
    expect(createAdminAccount(db, 'admin.mob', 'Admin Mobile', 'admin-provisoire').ok).toBe(true);
    expect((await call('POST', '/api/admin/login', { login: 'admin.mob', password: 'faux' })).status).toBe(401);
    const ok = await call('POST', '/api/admin/login', { login: 'admin.mob', password: 'admin-provisoire' });
    expect(ok.status).toBe(200);
    expect(ok.data.must_change_password).toBe(true);
    tok = ok.data.token;
    expect((await call('GET', '/api/admin/me')).status).toBe(401);
    // Le mot de passe du prof a été changé plus haut, mais selon l'ordre
    // d'exécution on retombe sur le provisoire : on crée un jeton prof frais.
    const profTok = await profLogin();
    if (profTok) expect((await call('GET', '/api/admin/me', undefined, profTok)).status).toBe(401);
    expect((await call('GET', '/api/prof/me', undefined, tok)).status).toBe(401);
    expect((await call('POST', '/api/admin/change-password', { old_password: 'admin-provisoire', new_password: 'admin-nouveau-1' }, tok)).status).toBe(200);
    expect((await call('GET', '/api/admin/me', undefined, tok)).data.must_change_password).toBe(false);
  });

  it('CORS : préflight OPTIONS accepté', async () => {
    const r = await fetch(base + '/api/admin/me', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:8081', 'Access-Control-Request-Method': 'GET' },
    });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-headers')).toContain('Authorization');
  });

  it('demande de report sans créneau : visible côté admin + notif', async () => {
    const prof = await profLogin();
    const s2 = Number(
      run(
        db,
        `INSERT INTO session (master_module_id, professor_id, room_id, date, start_min, end_min)
         SELECT master_module_id, professor_id, room_id, '2099-06-14', 480, 600 FROM session LIMIT 1`,
      ).lastInsertRowid,
    );
    expect((await call('POST', '/api/prof/requests', { session_id: s2, kind: 'move', reason: 'Colloque' }, prof)).status).toBe(201);
    const list = await call('GET', '/api/admin/requests?status=pending', undefined, tok);
    expect(list.status).toBe(200);
    const mine = list.data.find((r: { session_id: number }) => r.session_id === s2);
    expect(mine).toBeTruthy();
    expect(mine.proposed_date).toBeNull();
    reqId = mine.id;
    expect((await call('GET', '/api/admin/me', undefined, tok)).data.pending_requests).toBeGreaterThan(0);
    expect((await call('GET', '/api/admin/notifications', undefined, tok)).data.length).toBeGreaterThan(0);
  });

  it('approuver sans créneau refusé ; avec créneau admin : séance déplacée + avis', async () => {
    const bad = await call('POST', '/api/admin/requests/approve', { id: reqId }, tok);
    expect(bad.status).toBe(400);
    expect(bad.data.error).toContain('Créneau requis');
    const sid = (db.prepare('SELECT session_id FROM session_request WHERE id = ?').get(reqId) as { session_id: number }).session_id;
    const slots = await call('GET', `/api/admin/free-slots?session_id=${sid}`, undefined, tok);
    expect(slots.status).toBe(200);
    expect(slots.data.length).toBeGreaterThan(0);
    const sl = slots.data[0];
    const okr = await call('POST', '/api/admin/requests/approve', {
      id: reqId,
      note: 'OK',
      slot: { date: sl.date, start_min: sl.start_min, end_min: sl.end_min, room_id: sl.rooms[0].id },
    }, tok);
    expect(okr.status).toBe(200);
    const moved = db.prepare('SELECT date FROM session WHERE id = ?').get(sid) as { date: string };
    expect(moved.date).toBe(sl.date);
    const ann = await call('GET', '/api/admin/announcements', undefined, tok);
    expect(ann.data.some((a: { title_fr: string }) => a.title_fr.startsWith('Report'))).toBe(true);
  });

  it('refus par l’admin ; double traitement refusé', async () => {
    const prof = await profLogin();
    const sid = (db.prepare("SELECT id FROM session WHERE status = 'PREVUE' ORDER BY id DESC LIMIT 1").get() as { id: number }).id;
    expect((await call('POST', '/api/prof/requests', { session_id: sid, kind: 'cancel', reason: 'x' }, prof)).status).toBe(201);
    const id = (await call('GET', '/api/admin/requests', undefined, tok)).data[0].id;
    expect((await call('POST', '/api/admin/requests/reject', { id, note: 'Non' }, tok)).status).toBe(200);
    expect((await call('POST', '/api/admin/requests/reject', { id, note: 'Non' }, tok)).status).toBe(400);
  });

  it('CRUD avis', async () => {
    const mk = await call('POST', '/api/admin/announcements/create', { title_fr: 'Examens', body_fr: 'Début le 15', title_ar: 'امتحانات', body_ar: 'ابتداء' }, tok);
    expect(mk.status).toBe(200);
    const id = (await call('GET', '/api/admin/announcements', undefined, tok)).data.find((a: { title_fr: string }) => a.title_fr === 'Examens').id;
    expect((await call('POST', '/api/admin/announcements/update', { id, title_fr: 'Examens (maj)', body_fr: 'Report' }, tok)).status).toBe(200);
    expect((await call('POST', '/api/admin/announcements/active', { id, active: false }, tok)).status).toBe(200);
    expect((await call('POST', '/api/admin/announcements/delete', { id }, tok)).status).toBe(200);
  });

  it('notes sur un prof : validation, moyenne, visibles côté prof + notif', async () => {
    const profs = await call('GET', '/api/admin/professors', undefined, tok);
    const p = profs.data.find((x: { full_name: string }) => x.full_name === 'Prof Mobile');
    expect(p).toBeTruthy();
    expect((await call('POST', '/api/admin/notes', { professor_id: p.id, rating: 9, note: 'x' }, tok)).status).toBe(400);
    expect((await call('POST', '/api/admin/notes', { professor_id: p.id, rating: 4, note: 'Très ponctuel' }, tok)).status).toBe(200);
    expect((await call('POST', '/api/admin/notes', { professor_id: p.id, rating: 5, note: '' }, tok)).status).toBe(200);
    const after = (await call('GET', '/api/admin/professors', undefined, tok)).data.find((x: { id: number }) => x.id === p.id);
    expect(after.avg_rating).toBe(4.5);
    expect((await call('GET', `/api/admin/notes?professor_id=${p.id}`, undefined, tok)).data).toHaveLength(2);
    const profTok = await profLogin();
    expect((await call('GET', '/api/prof/notes', undefined, profTok)).data).toHaveLength(2);
    const inbox = (await call('GET', '/api/prof/notifications', undefined, profTok)).data;
    expect(inbox.some((n: { kind: string }) => n.kind === 'note')).toBe(true);
  });

  it('jeton push admin enregistré avec le rôle admin', async () => {
    expect((await call('POST', '/api/admin/push-token', { token: 'ExponentPushToken[adm1]', platform: 'android' }, tok)).status).toBe(200);
    const row = db.prepare("SELECT role, professor_id FROM push_token WHERE token = 'ExponentPushToken[adm1]'").get() as { role: string; professor_id: number | null };
    expect(row.role).toBe('admin');
    expect(row.professor_id).toBeNull();
  });

  it('gestion des comptes profs : liste, création, code provisoire, activation', async () => {
    const profs = await call('GET', '/api/admin/professors', undefined, tok);
    const p = profs.data.find((x: { full_name: string }) => x.full_name === 'Prof Mobile');
    expect(p).toBeTruthy();

    // Liste initiale : le compte prof.mob existe déjà
    const before = await call('GET', '/api/admin/accounts', undefined, tok);
    expect(before.status).toBe(200);
    expect(before.data.some((a: { login: string }) => a.login === 'prof.mob')).toBe(true);

    // Création en masse : aucun nouveau (le seul prof a déjà un compte)
    const bulk = await call('POST', '/api/admin/accounts/bulk', {}, tok);
    expect(bulk.status).toBe(200);
    expect(bulk.data).toHaveLength(0);

    // Reset → nouveau code provisoire, must_change_password = 1
    const accId = before.data.find((a: { login: string }) => a.login === 'prof.mob').id;
    const reset = await call('POST', '/api/admin/accounts/reset', { id: accId }, tok);
    expect(reset.status).toBe(200);
    expect(reset.data.password).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const row = db.prepare('SELECT must_change_password FROM web_professor_account WHERE id = ?').get(accId) as { must_change_password: number };
    expect(row.must_change_password).toBe(1);

    // Le code provisoire permet la connexion
    const relog = await call('POST', '/api/prof/login', { login: 'prof.mob', password: reset.data.password, client: 'mobile' });
    expect(relog.status).toBe(200);
    expect(relog.data.must_change_password).toBe(true);

    // Désactivation → connexion refusée ; réactivation OK
    expect((await call('POST', '/api/admin/accounts/toggle', { id: accId, active: false }, tok)).status).toBe(200);
    expect((await call('POST', '/api/prof/login', { login: 'prof.mob', password: reset.data.password, client: 'mobile' })).status).toBe(401);
    expect((await call('POST', '/api/admin/accounts/toggle', { id: accId, active: true }, tok)).status).toBe(200);
  });

  it('notification directe admin → prof', async () => {
    const profs = await call('GET', '/api/admin/professors', undefined, tok);
    const p = profs.data.find((x: { full_name: string }) => x.full_name === 'Prof Mobile');
    expect((await call('POST', '/api/admin/notify', { professor_id: p.id, message: '' }, tok)).status).toBe(400);
    expect((await call('POST', '/api/admin/notify', { professor_id: p.id, message: 'Réunion demain 10h' }, tok)).status).toBe(200);
    db.prepare("UPDATE web_professor_account SET must_change_password = 0 WHERE login = 'prof.mob'").run();
    const profTok = await profLogin();
    const inbox = await call('GET', '/api/prof/notifications', undefined, profTok);
    const n = inbox.data.find((x: { kind: string }) => x.kind === 'message');
    expect(n).toBeTruthy();
    expect(n.body_fr).toContain('Réunion demain 10h');
  });

  it('réglages du site : lecture publique + édition admin', async () => {
    // public, sans jeton
    const pub = await call('GET', '/api/site-settings');
    expect(pub.status).toBe(200);
    expect(pub.data.site_title).toBeTruthy();
    expect(pub.data.color_primary).toMatch(/^#/);

    // édition admin
    expect((await call('POST', '/api/admin/site-settings', { site_title: 'EDT FSJP', color_primary: '#ff0000', hack: 'x' }, tok)).status).toBe(200);
    const after = await call('GET', '/api/site-settings');
    expect(after.data.site_title).toBe('EDT FSJP');
    expect(after.data.color_primary).toBe('#ff0000');
    expect(after.data.hack).toBeUndefined();

    // sans jeton admin → 401
    expect((await call('GET', '/api/admin/site-settings')).status).toBe(401);
  });

  it('anti brute-force admin', async () => {
    for (let i = 0; i < 8; i++) await call('POST', '/api/admin/login', { login: 'inconnu', password: 'x' });
    expect((await call('POST', '/api/admin/login', { login: 'inconnu', password: 'x' })).status).toBe(429);
  });
});
