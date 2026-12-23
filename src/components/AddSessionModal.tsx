/**
 * AddSessionModal — ajout assisté d'une séance depuis l'EDT arabe :
 * l'utilisateur choisit le module du master (+ prof + durée), puis le
 * JOUR et l'HEURE — l'app montre les salles et amphis libres pour ce
 * créneau exact, ou « non disponible » si le créneau est bloqué
 * (salle occupée, séance licence/master `external_occupancy`, prof,
 * groupes, jour fermé).
 *
 * À la confirmation : `sessions:create` applique la garde BR-10 en local
 * et rejoue la création sur le portail cloud (champ `portal` du résultat).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Empty,
  Modal,
  Select,
  Space,
  Spin,
  Typography,
  message,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { api, errorMessage } from '../api/client';
import { minToHHMM } from './SessionDrawer';
import type {
  FreeRoomRef,
  MasterModuleRow,
  MasterRow,
  ProfessorRow,
  SlotCheckItem,
  SlotCheckResult,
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

const PROBLEM_LABELS: Record<string, string> = {
  ROOM: 'Aucune salle ni amphi libre',
  PROFESSOR: 'Professeur déjà occupé',
  MASTER: 'Le master a déjà une séance',
  GROUP: 'Un groupe est déjà occupé',
  EXTERNAL: 'Blocage Licence/Master externe',
};

const isAmphi = (r: FreeRoomRef): boolean => r.name.startsWith('Amphi');

function weekdayOf(iso: string): number {
  return (new Date(`${iso}T00:00:00`).getDay() + 6) % 7;
}

/** Libellé « N salle(s) · M amphi(s) » — séparés, jamais mélangés. */
export function roomCountsLabel(rooms: FreeRoomRef[]): string {
  const amphis = rooms.filter(isAmphi).length;
  const salles = rooms.length - amphis;
  const parts: string[] = [];
  if (salles > 0) parts.push(`${salles} salle${salles > 1 ? 's' : ''}`);
  if (amphis > 0) parts.push(`${amphis} amphi${amphis > 1 ? 's' : ''}`);
  return parts.length > 0 ? parts.join(' · ') : 'aucune salle';
}

