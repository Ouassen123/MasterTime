/**
 * Séances du jour pour le Tableau de bord, classées par priorité horaire :
 * 1. EN COURS maintenant (surlignées, « fin dans X min »),
 * 2. À VENIR (la plus proche d'abord, « dans X min »),
 * 3. TERMINÉES (repliées),
 * 4. annulées / reportées (en dernier, grisées).
 * L'heure courante se met à jour toutes les 30 s ; les données toutes les 5 min.
 */
import { useEffect, useMemo, useState } from 'react';
import { Badge, Card, Collapse, Empty, Space, Table, Tag, Typography, message } from 'antd';
import { ClockCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { Link } from 'react-router-dom';
import { api, errorMessage, hasApi } from '../api/client';
import { masterLabel } from './AddSessionModal';
import { minToHHMM } from './SessionDrawer';
import type { SessionRow } from '../../shared/types';

const { Text } = Typography;

const AR_DAYS = ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];

function nowMin(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function mondayOf(d: dayjs.Dayjs): dayjs.Dayjs {
  return d.subtract((d.day() + 6) % 7, 'day').startOf('day');
}

export function TodaySessionsCard(): React.JSX.Element {
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(nowMin());
  const [today, setToday] = useState(dayjs().format('YYYY-MM-DD'));

  useEffect(() => {
    const tick = setInterval(() => {
      setNow(nowMin());
      setToday(dayjs().format('YYYY-MM-DD'));
    }, 30_000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!hasApi()) {
      setLoading(false);
      return;
    }
    const load = (): void => {
      void api()
        .timetable.week({ weekStart: mondayOf(dayjs(today)).format('YYYY-MM-DD') })
        .then((r) => {
          if (r.ok) setRows(r.data);
          else void message.error(errorMessage(r));
        })
        .catch((e) => void message.error(errorMessage(e)))
        .finally(() => setLoading(false));
    };
    load();
    const refresh = setInterval(load, 5 * 60_000);
    return () => clearInterval(refresh);
  }, [today]);

  const groups = useMemo(() => {
    const day = rows
      .filter((s) => s.date === today)
      .sort((a, b) => a.start_min - b.start_min || a.master.name.localeCompare(b.master.name, 'ar'));
    const live = (s: SessionRow): boolean =>
      s.effective_status !== 'ANNULEE' && s.effective_status !== 'REPORTEE';
    return {
      all: day.length,
      ongoing: day.filter((s) => live(s) && s.start_min <= now && now < s.end_min),
      upcoming: day.filter((s) => live(s) && s.start_min > now),
      done: day.filter((s) => live(s) && s.end_min <= now),
      off: day.filter((s) => !live(s)),
    };
  }, [rows, today, now]);

  const columns = (kind: 'ongoing' | 'upcoming' | 'done' | 'off') => [
    {
      title: 'Horaire',
      width: 170,
      render: (_: unknown, s: SessionRow) => (
        <Space direction="vertical" size={0}>
          <Text strong>
            {minToHHMM(s.start_min)}–{minToHHMM(s.end_min)}
          </Text>
          {kind === 'ongoing' && (
            <Text type="success" style={{ fontSize: 12 }}>
              fin dans {s.end_min - now} min
            </Text>
          )}
          {kind === 'upcoming' && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              dans {s.start_min - now >= 60
                ? `${Math.floor((s.start_min - now) / 60)} h ${String((s.start_min - now) % 60).padStart(2, '0')}`
                : `${s.start_min - now} min`}
            </Text>
          )}
        </Space>
      ),
    },
    {
      title: 'Master',
      render: (_: unknown, s: SessionRow) => (
        <Space size={4} wrap>
          <span>{masterLabel(s.master)}</span>
        </Space>
      ),
    },
    { title: 'Module', render: (_: unknown, s: SessionRow) => s.module.name },
    { title: 'Professeur', render: (_: unknown, s: SessionRow) => s.professor.full_name },
    { title: 'Salle', width: 90, render: (_: unknown, s: SessionRow) => s.room.name },
    {
      title: '',
      width: 120,
      render: (_: unknown, s: SessionRow) => (
        <Space size={4} wrap>
          {s.effective_status === 'ANNULEE' && <Tag color="red">Annulée</Tag>}
          {s.effective_status === 'REPORTEE' && <Tag color="gold">Reportée</Tag>}
          {s.is_fixed === 1 && <Tag color="blue">🔒</Tag>}
        </Space>
      ),
    },
  ];

  const table = (
    kind: 'ongoing' | 'upcoming' | 'done' | 'off',
    data: SessionRow[],
    rowStyle?: React.CSSProperties,
  ): React.JSX.Element => (
    <Table
      size="small"
      pagination={false}
      rowKey="id"
      showHeader={false}
      dataSource={data}
      columns={columns(kind)}
      onRow={(s: SessionRow) => ({
        style: { ...(s.is_fixed === 1 && kind !== 'ongoing' ? { background: '#fdf3c0' } : {}), ...rowStyle },
      })}
    />
  );

  const d = dayjs(today);

  return (
    <Card
      size="small"
      loading={loading}
      title={
        <Space wrap>
          <ClockCircleOutlined />
          Séances du jour — {AR_DAYS[(d.day() + 6) % 7]} {d.format('DD/MM/YYYY')}
          <Tag color="blue">{minToHHMM(now)}</Tag>
          {groups.ongoing.length > 0 && <Tag color="green">{groups.ongoing.length} en cours</Tag>}
          {groups.upcoming.length > 0 && <Tag>{groups.upcoming.length} à venir</Tag>}
        </Space>
      }
      extra={<Link to="/agenda">Ouvrir l’Agenda</Link>}
    >
      {groups.all === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Aucune séance aujourd’hui" />
      ) : (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div>
            <Space style={{ marginBottom: 4 }}>
              <Badge status="processing" color="#16A34A" />
              <Text strong style={{ color: '#15803D' }}>
                En cours maintenant ({groups.ongoing.length})
              </Text>
            </Space>
            {groups.ongoing.length === 0 ? (
              <div style={{ color: '#94a3b8', paddingInlineStart: 4 }}>— aucune séance en cours</div>
            ) : (
              table('ongoing', groups.ongoing, { background: '#dcfce7' })
            )}
          </div>

          <div>
            <Space style={{ marginBottom: 4 }}>
              <Badge status="default" color="#2563EB" />
              <Text strong style={{ color: '#1D4ED8' }}>
                À venir aujourd’hui ({groups.upcoming.length})
              </Text>
            </Space>
            {groups.upcoming.length === 0 ? (
              <div style={{ color: '#94a3b8', paddingInlineStart: 4 }}>— plus de séance à venir</div>
            ) : (
              table('upcoming', groups.upcoming)
            )}
          </div>

          {(groups.done.length > 0 || groups.off.length > 0) && (
            <Collapse
              ghost
              size="small"
              items={[
                ...(groups.done.length > 0
                  ? [
                      {
                        key: 'done',
                        label: `Terminées (${groups.done.length})`,
                        children: table('done', groups.done, { opacity: 0.65 }),
                      },
                    ]
                  : []),
                ...(groups.off.length > 0
                  ? [
                      {
                        key: 'off',
                        label: `Annulées / reportées (${groups.off.length})`,
                        children: table('off', groups.off, { opacity: 0.6 }),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </Space>
      )}
    </Card>
  );
}
