/**
 * AddSessionModal — ajout assisté d'une séance depuis l'EDT arabe :
 * l'utilisateur choisit le master (affiché « Master 1 / Master 2 » + nom,
 * pas le code), le professeur (le module est FACULTATIF : déduit du
 * professeur, ou à choisir s'il en a plusieurs / aucun dans ce master),
 * la durée, puis le JOUR et l'HEURE — l'app montre les salles et amphis libres pour ce
 * créneau exact, ou « non disponible » si le créneau est bloqué
 * (salle occupée, séance licence/master `external_occupancy`, prof,
 * groupes, jour fermé).
 *
 * À la confirmation : `sessions:create` applique la garde BR-10 en local
 * et rejoue la création sur le portail cloud (champ `portal` du résultat).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

/** « Master 1 — Nom » (1re année) / « Master 2 — Nom » (2e année) : plus lisible que le code M-xx. */
export function masterLabel(m: Pick<MasterRow, 'name' | 'level' | 'temps_amenage'>): string {
  const lvl = m.level === 'M1' ? 'Master 1' : m.level === 'M2' ? 'Master 2' : 'Master';
  return `${lvl} — ${m.name}${m.temps_amenage ? ' (temps aménagé)' : ''}`;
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
  /** true = module choisi à la main (sinon déduit du professeur). */
  const [moduleManual, setModuleManual] = useState(false);
  const reqRef = useRef(0);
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
    setModuleManual(false);
    setProfessorId(undefined);
    setDuration(120);
    setDay(defaultDay ?? null);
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

  // Professeur choisi, module non choisi à la main → module déduit : les
  // modules du master enseignés par ce professeur (le premier par défaut).
  const profModules = useMemo(
    () => modules.filter((m) => m.professor_id === professorId),
    [modules, professorId],
  );
  useEffect(() => {
    if (moduleManual) return;
    if (professorId == null) return;
    if (profModules.length === 0) {
      setMmId(undefined);
      return;
    }
    if (!profModules.some((m) => m.id === mmId)) setMmId(profModules[0].id);
  }, [professorId, profModules, moduleManual, mmId]);

  // Durée par défaut du master-module quand il change.
  useEffect(() => {
    if (mm) setDuration(mm.session_duration_min || 120);
  }, [mm]);

  // Contrôle du jour choisi : tous les créneaux candidats + salles libres
  // (relancé dès que le module, le professeur, la durée ou le jour changent).
  useEffect(() => {
    setDayResult(null);
    setPickedItem(null);
    setRoomId(undefined);
    if (mmId == null || !day) return;
    const req = ++reqRef.current;
    setChecking(true);
    void api()
      .timetable.slotCheck({
        date: day,
        duration_min: duration,
        master_module_id: mmId,
        professor_id: professorId ?? null,
      })
      .then((r) => {
        if (req !== reqRef.current) return;
        if (r.ok) setDayResult(r.data);
        else void message.error(errorMessage(r));
      })
      .catch((e) => void message.error(errorMessage(e)))
      .finally(() => {
        if (req === reqRef.current) setChecking(false);
      });
  }, [mmId, professorId, duration, day]);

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
                    label: masterLabel(m),
                  }))}
                />
              </>
            )}
            <Text strong>Professeur</Text>
            <Select
              style={{ minWidth: 240 }}
              popupMatchSelectWidth={false}
              showSearch
              optionFilterProp="label"
              placeholder="Choisir le professeur"
              value={professorId}
              onChange={(v) => {
                setProfessorId(v);
                if (!moduleManual && v == null) setMmId(undefined);
              }}
              options={professors.map((p) => ({
                value: p.id,
                label: p.full_name,
              }))}
            />
            <Text strong>Module <Text type="secondary">(facultatif)</Text></Text>
            <Select
              style={{ minWidth: 300 }}
              popupMatchSelectWidth={false}
              showSearch
              allowClear
              optionFilterProp="label"
              placeholder="Déduit du professeur"
              value={mmId}
              onChange={(v) => {
                if (v == null) {
                  setModuleManual(false);
                  setMmId(undefined);
                  return;
                }
                setModuleManual(true);
                setMmId(v);
                const picked = modules.find((m) => m.id === v);
                if (picked && professorId == null) setProfessorId(picked.professor_id);
              }}
              options={modules.map((m) => ({
                value: m.id,
                label: `${m.module_code} — ${m.module_name}`,
              }))}
            />
            <Text strong>Durée</Text>
            <Select
              style={{ width: 90 }}
              value={duration}
              onChange={setDuration}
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
              onChange={setDay}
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

          {professorId != null && !moduleManual && effMasterId != null && !loading && profModules.length === 0 && (
            <Alert
              type="info"
              showIcon
              message="Ce professeur n’enseigne aucun module de ce master"
              description="Choisissez le module concerné pour continuer."
            />
          )}

          {!moduleManual && profModules.length > 1 && (
            <Alert
              type="info"
              showIcon
              message={`Ce professeur a ${profModules.length} modules dans ce master`}
              description={`Module utilisé : ${mm?.module_name ?? '—'}. Changez-le dans « Module » si besoin.`}
            />
          )}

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
