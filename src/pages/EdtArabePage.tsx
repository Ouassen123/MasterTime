/**
 * EdtArabePage — vue « emploi du temps » au format officiel de la faculté
 * (même gabarit que les feuilles Excel / edt.html du portail) :
 * برنامج توزيع الحصص + en-tête (ماستر / السداسي / السنة الجامعية / المنسق)
 * puis tableau الوحدة | الأستاذ | اليوم | التوقيت | القاعة.
 *
 * Une feuille par master pour la semaine choisie ; filtres Semestre /
 * Professeur / Master. Avec un prof seul, chaque feuille ne montre que
 * ses séances (dans chacun de ses masters).
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
  DatePicker,
  Empty,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  DeleteOutlined,
  LeftOutlined,
  PlusOutlined,
  PrinterOutlined,
  RightOutlined,
} from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { api, errorMessage, hasApi } from '../api/client';
import { AddSessionModal } from '../components/AddSessionModal';
import { SlotPickerModal, type SlotMode } from '../components/SlotPickerModal';
import { BulkDeleteBar } from '../components/BulkDeleteBar';
import {
  applySessionSlot,
  isDeletable,
  removeSession,
  toggleSessionFixed,
} from '../components/session-slot-actions';
import { minToHHMM, SessionDrawer } from '../components/SessionDrawer';
import type {
  ContextSemesters,
  MasterRow,
  ProfessorRow,
  Room,
  SessionRow,
} from '../../shared/types';

const { Text } = Typography;

const AR_DAYS = [
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
  'الأحد',
];
const AR_ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع'];

/** Jour de la semaine (0=lun) d'une date ISO 'YYYY-MM-DD'. */
function weekdayOf(iso: string): number {
  return (new Date(`${iso}T00:00:00`).getDay() + 6) % 7;
}

/** Nom de salle traduit (même logique que MT.arRoom du portail). */
function arRoom(name: string): string {
  return String(name || '')
    .replace(/Salle/g, 'القاعة')
    .replace(/Amphi/g, 'المدرج')
    .replace(/Annexe/g, 'الملحقة')
    .trim();
}

/** Lundi ISO de la semaine contenant `d`. */
function mondayOf(d: Dayjs): Dayjs {
  return d.subtract((d.day() + 6) % 7, 'day');
}

interface Sheet {
  master: MasterRow;
  rows: SessionRow[];
}

