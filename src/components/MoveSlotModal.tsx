/**
 * MoveSlotModal — choix du créneau d'un report demandé par un prof :
 * propose uniquement les (jour, horaire, salle) où salle + prof + master/
 * groupes sont libres (cours fixes licence/master exclus), semaine par semaine.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Empty, Modal, Select, Space, Spin, Tag, Typography, message } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { api, errorMessage } from '../api/client';
import { minToHHMM } from './SessionDrawer';
import type { PortalRequestRow, ProposedSlot, SuggestedSlot } from '../../shared/types';

const { Text } = Typography;
const AR_DAYS = ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
const mondayOf = (d: Dayjs): Dayjs => d.subtract((d.day() + 6) % 7, 'day');

export function MoveSlotModal(props: {
  request: PortalRequestRow | null;
  onClose: () => void;
  onPick: (slot: ProposedSlot) => Promise<void>;
}): React.JSX.Element {
  const { request, onClose, onPick } = props;
  const [week, setWeek] = useState<Dayjs>(() => mondayOf(dayjs()));
  const [slots, setSlots] = useState<SuggestedSlot[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<SuggestedSlot | null>(null);
  const [roomId, setRoomId] = useState<number | undefined>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!request) return;
    const base = dayjs(request.session_date);
    setWeek(mondayOf(base.isBefore(dayjs()) ? dayjs() : base));
    setPicked(null);
    setRoomId(undefined);
  }, [request]);

  const load = useCallback(() => {
    if (!request) return;
    setLoading(true);
    setPicked(null);
    setRoomId(undefined);
    void api()
      .timetable.suggestSlots({ week_start: week.format('YYYY-MM-DD'), session_id: request.session_id, master_module_id: 0 })
      .then((r) => (r.ok ? setSlots(r.data) : void message.error(errorMessage(r))))
      .catch((e) => void message.error(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [request, week]);

  useEffect(load, [load]);

  const byDay = new Map<string, SuggestedSlot[]>();
  for (const s of slots ?? []) byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]);

  return (
    <Modal
      open={request != null}
      width={680}
      title={`Choisir le créneau du report — ${request?.professor_name ?? ''}`}
      onCancel={onClose}
      footer={[
        <Button key="c" onClick={onClose}>Annuler</Button>,
        <Button
          key="ok"
          type="primary"
          loading={saving}
          disabled={!picked || roomId == null}
          onClick={() => {
            if (!picked || roomId == null) return;
            setSaving(true);
            void onPick({ date: picked.date, start_min: picked.start_min, end_min: picked.end_min, room_id: roomId }).finally(() => setSaving(false));
          }}
        >
          Approuver avec ce créneau
        </Button>,
      ]}
    >
      <Space direction="vertical" style={{ width: '100%' }} size={10}>
        <Text type="secondary">
          Séance actuelle : {request?.session_label} — {request?.session_date} {request ? `${minToHHMM(request.session_start_min)}–${minToHHMM(request.session_end_min)}` : ''}
        </Text>
        <Space>
          <Button icon={<LeftOutlined />} onClick={() => setWeek((w) => w.subtract(7, 'day'))} />
          <Text strong>Semaine du {week.format('DD/MM/YYYY')}</Text>
          <Button icon={<RightOutlined />} onClick={() => setWeek((w) => w.add(7, 'day'))} />
        </Space>
        {loading ? (
          <Spin />
        ) : !slots || slots.length === 0 ? (
          <Empty description="Aucun créneau libre cette semaine — essayez la suivante" />
        ) : (
          <div style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 8, padding: 8 }}>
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
            <Text strong>Salle libre</Text>
            <Select
              style={{ minWidth: 220 }}
              placeholder="Choisir la salle"
              value={roomId}
              onChange={setRoomId}
              options={picked.rooms.map((r) => ({ value: r.room_id, label: `${r.name}${r.capacity != null ? ` (${r.capacity})` : ''}` }))}
            />
          </Space>
        )}
      </Space>
    </Modal>
  );
}
