// Import des emplois du temps « الزمن الميسر » (temps aménagé) publiés sur a.fsjest.ma.
// Chaque parcours est un master distinct (temps_amenage = 1, payant) avec son propre
// emploi du temps (soirs 18h-20h/21h et samedi). Fenêtre : 2026-09-21 → 2027-01-16
// (fin officielle des cours des masters), jours fériés/fermetures sautés. Idempotent.
// Usage : node scripts/import-temps-amenage.mjs <chemin-db> [apply]
import { DatabaseSync } from 'node:sqlite';

const dbPath = process.argv[2];
const apply = process.argv[3] === 'apply';
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys=ON');
const SCHED_START = '2026-09-21';
const SCHED_END = '2027-01-16';
const YEAR_ID = 1;
const SUFFIX = ' (الزمن الميسر)';

const T = {
  fonc: 'الدراسات العقارية والتوثيق الرقمي',
  douane: 'النظام الجمركي ومنازعات الاستثمار',
  civil: 'القانون المدني والأعمال والمعاملات الإئتمانية',
  commerce: 'قوانين التجارة والاعمال والتحول الرقمي',
  invest: 'قانون الاستثمار وآليات تدبير المنازعات',
  dh: 'حقوق الإنسان والتقاضي الدولي',
  contentieux: 'قانون المنازعات',
};
// [clé, semestre, coordinateur]
const MASTERS = [
  ['fonc', 1, 'د. ايت الحاج'], ['fonc', 3, 'د. ايت الحاج'],
  ['douane', 3, 'د. عبد الله أشركي'],
  ['civil', 1, 'د. أحمد الجباري'], ['civil', 3, 'د. أحمد الجباري'],
  ['commerce', 1, 'د. خالد بنتركي'], ['commerce', 3, 'د. خالد بنتركي'],
  ['invest', 3, 'دة. جميلة العماري'],
  ['dh', 1, 'د. عبد القادر مساعد'], ['dh', 3, 'د. عبد القادر مساعد'],
  ['contentieux', 1, 'د. الحسن الجماعي'],
];

