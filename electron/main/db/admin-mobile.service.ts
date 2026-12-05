/**
 * Admin mobile — comptes administrateur du portail et notes de l'admin
 * sur les professeurs. Partagé : l'app desktop (IPC) et le serveur web
 * (via `server/admin-ops.mjs`, bundle de ce module + web-portal.service).
 */
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { apiErr, apiOk } from '../../../shared/types';
import type { ApiResult, ProfessorInput } from '../../../shared/types';
import { createProfessor, updateProfessor } from './professor.service';

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}

export interface AdminAccountRow {
  id: number;
  login: string;
  display_name: string;
  is_active: number;
  created_at: string;
}

export function listAdminAccounts(db: DatabaseSync): ApiResult<AdminAccountRow[]> {
  return apiOk(
    db
      .prepare(
        `SELECT id, login, display_name, is_active, created_at
         FROM web_admin_account ORDER BY login`,
      )
      .all() as unknown as AdminAccountRow[],
  );
}

export function createAdminAccount(
  db: DatabaseSync,
  login: string,
  displayName: string,
  password: string,
): ApiResult<null> {
  const l = login.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(l)) {
    return apiErr('Identifiant invalide (3–40 : lettres, chiffres, ._-).');
  }
  if (password.length < 8) {
    return apiErr('Mot de passe trop court (8 caractères min).');
  }
  try {
    db.prepare(
      `INSERT INTO web_admin_account (login, display_name, password_hash)
       VALUES (?, ?, ?)`,
    ).run(l, displayName.trim().slice(0, 80), hashPassword(password));
    return apiOk(null);
  } catch {
    return apiErr('Cet identifiant est déjà pris.');
  }
}

export function resetAdminPassword(
  db: DatabaseSync,
  id: number,
  password: string,
): ApiResult<null> {
  if (password.length < 8) {
    return apiErr('Mot de passe trop court (8 caractères min).');
  }
  const res = db
    .prepare(
      `UPDATE web_admin_account
       SET password_hash = ?, must_change_password = 1,
           updated_at = datetime('now') WHERE id = ?`,
    )
    .run(hashPassword(password), id);
  return res.changes > 0 ? apiOk(null) : apiErr('Compte introuvable.');
}

// --- Notes sur les professeurs ---------------------------------------------------

export interface ProfessorBrief {
  id: number;
  full_name: string;
  nb_notes: number;
  avg_rating: number | null;
}

export function listProfessorsBrief(
  db: DatabaseSync,
): ApiResult<ProfessorBrief[]> {
  return apiOk(
    db
      .prepare(
        `SELECT p.id, p.full_name,
                (SELECT COUNT(*) FROM professor_note n WHERE n.professor_id = p.id) AS nb_notes,
                (SELECT ROUND(AVG(n.rating), 1) FROM professor_note n
                  WHERE n.professor_id = p.id AND n.rating IS NOT NULL) AS avg_rating
         FROM professor p
         ORDER BY p.full_name`,
      )
      .all() as unknown as ProfessorBrief[],
  );
}

export interface ProfessorNoteRow {
  id: number;
  rating: number | null;
  note: string;
  created_at: string;
}

export function listProfessorNotes(
  db: DatabaseSync,
  professorId: number,
): ApiResult<ProfessorNoteRow[]> {
  return apiOk(
    db
      .prepare(
        `SELECT id, rating, note, created_at FROM professor_note
         WHERE professor_id = ? ORDER BY id DESC LIMIT 100`,
      )
      .all(professorId) as unknown as ProfessorNoteRow[],
  );
}

/** Ajoute une note (1–5 et/ou commentaire) et en informe le professeur. */
export function addProfessorNote(
  db: DatabaseSync,
  professorId: number,
  rating: number | null,
  note: string,
): ApiResult<null> {
  const prof = db
    .prepare('SELECT id FROM professor WHERE id = ?')
    .get(professorId);
  if (!prof) return apiErr('Professeur introuvable.');
  const r = rating == null ? null : Math.round(rating);
  if (r != null && (r < 1 || r > 5)) return apiErr('Note invalide (1 à 5).');
  const text = note.trim().slice(0, 1000);
  if (r == null && !text) return apiErr('Saisissez une note ou un commentaire.');
  db.prepare(
    `INSERT INTO professor_note (professor_id, rating, note) VALUES (?, ?, ?)`,
  ).run(professorId, r, text);
  const stars = r ? '★'.repeat(r) : '';
  db.prepare(
    `INSERT INTO app_notification
       (professor_id, audience, kind, title_fr, title_ar, body_fr, body_ar)
     VALUES (?, 'prof', 'note', ?, ?, ?, ?)`,
  ).run(
    professorId,
    'Nouvelle note de l’administration',
    'ملاحظة جديدة من الإدارة',
    `${stars} ${text}`.trim(),
    `${stars} ${text}`.trim(),
  );
  return apiOk(null);
}