export function EdtArabePage(): React.JSX.Element {
  const [loading, setLoading] = useState(true);
  const [ctx, setCtx] = useState<ContextSemesters | null>(null);
  const [masters, setMasters] = useState<MasterRow[]>([]);
  const [professors, setProfessors] = useState<ProfessorRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  /** Incrémenté après chaque mutation → rechargement des feuilles. */
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  /** Séance ouverte dans le drawer (clic sur une ligne du tableau). */
  const [drawerSessionId, setDrawerSessionId] = useState<number | null>(null);
  /** Modal « ajouter une séance » ; `addMasterId` = feuille pré-sélectionnée. */
  const [addOpen, setAddOpen] = useState(false);
  /** Séance à reporter / changer (créneaux libres proposés). */
  const [slotJob, setSlotJob] = useState<{ s: SessionRow; mode: SlotMode } | null>(null);
  const [addMasterId, setAddMasterId] = useState<number | null>(null);

  /** Régime : tous / temps normal / temps aménagé (الزمن الميسر) seul. */
  const [regime, setRegime] = useState<'all' | 'normal' | 'amenage'>('all');
  const [semesterId, setSemesterId] = useState<number | undefined>(undefined);
  const [professorId, setProfessorId] = useState<number | undefined>(undefined);
  const [masterId, setMasterId] = useState<number | undefined>(undefined);
  const [weekStart, setWeekStart] = useState<Dayjs>(() => mondayOf(dayjs()));
  /** Nombre de semaines affichées à partir de `weekStart` (semaine + suivantes). */
  const [weeksCount, setWeeksCount] = useState(1);

  // --- Référentiels ---------------------------------------------------------
  useEffect(() => {
    if (!hasApi()) {
      setLoading(false);
      return;
    }
    const notify = (err: unknown): void => void message.error(errorMessage(err));
    void api()
      .contextSemesters()
      .then((r) => {
        if (r.ok) {
          setCtx(r.data);
          // Semestre par défaut : celui de l'année la plus récente, ordinal min.
          const years = [...r.data.academicYears].sort(
            (a, b) => b.id - a.id,
          );
          const yId = years[0]?.id;
          const sems = r.data.semesters
            .filter((s) => s.academic_year_id === yId)
            .sort((a, b) => a.ordinal - b.ordinal);
          setSemesterId(sems[0]?.id);
        } else notify(r);
      })
      .catch(notify);
    void api()
      .masters.list()
      .then((r) => (r.ok ? setMasters(r.data) : notify(r)))
      .catch(notify);
    void api()
      .professors.list()
      .then((r) => (r.ok ? setProfessors(r.data) : notify(r)))
      .catch(notify);
    void api()
      .rooms.list()
      .then((r) => (r.ok ? setRooms(r.data) : notify(r)))
      .catch(notify);
  }, []);

  // --- Séances de la semaine (filtres IPC : master + prof) ------------------
  useEffect(() => {
    if (!hasApi()) return;
    setLoading(true);
    const notify = (err: unknown): void => void message.error(errorMessage(err));
    void Promise.all(
      Array.from({ length: weeksCount }, (_, i) =>
        api().timetable.week({
          weekStart: weekStart.add(i * 7, 'day').format('YYYY-MM-DD'),
          masterId,
          professorId,
        }),
      ),
    )
      .then((results) => {
        const bad = results.find((r) => !r.ok);
        if (bad && !bad.ok) notify(bad);
        else
          setSessions(
            results.flatMap((r) => (r.ok ? r.data : [])),
          );
      })
      .catch(notify)
      .finally(() => setLoading(false));
  }, [weekStart, weeksCount, masterId, professorId, reloadKey]);

  useEffect(() => setSelected([]), [weekStart, weeksCount, masterId, professorId, semesterId, regime]);

  // Masters proposés dans le filtre : ceux du semestre choisi.
  const semesterMasters = useMemo(
    () =>
      masters.filter(
        (m) =>
          (semesterId == null || m.semester_id === semesterId) &&
          (regime === 'all' ||
            (regime === 'amenage' ? m.temps_amenage === 1 : m.temps_amenage !== 1)),
      ),
    [masters, semesterId, regime],
  );

  // --- Une feuille par master ayant des séances cette semaine ---------------
  const sheets = useMemo<Sheet[]>(() => {
    const allowed = new Set(semesterMasters.map((m) => m.id));
    const byMaster = new Map<number, SessionRow[]>();
    for (const s of sessions) {
      if (!allowed.has(s.master.id)) continue;
      const list = byMaster.get(s.master.id) ?? [];
      list.push(s);
      byMaster.set(s.master.id, list);
    }
    const out: Sheet[] = [];
    for (const [id, rows] of byMaster) {
      const master = semesterMasters.find((m) => m.id === id);
      if (!master) continue;
      rows.sort(
        (a, b) => a.date.localeCompare(b.date) || a.start_min - b.start_min,
      );
      out.push({ master, rows });
    }
    return out.sort((a, b) => a.master.name.localeCompare(b.master.name, 'ar'));
  }, [sessions, semesterMasters]);

  const allDeletable = useMemo(
    () => sheets.flatMap((sh) => sh.rows.filter(isDeletable).map((s) => s.id)),
    [sheets],
  );

  /** Gèle / libère une séance (migration 0014) puis recharge. */
  const toggleFixed = async (s: SessionRow): Promise<void> => {
    if (await toggleSessionFixed(s)) setReloadKey((k) => k + 1);
  };

  const semesterOf = (m: MasterRow): string => {
    const sem = ctx?.semesters.find((s) => s.id === m.semester_id);
    return sem ? (AR_ORDINALS[sem.ordinal - 1] ?? sem.label) : '—';
  };

  const th: React.CSSProperties = {
    border: '1px solid #94a3b8',
    padding: '6px 8px',
    background: '#e2e8f0',
    fontWeight: 700,
  };
  const td: React.CSSProperties = {
    border: '1px solid #cbd5e1',
    padding: '6px 8px',
    verticalAlign: 'top',
  };

  return (
    <div>
      <Card size="small" style={{ marginBottom: 12 }}>
        <Space wrap>
          <Text strong>Semestre</Text>
          <Select
            style={{ minWidth: 170 }}
            allowClear
            placeholder="Tous"
            value={semesterId}
            onChange={(v) => {
              setSemesterId(v);
              setMasterId(undefined);
            }}
            options={(ctx?.semesters ?? []).map((s) => ({
              value: s.id,
              label: `${s.label} · S${s.ordinal}`,
            }))}
          />
          <Text strong>Régime</Text>
          <Select
            style={{ width: 190 }}
            value={regime}
            onChange={(v) => {
              setRegime(v);
              setMasterId(undefined);
            }}
            options={[
              { value: 'all', label: 'Tous' },
              { value: 'normal', label: 'Temps normal' },
              { value: 'amenage', label: 'الزمن الميسر seul' },
            ]}
          />
          <Text strong>Professeur</Text>
          <Select
            style={{ minWidth: 240 }}
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Tous"
            value={professorId}
            onChange={setProfessorId}
            options={professors.map((p) => ({
              value: p.id,
              label: p.full_name,
            }))}
          />
          <Text strong>Master</Text>
          <Select
            style={{ minWidth: 280 }}
            popupMatchSelectWidth={false}
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Tous"
            value={masterId}
            onChange={setMasterId}
            options={semesterMasters.map((m) => ({
              value: m.id,
              label: `${m.code} — ${m.name}${m.temps_amenage ? ' (temps aménagé)' : ''}`,
            }))}
          />
          <Button
            icon={<LeftOutlined />}
            onClick={() => setWeekStart((w) => w.subtract(7, 'day'))}
          />
          <DatePicker
            picker="week"
            value={weekStart}
            allowClear={false}
            onChange={(d) => d && setWeekStart(mondayOf(d))}
          />
          <Button
            icon={<RightOutlined />}
            onClick={() => setWeekStart((w) => w.add(7, 'day'))}
          />
          <Select
            style={{ width: 190 }}
            value={weeksCount}
            onChange={setWeeksCount}
            options={[1, 2, 3, 4, 6, 8, 12].map((n) => ({
              value: n,
              label: n === 1 ? 'Cette semaine' : `Semaine + ${n - 1} suivante${n > 2 ? 's' : ''}`,
            }))}
          />
          <Button
            icon={<PrinterOutlined />}
            onClick={() => window.print()}
          >
            Imprimer
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              setAddMasterId(masterId ?? null);
              setAddOpen(true);
            }}
          >
            Ajouter une séance
          </Button>
        </Space>
      </Card>

      {!loading && sheets.length > 0 && (
        <Space style={{ marginBottom: 8 }} wrap>
          <Checkbox
            checked={allDeletable.length > 0 && allDeletable.every((id) => selected.includes(id))}
            indeterminate={selected.length > 0 && !allDeletable.every((id) => selected.includes(id))}
            onChange={(e) => setSelected(e.target.checked ? allDeletable : [])}
          >
            تحديد الكل (Tout sélectionner)
          </Checkbox>
          <BulkDeleteBar
            rtl
            ids={selected}
            onClear={() => setSelected([])}
            onDone={() => setReloadKey((k) => k + 1)}
          />
        </Space>
      )}

      {loading ? (
        <Spin />
      ) : sheets.length === 0 ? (
        <Empty description="Aucune séance cette semaine pour ces filtres" />
      ) : (
        sheets.map(({ master, rows }) => (
          <Card
            key={master.id}
            size="small"
            style={{ marginBottom: 16 }}
            styles={{ body: { direction: 'rtl' } }}
          >
            <div dir="rtl" style={{ fontFamily: 'inherit' }}>
              <h2
                style={{
                  textAlign: 'center',
                  margin: '4px 0 10px',
                  fontWeight: 800,
                }}
              >
                برنامج توزيع الحصص
              </h2>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '4px 18px',
                  fontSize: 13,
                  marginBottom: 8,
                }}
              >
                <span>
                  <b>ماستر :</b> {master.name}
                </span>
                <span>
                  <b>السداسي :</b> {semesterOf(master)}
                </span>
                <span>
                  <b>السنة الجامعية :</b> {master.academic_year_label}
                </span>
                <span>
                  <b>المنسق :</b> {master.responsible_name ?? '—'}
                </span>
                <span>
                  <b>{weeksCount > 1 ? 'الفترة :' : 'الأسبوع :'}</b>{' '}
                  {weekStart.format('DD/MM/YYYY')}
                  {weeksCount > 1 &&
                    ` → ${weekStart.add(weeksCount * 7 - 1, 'day').format('DD/MM/YYYY')}`}
                </span>
                <Button
                  size="small"
                  type="primary"
                  ghost
                  icon={<PlusOutlined />}
                  onClick={() => {
                    setAddMasterId(master.id);
                    setAddOpen(true);
                  }}
                >
                  إضافة حصة
                </Button>
              </div>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: 13,
                }}
              >
                <thead>
                  <tr>
                    <th style={{ ...th, width: 32 }}>
                      <Checkbox
                        checked={rows.filter(isDeletable).length > 0 && rows.filter(isDeletable).every((s) => selected.includes(s.id))}
                        disabled={rows.filter(isDeletable).length === 0}
                        onChange={(e) => {
                          const ids = rows.filter(isDeletable).map((s) => s.id);
                          setSelected((cur) => e.target.checked ? [...new Set([...cur, ...ids])] : cur.filter((id) => !ids.includes(id)));
                        }}
                      />
                    </th>
                    <th style={th}>الوحدة</th>
                    <th style={th}>الأستاذ</th>
                    <th style={th}>اليوم</th>
                    <th style={th}>التوقيت</th>
                    <th style={th}>القاعة</th>
                    <th style={th}>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s, idx) => (
                    <Fragment key={s.id}>
                    {weeksCount > 1 &&
                      (idx === 0 ||
                        mondayOf(dayjs(rows[idx - 1].date)).format('YYYY-MM-DD') !==
                          mondayOf(dayjs(s.date)).format('YYYY-MM-DD')) && (
                        <tr>
                          <td
                            colSpan={7}
                            style={{
                              ...td,
                              background: '#f1f5f9',
                              fontWeight: 700,
                              textAlign: 'center',
                            }}
                          >
                            الأسبوع : {mondayOf(dayjs(s.date)).format('DD/MM/YYYY')}
                          </td>
                        </tr>
                      )}
                    <tr
                      style={{
                        cursor: 'pointer',
                        background: s.is_fixed === 1 ? '#fdf3c0' : undefined,
                      }}
                      title="Cliquer pour modifier"
                      onClick={() => setDrawerSessionId(s.id)}
                    >
                      <td style={{ ...td, textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selected.includes(s.id)}
                          disabled={!isDeletable(s)}
                          onChange={(e) => setSelected((cur) => e.target.checked ? [...cur, s.id] : cur.filter((id) => id !== s.id))}
                        />
                      </td>
                      <td
                        style={{
                          ...td,
                          textDecoration:
                            s.effective_status === 'ANNULEE'
                              ? 'line-through'
                              : 'none',
                        }}
                      >
                        {s.module.name}
                        {s.effective_status === 'ANNULEE' && (
                          <Tag color="red" style={{ marginInlineStart: 6 }}>
                            ملغاة
                          </Tag>
                        )}
                        {s.effective_status === 'REPORTEE' && (
                          <Tag color="gold" style={{ marginInlineStart: 6 }}>
                            مؤجلة
                          </Tag>
                        )}
                        {s.is_fixed === 1 && (
                          <Tag color="blue" style={{ marginInlineStart: 6 }}>
                            مثبتة 🔒
                          </Tag>
                        )}
                      </td>
                      <td style={td}>{s.professor.full_name}</td>
                      <td style={td}>
                        {AR_DAYS[weekdayOf(s.date)]}{' '}
                        <span style={{ color: '#64748b' }}>
                          {s.date.split('-').reverse().join('/').slice(0, 5)}
                        </span>
                      </td>
                      <td style={td}>
                        {minToHHMM(s.start_min)}–{minToHHMM(s.end_min)}
                      </td>
                      <td style={td}>{arRoom(s.room.name)}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                        <Space size={4}>
                          {(s.status === 'PREVUE' || s.status === 'REPORTEE') &&
                            s.is_fixed !== 1 && (
                              <>
                                <Button size="small" onClick={() => setSlotJob({ s, mode: 'postpone' })}>
                                  تأجيل
                                </Button>
                                <Button size="small" onClick={() => setSlotJob({ s, mode: 'move' })}>
                                  تغيير
                                </Button>
                              </>
                            )}
                          <Button
                            size="small"
                            type="text"
                            title={
                              s.is_fixed === 1
                                ? 'فك التثبيت (rendre modifiable)'
                                : 'تثبيت (geler le créneau)'
                            }
                            onClick={() => toggleFixed(s)}
                          >
                            {s.is_fixed === 1 ? '🔒' : '🔓'}
                          </Button>
                          {s.is_fixed !== 1 && s.status !== 'REALISEE' && (
                            <Popconfirm
                              title="حذف الحصة ؟"
                              okText="حذف"
                              cancelText="إلغاء"
                              okButtonProps={{ danger: true }}
                              onConfirm={async () => {
                                if (await removeSession(s.id)) setReloadKey((k) => k + 1);
                              }}
                            >
                              <Button
                                size="small"
                                type="text"
                                danger
                                icon={<DeleteOutlined />}
                                title="حذف"
                              />
                            </Popconfirm>
                          )}
                        </Space>
                      </td>
                    </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))
      )}

      {/* Drawer d'édition — modifier / déplacer / annuler une séance ; les
          créneaux proposés respectent la garde BR-10 + salles libres. */}
      <SessionDrawer
        sessionId={drawerSessionId}
        rooms={rooms}
        professors={professors}
        onClose={() => setDrawerSessionId(null)}
        onChanged={() => setReloadKey((k) => k + 1)}
      />

      <SlotPickerModal
        mode={slotJob?.mode ?? 'move'}
        target={
          slotJob
            ? {
                id: slotJob.s.id,
                label: `${slotJob.s.module.name} — ${slotJob.s.master.name}`,
                professor: slotJob.s.professor.full_name,
                date: slotJob.s.date,
                start_min: slotJob.s.start_min,
                end_min: slotJob.s.end_min,
                room_name: slotJob.s.room.name,
              }
            : null
        }
        onClose={() => setSlotJob(null)}
        onPick={async (slot, reason) => {
          if (!slotJob) return;
          const ok = await applySessionSlot(
            slotJob.mode === 'approve' ? 'move' : slotJob.mode,
            { id: slotJob.s.id, roomId: slotJob.s.room.id },
            slot,
            reason,
          );
          if (ok) {
            setSlotJob(null);
            setReloadKey((k) => k + 1);
          }
        }}
      />

      <AddSessionModal
        masterId={addOpen ? addMasterId : null}
        open={addOpen && addMasterId == null}
        masters={semesterMasters}
        weekStart={weekStart}
        professors={professors}
        onClose={() => setAddOpen(false)}
        onCreated={() => setReloadKey((k) => k + 1)}
      />
    </div>
  );
}
