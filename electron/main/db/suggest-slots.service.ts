/**
 * Suggestion de créneaux (P-interactive) — pour AJOUTER ou DÉPLACER une
 * séance : la liste des (jour, horaire, salles libres) de la semaine où
 * tout est disponible en même temps :
 *
 * - la salle est libre (via `freeRoomsGrid` : pas de séance chevauchante
 *   ni `external_occupancy` — les séances fixes Licence/Master incluses)
 * - le professeur est libre (garde PROFESSOR)
 * - le master / les groupes sont libres (gardes MASTER + GROUP)
 * - le jour n'est pas fermé par `calendar_exception`
 *
 * Chaque candidat tient ENTIER dans une fenêtre `time_slot` du jour
 * (même règle que la génération). La garde BR-10 reste re-vérifiée à
 * l'écriture par `createSession` / `moveSession`.
 */
import { DatabaseSync } from 'node:sqlite';
import type {
  ApiResult,
  SuggestedSlot,
  SuggestSlotsInput,
} from '../../../shared/types';
import { apiErr, apiOk, FREE_ROOMS_DURATIONS } from '../../../shared/types';
import { get } from './connection';
import { isValidIsoDate } from './date';
import { checkSessionPlacement } from './conflict.service';
import { freeRoomsGrid } from './free-rooms.service';

const MAX_PROPOSALS = 80;

export function suggestSessionSlots(
  db: DatabaseSync,
  input: SuggestSlotsInput,
): ApiResult<SuggestedSlot[]> {
  // `session_id` : report d'une séance existante → on en déduit le
  // master-module, le prof, la durée, et on l'exclut du calcul.
  const sess = Number.isInteger(Number(input?.session_id)) && Number(input?.session_id) > 0
    ? get<{
        master_module_id: number;
        professor_id: number;
        start_min: number;
        end_min: number;
      }>(
        db,
        'SELECT master_module_id, professor_id, start_min, end_min FROM session WHERE id = ?',
        Number(input.session_id),
      )
    : undefined;
  if (input?.session_id != null && !sess) return apiErr('Séance introuvable.');
  if (sess) {
    input = {
      ...input,
      master_module_id: sess.master_module_id,
      professor_id: input.professor_id ?? sess.professor_id,
      exclude_session_id: Number(input.session_id),
      duration_min:
        input.duration_min ??
        ((FREE_ROOMS_DURATIONS as readonly number[]).includes(sess.end_min - sess.start_min)
          ? sess.end_min - sess.start_min
          : 120),
    };
  }
  const mmId = Number(input?.master_module_id);
  const mm = Number.isInteger(mmId)
    ? get<{
        id: number;
        master_id: number;
        professor_id: number;
        student_group_id: number | null;
      }>(
        db,
        `SELECT id, master_id, professor_id, student_group_id
         FROM master_module WHERE id = ?`,
        mmId,
      )
    : undefined;
  if (!mm) return apiErr('Master-module invalide.');

  const professorId = Number(input.professor_id) || mm.professor_id;
  const prof = get<{ id: number; is_active: number }>(
    db,
    'SELECT id, is_active FROM professor WHERE id = ?',
    professorId,
  );
  if (!prof) return apiErr('Professeur invalide.');
  if (prof.is_active !== 1) return apiErr('Professeur désactivé.');

  const duration = Number(input.duration_min) || 120;
  if (!(FREE_ROOMS_DURATIONS as readonly number[]).includes(duration)) {
    return apiErr('Durée invalide (60, 90, 120 ou 180 min).');
  }
  if (
    typeof input.week_start !== 'string' ||
    !isValidIsoDate(input.week_start.trim())
  ) {
    return apiErr('Semaine invalide (lundi AAAA-MM-JJ attendu).');
  }

  const exclude = Number(input.exclude_session_id) || undefined;
  const groupIds = [
    ...new Set(
      [mm.student_group_id, ...(input.group_ids ?? [])].filter(
        (g): g is number => Number.isInteger(g) && (g as number) > 0,
      ),
    ),
  ];

  const ta = get<{ ta: number }>(
    db,
    'SELECT temps_amenage AS ta FROM master WHERE id = ?',
    mm.master_id,
  );
  const grid = freeRoomsGrid(db, {
    week_start: input.week_start.trim(),
    duration_min: duration,
    // Temps aménagé : soirées et samedi en plus des créneaux de la journée.
    evening: ta?.ta === 1,
  });
  if (!grid.ok) return apiErr(grid.error);

  const out: SuggestedSlot[] = [];
  const minDate = typeof input.min_date === 'string' ? input.min_date : '';
  for (const day of grid.data.days) {
    if (day.closed || day.date < minDate) continue;
    for (const slot of grid.data.slots) {
      const rooms = grid.data.cells[`${day.date}|${slot.start_min}`];
      if (!rooms || rooms.length === 0) continue;
      const probe = checkSessionPlacement(db, {
        date: day.date,
        startMin: slot.start_min,
        endMin: slot.end_min,
        roomId: rooms[0].room_id,
        professorId,
        masterId: mm.master_id,
        groupIds,
        excludeSessionId: exclude,
        // ROOM est déjà garanti par freeRoomsGrid ; EXTERNAL aussi.
        kinds: ['PROFESSOR', 'MASTER', 'GROUP'],
      });
      if (!probe.ok || probe.data.length > 0) continue;
      out.push({
        date: day.date,
        start_min: slot.start_min,
        end_min: slot.end_min,
        rooms,
      });
      if (out.length >= MAX_PROPOSALS) return apiOk(out);
    }
  }
  return apiOk(out);
}