export function AddSessionModal(props: {
  /** Master fixe (bouton d'une feuille) ou null = choix dans le modal. */
  masterId: number | null;
  /** Liste pour le choix interne quand `masterId` est null. */
  masters?: MasterRow[];
  /** `open` pilote la visibilité quand `masterId` est null. */
  open?: boolean;
  weekStart: Dayjs;
  /** Jour pré-sélectionné (ex. : jour affiché de l'Agenda). */
  defaultDay?: string;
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
    defaultDay,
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
  const [checking, setChecking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [dayResult, setDayResult] = useState<SlotCheckResult | null>(null);
  const [pickedItem, setPickedItem] = useState<SlotCheckItem | null>(null);
  const [roomId, setRoomId] = useState<number | undefined>(undefined);

  const today = dayjs().format('YYYY-MM-DD');

  const mm = useMemo(
    () => modules.find((m) => m.id === mmId),
    [modules, mmId],
  );

  const resetPick = useCallback(() => {
    setDayResult(null);
    setPickedItem(null);
    setRoomId(undefined);
  }, []);

  // À l'ouverture : le jour affiché par le parent est pré-sélectionné.
  useEffect(() => {
    if ((masterId != null || open === true) && defaultDay) setDay(defaultDay);
  }, [masterId, open, defaultDay]);

  // Charge les modules du master à l'ouverture / changement de master.
  useEffect(() => {
    if (effMasterId == null) return;
    setModules([]);
    setMmId(undefined);
    setProfessorId(undefined);
    setDuration(120);
    setDay(null);
    resetPick();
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
      const dur = mm.session_duration_min || 120;
      setProfessorId(mm.professor_id);
      setDuration(dur);
      if (day) {
        setDayResult(null);
        setPickedItem(null);
        setRoomId(undefined);
        setChecking(true);
        void api()
          .timetable.slotCheck({
            date: day,
            duration_min: dur,
            master_module_id: mm.id,
            professor_id: mm.professor_id,
          })
          .then((r) => {
            if (r.ok) setDayResult(r.data);
            else void message.error(errorMessage(r));
          })
          .catch((e) => void message.error(errorMessage(e)))
          .finally(() => setChecking(false));
        return;
      }
    }
    resetPick();
  }, [mm]);

  // Contrôle du jour choisi : tous les créneaux candidats + salles libres.
  const checkDay = useCallback(
    (date: string, prof = professorId, dur = duration) => {
      if (mmId == null) return;
      setChecking(true);
      setDayResult(null);
      setPickedItem(null);
      setRoomId(undefined);
      void api()
        .timetable.slotCheck({
          date,
          duration_min: dur,
          master_module_id: mmId,
          professor_id: prof ?? null,
        })
        .then((r) => {
          if (r.ok) setDayResult(r.data);
          else void message.error(errorMessage(r));
        })
        .catch((e) => void message.error(errorMessage(e)))
        .finally(() => setChecking(false));
    },
    [mmId, professorId, duration],
  );

  const create = useCallback(() => {
    if (mmId == null || !day || !pickedItem || roomId == null) return;
    setCreating(true);
    void api()
      .sessions.create({
        master_module_id: mmId,
        professor_id: professorId ?? null,
        room_id: roomId,
        date: day,
        start_min: pickedItem.start_min,
        end_min: pickedItem.end_min,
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
  }, [mmId, professorId, day, pickedItem, roomId, onCreated, onClose]);

  // Jours de la semaine affichée (les jours passés sont désactivés).
  const dayOptions = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const date = weekStart.add(i, 'day').format('YYYY-MM-DD');
        return {
          value: date,
          label: `${AR_DAYS[weekdayOf(date)]} ${dayjs(date).format('DD/MM')}`,
          disabled: date < today,
        };
      }),
    [weekStart, today],
  );

  const pickedRooms = pickedItem?.rooms ?? [];
  const amphiOptions = pickedRooms.filter(isAmphi);
  const salleOptions = pickedRooms.filter((r) => !isAmphi(r));
  const roomSelectOptions = useMemo(
    () => [
      ...(salleOptions.length > 0
        ? [
            {
              label: 'Salles',
              options: salleOptions.map((r) => ({
                value: r.room_id,
                label: `${r.name}${r.capacity != null ? ` (${r.capacity} places)` : ''}`,
              })),
            },
          ]
        : []),
      ...(amphiOptions.length > 0
        ? [
            {
              label: 'Amphis',
              options: amphiOptions.map((r) => ({
                value: r.room_id,
                label: `${r.name}${r.capacity != null ? ` (${r.capacity} places)` : ''}`,
              })),
            },
          ]
        : []),
    ],
    [pickedItem],
  );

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
          disabled={
            !pickedItem || pickedItem.problems.length > 0 || roomId == null
          }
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
                if (day) checkDay(day, v);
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
                if (day) {
                  checkDay(day, professorId, v);
                } else {
                  resetPick();
                }
              }}
              options={DURATIONS.map((d) => ({
                value: d,
                label: `${d} min`,
              }))}
            />
          </Space>

          <Space wrap>
            <Text strong>Jour</Text>
            <Select
              style={{ minWidth: 160 }}
              placeholder="Choisir le jour"
              value={day}
              disabled={mmId == null}
              onChange={(v) => {
                setDay(v);
                checkDay(v);
              }}
              options={dayOptions}
            />
            <Text strong>Heure</Text>
            <Select
              style={{ minWidth: 260 }}
              placeholder={
                day == null
                  ? 'Choisir le jour d’abord'
                  : checking
                    ? 'Vérification…'
                    : 'Choisir l’heure'
              }
              value={pickedItem ? `${pickedItem.start_min}` : undefined}
              disabled={dayResult == null || dayResult.closed != null}
              notFoundContent={
                checking ? <Spin size="small" /> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
              }
              onChange={(v) => {
                const item =
                  dayResult?.slots.find((s) => `${s.start_min}` === v) ?? null;
                setPickedItem(item);
                setRoomId(undefined);
              }}
              options={(dayResult?.slots ?? []).map((s) => ({
                value: `${s.start_min}`,
                label:
                  `${minToHHMM(s.start_min)}–${minToHHMM(s.end_min)} · ` +
                  (s.rooms.length === 0
                    ? 'indisponible'
                    : s.problems.length > 0
                      ? `${roomCountsLabel(s.rooms)} — ⚠ ` +
                        s.problems
                          .map((p) => PROBLEM_LABELS[p] ?? p)
                          .join(', ')
                      : roomCountsLabel(s.rooms)),
              }))}
            />
          </Space>

          {dayResult?.closed != null && (
            <Alert
              type="warning"
              showIcon
              message="Jour fermé — aucun créneau planifiable"
              description={`Ce jour est fermé (${dayResult.closed}).`}
            />
          )}

          {dayResult != null && dayResult.closed == null && dayResult.slots.length === 0 && !checking && (
            <Empty description="Aucun créneau planifiable ce jour" />
          )}

          {pickedItem && pickedItem.problems.length > 0 && (
            <Alert
              type="error"
              showIcon
              message="Non disponible pour ce créneau"
              description={pickedItem.problems
                .map((p) => PROBLEM_LABELS[p] ?? p)
                .join(' · ')}
            />
          )}

          {pickedItem && pickedItem.rooms.length > 0 && (
            <Space>
              <Text strong>Salle libre</Text>
              <Select
                style={{ minWidth: 200 }}
                placeholder="Choisir la salle ou l’amphi"
                value={roomId}
                onChange={setRoomId}
                options={roomSelectOptions}
              />
            </Space>
          )}
        </Space>
      )}
    </Modal>
  );
}
