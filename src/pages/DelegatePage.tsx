/**
 * DelegatePage — « Espace responsable de master » : écran simple pour traiter les
 * demandes des délégués de classe.
 *
 * 1. Choisir le master et la semaine.
 * 2. Voir les séances de la semaine ; pour chacune : « Reporter » ou « Changer le
 *    créneau » → l'app propose uniquement les créneaux libres (jour, horaire,
 *    salles ET amphis libres, professeur et master disponibles).
 * 3. « Séance supplémentaire / rattrapage » → même principe pour une nouvelle séance.
 * 4. Tableau des salles/amphis libres de la semaine pour répondre vite au délégué.
 * Toute modification confirmée est publiée sur le portail (app mobile des profs).
 */
import { useEffect, useMemo, useState } from 'react';
import { Button, Card, DatePicker, Empty, Popconfirm, Select, Space, Spin, Table, Tag, Tooltip, Typography, message } from 'antd';
import { DeleteOutlined, LeftOutlined, PlusOutlined, RightOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { api, errorMessage, hasApi } from '../api/client';
import { AddSessionModal } from '../components/AddSessionModal';
import { minToHHMM } from '../components/SessionDrawer';
import { SlotPickerModal, type SlotMode } from '../components/SlotPickerModal';
import { BulkDeleteBar } from '../components/BulkDeleteBar';
import {
  applySessionSlot,
  isDeletable,
  removeSession,
  toggleSessionFixed,
} from '../components/session-slot-actions';
import type { FreeRoomsGrid, MasterRow, ProfessorRow, SessionRow } from '../../shared/types';

const { Title, Text } = Typography;
const AR_DAYS = ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
const dayIdx = (iso: string): number => (new Date(`${iso}T00:00:00`).getDay() + 6) % 7;
const mondayOf = (d: Dayjs): Dayjs => d.subtract((d.day() + 6) % 7, 'day');
const isAmphi = (n: string): boolean => /^amphi/i.test(n);

export function DelegatePage(): React.JSX.Element {
  const [masters, setMasters] = useState<MasterRow[]>([]);
  const [professors, setProfessors] = useState<ProfessorRow[]>([]);
  const [masterId, setMasterId] = useState<number | undefined>();
  const [regime, setRegime] = useState<'all' | 'normal' | 'amenage'>('all');
  const [week, setWeek] = useState<Dayjs>(() => mondayOf(dayjs()));
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [grid, setGrid] = useState<FreeRoomsGrid | null>(null);
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [job, setJob] = useState<{ s: SessionRow; mode: SlotMode } | null>(null);

  useEffect(() => {
    if (!hasApi()) return;
    void api().masters.list().then((r) => (r.ok ? setMasters(r.data) : void message.error(errorMessage(r))));
    void api().professors.list().then((r) => r.ok && setProfessors(r.data));
  }, []);

  const weekStr = week.format('YYYY-MM-DD');
  useEffect(() => {
    if (!hasApi() || masterId == null) return;
    setLoading(true);
    void Promise.all([
      api().timetable.week({ weekStart: weekStr, masterId }),
      api().timetable.freeRooms({
        week_start: weekStr,
        duration_min: 120,
        // Temps aménagé : créneaux du soir inclus.
        evening: masters.find((m) => m.id === masterId)?.temps_amenage === 1,
      }),
    ])
      .then(([w, f]) => {
        if (w.ok) setSessions([...w.data].sort((a, b) => a.date.localeCompare(b.date) || a.start_min - b.start_min));
        else void message.error(errorMessage(w));
        setGrid(f.ok ? f.data : null);
      })
      .catch((e) => void message.error(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [masterId, weekStr, reload, masters]);

  useEffect(() => setSelected([]), [masterId, weekStr, reload]);

  const master = masters.find((m) => m.id === masterId);
  const masterOptions = useMemo(
    () =>
      masters
        .filter((m) => regime === 'all' || (regime === 'amenage' ? m.temps_amenage === 1 : m.temps_amenage !== 1))
        .sort((a, b) => a.name.localeCompare(b.name, 'ar'))
        .map((m) => ({
          value: m.id,
          label: `${m.name}${m.level ? ` — ${m.level}` : ''}${m.temps_amenage ? ' (temps aménagé)' : ''}`,
        })),
    [masters, regime],
  );

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <div>
        <Title level={3} style={{ marginBottom: 0 }}>
          Espace responsable de master
        </Title>
        <Text type="secondary">
          Traitez les demandes des délégués : l'app ne propose que des créneaux réellement libres (salle ou amphi,
          professeur, master).
        </Text>
      </div>

      <Card size="small">
        <Space wrap>
          <Text strong>Régime</Text>
          <Select
            style={{ width: 180 }}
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
          <Text strong>Master</Text>
          <Select
            style={{ minWidth: 380 }}
            popupMatchSelectWidth={false}
            showSearch
            optionFilterProp="label"
            placeholder="Choisir votre master"
            value={masterId}
            onChange={setMasterId}
            options={masterOptions}
          />
          <Button icon={<LeftOutlined />} onClick={() => setWeek((w) => w.subtract(7, 'day'))} />
          <DatePicker picker="week" allowClear={false} value={week} onChange={(d) => d && setWeek(mondayOf(d))} />
          <Button icon={<RightOutlined />} onClick={() => setWeek((w) => w.add(7, 'day'))} />
          <Button onClick={() => setWeek(mondayOf(dayjs()))}>Cette semaine</Button>
          <Button type="primary" icon={<PlusOutlined />} disabled={masterId == null} onClick={() => setAddOpen(true)}>
            Séance supplémentaire / rattrapage
          </Button>
        </Space>
      </Card>

      {masterId == null ? (
        <Empty description="Choisissez d'abord votre master" />
      ) : (
        <>
          <Card
            size="small"
            title={`Séances de la semaine du ${week.format('DD/MM/YYYY')} — ${master?.name ?? ''}`}
          >
            {loading ? (
              <Spin />
            ) : sessions.length === 0 ? (
              <Empty description="Aucune séance cette semaine pour ce master" />
            ) : (
              <>
              <BulkDeleteBar
                ids={selected}
                onClear={() => setSelected([])}
                onDone={() => setReload((k) => k + 1)}
              />
              <Table
                size="small"
                pagination={false}
                rowKey="id"
                dataSource={sessions}
                rowSelection={{
                  selectedRowKeys: selected,
                  onChange: (keys) => setSelected(keys as number[]),
                  getCheckboxProps: (s: SessionRow) => ({ disabled: !isDeletable(s) }),
                }}
                onRow={(s: SessionRow) => ({
                  style: s.is_fixed === 1 ? { background: '#fdf3c0' } : undefined,
                })}
                columns={[
                  {
                    title: 'Jour',
                    render: (_: unknown, s: SessionRow) => `${AR_DAYS[dayIdx(s.date)]} ${s.date.slice(8)}/${s.date.slice(5, 7)}`,
                  },
                  { title: 'Horaire', render: (_: unknown, s: SessionRow) => `${minToHHMM(s.start_min)}–${minToHHMM(s.end_min)}` },
                  { title: 'Module', render: (_: unknown, s: SessionRow) => s.module.name },
                  { title: 'Professeur', render: (_: unknown, s: SessionRow) => s.professor.full_name },
                  { title: 'Salle', render: (_: unknown, s: SessionRow) => s.room.name },
                  {
                    title: 'Statut',
                    render: (_: unknown, s: SessionRow) => (
                      <Space size={4} wrap>
                        {s.effective_status === 'ANNULEE' ? (
                          <Tag color="red">Annulée</Tag>
                        ) : s.effective_status === 'REPORTEE' ? (
                          <Tag color="gold">Reportée</Tag>
                        ) : s.effective_status === 'REALISEE' ? (
                          <Tag color="green">Réalisée</Tag>
                        ) : (
                          <Tag>Prévue</Tag>
                        )}
                        {s.is_fixed === 1 && <Tag color="blue">Fixée 🔒</Tag>}
                      </Space>
                    ),
                  },
                  {
                    title: 'Action',
                    render: (_: unknown, s: SessionRow) => (
                      <Space>
                        {(s.status === 'PREVUE' || s.status === 'REPORTEE') &&
                          s.is_fixed !== 1 && (
                            <>
                              <Button size="small" type="primary" ghost onClick={() => setJob({ s, mode: 'postpone' })}>
                                Reporter
                              </Button>
                              <Button size="small" onClick={() => setJob({ s, mode: 'move' })}>
                                Changer le créneau
                              </Button>
                            </>
                          )}
                        <Button
                          size="small"
                          type="text"
                          title={s.is_fixed === 1 ? 'Libérer le créneau' : 'Fixer le créneau'}
                          onClick={async () => {
                            if (await toggleSessionFixed(s)) setReload((k) => k + 1);
                          }}
                        >
                          {s.is_fixed === 1 ? '🔒' : '🔓'}
                        </Button>
                        {s.is_fixed !== 1 && s.status !== 'REALISEE' && (
                          <Popconfirm
                            title="Supprimer la séance ?"
                            okText="Supprimer"
                            cancelText="Annuler"
                            okButtonProps={{ danger: true }}
                            onConfirm={async () => {
                              if (await removeSession(s.id)) setReload((k) => k + 1);
                            }}
                          >
                            <Button
                              size="small"
                              type="text"
                              danger
                              icon={<DeleteOutlined />}
                              title="Supprimer la séance"
                            />
                          </Popconfirm>
                        )}
                      </Space>
                    ),
                  },
                ]}
              />
              </>
            )}
          </Card>

          <Card size="small" title="Salles et amphis libres cette semaine (créneaux de 2 h)">
            {!grid ? (
              <Spin />
            ) : (
              <Table
                size="small"
                pagination={false}
                rowKey="start_min"
                dataSource={grid.slots}
                columns={[
                  { title: 'Horaire', render: (_: unknown, sl: { start_min: number; end_min: number }) => `${minToHHMM(sl.start_min)}–${minToHHMM(sl.end_min)}` },
                  ...grid.days.map((d) => ({
                    title: `${AR_DAYS[dayIdx(d.date)]} ${d.date.slice(8)}/${d.date.slice(5, 7)}`,
                    render: (_: unknown, sl: { start_min: number }) => {
                      if (d.closed) return <Text type="secondary">fermé</Text>;
                      const rooms = grid.cells[`${d.date}|${sl.start_min}`] ?? [];
                      if (rooms.length === 0) return <Text type="secondary">—</Text>;
                      const amphis = rooms.filter((r) => isAmphi(r.name));
                      const salles = rooms.filter((r) => !isAmphi(r.name));
                      return (
                        <Tooltip title={rooms.map((r) => r.name).join(' · ')}>
                          <span>
                            {salles.length > 0 && <Tag color="blue">{salles.length} salle{salles.length > 1 ? 's' : ''}</Tag>}
                            {amphis.length > 0 && <Tag color="purple">{amphis.length} amphi{amphis.length > 1 ? 's' : ''}</Tag>}
                          </span>
                        </Tooltip>
                      );
                    },
                  })),
                ]}
              />
            )}
          </Card>
        </>
      )}

      <AddSessionModal
        masterId={addOpen ? (masterId ?? null) : null}
        weekStart={week}
        professors={professors}
        onClose={() => setAddOpen(false)}
        onCreated={() => setReload((k) => k + 1)}
      />
      <SlotPickerModal
        mode={job?.mode ?? 'move'}
        target={
          job
            ? {
                id: job.s.id,
                label: `${job.s.module.name}`,
                professor: job.s.professor.full_name,
                date: job.s.date,
                start_min: job.s.start_min,
                end_min: job.s.end_min,
                room_name: job.s.room.name,
              }
            : null
        }
        onClose={() => setJob(null)}
        onPick={async (slot, reason) => {
          if (!job) return;
          const ok = await applySessionSlot(
            job.mode === 'approve' ? 'move' : job.mode,
            { id: job.s.id, roomId: job.s.room.id },
            slot,
            reason,
          );
          if (ok) {
            setJob(null);
            setReload((k) => k + 1);
          }
        }}
      />
    </Space>
  );
}
