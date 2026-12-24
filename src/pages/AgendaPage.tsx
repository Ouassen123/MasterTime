/**
 * AgendaPage — « Agenda du jour » : les séances de tous les masters pour une
 * journée, pour suivre le travail du jour (qui a cours, où, avec qui) et
 * agir vite : reporter / changer le créneau / ajouter une séance.
 * Même garde-fous que l'Espace délégués : créneaux proposés uniquement libres
 * (salle + prof + master), publication sur le portail à la confirmation.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  DatePicker,
  Empty,
  Popconfirm,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  DeleteOutlined,
  LeftOutlined,
  PlusOutlined,
  RightOutlined,
} from '@ant-design/icons';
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
import type { MasterRow, ProfessorRow, SessionRow } from '../../shared/types';

const { Title, Text } = Typography;
const AR_DAYS = ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
const mondayOf = (d: Dayjs): Dayjs => d.subtract((d.day() + 6) % 7, 'day');

export function AgendaPage(): React.JSX.Element {
  const [masters, setMasters] = useState<MasterRow[]>([]);
  const [professors, setProfessors] = useState<ProfessorRow[]>([]);
  const [day, setDay] = useState<Dayjs>(() => dayjs());
  const [regime, setRegime] = useState<'all' | 'normal' | 'amenage'>('all');
  const [masterId, setMasterId] = useState<number | undefined>();
  const [weekRows, setWeekRows] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  useEffect(() => setSelected([]), [day, regime, masterId, reload]);
  const [addOpen, setAddOpen] = useState(false);
  const [job, setJob] = useState<{ s: SessionRow; mode: SlotMode } | null>(null);

  useEffect(() => {
    if (!hasApi()) return;
    void api().masters.list().then((r) => (r.ok ? setMasters(r.data) : void message.error(errorMessage(r))));
    void api().professors.list().then((r) => r.ok && setProfessors(r.data));
  }, []);

  const week = mondayOf(day);
  const weekStr = week.format('YYYY-MM-DD');
  useEffect(() => {
    if (!hasApi()) return;
    setLoading(true);
    void api()
      .timetable.week({ weekStart: weekStr })
      .then((r) => {
        if (r.ok) setWeekRows(r.data);
        else void message.error(errorMessage(r));
      })
      .catch((e) => void message.error(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [weekStr, reload]);

  const dayStr = day.format('YYYY-MM-DD');
  const sessions = useMemo(
    () =>
      weekRows
        .filter(
          (s) =>
            s.date === dayStr &&
            (masterId == null || s.master.id === masterId) &&
            (regime === 'all' ||
              (regime === 'amenage' ? s.master.temps_amenage === 1 : s.master.temps_amenage !== 1)),
        )
        .sort((a, b) => a.start_min - b.start_min || a.master.name.localeCompare(b.master.name, 'ar')),
    [weekRows, dayStr, masterId, regime],
  );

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
          Agenda du jour — جدول اليوم
        </Title>
        <Text type="secondary">
          Toutes les séances du jour, tous masters confondus : suivez qui a cours, où et avec qui,
          et agissez directement (report, changement de créneau, ajout).
        </Text>
      </div>

      <Card size="small">
        <Space wrap>
          <Button icon={<LeftOutlined />} onClick={() => setDay((d) => d.subtract(1, 'day'))} />
          <DatePicker allowClear={false} value={day} onChange={(d) => d && setDay(d)} />
          <Button icon={<RightOutlined />} onClick={() => setDay((d) => d.add(1, 'day'))} />
          <Button onClick={() => setDay(dayjs())}>Aujourd'hui</Button>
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
            style={{ minWidth: 300 }}
            popupMatchSelectWidth={false}
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Tous les masters"
            value={masterId}
            onChange={setMasterId}
            options={masterOptions}
          />
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>
            Ajouter une séance
          </Button>
        </Space>
      </Card>

      <Card
        size="small"
        title={`Séances du ${AR_DAYS[(day.day() + 6) % 7]} ${day.format('DD/MM/YYYY')} — ${sessions.length} séance${sessions.length > 1 ? 's' : ''}`}
      >
        {loading ? (
          <Spin />
        ) : sessions.length === 0 ? (
          <Empty description="Aucune séance ce jour" />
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
                title: 'Horaire',
                render: (_: unknown, s: SessionRow) => `${minToHHMM(s.start_min)}–${minToHHMM(s.end_min)}`,
              },
              {
                title: 'Master',
                render: (_: unknown, s: SessionRow) => (
                  <Space size={4} wrap>
                    <span>{s.master.name}</span>
                    {s.master.level && <Tag>{s.master.level}</Tag>}
                    {s.master.temps_amenage === 1 && <Tag color="purple">Temps aménagé</Tag>}
                  </Space>
                ),
              },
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
                    {(s.status === 'PREVUE' || s.status === 'REPORTEE') && s.is_fixed !== 1 && (
                      <>
                        <Button size="small" type="primary" ghost onClick={() => setJob({ s, mode: 'postpone' })}>
                          Reporter
                        </Button>
                        <Button size="small" onClick={() => setJob({ s, mode: 'move' })}>
                          Changer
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

      <AddSessionModal
        masterId={null}
        masters={masters}
        open={addOpen}
        weekStart={week}
        defaultDay={day.format('YYYY-MM-DD')}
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
