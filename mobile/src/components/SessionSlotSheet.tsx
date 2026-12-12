/**
 * Feuille « créneaux libres » : reporter / changer une séance ou en ajouter une.
 * Ne propose que les créneaux où salle (ou amphi), professeur et master sont libres
 * (cours fixes de licence et de master exclus). Les masters en temps aménagé voient
 * aussi les soirées. La garde de conflit est re-vérifiée par le serveur.
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn, Card, Chip, Field, T, colors } from '@/components/ui';
import {
  api,
  ApiError,
  type ManagedMaster,
  type MasterModuleItem,
  type SuggestedSlot,
  type WeekSession,
} from '@/lib/api';
import { addDays, dmy, hmr, mondayOf, todayIso } from '@/lib/dates';
import { roomName, useI18n } from '@/lib/i18n';

export type SheetMode = 'postpone' | 'move' | 'add';

const isAmphi = (n: string): boolean => /^amphi/i.test(n);

export function SessionSlotSheet({
  visible,
  mode,
  master,
  session,
  onClose,
  onDone,
}: {
  visible: boolean;
  mode: SheetMode;
  master: ManagedMaster;
  session?: WeekSession;
  onClose: () => void;
  onDone: () => void;
}): React.JSX.Element {
  const { t, locale, dayLabel } = useI18n();
  const [week, setWeek] = useState(mondayOf(todayIso()));
  const [modules, setModules] = useState<MasterModuleItem[]>([]);
  const [mmId, setMmId] = useState<number | null>(null);
  const [slots, setSlots] = useState<SuggestedSlot[]>([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<SuggestedSlot | null>(null);
  const [roomId, setRoomId] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const msg = (e: unknown): string =>
    e instanceof ApiError && e.message !== 'network' ? e.message : t.network;

  // Ouverture : réinitialise, positionne la semaine, charge les modules (ajout).
  useEffect(() => {
    if (!visible) return;
    setPicked(null);
    setRoomId(null);
    setReason('');
    setErr('');
    setSlots([]);
    setMmId(null);
    const base = session && session.date > todayIso() ? session.date : todayIso();
    setWeek(mondayOf(base));
    if (mode === 'add') {
      api<MasterModuleItem[]>(`/api/admin/master-modules?master_id=${master.id}`)
        .then(setModules)
        .catch((e) => setErr(msg(e)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, mode, master.id, session?.id]);

  const load = useCallback(async (): Promise<void> => {
    if (!visible) return;
    if (mode === 'add' && mmId == null) return;
    setLoading(true);
    setErr('');
    setPicked(null);
    setRoomId(null);
    try {
      const body =
        mode === 'add'
          ? { week_start: week, master_module_id: mmId, min_date: todayIso() }
          : { week_start: week, session_id: session?.id, master_module_id: 0, min_date: todayIso() };
      setSlots(await api<SuggestedSlot[]>('/api/admin/suggest-slots', { method: 'POST', body }));
    } catch (e) {
      setSlots([]);
      setErr(msg(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, mode, mmId, week, session?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (): Promise<void> => {
    if (!picked || roomId == null) return;
    setBusy(true);
    setErr('');
    try {
      const slot = { date: picked.date, start_min: picked.start_min, end_min: picked.end_min };
      if (mode === 'add') {
        const mm = modules.find((m) => m.id === mmId);
        await api('/api/admin/sessions/create', {
          body: { master_module_id: mmId, professor_id: mm?.professor_id ?? null, room_id: roomId, ...slot },
        });
      } else if (session) {
        if (mode === 'move' || roomId !== session.room_id) {
          await api('/api/admin/session/move', {
            body: { id: session.id, set: { ...slot, room_id: roomId, reason: reason.trim() || 'Changement de créneau' } },
          });
        }
        if (mode === 'postpone') {
          await api('/api/admin/session/status', {
            body: { id: session.id, set: { status: 'REPORTEE', reason: reason.trim(), ...slot } },
          });
        }
      }
      onDone();
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy(false);
    }
  };

  const byDay = slots.reduce<Record<string, SuggestedSlot[]>>((acc, s) => {
    (acc[s.date] ??= []).push(s);
    return acc;
  }, {});
  const needReason = mode === 'postpone' && reason.trim().length === 0;
  const title = mode === 'postpone' ? t.postponeBtn : mode === 'move' ? t.changeSlotBtn : t.addExtra;
  const okLabel = mode === 'postpone' ? t.confirmPostpone : mode === 'move' ? t.confirmChange : t.confirmAdd;
  const room = (r: SuggestedSlot['rooms'][number]): string =>
    `${roomName(r.name, locale)}${r.capacity != null ? ` · ${r.capacity} ${t.seats}` : ''}`;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={{ padding: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T bold size={17} style={{ flex: 1 }}>{`${title} — ${master.name}`}</T>
          <Btn small kind="ghost" label={t.cancel} onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {session && (
            <Card>
              <T bold>{session.module_name}</T>
              <T muted size={13}>{`${dayLabel(session.date)} · ${hmr(session.start_min, session.end_min)} · ${roomName(session.room_name, locale)}`}</T>
              <T muted size={13}>{session.professor_name}</T>
            </Card>
          )}

          {mode === 'add' && (
            <Card>
              <T bold style={{ marginBottom: 6 }}>{t.chooseModule}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {modules.map((m) => (
                  <Chip key={m.id} label={m.module_name} selected={mmId === m.id} onPress={() => setMmId(m.id)} />
                ))}
              </View>
            </Card>
          )}

          {(mode !== 'add' || mmId != null) && (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 8 }}>
                <Btn small kind="ghost" label="‹" onPress={() => setWeek(addDays(week, -7))} />
                <T bold style={{ textAlign: 'center' }}>{`${t.weekOf} ${dmy(week)}`}</T>
                <Btn small kind="ghost" label="›" onPress={() => setWeek(addDays(week, 7))} />
              </View>
              {loading && <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />}
              {!loading && slots.length === 0 && !err && (
                <T muted style={{ textAlign: 'center', marginVertical: 12 }}>{t.noFree}</T>
              )}
              {slots.length > 0 && <T muted size={12} style={{ marginBottom: 6 }}>{t.chooseSlot}</T>}
              {Object.entries(byDay).map(([date, list]) => (
                <Card key={date}>
                  <T bold style={{ marginBottom: 6 }}>{dayLabel(date)}</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {list.map((sl) => (
                      <Chip
                        key={`${sl.date}-${sl.start_min}`}
                        label={`${hmr(sl.start_min, sl.end_min)} · ${sl.rooms.length}`}
                        color={colors.ok}
                        selected={picked === sl}
                        onPress={() => {
                          setPicked(picked === sl ? null : sl);
                          setRoomId(null);
                        }}
                      />
                    ))}
                  </View>
                </Card>
              ))}
            </>
          )}

          {picked && (
            <Card>
              {picked.rooms.some((r) => isAmphi(r.name)) && (
                <>
                  <T bold style={{ marginBottom: 6 }}>{t.amphisFree}</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
                    {picked.rooms.filter((r) => isAmphi(r.name)).map((r) => (
                      <Chip key={r.room_id} label={room(r)} color={colors.primary} selected={roomId === r.room_id} onPress={() => setRoomId(r.room_id)} />
                    ))}
                  </View>
                </>
              )}
              {picked.rooms.some((r) => !isAmphi(r.name)) && (
                <>
                  <T bold style={{ marginBottom: 6 }}>{t.roomsFree}</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {picked.rooms.filter((r) => !isAmphi(r.name)).map((r) => (
                      <Chip key={r.room_id} label={room(r)} color={colors.primary} selected={roomId === r.room_id} onPress={() => setRoomId(r.room_id)} />
                    ))}
                  </View>
                </>
              )}
            </Card>
          )}

          {mode === 'postpone' && <Field label={t.postponeReason} value={reason} onChangeText={setReason} multiline />}
          {err ? <T style={{ color: colors.danger, marginBottom: 8 }}>{err}</T> : null}
          <Btn label={okLabel} onPress={() => void submit()} busy={busy} disabled={!picked || roomId == null || needReason} />
          <Pressable onPress={onClose} style={{ padding: 12 }}>
            <T muted style={{ textAlign: 'center' }}>{t.cancel}</T>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
