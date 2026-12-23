/**
 * Tests — suggestion de créneaux (`suggest-slots.service.ts`) :
 * - ne propose que les (jour, horaire) où TOUT est libre : salles sans
 *   séance ni `external_occupancy`, prof sans séance, jour non fermé ;
 * - un créneau où le PROF est déjà pris est exclu même si des salles
 *   restent libres (garde PROFESSOR), idem pour le MASTER ;
 * - `exclude_session_id` : le propre créneau de la séance déplacée
 *   redevient proposable (déplacement) ;
 * - validation : master-module / durée / semaine invalides → erreur.
 * Base `:memory:` + migrations, fixtures SQL directes (conventions
 * free-rooms.test.ts).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, run } from '../electron/main/db/connection';
import {
  loadMigrationsFromDir,
  runMigrations,
} from '../electron/main/db/migrate';
import {
  slotAvailabilityForDay,
  suggestSessionSlots,
} from '../electron/main/db/suggest-slots.service';

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../electron/main/db/migrations',
);

const MON = '2026-10-12';
const WED = '2026-10-14'; // FERIE dans la fixture
const SUN = '2026-10-18'; // dimanche : sans time_slot

let dbs: DatabaseSync[];

function freshDb(): DatabaseSync {
  const db = openDatabase(':memory:');
  dbs.push(db);
  runMigrations(db, { migrations: loadMigrationsFromDir(MIGRATIONS_DIR) });
  return db;
}

beforeEach(() => {
  dbs = [];
});
afterEach(() => {
  for (const db of dbs) db.close();
});

interface Fixture {
  mmId: number;
  profId: number;
  prof2Id: number;
  mm2Id: number;
  roomA: number;
  roomB: number;
}

/** Lun–ven 08h–18h, sam 08h–12h, dimanche fermé ; mercredi férié. */
function seedFixture(db: DatabaseSync): Fixture {
  const yearId = Number(
    run(
      db,
      "INSERT INTO academic_year (label, start_date, end_date, is_current) VALUES ('2026-2027', '2026-09-01', '2027-08-31', 1)",
    ).lastInsertRowid,
  );
  const semId = Number(
    run(
      db,
      "INSERT INTO semester (academic_year_id, label, ordinal) VALUES (?, 'S3', 3)",
      yearId,
    ).lastInsertRowid,
  );
  for (let w = 0; w <= 4; w++) {
    run(
      db,
      'INSERT INTO time_slot (weekday, start_min, end_min, label) VALUES (?, 480, 1080, ?)',
      w,
      'Journée',
    );
  }
  run(
    db,
    'INSERT INTO time_slot (weekday, start_min, end_min, label) VALUES (5, 480, 720, ?)',
    'Matinée',
  );
  run(
    db,
    `INSERT INTO calendar_exception (start_date, end_date, type, label)
     VALUES (?, ?, 'FERIE', 'Fête')`,
    WED,
    WED,
  );
  const masterId = Number(
    run(
      db,
      "INSERT INTO master (code, name, academic_year_id, semester_id) VALUES ('M-T', 'Master T', ?, ?)",
      yearId,
      semId,
    ).lastInsertRowid,
  );
  const profId = Number(
    run(db, "INSERT INTO professor (full_name) VALUES ('Prof Un')")
      .lastInsertRowid,
  );
  const prof2Id = Number(
    run(db, "INSERT INTO professor (full_name) VALUES ('Prof Deux')")
      .lastInsertRowid,
  );
  const modId = Number(
    run(db, "INSERT INTO module (code, name) VALUES ('MOD-T', 'Module T')")
      .lastInsertRowid,
  );
  const mod2Id = Number(
    run(db, "INSERT INTO module (code, name) VALUES ('MOD-U', 'Module U')")
      .lastInsertRowid,
  );
  const mkMm = (profId_: number, moduleId: number): number =>
    Number(
      run(
        db,
        `INSERT INTO master_module
           (master_id, module_id, semester_id, professor_id, student_group_id,
            volume_min, session_duration_min, planned_sessions,
            sched_start, sched_end)
         VALUES (?, ?, ?, ?, NULL, 1200, 120, 10, '2026-09-01', '2027-01-31')`,
        masterId,
        moduleId,
        semId,
        profId_,
      ).lastInsertRowid,
    );
  const mmId = mkMm(profId, modId);
  const mm2Id = mkMm(prof2Id, mod2Id);
  const roomA = Number(
    run(db, "INSERT INTO room (name, capacity, is_active) VALUES ('Salle A', 40, 1)")
      .lastInsertRowid,
  );
  const roomB = Number(
    run(db, "INSERT INTO room (name, capacity, is_active) VALUES ('Salle B', 80, 1)")
      .lastInsertRowid,
  );
  return { mmId, profId, prof2Id, mm2Id, roomA, roomB };
}