// --- Notification directe admin → professeur ---------------------------------

/** Envoie une notification (boîte + push) à un professeur. */
export function notifyProfessor(
  db: DatabaseSync,
  professorId: number,
  message: string,
): ApiResult<null> {
  const prof = db
    .prepare('SELECT id FROM professor WHERE id = ?')
    .get(professorId);
  if (!prof) return apiErr('Professeur introuvable.');
  const text = message.trim().slice(0, 1000);
  if (!text) return apiErr('Message vide.');
  db.prepare(
    `INSERT INTO app_notification
       (professor_id, audience, kind, title_fr, title_ar, body_fr, body_ar)
     VALUES (?, 'prof', 'message', ?, ?, ?, ?)`,
  ).run(
    professorId,
    'Message de l’administration',
    'رسالة من الإدارة',
    text,
    text,
  );
  return apiOk(null);
}

// --- Professeurs : création / édition depuis l'app ---------------------------

export interface ProfessorEditRow {
  id: number;
  full_name: string;
  internal_ref: string | null;
  email: string | null;
  phone: string | null;
  is_active: number;
}

/** Fiche prof pour le formulaire d'édition de l'app admin. */
export function getProfessorPortal(
  db: DatabaseSync,
  id: number,
): ApiResult<ProfessorEditRow> {
  const row = db
    .prepare(
      `SELECT id, full_name, internal_ref, email, phone, is_active
       FROM professor WHERE id = ?`,
    )
    .get(id) as unknown as ProfessorEditRow | undefined;
  return row ? apiOk(row) : apiErr('Professeur introuvable.');
}

export function createProfessorPortal(
  db: DatabaseSync,
  input: ProfessorInput,
): ApiResult<unknown> {
  return createProfessor(db, null, input);
}

export function updateProfessorPortal(
  db: DatabaseSync,
  id: number,
  input: ProfessorInput,
): ApiResult<unknown> {
  return updateProfessor(db, null, id, input);
}

// --- Réglages du site public (textes + couleurs + logo) ----------------------

const SITE_KEYS = [
  'site_title',
  'site_subtitle',
  'footer_text',
  'color_primary',
  'color_header',
  'logo',
] as const;

export function getSiteSettings(db: DatabaseSync): ApiResult<Record<string, string>> {
  const rows = db.prepare('SELECT key, value FROM site_setting').all() as unknown as {
    key: string;
    value: string;
  }[];
  return apiOk(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}

export function updateSiteSettings(
  db: DatabaseSync,
  input: Record<string, unknown>,
): ApiResult<null> {
  const upd = db.prepare(
    `INSERT INTO site_setting (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  db.exec('BEGIN');
  try {
    for (const k of SITE_KEYS) {
      const v = input[k];
      if (typeof v !== 'string') continue;
      // Le logo est un data-URI base64 : limite large ; les autres clés 200.
      upd.run(k, k === 'logo' ? v.slice(0, 500_000) : v.trim().slice(0, 200));
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    return apiErr(`Enregistrement impossible : ${(e as Error).message}`);
  }
  return apiOk(null);
}

// --- Appareils enregistrés (version de l'app par téléphone) -------------------

export interface DeviceRow {
  device_id: string;
  professor_name: string | null;
  role: string;
  platform: string;
  app_version: string;
  build_stamp: number;
  last_seen_at: string;
  created_at: string;
}

export function listDevices(db: DatabaseSync): ApiResult<DeviceRow[]> {
  return apiOk(
    db
      .prepare(
        `SELECT d.device_id, p.full_name AS professor_name, d.role, d.platform,
                d.app_version, d.build_stamp, d.last_seen_at, d.created_at
         FROM device d
         LEFT JOIN professor p ON p.id = d.professor_id
         ORDER BY d.last_seen_at DESC`,
      )
      .all() as unknown as DeviceRow[],
  );
}

