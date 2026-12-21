/**
 * Marque is_fixed=1 sur les séances issues du fichier « برمجة الحصص » du
 * responsable (grille hebdo : jour × créneau × salle → prof - master - semestre).
 * Usage : node scripts/mark-fixed-sessions.mjs <dbPath> [--apply]
 * Sans --apply : rapport de correspondance uniquement.
 */
import { DatabaseSync } from 'node:sqlite';

const dbPath = process.argv[2];
const APPLY = process.argv.includes('--apply');
if (!dbPath) { console.error('usage: mark-fixed-sessions.mjs <db> [--apply]'); process.exit(1); }

// weekday 0=lun..5=sam ; slot = start_min ; room = indice du libellé ligne
// masters : jeton extrait → fonction de correspondance (name, ordinal, ta)
const TOK = {
  'المساطر': { name: 'المساطر القانونية' },
  'المنازعات م': { name: 'المنازعات المدنية' },     // « المنازعات م 3 » = المدنية
  'المنازعات.م': { name: 'المنازعات المدنية' },
  'المنازعات': { name: 'المنازعات المدنية' },        // « المنازعات 3 » samedi
  'ق.المنازعات': { name: 'قانون المنازعات' },
  'ق,المنازعات': { name: 'قانون المنازعات' },
  'ق المنازعات': { name: 'قانون المنازعات' },
  'ق. المنازعات': { name: 'قانون المنازعات' },
  'العقدية': { name: 'المنازعات العقدية' },
  'الجمركي': { name: 'النظام الجمركي' },
  'الجنائي': { name: 'القانون الجنائي' },
  'الإداري': { name: 'العلوم الإدارية' },
  'العقار': { name: 'الدراسات العقارية' },
  'التجارة': { name: 'قوانين التجارة' },
  'المقارن': { name: 'القانون المقارن' },
  'المهن': { name: 'المهن القانونية' },
  'حقوق الإنسان': { name: 'حقوق الإنسان' },
  'الاستثمار': { name: 'قانون الاستثمار' },
  'المدني': { name: 'القانون المدني' },
};

