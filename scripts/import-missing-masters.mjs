// Import des 6 masters publiés sur a.fsjest.ma mais absents de la base :
//  S1 : القانون المقارن للأعمال, السياسة الجنائية…, القانون الجنائي للأعمال…
//  S3 : النظام الجمركي ومنازعات الاستثمار + 2 masters en français (DAEB, DPI)
// Même logique que import-s1-2027.mjs (rapprochement par noms, salle libre de
// remplacement, fenêtre 2026-09-21 → 2026-12-13). Idempotent.
// Usage : node scripts/import-missing-masters.mjs <chemin-db> [apply]
import { DatabaseSync } from 'node:sqlite';

const dbPath = process.argv[2];
const apply = process.argv[3] === 'apply';
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys=ON');
const SCHED_START = '2026-09-21';
const SCHED_END = '2026-12-13';
const YEAR_ID = 1;

const M_CMP = 'القانون المقارن للأعمال';
const M_CRIM = 'السياسة الجنائية ورصد وتحليل الظاهرة الإجرامية';
const M_PENAL = 'القانون الجنائي للأعمال والعدالة الرقمية';
const M_CUST = 'النظام الجمركي ومنازعات الاستثمار';
const M_DAEB = 'Droit des Affaires et E-Business';
const M_DPI = 'Droit public des affaires et de commerce international';

const MASTERS = [
  { name: M_CMP, sem: 1, coord: 'د. محمد حامي الدين' },
  { name: M_CRIM, sem: 1, coord: 'د. هشام بوحوص' },
  { name: M_PENAL, sem: 1, coord: 'د. أويس السيمو' },
  { name: M_CUST, sem: 3, coord: 'د. عبد الله أشركي' },
  { name: M_DAEB, sem: 3, coord: null, room: 'Siège + Annexe (DAEB)' },
  { name: M_DPI, sem: 3, coord: null, room: 'Siège + Annexe (DPI)' },
];

