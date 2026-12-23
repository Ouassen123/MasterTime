/**
 * Handlers IPC du référentiel Salles — canaux `rooms:*`.
 * Toute mutation passe par le service (audit + BR-22 dans la même TX).
 */
import { ipcMain } from 'electron';
import type { Room, RoomInput } from '../../../shared/types';
import { apiErr } from '../../../shared/types';
import {
  createRoom,
  deleteRoom,
  listRooms,
  setRoomActive,
  updateRoom,
} from '../db/room.service';
import {
  addOccupancyPause,
  listOccupancyPauses,
  removeOccupancyPause,
} from '../db/occupancy-pause.service';
import { pushOccupancyPause } from '../db/portal-sync.service';
import { currentUserId, guard, type DbGetter } from './helpers';

export function registerRoomHandlers(getDb: DbGetter): void {
  ipcMain.handle('rooms:list', () => guard(getDb, (db) => listRooms(db)));

  ipcMain.handle('rooms:create', (_e, input: RoomInput) =>
    guard(getDb, (db) => createRoom(db, currentUserId(db), input)),
  );

  ipcMain.handle('rooms:update', (_e, id: number, input: RoomInput) =>
    guard(getDb, (db) => updateRoom(db, currentUserId(db), id, input)),
  );

  ipcMain.handle('rooms:remove', (_e, id: number) =>
    guard(getDb, (db) => deleteRoom(db, currentUserId(db), id)),
  );

  ipcMain.handle('rooms:setActive', (_e, id: number, active: boolean) =>
    // L'arg arrive sérialisé depuis le renderer — vérifie le type réel.
    typeof active !== 'boolean'
      ? apiErr<Room>('Paramètre invalide.')
      : guard(getDb, (db) => setRoomActive(db, currentUserId(db), id, active)),
  );

  // -- Périodes « salles Licence libérées » (external_occupancy_pause) --
  ipcMain.handle('rooms:licencePauses', () =>
    guard(getDb, (db) => listOccupancyPauses(db)),
  );

  ipcMain.handle('rooms:licencePauseAdd', async (_e, input: unknown) => {
    const db = getDb();
    if (!db) return apiErr('Base de données non initialisée.');
    const r = addOccupancyPause(db, (input ?? {}) as { start_date?: unknown; end_date?: unknown; note?: unknown });
    if (!r.ok) return r;
    const portal = await pushOccupancyPause(db, 'add', r.data);
    // Pas de drapeau « non publié » : c'est une préférence de planification,
    // pas une mutation d'EDT — l'échec est remonté via `portal`.
    return { ok: true, data: { ...r.data, portal } };
  });

  ipcMain.handle('rooms:licencePauseRemove', async (_e, input: unknown) => {
    const db = getDb();
    if (!db) return apiErr('Base de données non initialisée.');
    const r = removeOccupancyPause(db, (input ?? {}) as { start_date?: unknown; end_date?: unknown });
    if (!r.ok) return r;
    const pause = (input ?? {}) as { start_date: string; end_date: string };
    const portal = await pushOccupancyPause(db, 'remove', pause);
    return { ok: true, data: { portal } };
  });
}
