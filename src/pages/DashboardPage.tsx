/**
 * Dashboard — bandeau officiel de l'établissement (logo, année
 * universitaire), messages urgents (avis urgents du portail), état de
 * la base + compteurs du jeu de données + conflits à résoudre.
 */
import { useEffect, useState } from 'react';
import {
  Alert,
  Card,
  Descriptions,
  Skeleton,
  Space,
  Statistic,
  Tag,
  Typography,
  message,
} from 'antd';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  NotificationOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { api, errorMessage, hasApi } from '../api/client';
import { TodaySessionsCard } from '../components/TodaySessionsCard';
import type {
  AppContext,
  AppInfo,
  ConflictSummary,
  DbStatus,
  PortalAnnouncementRow,
} from '../../shared/types';

const { Title, Text } = Typography;

const COUNT_KEYS = [
  'academicYear', 'semester', 'timeSlot', 'room',
  'master', 'professor', 'module', 'masterModule', 'session', 'demo',
] as const;

/** Blason générique (balance de la justice) — emblème du bandeau. */
function FacultyEmblem(): React.JSX.Element {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="30" fill="#B8912F" />
      <circle cx="32" cy="32" r="26" fill="#0B3D6E" />
      <g
        stroke="#F5D76E"
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="32" y1="14" x2="32" y2="44" />
        <line x1="18" y1="20" x2="46" y2="20" />
        <circle cx="32" cy="14" r="2.4" fill="#F5D76E" />
        <path d="M18 20 L12 33 M18 20 L24 33" />
        <path d="M12 33 A6.4 6.4 0 0 0 24 33 Z" fill="#F5D76E" stroke="none" />
        <path d="M46 20 L40 33 M46 20 L52 33" />
        <path d="M40 33 A6.4 6.4 0 0 0 52 33 Z" fill="#F5D76E" stroke="none" />
        <line x1="24" y1="48" x2="40" y2="48" />
        <line x1="27" y1="44" x2="37" y2="44" />
      </g>
    </svg>
  );
}