function addSession(
  db: DatabaseSync,
  f: Fixture,
  opts: {
    mmId?: number;
    profId?: number;
    roomId: number;
    date?: string;
    start?: number;
    end?: number;
    status?: string;
  },
): number {
  return Number(
    run(
      db,
      `INSERT INTO session
         (master_module_id, professor_id, room_id, date, start_min, end_min,
          status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      opts.mmId ?? f.mmId,
      opts.profId ?? f.profId,
      opts.roomId,
      opts.date ?? MON,
      opts.start ?? 480,
      opts.end ?? 600,
      opts.status ?? 'PREVUE',
    ).lastInsertRowid,
  );
}

const slotAt = (
  slots: { date: string; start_min: number }[],
  date: string,
  start: number,
): boolean => slots.some((s) => s.date === date && s.start_min === start);

describe('suggestSessionSlots — propositions de créneaux libres', () => {
  it('propose les créneaux de la semaine hors jour fermé et hors dimanche', () => {
    const db = freshDb();
    const f = seedFixture(db);
    const r = suggestSessionSlots(db, {
      week_start: MON,
      master_module_id: f.mmId,
      duration_min: 120,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Lun/ven : 5 créneaux de 2h (480,600,720,840,960) ; sam : 2 ; dim : 0 ; mer férié : 0.
    expect(slotAt(r.data, MON, 480)).toBe(true);
    expect(slotAt(r.data, MON, 960)).toBe(true);
    expect(slotAt(r.data, WED, 480)).toBe(false);
    expect(slotAt(r.data, SUN, 480)).toBe(false);
    // Chaque proposition liste les salles libres triées capacité ↑.
    const monday = r.data.find((s) => s.date === MON && s.start_min === 480);
    expect(monday?.rooms.map((x) => x.room_id)).toEqual([f.roomA, f.roomB]);
  });

  it('exclut le créneau où le PROF a déjà une séance, salles libres ou non', () => {
    const db = freshDb();
    const f = seedFixture(db);
    // Le prof cible donne déjà un cours lundi 08h–10h (salle A).
    addSession(db, f, { roomId: f.roomA });
    const r = suggestSessionSlots(db, {
      week_start: MON,
      master_module_id: f.mmId,
      duration_min: 120,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(slotAt(r.data, MON, 480)).toBe(false);
    expect(slotAt(r.data, MON, 600)).toBe(true);
  });

  it('exclut le créneau où le MASTER a déjà une séance (autre prof)', () => {
    const db = freshDb();
    const f = seedFixture(db);
    // Le même master, autre module (prof2), occupe lundi 08h–10h.
    addSession(db, f, {
      mmId: f.mm2Id,
      profId: f.prof2Id,
      roomId: f.roomB,
    });
    const r = suggestSessionSlots(db, {
      week_start: MON,
      master_module_id: f.mmId,
      duration_min: 120,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(slotAt(r.data, MON, 480)).toBe(false);
    expect(slotAt(r.data, MON, 600)).toBe(true);
  });

  it('external_occupancy (séance fixe licence) rend le créneau non proposable', () => {
    const db = freshDb();
    const f = seedFixture(db);
    // Licences occupent les DEUX salles le lundi 10h–12h.
    const yearId = Number(
      (
        db
          .prepare('SELECT id FROM academic_year WHERE is_current = 1')
          .get() as { id: number }
      ).id,
    );
    for (const roomId of [f.roomA, f.roomB]) {
      run(
        db,
        `INSERT INTO external_occupancy
           (program, room_id, academic_year_id, weekday, start_min, end_min)
         VALUES ('Licence S1', ?, ?, 0, 600, 720)`,
        roomId,
        yearId,
      );
    }
    const r = suggestSessionSlots(db, {
      week_start: MON,
      master_module_id: f.mmId,
      duration_min: 120,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(slotAt(r.data, MON, 600)).toBe(false);
    expect(slotAt(r.data, MON, 480)).toBe(true);
  });

  it('exclude_session_id : le créneau propre de la séance déplacée est proposé', () => {
    const db = freshDb();
    const f = seedFixture(db);
    const sid = addSession(db, f, { roomId: f.roomA });
    const r = suggestSessionSlots(db, {
      week_start: MON,
      master_module_id: f.mmId,
      duration_min: 120,
      exclude_session_id: sid,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 08h–10h redevient proposable (salle B libre) → déplacement possible.
    const own = r.data.find((s) => s.date === MON && s.start_min === 480);
    expect(own).toBeDefined();
    expect(own?.rooms.map((x) => x.room_id)).toEqual([f.roomB]);
  });

  it('validation : mm/durée/semaine invalides → erreur', () => {
    const db = freshDb();
    const f = seedFixture(db);
    expect(
      suggestSessionSlots(db, { week_start: MON, master_module_id: 999 }).ok,
    ).toBe(false);
    expect(
      suggestSessionSlots(db, {
        week_start: MON,
        master_module_id: f.mmId,
        duration_min: 45,
      }).ok,
    ).toBe(false);
    expect(
      suggestSessionSlots(db, {
        week_start: '12/10/2026',
        master_module_id: f.mmId,
      }).ok,
    ).toBe(false);
  });

  it('session_id (report) : déduit mm/prof/durée et propose le créneau propre', () => {
    const db = freshDb();
    const f = seedFixture(db);
    const sid = addSession(db, f, { roomId: f.roomA });
    const r = suggestSessionSlots(db, {
      week_start: MON,
      master_module_id: 0,
      session_id: sid,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(slotAt(r.data, MON, 480)).toBe(true);
    expect(suggestSessionSlots(db, { week_start: MON, master_module_id: 0, session_id: 999 }).ok).toBe(false);
  });

  it('temps aménagé : propose aussi les soirées (18h) ; le temps normal non', () => {
    const db = freshDb();
    const f = seedFixture(db);
    const normal = suggestSessionSlots(db, { week_start: MON, master_module_id: f.mmId, duration_min: 120 });
    expect(normal.ok && slotAt(normal.data, MON, 1080)).toBe(false);
    run(db, 'UPDATE master SET temps_amenage = 1');
    const ta = suggestSessionSlots(db, { week_start: MON, master_module_id: f.mmId, duration_min: 120 });
    expect(ta.ok).toBe(true);
    if (!ta.ok) return;
    expect(slotAt(ta.data, MON, 1080)).toBe(true); // 18:00–20:00
    expect(slotAt(ta.data, MON, 480)).toBe(true); // la journée reste disponible
  });

  it('min_date : ignore les jours avant la date donnée', () => {
    const db = freshDb();
    const f = seedFixture(db);
    const r = suggestSessionSlots(db, { week_start: MON, master_module_id: f.mmId, min_date: '2026-10-15' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.every((x) => x.date >= '2026-10-15')).toBe(true);
    expect(r.data.length).toBeGreaterThan(0);
  });
});

describe('slotAvailabilityForDay — jour + heure choisis d’abord', () => {
  it('liste tous les créneaux du jour : salles libres ou problèmes', () => {
    const db = freshDb();
    const f = seedFixture(db);
    // Le prof est pris lundi 10h–12h ET la salle A occupée lundi 08h–10h.
    addSession(db, f, { roomId: f.roomA, start: 600, end: 720 });
    addSession(db, f, { roomId: f.roomA, profId: f.prof2Id });
    const r = slotAvailabilityForDay(db, {
      date: MON,
      master_module_id: f.mmId,
      duration_min: 120,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.closed).toBeNull();
    // Lun–ven 08h–18h → 5 candidats de 2h, même ceux sans salle.
    expect(r.data.slots.map((s) => s.start_min)).toEqual([
      480, 600, 720, 840, 960,
    ]);
    const at = (start: number) =>
      r.data.slots.find((s) => s.start_min === start)!;
    // 08h–10h : salle B libre (A prise par l'autre séance) mais le master
    // a déjà une séance → problème MASTER, salle B proposée.
    expect(at(480).rooms.map((x) => x.room_id)).toEqual([f.roomB]);
    expect(at(480).problems).toContain('MASTER');
    // 10h–12h : salle B libre mais prof ET master occupés.
    expect(at(600).rooms.map((x) => x.room_id)).toEqual([f.roomB]);
    expect(at(600).problems).toEqual(
      expect.arrayContaining(['PROFESSOR', 'MASTER']),
    );
    // 14h–16h : les deux salles libres.
    expect(at(840).rooms.map((x) => x.room_id)).toEqual([f.roomA, f.roomB]);
  });

  it('marque ROOM quand aucune salle n’est libre, et closed les jours fériés', () => {
    const db = freshDb();
    const f = seedFixture(db);
    // Les DEUX salles occupées lundi 08h–10h.
    addSession(db, f, { roomId: f.roomA, profId: f.prof2Id });
    addSession(db, f, { roomId: f.roomB, profId: f.prof2Id, mmId: f.mm2Id });
    const r = slotAvailabilityForDay(db, {
      date: MON,
      master_module_id: f.mmId,
      duration_min: 120,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const first = r.data.slots.find((s) => s.start_min === 480)!;
    expect(first.rooms).toEqual([]);
    expect(first.problems).toContain('ROOM');
    const ferie = slotAvailabilityForDay(db, {
      date: WED,
      master_module_id: f.mmId,
      duration_min: 120,
    });
    expect(ferie.ok).toBe(true);
    if (!ferie.ok) return;
    expect(ferie.data.closed).toBe('FERIE');
    expect(ferie.data.slots).toEqual([]);
  });

  it('validation : date invalide → erreur ; dimanche → aucun créneau', () => {
    const db = freshDb();
    const f = seedFixture(db);
    expect(
      slotAvailabilityForDay(db, {
        date: '12/10/2026',
        master_module_id: f.mmId,
      }).ok,
    ).toBe(false);
    const sun = slotAvailabilityForDay(db, {
      date: SUN,
      master_module_id: f.mmId,
      duration_min: 120,
    });
    expect(sun.ok).toBe(true);
    if (!sun.ok) return;
    expect(sun.data.slots).toEqual([]);
  });
});