const NONE = 'أستاذ غير محدد (à affecter)';
// [master, sem, module, prof, jour(0=lun), début, fin, salle]   (début/fin en minutes)
const m = (h, mn = 0) => h * 60 + mn;
const R = (k, sem, mod, prof, day, s0, s1, room) => ({ k, sem, mod, prof, day, s0, s1, room });
const E = m(18), E2 = m(19, 30), E3 = m(20), E4 = m(21);
const PLAN = [
  // العقار S1 — القاعة 5
  R('fonc', 1, 'الملكية والأنظمة العقارية الخاصة', 'ذ. بنيعيش محمد/ لبنى الغومرتي', 0, E, E2, 'Salle 5'),
  R('fonc', 1, 'مسطرة التحفيظ والإشهار والتقييدات والتشطيبات العقارية', 'ذة. آمال الحرفوش', 1, E, E2, 'Salle 5'),
  R('fonc', 1, 'القانون المدني المعمق', 'ذ. آيت الحاج مرزوق', 2, E, E2, 'Salle 5'),
  R('fonc', 1, 'أنظمة الإثبات في المادة المدنية والتجارية', 'ذة. سعاد حميدي', 3, E, E2, 'Salle 5'),
  R('fonc', 1, 'قانون المهن الحرة المرتبطة بالعقار', 'ذ. أحمد الجباري', 4, E, E2, 'Salle 5'),
  R('fonc', 1, 'الذكاء الاصطناعي', 'ذ. أمين أعزان', 5, E2, E4, 'Salle 5'),
  // العقار S3 — القاعة 6
  R('fonc', 3, 'قانون المسطرة المدنية والدعاوى العقارية', 'د. أمين أعزان', 5, m(10), m(12), 'Salle 6'),
  R('fonc', 3, 'المنازعات العقارية والحجز العقاري', 'ذ. بنيعيش محمد', 5, m(12), m(14), 'Salle 6'),
  R('fonc', 3, 'تنفيذ الأحكام العقارية', 'ذة. آمال الحرفوش', 5, m(14), m(16), 'Salle 6'),
  R('fonc', 3, 'حماية المستهلك في التصرفات العقارية', 'دة. جميلة العماري', 5, m(16), m(18), 'Salle 6'),
  R('fonc', 3, 'الاستثمار العقاري ونظم التمويل', 'د. بوحوص هشام', 4, E, E2, 'Salle 6'),
  R('fonc', 3, 'نزع الملكية العقارية', 'ذ. مصطفى بونجة', 4, E2, E4, 'Salle 6'),
  // الجمركي S3 — المدرج 3
  R('douane', 3, 'قانون المنافسة وحماية المستهلك', 'ذة. جميلة العماري', 0, E, E2, 'Amphi 3'),
  R('douane', 3, 'القانون الجنائي الجمركي', 'ذة. سعاد حميدي', 1, E2, E4, 'Amphi 3'),
  R('douane', 3, 'القضاء التجاري والاستثمار', 'ذة. إيمان الصروخ', 2, E, E2, 'Amphi 3'),
  R('douane', 3, 'الوسائل البديلة لحل المنازعات الاستثمارية', 'ذ. عبد الله أشركي', 4, E, E2, 'Amphi 3'),
  R('douane', 3, 'الجرائم الجمركية', 'ذ. أويس السيمو', 5, m(14), m(16), 'Amphi 3'),
  R('douane', 3, 'المنازعات الجمركية', 'ذ. عبد الله أشركي', 5, m(16), m(18), 'Amphi 3'),
  R('douane', 3, 'les contrats commerciaux', NONE, 5, E, E2, 'Amphi 3'),
  // المدني والأعمال S1 — القاعة 4
  R('civil', 1, 'القانون التجاري المعمق', 'ذ. محمد الروين', 5, m(10), m(12), 'Salle 4'),
  R('civil', 1, 'القانون المدني المعمق', 'ذ. آيت الحاج مرزوق', 5, m(12), m(14), 'Salle 4'),
  R('civil', 1, 'القانون المعمق للشركات', 'ذة. نهال اللواح', 5, m(14), m(16), 'Salle 4'),
  R('civil', 1, 'القانون الاجتماعي للمقاولة', 'ذة. آمال الحرفوش', 5, m(16), m(18), 'Salle 4'),
  R('civil', 1, 'القانون الجنائي للأعمال', 'ذ. هشام بوحوص', 4, E, E2, 'Salle 4'),
  R('civil', 1, 'الذكاء الاصطناعي', 'ذة. سمية الفلاجي', 4, E2, E4, 'Salle 4'),
  R('civil', 1, 'اللغة الإنجليزية', 'ذ. راجع عادل', 3, E, E3, 'Salle 4'),
  // المدني والأعمال S3 — القاعة 4
  R('civil', 3, 'القضاء التجاري وصعوبات المقاولة', 'ذة. إيمان الصروخ', 5, m(10), m(12), 'Salle 4'),
  R('civil', 3, 'القانون المدني المقارن', 'ذة. جميلة العماري', 5, m(12), m(14), 'Salle 4'),
  R('civil', 3, 'التجارة الالكترونية في مجال الأعمال والاستثمار', 'ذ. حامي الدين', 5, m(14), m(16), 'Salle 4'),
  R('civil', 3, 'droit fiscal et contentieux fiscal', 'ذ. حميد النهري', 5, m(16), m(18), 'Salle 4'),
  R('civil', 3, 'القانون المدني المعمق', 'ذ. عبد الرحمن الشرقاوي', 4, E, E2, 'Salle 4'),
  R('civil', 3, 'الوسائل البديلة لفض منازعات الأعمال', 'ذ. مصطفى بونجة', 4, E2, E4, 'Salle 4'),
  R('civil', 3, 'أنظمة التأمين والمؤسسات المالية', 'ذ. أشركي أفقير عبد الله', 3, E, E3, 'Salle 4'),
  // قوانين التجارة S1 — القاعة 7
  R('commerce', 1, 'Droit fiscale et gestion des impotes', 'ذ. أحمد العلالي', 0, E, E3, 'Salle 7'),
  R('commerce', 1, 'التجارة الإلكترونية وحقوق المستهلك', 'ذة. لبنى الغومرتي', 1, E, E3, 'Salle 7'),
  R('commerce', 1, 'القانون الدولي للأعمال', 'ذة. سهام السهولي', 2, E, E3, 'Salle 7'),
  R('commerce', 1, 'الملكية الفكرية الرقمية', 'ذة. وداد العيدوني', 3, E, E3, 'Salle 7'),
  R('commerce', 1, 'العدالة والذكاء الاصطناعي', 'ذ. عبد الحق كورتي/خالد بنتركي', 4, E, E3, 'Salle 7'),
  R('commerce', 1, 'مساطر صعوبات المقاولة المعمقة', 'ذة. إيمان الصروخ', 5, m(10), m(12), 'Salle 7'),
  R('commerce', 1, 'اللغة الإنجليزية', 'ذة. خولة إعبودن', 5, m(12), m(14), 'Salle 7'),
  // قوانين التجارة S3 — القاعة 7
  R('commerce', 3, 'صياغة النصوص القانونية', 'ذ. خالد بنتركي', 5, m(10), m(12), 'Salle 7'),
  R('commerce', 3, 'قوانين الإجراءات المدنية المعمقة', 'ذ. هشام بوري/خالد بنتركي', 5, m(12), m(14), 'Salle 7'),
  R('commerce', 3, 'وسائل الأداء والائتمان الالكترونية', 'ذ. عبد اللطيف الكلعي', 5, m(14), m(16), 'Salle 7'),
  R('commerce', 3, 'فن الترافع', 'ذ. رشيد بنعلال / خالد بنتركي', 4, E, E3, 'Salle 7'),
  R('commerce', 3, 'droit et contentieux de travail', 'ذ. مصطفى الشعيبي الغشام', 3, E, E3, 'Salle 7'),
  R('commerce', 3, 'التحكيم في منازعات التجارة الإلكترونية', 'ذة. إيمان الصروخ', 1, E, E3, 'Salle 7'),
  R('commerce', 3, 'التأمين التجاري', 'ذة. عائشة برشان', 0, E, E3, 'Salle 7'),
  // الاستثمار S3 — القاعة 8
  R('invest', 3, 'قانون الشغل والاستثمار', 'دة. جميلة العماري', 5, m(10), m(12), 'Salle 8'),
  R('invest', 3, 'التنمية المستدامة والاستثمار', 'ذ. المليحي عبد الحميد', 5, m(12), m(14), 'Salle 8'),
  R('invest', 3, 'القانون العقاري والاستثمار', 'ذة. آمال الحرفوش', 5, m(14), m(16), 'Salle 8'),
  R('invest', 3, 'المساطر القضائية', 'ذة. لبنى الغومرتي', 4, E, E3, 'Salle 8'),
  R('invest', 3, 'منازعات الاستثمار في القطاعات الاستراتيجية', 'ذة. سعاد حميدي', 3, E, E3, 'Salle 8'),
  R('invest', 3, 'المنازعات الجمركية', 'ذ. الحواشي عمر', 1, E, E3, 'Salle 8'),
  R('invest', 3, 'reglementation juridique des zones franches', 'ذة. هند الخمال', 0, E, E3, 'Salle 8'),
  // حقوق الإنسان S1 — القاعة 8
  R('dh', 1, 'المؤسسات الدولية لحقوق الإنسان', 'ذ. عبد السلام لزرق', 5, m(10), m(12), 'Salle 8'),
  R('dh', 1, 'القانون الدولي لحقوق الإنسان', 'ذ. غربي محمد', 5, m(12), m(14), 'Salle 8'),
  R('dh', 1, 'المؤسسات الوطنية لحقوق الإنسان', 'ذ. مساعد عبد القادر', 5, m(14), m(16), 'Salle 8'),
  R('dh', 1, 'التقاضي الدولي', 'ذة. مليكة النعيمي / هند الوهابي', 4, E, E3, 'Salle 8'),
  R('dh', 1, 'اللغات الأجنبية', 'ذ. بوشتى العبوبي', 3, E, E3, 'Salle 8'),
  R('dh', 1, 'حقوق الإنسان والحريات العامة', 'ذ. إدريس المنصوري', 1, E, E3, 'Salle 8'),
  R('dh', 1, 'الذكاء الاصطناعي وحقوق الإنسان', 'ذ. أمين أعزان', 2, E, E3, 'Salle 8'),
  // حقوق الإنسان S3 — القاعة 4
  R('dh', 3, 'الآليات التعاقدية وغير التعاقدية', 'ذ. لزرق عبد السلام', 5, m(10), m(12), 'Salle 4'),
  R('dh', 3, 'تحرير التقارير ورصد الخروقات في مجال حقوق الإنسان', 'ذ. عبد القادر مساعد', 5, m(12), m(14), 'Salle 4'),
  R('dh', 3, 'العدالة الانتقالية', 'ذة. مليكة النعيمي/مصطفى وجعبوط', 5, m(14), m(16), 'Salle 4'),
  R('dh', 3, 'القانون الدولي الإنساني', 'د. محمد غربي', 4, E, E3, 'Salle 4'),
  R('dh', 3, 'تقييم السياسات العمومية', 'ذ. النهري حميد', 3, E, E3, 'Salle 4'),
  R('dh', 3, 'الضمانات القضائية', 'ذ. عبد القادر مساعد', 1, E, E3, 'Salle 4'),
  R('dh', 3, 'الترافع', 'ذ. أمين أعزان', 2, E, E3, 'Salle 4'),
  // قانون المنازعات S1 — القاعة 9
  R('contentieux', 1, 'القانون الدستوري المعمق', 'ذ. حسن الجماعي', 5, m(10), m(12), 'Salle 9'),
  R('contentieux', 1, 'droit fiscal approfondi', 'ذ. أحمد العلالي', 5, m(12), m(14), 'Salle 9'),
  R('contentieux', 1, 'المنازعات الدولية', 'ذ. محمد غربي', 5, m(14), m(16), 'Salle 9'),
  R('contentieux', 1, 'المسطرة المدنية', 'ذ. عبد اللطيف الكلعي', 0, E, E3, 'Salle 9'),
  R('contentieux', 1, 'القانون الجنائي', 'ذ. ياسين البكري', 1, E, E3, 'Salle 9'),
  R('contentieux', 1, 'اللغة الإنجليزية', 'ذ. عبد الرحيم الوهابي/الحسن الجماعي', 2, E, E3, 'Salle 9'),
  R('contentieux', 1, 'الذكاء الاصطناعي وآليات تسوية المنازعات', 'ذ. أمين أعزان', 3, E, E3, 'Salle 9'),
];

