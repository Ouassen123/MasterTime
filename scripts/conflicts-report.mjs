// Rapport des conflits de planning (professeur / salle / master), groupés par professeur,
// avec des créneaux de remplacement libres. Lecture seule.
// Usage : node scripts/conflicts-report.mjs <chemin-db> <dossier-sortie>
import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const db = new DatabaseSync(process.argv[2], { readOnly: true });
const outDir = process.argv[3] ?? '.';
const q = (sql, ...a) => db.prepare(sql).all(...a);

const DAYS = ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const wd = (iso) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;

const rows = q(
  `SELECT s.id, s.date, s.start_min, s.end_min, s.room_id, s.professor_id, s.master_module_id mm,
          m.id master_id, m.name master_name, m.temps_amenage ta, m.semester_id sem, mo.name module_name,
          p.full_name prof, r.name room_name, r.is_active room_active
     FROM session s
     JOIN master_module x ON x.id = s.master_module_id
     JOIN master m ON m.id = x.master_id
     JOIN module mo ON mo.id = x.module_id
     JOIN professor p ON p.id = s.professor_id
     JOIN room r ON r.id = s.room_id
    WHERE s.status != 'ANNULEE'`,
);
const licence = q('SELECT room_id, weekday, start_min, end_min FROM external_occupancy');
const rooms = q('SELECT id, name, capacity FROM room WHERE is_active = 1 ORDER BY capacity');
const windows = q('SELECT weekday, start_min, end_min FROM time_slot');

// patterns hebdomadaires : un par (master_module, jour, horaire, salle, prof)
const patterns = new Map();
for (const r of rows) {
  const k = `${r.mm}|${wd(r.date)}|${r.start_min}|${r.end_min}|${r.room_id}|${r.professor_id}`;
  if (!patterns.has(k)) patterns.set(k, { ...r, day: wd(r.date), dates: [], ids: [] });
  patterns.get(k).dates.push(r.date);
  patterns.get(k).ids.push(r.id);
}
const P = [...patterns.values()];
const ov = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;

// index par date pour la détection
const byDate = new Map();
for (const r of rows) {
  if (!byDate.has(r.date)) byDate.set(r.date, []);
  byDate.get(r.date).push(r);
}

// conflits : paires de séances qui se chevauchent le même jour (même prof / même salle active / même master)
const conflictsOf = new Map(); // pattern key -> Set(raison)
const keyOf = (r) => `${r.mm}|${wd(r.date)}|${r.start_min}|${r.end_min}|${r.room_id}|${r.professor_id}`;
const pairs = new Map(); // "kA||kB|kind" -> {a,b,kind,dates}
for (const list of byDate.values()) {
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (!ov(a.start_min, a.end_min, b.start_min, b.end_min)) continue;
      const kinds = [];
      if (a.professor_id === b.professor_id) kinds.push('PROF');
      if (a.room_id === b.room_id && a.room_active && b.room_active) kinds.push('SALLE');
      if (a.master_id === b.master_id && a.mm !== b.mm) kinds.push('MASTER');
      for (const kind of kinds) {
        const ka = keyOf(a), kb = keyOf(b);
        const [x, y] = ka < kb ? [ka, kb] : [kb, ka];
        const pk = `${x}||${y}|${kind}`;
        if (!pairs.has(pk)) pairs.set(pk, { ka: x, kb: y, kind, dates: new Set() });
        pairs.get(pk).dates.add(a.date);
      }
    }
  }
}

// « mobile » = séance déplaçable : on déplace la plus récente (id master le plus grand, puis temps aménagé)
const rank = (p) => p.master_id * 10 + (p.ta ? 5 : 0);
const movers = new Map(); // key -> {pattern, against:[...]}
for (const pr of pairs.values()) {
  const a = patterns.get(pr.ka), b = patterns.get(pr.kb);
  const [mv, other] = rank(a) >= rank(b) ? [a, b] : [b, a];
  const k = keyOf({ ...mv, date: mv.dates[0] });
  if (!movers.has(k)) movers.set(k, { p: mv, against: [] });
  movers.get(k).against.push({ kind: pr.kind, other, nDates: pr.dates.size });
}

