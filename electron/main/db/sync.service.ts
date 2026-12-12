/**
 * Sync serveur → desktop. Le serveur cloud est la référence pour les données
 * « vivantes » (comptes profs, demandes, avis, réclamations, notes, réglages
 * du site) ; l'EDT part du desktop via portal-sync (push par mutation).
 *
 * - `exportSnapshot(db)` (serveur) : lignes complètes des tables synchronisées.
 * - `applySnapshot(db, snap)` (desktop) : upsert par clé primaire dans une
 *   transaction ; les lignes présentes seulement en local sont conservées et
 *   comptées (`localOnly`) ; une ligne refusée (FK, schéma) est comptée
 *   `skipped`, jamais bloquante.
 */
import { DatabaseSync } from 'node:sqlite';

export const SYNC_TABLES: { table: string; pk: string }[] = [
  { table: 'web_professor_account', pk: 'id' },
  { table: 'session_request', pk: 'id' },
  { table: 'announcement', pk: 'id' },
  { table: 'complaint', pk: 'id' },
  { table: 'professor_note', pk: 'id' },
  { table: 'site_setting', pk: 'key' },
  // Séances : le responsable peut aussi les modifier depuis l'app mobile (serveur).
  { table: 'session', pk: 'id' },
];

export type Snapshot = Record<string, Record<string, unknown>[]>;

export interface SyncReport {
  inserted: number;
  updated: number;
  unchanged: number;
  localOnly: number;
  skipped: number;
  /** Séances non synchronisées : des modifications locales attendent d'être publiées. */
  sessionsSkipped?: boolean;
}

export function exportSnapshot(db: DatabaseSync): Snapshot {
  const out: Snapshot = {};
  for (const { table } of SYNC_TABLES) {
    out[table] = db.prepare(`SELECT * FROM ${table}`).all() as Record<
      string,
      unknown
    >[];
  }
  return out;
}

export function applySnapshot(
  db: DatabaseSync,
  snap: Snapshot,
  opts: { skip?: string[] } = {},
): SyncReport {
  const rep: SyncReport = {
    inserted: 0,
    updated: 0,
    unchanged: 0,
    localOnly: 0,
    skipped: 0,
  };
  db.exec('BEGIN');
  try {
    for (const { table, pk } of SYNC_TABLES) {
      const rows = snap[table];
      if (!Array.isArray(rows) || opts.skip?.includes(table)) continue;
      const cols = (
        db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
      ).map((c) => c.name);
      const remoteKeys = new Set<unknown>();
      for (const r of rows) {
        remoteKeys.add(r[pk]);
        const use = cols.filter((c) => c in r);
        const vals = use.map((c) => r[c] as never);
        const local = db
          .prepare(`SELECT * FROM ${table} WHERE ${pk} = ?`)
          .get(r[pk] as never) as Record<string, unknown> | undefined;
        if (local && use.every((c) => local[c] === r[c])) {
          rep.unchanged++;
          continue;
        }
        try {
          // UPSERT (pas REPLACE) : ne supprime jamais la ligne → les tables
          // enfants (historique, groupes, présences) restent intactes.
          const set = use.filter((c) => c !== pk).map((c) => `${c}=excluded.${c}`);
          db.prepare(
            `INSERT INTO ${table} (${use.join(',')}) VALUES (${use
              .map(() => '?')
              .join(',')})
             ON CONFLICT(${pk}) DO ${set.length ? `UPDATE SET ${set.join(',')}` : 'NOTHING'}`,
          ).run(...vals);
          if (local) rep.updated++;
          else rep.inserted++;
        } catch {
          rep.skipped++;
        }
      }
      const localKeys = db
        .prepare(`SELECT ${pk} AS k FROM ${table}`)
        .all() as { k: unknown }[];
      rep.localOnly += localKeys.filter((l) => !remoteKeys.has(l.k)).length;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return rep;
}