export function DashboardPage(): React.JSX.Element {
  const { t } = useTranslation();
  const [status, setStatus] = useState<DbStatus | null>(null);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [ctx, setCtx] = useState<AppContext | null>(null);
  const [urgent, setUrgent] = useState<PortalAnnouncementRow[]>([]);
  const [conflicts, setConflicts] = useState<ConflictSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!hasApi()) {
      setLoading(false);
      return;
    }
    void Promise.allSettled([
      api().dbStatus(),
      api().appInfo(),
      api().timetable.summary(),
      api().appContext(),
      api().webportal.announcements(),
    ]).then(([statusRes, infoRes, conflictRes, ctxRes, annRes]) => {
      if (statusRes.status === 'fulfilled') setStatus(statusRes.value);
      else void message.error(errorMessage(statusRes.reason));
      if (infoRes.status === 'fulfilled') setInfo(infoRes.value);
      else void message.error(errorMessage(infoRes.reason));
      if (
        conflictRes.status === 'fulfilled' &&
        conflictRes.value.ok
      ) {
        setConflicts(conflictRes.value.data);
      } else {
        void message.error(
          conflictRes.status === 'fulfilled'
            ? errorMessage(conflictRes.value)
            : errorMessage(conflictRes.reason),
        );
      }
      if (ctxRes.status === 'fulfilled' && ctxRes.value.ok) {
        setCtx(ctxRes.value.data);
      }
      if (annRes.status === 'fulfilled' && annRes.value.ok) {
        setUrgent(
          annRes.value.data.filter(
            (a) => a.is_urgent === 1 && a.is_active === 1,
          ),
        );
      }
      setLoading(false);
    });
  }, []);

  if (loading) return <Skeleton active />;

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      {/* Bandeau officiel de l'établissement */}
      <Card
        styles={{ body: { padding: '18px 24px' } }}
        style={{
          background: 'linear-gradient(135deg, #0B3D6E 0%, #14539A 100%)',
          border: 'none',
        }}
      >
        <Space size={20} align="center" style={{ width: '100%' }}>
          <FacultyEmblem />
          <div>
            <Title
              level={4}
              style={{ color: '#fff', margin: 0 }}
              dir="rtl"
              lang="ar"
            >
              {t('dashboard.facultyAr')}
            </Title>
            <Text strong style={{ color: '#E8EEF7', fontSize: 15 }}>
              {t('dashboard.faculty')}
            </Text>
            <div>
              <Text style={{ color: '#B9C9DE', fontSize: 12 }}>
                {t('dashboard.university')}
              </Text>
            </div>
          </div>
          <Tag
            color="gold"
            style={{
              marginInlineStart: 'auto',
              fontSize: 15,
              padding: '4px 14px',
              fontWeight: 600,
            }}
          >
            {t('dashboard.year')} {ctx?.academicYear ?? '—'}
          </Tag>
        </Space>
      </Card>

      {/* Messages urgents du portail */}
      <Card
        size="small"
        title={
          <Space>
            <NotificationOutlined
              style={{ color: urgent.length > 0 ? '#DC2626' : '#16A34A' }}
            />
            {t('dashboard.urgent')}
            {urgent.length > 0 && <Tag color="red">{urgent.length}</Tag>}
          </Space>
        }
        style={
          urgent.length > 0
            ? { borderLeft: '3px solid #DC2626' }
            : undefined
        }
      >
        {urgent.length === 0 ? (
          <Text type="secondary">{t('dashboard.noUrgent')}</Text>
        ) : (
          <Space direction="vertical" style={{ width: '100%' }} size={8}>
            {urgent.map((a) => (
              <Alert
                key={a.id}
                type="error"
                showIcon
                message={
                  <span dir="auto">
                    {a.title_fr}
                    <span style={{ color: '#94a3b8', fontWeight: 400 }}>
                      {' '}
                      — {a.published_at.slice(0, 16)}
                    </span>
                  </span>
                }
                description={
                  <div>
                    <div dir="auto">{a.body_fr}</div>
                    {a.body_ar && (
                      <div
                        dir="rtl"
                        lang="ar"
                        style={{ color: '#475569', fontSize: 13 }}
                      >
                        {a.title_ar} — {a.body_ar}
                      </div>
                    )}
                  </div>
                }
              />
            ))}
          </Space>
        )}
      </Card>

      {/* Séances du jour — en cours d'abord, puis à venir */}
      <TodaySessionsCard />

      {status && !status.ok && (
        <Alert
          type="error"
          showIcon
          message={t('db.error')}
          description={status.error}
        />
      )}

      {status?.ok && (
        <Card title={t('db.statusTitle')}>
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Space wrap>
              <Tag color="green">{t('db.ok')}</Tag>
              <Statistic title={t('db.tableCount')} value={status.tableCount} />
            </Space>
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label={t('db.path')}>
                {status.dbPath}
              </Descriptions.Item>
              <Descriptions.Item label={t('db.migrations')}>
                {status.appliedMigrations.join(', ') || '—'}
              </Descriptions.Item>
            </Descriptions>
          </Space>
        </Card>
      )}

      {conflicts && (
        <Card
          title={
            <Space>
              <WarningOutlined
                style={{ color: conflicts.total > 0 ? '#DC2626' : '#16A34A' }}
              />
              {t('dashboard.conflicts')}
            </Space>
          }
          style={
            conflicts.total > 0 ? { borderLeft: '3px solid #DC2626' } : undefined
          }
          extra={<Link to="/emplois-du-temps">{t('dashboard.conflictsLink')}</Link>}
        >
          <Space wrap size="large">
            <Statistic
              title={t('dashboard.conflicts')}
              value={conflicts.total}
              valueStyle={
                conflicts.total > 0 ? { color: '#DC2626' } : undefined
              }
            />
            {(
              ['ROOM', 'PROFESSOR', 'MASTER', 'GROUP', 'EXTERNAL'] as const
            ).map((kind) =>
              conflicts.byKind[kind] > 0 ? (
                <Statistic
                  key={kind}
                  title={t(`dashboard.byKind.${kind}`)}
                  value={conflicts.byKind[kind]}
                />
              ) : null,
            )}
          </Space>
        </Card>
      )}

      {status?.ok && (
        <Card title={t('db.seedTitle')}>
          <Space wrap size="large">
            {COUNT_KEYS.map((key) => (
              <Statistic
                key={key}
                title={t(`counts.${key}`)}
                value={status.counts[key]}
              />
            ))}
          </Space>
        </Card>
      )}

      {info && (
        <Card title={t('info.title')} size="small">
          <Descriptions column={2} size="small">
            <Descriptions.Item label={t('info.appVersion')}>
              {info.appVersion}
            </Descriptions.Item>
            <Descriptions.Item label={t('info.electron')}>
              {info.electronVersion}
            </Descriptions.Item>
            <Descriptions.Item label={t('info.chrome')}>
              {info.chromeVersion}
            </Descriptions.Item>
            <Descriptions.Item label={t('info.node')}>
              {info.nodeVersion}
            </Descriptions.Item>
          </Descriptions>
        </Card>
      )}
    </Space>
  );
}