// créneaux alternatifs
const busyRoom = (roomId, dates, s, e, ignore) => {
  for (const d of dates) {
    for (const r of byDate.get(d) ?? []) {
      if (ignore.has(r.id)) continue;
      if (r.room_id === roomId && r.room_active && ov(s, e, r.start_min, r.end_min)) return true;
    }
    const w = wd(d);
    if (licence.some((l) => l.room_id === roomId && l.weekday === w && ov(s, e, l.start_min, l.end_min))) return true;
  }
  return false;
};
const busyWho = (field, id, dates, s, e, ignore) => {
  for (const d of dates)
    for (const r of byDate.get(d) ?? []) {
      if (ignore.has(r.id)) continue;
      if (r[field] === id && ov(s, e, r.start_min, r.end_min)) return true;
    }
  return false;
};
function alternatives(p) {
  const ignore = new Set(p.ids);
  const dur = p.end_min - p.start_min;
  const out = [];
  for (let day = 0; day < 6; day++) {
    const ws = windows.filter((w) => w.weekday === day).map((w) => [w.start_min, w.end_min]);
    if (p.ta) ws.push(day === 5 ? [480, 1260] : [1080, 1290]);
    // dates réelles du pattern déplacées sur le nouveau jour (même semaine)
    const dates = p.dates.map((d) => {
      const t = new Date(`${d}T00:00:00Z`);
      t.setUTCDate(t.getUTCDate() + (day - p.day));
      return t.toISOString().slice(0, 10);
    });
    for (const [w0, w1] of ws) {
      for (let s = w0; s + dur <= w1; s += 30) {
        const e = s + dur;
        if (busyWho('professor_id', p.professor_id, dates, s, e, ignore)) continue;
        if (busyWho('master_id', p.master_id, dates, s, e, ignore)) continue;
        const free = rooms.filter((r) => !busyRoom(r.id, dates, s, e, ignore)).slice(0, 2);
        if (!free.length) continue;
        out.push({ day, s, e, rooms: free.map((r) => r.name), score: Math.abs(day - p.day) * 600 + Math.abs(s - p.start_min) });
      }
    }
  }
  return out.sort((a, b) => a.score - b.score).slice(0, 3);
}

// regroupement par professeur
const byProf = new Map();
for (const { p, against } of movers.values()) {
  if (!byProf.has(p.prof)) byProf.set(p.prof, []);
  byProf.get(p.prof).push({ p, against, alts: alternatives(p) });
}
const kindLabel = { PROF: 'professeur déjà occupé', SALLE: 'salle déjà occupée', MASTER: 'même master, même horaire' };
const lines = ['# Conflits de planning à résoudre', '', `Généré le ${new Date().toISOString().slice(0, 10)} — ${movers.size} cours à déplacer, ${byProf.size} professeurs concernés.`, '',
  'Chaque cours ci-dessous est en collision avec un autre (cours plus ancien ou document officiel). Les créneaux proposés sont libres sur TOUTES les semaines concernées (professeur, master, salle, cours de licence).', ''];
const csv = ['\uFEFFProfesseur;Master;Semestre;Temps aménagé;Module;Jour actuel;Horaire actuel;Salle actuelle;Nb semaines;Problème;En collision avec;Proposition 1;Proposition 2;Proposition 3'];
for (const [prof, list] of [...byProf.entries()].sort((a, b) => b[1].length - a[1].length)) {
  lines.push(`## ${prof} — ${list.length} cours`, '');
  for (const { p, against, alts } of list.sort((a, b) => a.p.day - b.p.day || a.p.start_min - b.p.start_min)) {
    const why = [...new Set(against.map((x) => kindLabel[x.kind]))].join(' + ');
    const withWho = against.slice(0, 2).map((x) => `${x.other.module_name} (${x.other.master_name}, ${DAYS[x.other.day]} ${hhmm(x.other.start_min)})`).join(' ; ');
    lines.push(`- **${p.module_name}** — ${p.master_name}${p.ta ? ' (temps aménagé)' : ''} S${p.sem}`);
    lines.push(`  - Actuel : ${DAYS[p.day]} ${hhmm(p.start_min)}–${hhmm(p.end_min)}, ${p.room_name} (${p.dates.length} semaines)`);
    lines.push(`  - Problème : ${why} — avec ${withWho}`);
    lines.push(alts.length ? `  - Propositions : ${alts.map((a) => `${DAYS[a.day]} ${hhmm(a.s)}–${hhmm(a.e)} (${a.rooms.join(' / ')})`).join(' • ')}` : '  - Propositions : aucune plage libre pour toutes les semaines — à décider avec la faculté');
    csv.push([
      prof, p.master_name, `S${p.sem}`, p.ta ? 'oui' : 'non', p.module_name, DAYS[p.day], `${hhmm(p.start_min)}-${hhmm(p.end_min)}`,
      p.room_name, p.dates.length, why, withWho,
      ...[0, 1, 2].map((i) => (alts[i] ? `${DAYS[alts[i].day]} ${hhmm(alts[i].s)}-${hhmm(alts[i].e)} (${alts[i].rooms.join(' / ')})` : '')),
    ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';'));
  }
  lines.push('');
}
writeFileSync(path.join(outDir, 'CONFLITS-A-RESOUDRE.md'), lines.join('\n'), 'utf8');
writeFileSync(path.join(outDir, 'CONFLITS-A-RESOUDRE.csv'), csv.join('\n'), 'utf8');
console.log(JSON.stringify({ cours: movers.size, professeurs: byProf.size, sansProposition: [...movers.values()].filter((m) => !alternatives(m.p).length).length }));
