/**
 * AddSessionModal — ajout assisté d'une séance depuis l'EDT arabe :
 * l'utilisateur choisit le module du master (+ prof + durée), le main
 * retourne uniquement les créneaux où TOUT est libre (salle vs séances
 * fixes licence/master `external_occupancy`, prof, groupes, jour ouvert),
 * puis l'utilisateur choisit jour + horaire + salle.
 *
 * À la confirmation : `sessions:create` applique la garde BR-10 en local
 * et rejoue la création sur le portail cloud (champ `portal` du résultat).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Empty,
  Modal,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
  message,
} from 'antd';
import { CalendarOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { api, errorMessage } from '../api/client';
import { minToHHMM } from './SessionDrawer';
import type {
  MasterModuleRow,
  MasterRow,
  ProfessorRow,
  SuggestedSlot,
} from '../../shared/types';

const { Text } = Typography;

const DURATIONS = [60, 90, 120, 180] as const;
const AR_DAYS = [
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
  'الأحد',
];

function weekdayOf(iso: string): number {
  return (new Date(`${iso}T00:00:00`).getDay() + 6) % 7;
}

export function AddSessionModal(props: {
  /** Master fixe (bouton d'une feuille) ou null = choix dans le modal. */
  masterId: number | null;
  /** Liste pour le choix interne quand `masterId` est null. */
  masters?: MasterRow[];
  /** `open` pilote la visibilité quand `masterId` est null. */
  open?: boolean;
  weekStart: Dayjs;
  professors: ProfessorRow[];
  onClose: () => void;
  /** Après une création réussie — le parent recharge ses feuilles. */
  onCreated: () => void;
}): React.JSX.Element {
  const {
    masterId,
    masters,
    open,
    weekStart,
    professors,
    onClose,
    onCreated,
  } = props;
  const [innerMasterId, setInnerMasterId] = useState<number | null>(null);
  const effMasterId = masterId ?? innerMasterId;

  const [modules, setModules] = useState<MasterModuleRow[]>([]);
  const [mmId, setMmId] = useState<number | undefined>(undefined);
  const [professorId, setProfessorId] = useState<number | undefined>(undefined);
  const [duration, setDuration] = useState<number>(120);
  const [loading, setLoading] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [slots, setSlots] = useState<SuggestedSlot[] | null>(null);
  const [picked, setPicked] = useState<SuggestedSlot | null>(null);
  const [roomId, setRoomId] = useState<number | undefined>(undefined);

  const mm = useMemo(
    () => modules.find((m) => m.id === mmId),
    [modules, mmId],
  );

  // Charge les modules du master à l'ouverture / changement de master.
  useEffect(() => {
    if (effMasterId == null) return;
    setModules([]);
    setMmId(undefined);
    setProfessorId(undefined);
    setDuration(120);
    setSlots(null);
    setPicked(null);
    setRoomId(undefined);
    setLoading(true);
    void api()
      .masters.get(effMasterId)
      .then((r) => {
        if (r.ok) setModules(r.data.modules);
        else void message.error(errorMessage(r));
      })
      .catch((e) => void message.error(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [effMasterId]);

  // Changement de module → prof + durée par défaut du master-module.
  useEffect(() => {
    if (mm) {
      setProfessorId(mm.professor_id);
      setDuration(mm.session_duration_min || 120);
    }
    setSlots(null);
    setPicked(null);
    setRoomId(undefined);
  }, [mm]);

  const suggest = useCallback(() => {
    if (mmId == null) return;
    setSuggesting(true);
    setSlots(null);
    setPicked(null);
    setRoomId(undefined);
    void api()
      .timetable.suggestSlots({
        week_start: weekStart.format('YYYY-MM-DD'),
        duration_min: duration,
        master_module_id: mmId,
        professor_id: professorId ?? null,
        min_date: dayjs().format('YYYY-MM-DD'),
      })
      .then((r) => {
        if (r.ok) setSlots(r.data);
        else void message.error(errorMessage(r));
      })
      .catch((e) => void message.error(errorMessage(e)))
      .finally(() => setSuggesting(false));
  }, [mmId, professorId, duration, weekStart]);

  const create = useCallback(() => {
    if (mmId == null || !picked || roomId == null) return;
    setCreating(true);
    void api()
      .sessions.create({
        master_module_id: mmId,
        professor_id: professorId ?? null,
        room_id: roomId,
        date: picked.date,
        start_min: picked.start_min,
        end_min: picked.end_min,
      })
      .then((r) => {
        if (r.ok) {
          if (r.data.portal?.published) {
            void message.success(
              'Séance créée — publiée sur l’app mobile.',
            );
          } else if (r.data.portal?.error) {
            void message.warning(
              `Séance créée en local — ${r.data.portal.error}`,
            );
          } else {
            void message.success('Séance créée.');
          }
          onCreated();
          onClose();
        } else {
          void message.error(errorMessage(r));
        }
      })
      .catch((e) => void message.error(errorMessage(e)))
      .finally(() => setCreating(false));
  }, [mmId, professorId, picked, roomId, onCreated, onClose]);

  // Créneaux regroupés par jour pour l'affichage.
  const byDay = useMemo(() => {
    const map = new Map<string, SuggestedSlot[]>();
    for (const s of slots ?? []) {
      const list = map.get(s.date) ?? [];
      list.push(s);
      map.set(s.date, list);
    }
    return [...map.entries()];
  }, [slots]);

  return (
    <Modal
      open={masterId != null || open === true}
      title="Ajouter une séance — إضافة حصة"
      onCancel={onClose}
      width={720}
      footer={[
        <Button key="cancel" onClick={onClose}>
          Annuler
        </Button>,
        <Button
          key="ok"
          type="primary"
          disabled={!picked || roomId == null}
          loading={creating}
          onClick={create}
        >
          Créer la séance
        </Button>,
      ]}
    >
      {loading ? (
        <Spin />
      ) : (
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <Space wrap>
            {masterId == null && (
              <>
                <Text strong>Master</Text>
                <Select
                  style={{ minWidth: 280 }}
                  popupMatchSelectWidth={false}
                  showSearch
                  optionFilterProp="label"
                  placeholder="Choisir le master"
                  value={innerMasterId}
                  onChange={(v) => setInnerMasterId(v ?? null)}
                  options={(masters ?? []).map((m) => ({
                    value: m.id,
                    label: `${m.code} — ${m.name}${m.temps_amenage ? ' (temps aménagé)' : ''}`,
                  }))}
                />
              </>
            )}
            <Text strong>Module</Text>
            <Select
              style={{ minWidth: 300 }}
              popupMatchSelectWidth={false}
              showSearch
              optionFilterProp="label"
              placeholder="Module du master"
              value={mmId}
              onChange={setMmId}
              options={modules.map((m) => ({
                value: m.id,
                label: `${m.module_code} — ${m.module_name}`,
              }))}
            />
            <Text strong>Professeur</Text>
            <Select
              style={{ minWidth: 220 }}
              showSearch
              optionFilterProp="label"
              value={professorId}
              onChange={(v) => {
                setProfessorId(v);
                setSlots(null);
                setPicked(null);
              }}
              options={professors.map((p) => ({
                value: p.id,
                label: p.full_name,
              }))}
            />
            <Text strong>Durée</Text>
            <Select
              style={{ width: 90 }}
              value={duration}
              onChange={(v) => {
                setDuration(v);
                setSlots(null);
                setPicked(null);
              }}
              options={DURATIONS.map((d) => ({
                value: d,
                label: `${d} min`,
              }))}
            />
            <Button
              type="primary"
              ghost
              icon={<CalendarOutlined />}
              disabled={mmId == null}
              loading={suggesting}
              onClick={suggest}
            >
              Voir les créneaux libres
            </Button>
          </Space>

          {suggesting ? (
            <Spin />
          ) : slots == null ? null : slots.length === 0 ? (
            <Empty description="Aucun créneau libre cette semaine pour ce choix" />
          ) : (
            <div
              style={{
                maxHeight: 300,
                overflowY: 'auto',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                padding: 8,
              }}
            >
              {byDay.map(([date, daySlots]) => (
                <div key={date} style={{ marginBottom: 8 }}>
                  <Text strong>
                    {AR_DAYS[weekdayOf(date)]}{' '}
                    <span style={{ color: '#64748b' }}>
                      {dayjs(date).format('DD/MM')}
                    </span>
                  </Text>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                    {daySlots.map((s) => {
                      const selected = picked === s;
                      return (
                        <Tag.CheckableTag
                          key={`${s.date}|${s.start_min}`}
                          checked={selected}
                          onChange={() => {
                            setPicked(selected ? null : s);
                            setRoomId(undefined);
                          }}
                          style={{
                            border: '1px solid #cbd5e1',
                            padding: '4px 10px',
                            fontSize: 13,
                          }}
                        >
                          {minToHHMM(s.start_min)}–{minToHHMM(s.end_min)}
                          <span style={{ color: '#64748b' }}>
                            {' '}
                            · {s.rooms.length} salle
                            {s.rooms.length > 1 ? 's' : ''}
                          </span>
                        </Tag.CheckableTag>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {picked && (
            <Space>
              <Text strong>Salle libre</Text>
              <Select
                style={{ minWidth: 200 }}
                placeholder="Choisir la salle"
                value={roomId}
                onChange={setRoomId}
                options={picked.rooms.map((r) => ({
                  value: r.room_id,
                  label: `${r.name}${
                    r.capacity != null ? ` (${r.capacity} places)` : ''
                  }`,
                }))}
              />
            </Space>
          )}
        </Space>
      )}
    </Modal>
  );
}
