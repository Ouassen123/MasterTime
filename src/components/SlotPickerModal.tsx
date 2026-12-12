/**
 * SlotPickerModal — choisit un nouveau créneau pour une séance existante
 * (déplacer / reporter / approuver un report) : ne propose que les (jour,
 * horaire, salle) où salle + professeur + master sont libres (cours fixes de
 * licence et de master exclus), semaine par semaine. Salles et amphithéâtres
 * libres sont listés séparément.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Empty, Input, Modal, Select, Space, Spin, Tag, Typography, message } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { api, errorMessage } from '../api/client';
import { minToHHMM } from './SessionDrawer';
import type { ProposedSlot, SuggestedSlot } from '../../shared/types';

const { Text } = Typography;
const AR_DAYS = ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
const mondayOf = (d: Dayjs): Dayjs => d.subtract((d.day() + 6) % 7, 'day');

export type SlotMode = 'move' | 'postpone' | 'approve';

export interface SlotTarget {
  id: number;
  label: string;
  professor: string;
  date: string;
  start_min: number;
  end_min: number;
  room_name: string;
}

const TEXT: Record<SlotMode, { title: string; ok: string; reason: boolean }> = {
  move: { title: 'Changer le créneau', ok: 'Confirmer le changement', reason: false },
  postpone: { title: 'Reporter la séance', ok: 'Confirmer le report', reason: true },
  approve: { title: 'Choisir le créneau du report', ok: 'Approuver avec ce créneau', reason: false },
};

export function SlotPickerModal(props: {
  target: SlotTarget | null;
  mode: SlotMode;
  onClose: () => void;
  onPick: (slot: ProposedSlot, reason: string) => Promise<void>;
}): React.JSX.Element {
  const { target, mode, onClose, onPick } = props;
  const [week, setWeek] = useState<Dayjs>(() => mondayOf(dayjs()));
  const [slots, setSlots] = useState<SuggestedSlot[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<SuggestedSlot | null>(null);
  const [roomId, setRoomId] = useState<number | undefined>();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const cfg = TEXT[mode];

  useEffect(() => {
    if (!target) return;
    const base = dayjs(target.date);
    setWeek(mondayOf(base.isBefore(dayjs()) ? dayjs() : base));
    setPicked(null);
    setRoomId(undefined);
    setReason('');
  }, [target]);

  const load = useCallback(() => {
    if (!target) return;
    setLoading(true);
    setPicked(null);
    setRoomId(undefined);
    void api()
      .timetable.suggestSlots({
        week_start: week.format('YYYY-MM-DD'),
        session_id: target.id,
        master_module_id: 0,
        min_date: dayjs().format('YYYY-MM-DD'),
      })
      .then((r) => (r.ok ? setSlots(r.data) : void message.error(errorMessage(r))))
      .catch((e) => void message.error(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [target, week]);

  useEffect(load, [load]);

  const byDay = new Map<string, SuggestedSlot[]>();
  for (const s of slots ?? []) byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]);

  const isAmphi = (name: string): boolean => /^amphi/i.test(name);
  const roomOptions = (s: SuggestedSlot) => {
    const opt = (r: SuggestedSlot['rooms'][number]) => ({
      value: r.room_id,
      label: `${r.name}${r.capacity != null ? ` (${r.capacity} places)` : ''}`,
    });
    return [
      { label: 'Amphithéâtres libres', options: s.rooms.filter((r) => isAmphi(r.name)).map(opt) },
      { label: 'Salles libres', options: s.rooms.filter((r) => !isAmphi(r.name)).map(opt) },
    ].filter((g) => g.options.length > 0);
  };

  const needReason = cfg.reason && reason.trim().length === 0;

  return (
    <Modal
      open={target != null}
      width={700}
      title={`${cfg.title} — ${target?.label ?? ''}`}
      onCancel={onClose}
      footer={[
        <Button key="c" onClick={onClose}>
          Annuler
        </Button>,
        <Button
          key="ok"
          type="primary"
          loading={saving}
          disabled={!picked || roomId == null || needReason}
          onClick={() => {
            if (!picked || roomId == null) return;
            setSaving(true);
            void onPick(
              { date: picked.date, start_min: picked.start_min, end_min: picked.end_min, room_id: roomId },
              reason.trim(),
            ).finally(() => setSaving(false));
          }}
        >
          {cfg.ok}
        </Button>,
      ]}
    >
      <Space direction="vertical" style={{ width: '100%' }} size={10}>
        {target && (
          <Text type="secondary">
            Séance actuelle : {target.professor} — {target.date} {minToHHMM(target.start_min)}–{minToHHMM(target.end_min)},{' '}
            {target.room_name}
          </Text>
        )}
        <Space>
          <Button icon={<LeftOutlined />} onClick={() => setWeek((w) => w.subtract(7, 'day'))} />
          <Text strong>Semaine du {week.format('DD/MM/YYYY')}</Text>
          <Button icon={<RightOutlined />} onClick={() => setWeek((w) => w.add(7, 'day'))} />
        </Space>
        {loading ? (
          <Spin />
        ) : !slots || slots.length === 0 ? (
          <Empty description="Aucun créneau libre cette semaine — essayez la semaine suivante" />
        ) : (
          <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 8, padding: 8 }}>
            {[...byDay.entries()].map(([date, list]) => (
              <div key={date} style={{ marginBottom: 8 }}>
                <Text strong>
                  {AR_DAYS[(new Date(`${date}T00:00:00`).getDay() + 6) % 7]}{' '}
                  <span style={{ color: '#64748b' }}>{dayjs(date).format('DD/MM')}</span>
                </Text>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                  {list.map((s) => (
                    <Tag.CheckableTag
                      key={`${s.date}|${s.start_min}`}
                      checked={picked === s}
                      onChange={() => {
                        setPicked(picked === s ? null : s);
                        setRoomId(undefined);
                      }}
                      style={{ border: '1px solid #cbd5e1', padding: '4px 10px' }}
                    >
                      {minToHHMM(s.start_min)}–{minToHHMM(s.end_min)} · {s.rooms.length} salle{s.rooms.length > 1 ? 's' : ''}
                    </Tag.CheckableTag>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        {picked && (
          <Space>
            <Text strong>Salle / amphi libre</Text>
            <Select
              style={{ minWidth: 260 }}
              placeholder="Choisir"
              value={roomId}
              onChange={setRoomId}
              options={roomOptions(picked)}
            />
          </Space>
        )}
        {cfg.reason && (
          <Input.TextArea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Motif du report (obligatoire) — ex. demande du délégué, absence du professeur…"
          />
        )}
      </Space>
    </Modal>
  );
}