// [master, module, prof, jour(0=lun), début, fin, salle]
const R = (m, mod, prof, day, h0, h1, room) => ({ m, mod, prof, day, s0: h0 * 60, s1: h1 * 60, room });
const PLAN = [
  R(M_CMP, 'القانون المقارن للتجارة', 'ذ. السكتاني عمر', 1, 10, 12, 'Salle 1'),
  R(M_CMP, 'القانون المقارن للشركات', 'ذة. إيمان الصروخ', 2, 12, 14, 'Salle 5'),
  R(M_CMP, 'القانون الاجتماعي والأنظمة القانونية المقارنة', 'ذ. خالد بوقيش', 0, 10, 12, 'Salle 5'),
  R(M_CMP, 'القانون المدني المقارن', 'ذ. محمد حامي الدين', 0, 12, 14, 'Salle 8'),
  R(M_CMP, 'فلسفة القانون وعلم الاجتماع القانوني', 'ذ. محمد منشيح', 1, 12, 14, 'Salle 8'),
  R(M_CMP, 'اللغة الإنجليزية للأعمال', 'ذ. آية الوزاني', 5, 10, 12, 'Salle 1'),
  R(M_CMP, 'العدالة الرقمية والذكاء الاصطناعي', 'ذ. سفيان مسرار', 0, 16, 18, 'Salle 8'),

  R(M_CRIM, 'السياسة الجنائية والنموذج التنموي', 'ذ. هشام بوحوص', 4, 16, 18, 'Salle 4'),
  R(M_CRIM, 'علم الإجرام والبحث الإحصائي', 'ذ. عبد السلام بنحدو', 0, 10, 12, 'Amphi 8'),
  R(M_CRIM, 'المرصد الوطني للإجرام وتقنيات تحليل الظاهرة الاجرامية', 'ذة. صوفية بن يحيى', 5, 13, 15, 'Amphi 2'),
  R(M_CRIM, 'سوسيولوجية الجريمة وسيكولوجية المجرم', 'ذ. هند الوهابي / العوالي عبد الشفيق', 1, 12, 14, 'Salle 9'),
  R(M_CRIM, 'تكلفة الجريمة والتخطيط الجنائي', 'ذ. محمد أحداف', 5, 16, 18, 'Salle 5'),
  R(M_CRIM, 'تحليل البيانات وحماية المعطيات الشخصية', 'ذة. لبنى الغومري', 1, 10, 12, 'Amphi 8'),
  R(M_CRIM, 'اللغة الإنجليزية', 'أستاذ اللغة الإنجليزية (à affecter)', 5, 11, 13, 'Salle 1'),

  R(M_PENAL, 'المدخل لدراسة القانون الجنائي للأعمال', 'ذ. سيمو أويس', 0, 14, 16, 'Salle 9'),
  R(M_PENAL, 'القانون التجاري المعمق', 'ذ. عمر الحواشي', 0, 16, 18, 'Salle 9'),
  R(M_PENAL, 'قانون الأعمال', 'ذ. يوسف الشكر', 5, 12, 14, 'Salle 9'),
  R(M_PENAL, 'القواعد الإجرائية في منازعات الأعمال', 'ذ. عبد اللطيف البغيل/محمد لعرج', 5, 14, 16, 'Salle 9'),
  R(M_PENAL, 'القانون الجنائي البيئي', 'ذة. آمال الحرفوش', 2, 8, 10, 'Salle 1'),
  R(M_PENAL, 'الذكاء الاصطناعي والعدالة الجنائية الرقمية', 'ذ. أمين أعزان/مروان بنحدو', 2, 10, 12, 'Salle 9'),
  R(M_PENAL, 'اللغة الإنجليزية', 'ذ. عادل راجع', 4, 8, 10, 'Salle 8'),

  R(M_CUST, 'قانون المنافسة وحماية المستهلك', 'ذة. جميلة العماري', 1, 16, 18, 'Amphi 4'),
  R(M_CUST, 'القانون الجنائي الجمركي', 'ذة. سعاد حميدي', 2, 14, 16, 'Salle 4'),
  R(M_CUST, 'القضاء التجاري والاستثمار', 'ذة. إيمان الصروخ', 1, 14, 16, 'Salle 8'),
  R(M_CUST, 'الوسائل البديلة لحل المنازعات الاستثمارية', 'ذ. عبد الله أشركي', 2, 16, 18, 'Salle 4'),
  R(M_CUST, 'الجرائم الجمركية', 'ذ. أويس السيمو', 3, 16, 18, 'Salle 2'),
  R(M_CUST, 'المنازعات الجمركية', 'ذ. مطاعي عصام/عبد الله أشركي', 0, 16, 18, 'Salle 2'),
  R(M_CUST, 'les contrats commerciaux', 'ذ. خالد بنتركي', 0, 14, 16, 'Salle 5'),

  R(M_DAEB, 'conflits collectifs de travail', 'boukaich', 0, 12, 14),
  R(M_DAEB, 'recherche informatique', 'bennani', 0, 14, 16),
  R(M_DAEB, "l'arbitrage", 'alaoui', 2, 14, 16),
  R(M_DAEB, 'contentieux de la concurrence', 'nabhani', 2, 16, 18),
  R(M_DAEB, 'droit des difficultés des entreprises', 'nahid lyazami', 3, 10, 12),
  R(M_DAEB, 'cyberjustice et intelligence artificielle', 'masrar', 3, 12, 14),
  R(M_DAEB, 'droit pénal des affaires', 'maatouk', 4, 16, 18),

  R(M_DPI, "difficultés de l'e/se", 'Essarsar', 0, 10, 12),
  R(M_DPI, 'fiscalité internationale', 'Taacha', 0, 14, 16),
  R(M_DPI, 'droit de concurrence international', 'Jaouad malhouf', 1, 12, 14),
  R(M_DPI, 'droit de la propriété intellectuelle et de commerce', 'Mabout', 2, 10, 12),
  R(M_DPI, 'les contrats des commerce international', 'Essarsar', 3, 12, 14),
  R(M_DPI, 'les opérations douanières', 'Aboulas', 4, 10, 12),
  R(M_DPI, 'international trade finance', 'Yassir', 5, 10, 12),
];