// ---- helpers (mêmes règles de rapprochement que les autres imports) -----------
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
const ALIAS_RAW = {
  'خالد بوقيش': 'khalid boukaich',
  'سفيان مسرار': 'masrar',
  'لبنى الغومري': 'لبنى الغومرتي',
  'محمد منشيح': 'مونشيح محمد',
  'بوحوص هشام': 'هشام بوحوص',
  'المليحي عبد الحميد': 'المليحي عبد الحميد',
};
const ALIAS = Object.fromEntries(Object.entries(ALIAS_RAW).map(([k, v]) => [normAr(k), v]));

const profs = q('SELECT id, full_name FROM professor');
const findProf = (raw0) => {
  const first = raw0.split(/[/،]/)[0];
  const raw = ALIAS[normAr(first)] ?? first;
  const t = toks(raw);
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
const findMod = (name) => mods.find((x) => normAr(x.name) === normAr(name));
const masters = q('SELECT id, code, name, semester_id FROM master');
const rooms = q('SELECT id, name, capacity, is_active FROM room');
const roomByName = (n) => rooms.find((r) => r.name === n);
const closed = q("SELECT start_date, end_date FROM calendar_exception WHERE type IN ('FERIE','VACANCES','FERMETURE')");
const isClosed = (d) => closed.some((c) => c.start_date <= d && d <= c.end_date);

function weekDates(weekday) {
  const out = [];
  const d = new Date(`${SCHED_START}T00:00:00Z`);
  const end = new Date(`${SCHED_END}T00:00:00Z`);
  while (d <= end) {
    const iso = d.toISOString().slice(0, 10);
    if ((d.getUTCDay() + 6) % 7 === weekday && !isClosed(iso)) out.push(iso);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const report = { masters: [], modules: [], profs: [], mm: 0, sessions: 0, skipped: 0, moved: [], conflicts: [], errors: [] };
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
  let nextMasterCode = Math.max(...masters.map((x) => Number(x.code?.slice(2)) || 0)) + 1;

  const masterIds = new Map();
  for (const [key, sem, coord] of MASTERS) {
    const name = T[key] + SUFFIX;
    let row = masters.find((x) => x.semester_id === sem && normAr(x.name) === normAr(name));
    if (!row) {
      const src = masters.find((x) => normAr(x.name) === normAr(T[key]));
      const srcRow = src ? q1('SELECT * FROM master WHERE id=?', src.id) : null;
      const code = `M-${String(nextMasterCode++).padStart(2, '0')}`;
      const r = run(
        `INSERT INTO master (code, name, filiere, department, responsible_name, academic_year_id, semester_id, status, is_demo, temps_amenage)
         VALUES (?,?,?,?,?,?,?,'ACTIF',0,1)`,
        code, name, srcRow?.filiere ?? 'Droit', srcRow?.department ?? 'FSJP Tanger — Boukhalef', coord, YEAR_ID, sem,
      );
      row = { id: Number(r.lastInsertRowid), code, name, semester_id: sem };
      masters.push(row);
      report.masters.push(`${code} S${sem} ${name}`);
    }
    masterIds.set(`${key}:${sem}`, row.id);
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
      const masterId = masterIds.get(`${e.k}:${e.sem}`);
      const profId = getProf(e.prof);
      const modId = getMod(e.mod);
      const dates = weekDates(e.day);
      let room = roomByName(e.room);
      if (!room) {
        report.errors.push(`salle inconnue ${e.room} (${e.mod})`);
        continue;
      }
      if (!roomFree(room.id, dates, e.s0, e.s1)) {
        const alt = rooms
          .filter((r) => r.is_active === 1 && r.id !== room.id && roomFree(r.id, dates, e.s0, e.s1))
          .sort((a, b) => (a.capacity ?? 999) - (b.capacity ?? 999))[0];
        if (alt) {
          report.moved.push(`${T[e.k]} S${e.sem} / ${e.mod} : ${room.name} -> ${alt.name}`);
          room = alt;
        } else {
          report.conflicts.push(`${T[e.k]} S${e.sem} / ${e.mod} : ${room.name} conflit salle non résolu`);
        }
      }
      if (q1('SELECT id FROM master_module WHERE master_id=? AND module_id=? AND semester_id=?', masterId, modId, e.sem)) {
        report.skipped++;
        continue;
      }
      const dur = e.s1 - e.s0;
      const mm = run(
        `INSERT INTO master_module (master_id, module_id, semester_id, professor_id, student_group_id,
           volume_min, session_duration_min, planned_sessions, distribution_rule, sched_start, sched_end, is_fixed)
         VALUES (?,?,?,?,NULL,?,?,?,NULL,?,?,1)`,
        masterId, modId, e.sem, profId, dur * dates.length, dur, dates.length, SCHED_START, SCHED_END,
      );
      report.mm++;
      const pb = profBusy.get(profId) ?? [];
      const clash = pb.filter((b) => dates.includes(b.date) && ov(e.s0, e.s1, b.s, b.e)).length;
      if (clash) report.conflicts.push(`${T[e.k]} S${e.sem} / ${e.mod} : professeur ${profId} déjà occupé (${clash} date(s))`);
      for (const d of dates) {
        run(
          `INSERT INTO session (master_module_id, professor_id, room_id, date, start_min, end_min, status, is_demo)
           VALUES (?,?,?,?,?,?,'PREVUE',0)`,
          Number(mm.lastInsertRowid), profId, room.id, d, e.s0, e.s1,
        );
        addBusy(room.id, d, e.s0, e.s1);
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