// [weekday, start_min, room_label, master_tokens[], semester, ta_flag, raw]
const CELLS = [
  // ---- Lundi (0) ----
  [0, 960, 'م7', ['المساطر'], 1, 0, 'سعاد - المساطر 1'],
  [0, 840, 'م7', ['المساطر'], 1, 0, 'العطاوي - المساطر 1'],
  [0, 600, 'م7', ['المنازعات م'], 1, 0, 'نائلة - المنازعات م 1'],
  [0, 480, 'م7', ['الجمركي'], 1, 0, 'الطالعي - الجمركي 1'],
  [0, 840, 'م8', ['الجمركي'], 3, 0, 'العماري - الجمركي 3'],
  [0, 720, 'م8', ['العقدية'], 1, 0, 'الطاشي - العقدية 1'],
  [0, 600, 'م8', ['الجنائي'], 1, 0, 'بنحدو - الجنائي 1'],
  // ---- Mardi (1) ----
  [1, 960, 'ق1', ['ق,المنازعات'], 3, 1, 'الحسناوي - ق,المنازعات3 - ع.م'],
  [1, 840, 'ق2', ['الإداري'], 3, 0, 'الحسناوي - الإداري 3'],
  [1, 720, 'ق - 4', ['الإداري'], 3, 0, 'لزرق - الإداري 3'],
  [1, 720, 'م - 2', ['العقار'], 3, 0, 'العماري - العقار 3'],
  [1, 840, 'م7', ['الجنائي'], 3, 0, 'سعاد - الجنائي 3'],
  [1, 720, 'م7', ['التجارة'], 3, 0, 'الصروخ - التجارة 3'],
  [1, 600, 'م7', ['المساطر'], 3, 0, 'الشدادي - المساطر3'],
  [1, 600, 'م8', ['الجنائي'], 1, 0, 'الغومرتي - الجنائي 1'],
  // ---- Mercredi (2) ----
  [2, 960, 'ق - 1', ['ق.المنازعات'], 3, 0, 'تميم - ق.المنازعات3'],
  [2, 720, 'م - 3', ['المهن'], 3, 0, 'البغيل - م, المهن 3'],
  [2, 600, 'م - 3', ['المنازعات.م'], 3, 0, 'جردان - المنازعات.م3'],
  [2, 960, 'م - 4', ['المقارن'], 3, 0, 'كوثر - المقارن 3'],
  [2, 840, 'م7', ['الجمركي'], 3, 0, 'سعاد - الجمركي 3'],
  [2, 720, 'م7', ['الإداري'], 3, 0, 'الأزرق - الإداري3'],
  [2, 600, 'م7', ['المساطر'], 3, 0, 'البختي - المساطر 3'],
  [2, 840, 'م8', ['المساطر'], 1, 0, 'البختي - المساطر 1'],
  [2, 600, 'م8', ['الإداري'], 3, 0, 'المساوي - الإداري 3'],
  // ---- Jeudi (3) ----
  [3, 840, 'ق - 1', ['الاستثمار'], 3, 0, 'آمال - الاستثمار 3'],
  [3, 720, 'ق - 1', ['المنازعات.م'], 3, 0, 'الغومرتي - المنازعات.م3'],
  [3, 720, 'ق - 4', ['المساطر'], 1, 0, 'الغشام - المساطر 1'],
  [3, 840, 'م7', ['المساطر'], 3, 0, 'سعاد - المساطر 3'],
  [3, 720, 'م7', ['المقارن'], 3, 0, 'خيي - المقارن 3'],
  [3, 600, 'م7', ['ق. المنازعات'], 3, 0, 'هناء - ق. المنازعات3'],
  [3, 840, 'م8', ['المساطر'], 1, 0, 'الغشام - المساطر 1'],
  [3, 720, 'م8', ['الإداري'], 3, 0, 'صباح - الإداري 3'],
  [3, 600, 'م8', ['الإداري'], 3, 0, 'صباح - الإداري 3'],
  // ---- Vendredi (4) ----
  [4, 960, 'ق - ج', ['ق المنازعات'], 3, 0, 'الصدقي - ق المنازعات 3'],
  [4, 600, 'ق - 4', ['حقوق الإنسان'], 1, 0, 'الأزرق - حقوق الإنسان1'],
  [4, 840, 'م - 1', ['الجمركي'], 3, 0, 'الصروخ - الجمركي 3'],
  [4, 960, 'م - 5', ['الجمركي'], 3, 0, 'أشركي - الجمركي 3'],
  [4, 960, 'م - 7', ['المنازعات م', 'المدني'], 3, 0, 'اللواح - المنازعات م 3+ المدني3'],
  [4, 840, 'م - 7', ['المنازعات م', 'المدني'], 3, 0, 'اللواح - المنازعات م 3+ المدني3'],
  [4, 600, 'م - 7', ['الإداري'], 3, 0, 'الخمال - الإداري 3'],
  [4, 960, 'م - 8', ['الجنائي'], 3, 0, 'حازين - الجنائي 3'],
  [4, 840, 'م - 8', ['الجنائي'], 3, 0, 'حازين - الجنائي 3'],
  [4, 600, 'م - 8', ['العقار'], 3, 0, 'القلعي - العقار 3'],
  // ---- Samedi (5) ----
  [5, 720, 'ق - 1', ['العقار'], 3, 0, 'العقار 3'],
  [5, 600, 'ق - 1', ['العقار'], 3, 0, 'العقار 3'],
  [5, 960, 'م - 1', ['ق.المنازعات'], 3, 0, 'الغشام - ق.المنازعات3'],
  [5, 840, 'م - 1', ['ق.المنازعات'], 3, 0, 'عبد المؤمن - ق.المنازعات3'],
  [5, 840, 'م - 3', ['المهن'], 3, 0, 'الغشام - م. المهن 3'],
  [5, 960, 'م7', ['العقار'], 3, 0, 'آمال العقار 3'],
  [5, 840, 'م7', ['العقار'], 1, 0, 'آمال - العقار 1'],
  [5, 720, 'م7', ['المساطر'], 3, 0, 'السكتاني - المساطر 3'],
  [5, 600, 'م7', ['المساطر'], 3, 0, 'السكتاني - المساطر 3'],
  [5, 960, 'م8', ['المنازعات'], 3, 0, 'الغشام - المنازعات 3'],
  [5, 840, 'م8', ['المنازعات'], 3, 0, 'البقالي - المنازعات 3'],
  [5, 720, 'م8', ['الجمركي'], 3, 0, 'عصام - الجمركي 3'],
  [5, 600, 'م8', ['الجمركي'], 3, 0, 'عصام - الجمركي 3'],
];