// ---- helpers (mêmes règles de rapprochement que import-s1-2027.mjs) ----------
const q = (sql, ...a) => db.prepare(sql).all(...a);
const q1 = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
const TITLES = new Set(['ذ', 'ذة', 'د', 'ذو', 'دة', 'دو', 'أ', 'الاستاذ', 'الأستاذ']);
const normAr = (s) =>
  String(s ?? '')
    .replace(/[ـً-ْ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace('.', ' ')
    .split(/\s+/)
    .filter((p) => p && !TITLES.has(p))
    .join(' ')
    .trim()
    .toLowerCase();
const stripAl = (t) => new Set([...t].map((w) => w.replace(/^ال/, '')));
const toks = (s) => new Set(normAr(s).split(' ').filter(Boolean));
const same = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

const profs = q('SELECT id, full_name FROM professor');
// Même personne écrite en arabe (PDF master arabe) et en latin (PDF master français / base).
const ALIAS_RAW = {
  'خالد بوقيش': 'khalid boukaich',
  boukaich: 'khalid boukaich',
  'سفيان مسرار': 'masrar',
  'لبنى الغومري': 'لبنى الغومرتي',
  'محمد منشيح': 'مونشيح محمد',
};
const ALIAS = Object.fromEntries(Object.entries(ALIAS_RAW).map(([k, v]) => [normAr(k), v]));
const findProf = (raw0) => {
  const raw = ALIAS[normAr(raw0.split(/[/،]/)[0])] ?? raw0;
  const t = toks(raw.split(/[/،]/)[0]);
  for (const p of profs) if (same(t, toks(p.full_name))) return p;
  const tn = stripAl(t);
  for (const p of profs) if (same(tn, stripAl(toks(p.full_name)))) return p;
  const c = profs.filter((p) => {
    const pt = toks(p.full_name);
    return t.size && [...t].every((x) => pt.has(x));
  });
  return c.length === 1 ? c[0] : null;
};
const mods = q('SELECT id, name FROM module');
const findMod = (name) => mods.find((m) => normAr(m.name) === normAr(name));
const masters = q('SELECT id, code, name, semester_id FROM master');
const rooms = q('SELECT id, name, capacity, is_active FROM room');
const roomByName = (n) => rooms.find((r) => r.name === n);

function weekDates(weekday) {
  const out = [];
  const d = new Date(`${SCHED_START}T00:00:00Z`);
  const end = new Date(`${SCHED_END}T00:00:00Z`);
  while (d <= end) {
    if ((d.getUTCDay() + 6) % 7 === weekday) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const report = { masters: [], modules: [], profs: [], rooms: [], mm: 0, sessions: 0, skipped: 0, moved: [], conflicts: [], errors: [] };
const busy = new Map();
const addBusy = (rid, date, s, e) => {
  if (!busy.has(rid)) busy.set(rid, []);
  busy.get(rid).push({ date, s, e });
};
for (const s of q("SELECT room_id, date, start_min, end_min FROM session WHERE status != 'ANNULEE'"))
  addBusy(s.room_id, s.date, s.start_min, s.end_min);
const wdCache = new Map();
for (const o of q('SELECT room_id, weekday, start_min, end_min FROM external_occupancy')) {
  if (!wdCache.has(o.weekday)) wdCache.set(o.weekday, weekDates(o.weekday));
  for (const d of wdCache.get(o.weekday)) addBusy(o.room_id, d, o.start_min, o.end_min);
}
const ov = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;
const roomFree = (rid, dates, s, e) =>
  !(busy.get(rid) ?? []).some((b) => dates.includes(b.date) && ov(s, e, b.s, b.e));
const profBusy = new Map();
for (const s of q("SELECT professor_id, date, start_min, end_min FROM session WHERE status != 'ANNULEE'")) {
  if (!profBusy.has(s.professor_id)) profBusy.set(s.professor_id, []);
  profBusy.get(s.professor_id).push({ date: s.date, s: s.start_min, e: s.end_min });
}

db.exec('BEGIN');
try {
  let nextModCode = (q1('SELECT MAX(CAST(SUBSTR(code,5) AS INT)) c FROM module').c ?? 93) + 1;
  let nextMasterCode = Math.max(...masters.map((m) => Number(m.code?.slice(2)) || 0)) + 1;

  const getRoom = (name, active) => {
    let r = roomByName(name);
    if (!r) {
      const x = run('INSERT INTO room (name, capacity, is_active) VALUES (?, NULL, ?)', name, active);
      r = { id: Number(x.lastInsertRowid), name, capacity: null, is_active: active };
      rooms.push(r);
      report.rooms.push(name);
    }
    return r;
  };
  const masterIds = new Map();
  for (const M of MASTERS) {
    let m = masters.find((x) => x.semester_id === M.sem && normAr(x.name) === normAr(M.name));
    if (!m) {
      const code = `M-${String(nextMasterCode++).padStart(2, '0')}`;
      const src = masters.find((x) => normAr(x.name) === normAr(M.name));
      const srcRow = src ? q1('SELECT * FROM master WHERE id=?', src.id) : null;
      const r = run(
        `INSERT INTO master (code, name, filiere, department, responsible_name, academic_year_id, semester_id, status, is_demo, temps_amenage)
         VALUES (?,?,?,?,?,?,?,'ACTIF',0,?)`,
        code,
        M.name,
        srcRow?.filiere ?? 'Droit',
        srcRow?.department ?? 'FSJP Tanger — Boukhalef',
        M.coord ?? srcRow?.responsible_name ?? null,
        YEAR_ID,
        M.sem,
        srcRow?.temps_amenage ?? 0,
      );
      m = { id: Number(r.lastInsertRowid), code, name: M.name, semester_id: M.sem };
      masters.push(m);
      report.masters.push(`${code} S${M.sem} ${M.name}`);
    }
    masterIds.set(M.name, { id: m.id, sem: M.sem, room: M.room });
    // salle « virtuelle » inactive : emplacement non précisé sur le PDF (Siège + Annexe)
    if (M.room) getRoom(M.room, 0);
  }
  const getProf = (raw) => {
    const hit = findProf(raw);
    if (hit) return hit.id;
    const clean = raw.split(/[/،]/)[0].replace(/^(ذ|ذة|د|دة)\.?\s+/, '').trim();
    const r = run('INSERT INTO professor (full_name, is_demo, is_active) VALUES (?,0,1)', clean);
    profs.push({ id: Number(r.lastInsertRowid), full_name: clean });
    report.profs.push(clean);
    return Number(r.lastInsertRowid);
  };
  const getMod = (name) => {
    const hit = findMod(name);
    if (hit) return hit.id;
    const code = `MOD-${String(nextModCode++).padStart(3, '0')}`;
    const r = run('INSERT INTO module (code, name, is_demo) VALUES (?,?,0)', code, name.trim());
    mods.push({ id: Number(r.lastInsertRowid), name: name.trim() });
    report.modules.push(`${code} ${name.trim()}`);
    return Number(r.lastInsertRowid);
  };

  for (const e of PLAN) {
    try {
      const M = masterIds.get(e.m);
      const profId = getProf(e.prof);
      const modId = getMod(e.mod);
      const dates = weekDates(e.day);
      let room = e.room ? roomByName(e.room) : roomByName(M.room);
      if (!room) {
        report.errors.push(`salle inconnue ${e.room} (${e.mod})`);
        continue;
      }
      if (e.room && !roomFree(room.id, dates, e.s0, e.s1)) {
        const alt = rooms
          .filter((r) => r.is_active === 1 && r.id !== room.id && roomFree(r.id, dates, e.s0, e.s1))
          .sort((a, b) => (a.capacity ?? 999) - (b.capacity ?? 999))[0];
        if (alt) {
          report.moved.push(`${e.m} / ${e.mod} : ${room.name} -> ${alt.name} (occupée)`);
          room = alt;
        } else {
          report.conflicts.push(`${e.m} / ${e.mod} : ${room.name} jour ${e.day} ${e.s0 / 60}h — conflit salle non résolu`);
        }
      }
      if (q1('SELECT id FROM master_module WHERE master_id=? AND module_id=? AND semester_id=?', M.id, modId, M.sem)) {
        report.skipped++;
        continue;
      }
      const dur = e.s1 - e.s0;
      const mm = run(
        `INSERT INTO master_module (master_id, module_id, semester_id, professor_id, student_group_id,
           volume_min, session_duration_min, planned_sessions, distribution_rule, sched_start, sched_end, is_fixed)
         VALUES (?,?,?,?,NULL,?,?,?,NULL,?,?,1)`,
        M.id, modId, M.sem, profId, dur * dates.length, dur, dates.length, SCHED_START, SCHED_END,
      );
      report.mm++;
      const pb = profBusy.get(profId) ?? [];
      const clash = pb.filter((b) => dates.includes(b.date) && ov(e.s0, e.s1, b.s, b.e)).length;
      if (clash) report.conflicts.push(`${e.m} / ${e.mod} : professeur ${profId} déjà occupé sur ${clash} date(s)`);
      for (const d of dates) {
        run(
          `INSERT INTO session (master_module_id, professor_id, room_id, date, start_min, end_min, status, is_demo)
           VALUES (?,?,?,?,?,?,'PREVUE',0)`,
          Number(mm.lastInsertRowid), profId, room.id, d, e.s0, e.s1,
        );
        if (e.room) addBusy(room.id, d, e.s0, e.s1);
        pb.push({ date: d, s: e.s0, e: e.s1 });
        report.sessions++;
      }
      profBusy.set(profId, pb);
    } catch (err) {
      report.errors.push(`${e.mod}: ${err.message}`);
    }
  }
  if (apply) db.exec('COMMIT');
  else db.exec('ROLLBACK');
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
}
console.log(JSON.stringify({ apply, ...report }, null, 1));
db.close();
