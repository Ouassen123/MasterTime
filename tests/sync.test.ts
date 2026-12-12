import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, run } from '../electron/main/db/connection';
import { loadMigrationsFromDir, runMigrations } from '../electron/main/db/migrate';
import { applySnapshot, exportSnapshot } from '../electron/main/db/sync.service';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../electron/main/db/migrations');
let dbs: DatabaseSync[] = [];
const fresh = (): DatabaseSync => {
  const d = openDatabase(':memory:');
  dbs.push(d);
  runMigrations(d, { migrations: loadMigrationsFromDir(DIR) });
  run(d, "INSERT INTO professor (id, full_name) VALUES (1, 'P1'), (2, 'P2')");
  return d;
};
beforeEach(() => (dbs = []));
afterEach(() => dbs.forEach((d) => d.close()));

const acc = (d: DatabaseSync, id: number, login: string, active = 1): void => {
  run(d, "INSERT INTO web_professor_account (id, professor_id, login, password_hash, is_active) VALUES (?, ?, ?, 'h', ?)", id, id, login, active);
};

describe('sync serveur → desktop', () => {
  it('insère, met à jour, ignore l\'identique, garde le local seul', () => {
    const srv = fresh();
    const pc = fresh();
    acc(srv, 1, 'p1', 0);
    acc(srv, 2, 'p2');
    acc(pc, 1, 'p1', 1); // diverge : le serveur gagne (is_active 0)
    const r1 = applySnapshot(pc, exportSnapshot(srv));
    expect(r1).toMatchObject({ inserted: 1, updated: 1, localOnly: 0 });
    expect((pc.prepare('SELECT is_active a FROM web_professor_account WHERE id=1').get() as { a: number }).a).toBe(0);
    // idempotent
    const r2 = applySnapshot(pc, exportSnapshot(srv));
    expect(r2).toMatchObject({ inserted: 0, updated: 0 });
    expect(r2.unchanged).toBeGreaterThanOrEqual(2);
    // ligne locale seule conservée et comptée
    run(srv, 'DELETE FROM web_professor_account WHERE id=2');
    const r3 = applySnapshot(pc, exportSnapshot(srv));
    expect(r3.localOnly).toBe(1);
    expect(pc.prepare('SELECT count(*) c FROM web_professor_account').get()).toMatchObject({ c: 2 });
  });

  it("skip : une table exclue (séances en attente de publication) n'est pas touchée", () => {
    const srv = fresh();
    const pc = fresh();
    acc(srv, 1, 'p1');
    const r = applySnapshot(pc, exportSnapshot(srv), { skip: ['web_professor_account'] });
    expect(r.inserted).toBe(0);
    expect(pc.prepare('SELECT count(*) c FROM web_professor_account').get()).toMatchObject({ c: 0 });
  });
});