const db = new DatabaseSync(dbPath);
const masters = db.prepare(
  `SELECT m.id, m.name, m.temps_amenage, sem.ordinal
     FROM master m LEFT JOIN semester sem ON sem.id = m.semester_id
    WHERE m.status = 'ACTIF'`,
).all();

const report = [];
let totalMarked = 0;

for (const [wd, startMin, room, tokens, sem, ta, raw] of CELLS) {
  for (const tok of tokens) {
    const rule = TOK[tok];
    if (!rule) { report.push({ raw, tok, status: 'JETON INCONNU' }); continue; }
    // Candidats master : nom contient le motif + semestre ; TA imposé si cellule « ع.م »
    const cands = masters.filter(
      (m) => m.name.includes(rule.name) && m.ordinal === sem && (ta ? m.temps_amenage === 1 : true),
    );
    // Séances au créneau : weekday SQLite %w : 0=dim → notre wd+1
    const matches = db.prepare(
      `SELECT s.id, s.date, s.start_min, mm.master_id, r.name AS room
         FROM session s JOIN master_module mm ON mm.id = s.master_module_id
         JOIN room r ON r.id = s.room_id
        WHERE mm.master_id IN (${cands.map(() => '?').join(',') || 'NULL'})
          AND s.status != 'ANNULEE'
          AND CAST(strftime('%w', s.date) AS INTEGER) = ?
          AND s.start_min = ?`,
    ).all(...cands.map((c) => c.id), wd + 1, startMin);

    const masterIds = [...new Set(matches.map((m) => m.master_id))];
    const mNames = masterIds.map((id) => masters.find((m) => m.id === id)?.name);
    report.push({
      raw, tok, weekday: wd, slot: startMin,
      sessions: matches.length,
      masters: mNames,
      rooms: [...new Set(matches.map((m) => m.room))],
      status: matches.length === 0 ? '⚠ AUCUNE SÉANCE' : 'OK',
    });
    if (APPLY && matches.length) {
      const r = db.prepare(
        `UPDATE session SET is_fixed = 1 WHERE id IN (${matches.map(() => '?').join(',')})`,
      ).run(...matches.map((m) => m.id));
      totalMarked += r.changes;
    }
  }
}

console.log(APPLY ? `=== APPLIQUÉ : ${totalMarked} séances marquées is_fixed=1 ===\n` : '=== SIMULATION (rien écrit) ===\n');
for (const r of report) {
  const flag = r.status === 'OK' ? '✓' : '⚠';
  console.log(
    `${flag} [${['Lun','Mar','Mer','Jeu','Ven','Sam'][r.weekday]} ${String(Math.floor(r.slot/60)).padStart(2,'0')}:00] ${r.raw}` +
    `\n    → ${r.sessions ?? '-'} séance(s) · ${(r.masters ?? []).join(' | ') ?? r.status}` +
    (r.rooms?.length ? ` · salles: ${r.rooms.join(',')}` : ''),
  );
}
const warn = report.filter((r) => r.status !== 'OK');
console.log(`\nRésumé : ${report.length} recherches, ${warn.length} sans correspondance.`);
if (warn.length) console.log('À vérifier : ' + warn.map((w) => w.raw).join(' ; '));
db.close();
