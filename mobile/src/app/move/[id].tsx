/**
 * Report d'une séance : tableau de la semaine choisie avec les séances du
 * prof (occupé) et les créneaux libres + salles / amphis disponibles.
 * Le prof touche une salle → récapitulatif → envoi ; l'admin valide.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, View } from 'react-native';
import { Btn, Card, Chip, Field, Screen, T, colors } from '@/components/ui';
import { api, ApiError, type FreeSlot, type SessionItem } from '@/lib/api';
import { addDays, dmy, hm, mondayOf, todayIso } from '@/lib/dates';
import { roomName, useI18n } from '@/lib/i18n';

interface Choice {
  slot: FreeSlot;
  room: FreeSlot['rooms'][number];
}

const MAX_WEEKS_AHEAD = 4;

export default function MoveScreen(): React.JSX.Element {
  const { t, locale, dayLabel } = useI18n();
  const router = useRouter();
  const p = useLocalSearchParams<{ id: string; module: string; date: string; start: string; end: string }>();
  const sid = Number(p.id);
  const thisMonday = mondayOf(todayIso());
  const [week, setWeek] = useState(thisMonday);
  const [slots, setSlots] = useState<FreeSlot[]>([]);
  const [mine, setMine] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErr('');
    const to = addDays(week, 6);
    try {
      const [free, own] = await Promise.all([
        api<FreeSlot[]>(`/api/prof/free-slots?session_id=${sid}&from=${week}&to=${to}`),
        api<{ sessions: SessionItem[] }>(`/api/prof/sessions?week=${week}`),
      ]);
      setSlots(free);
      setMine(own.sessions.filter((s) => s.status !== 'ANNULEE'));
    } catch (e) {
      setErr(e instanceof ApiError && e.message !== 'network' ? e.message : t.network);
    } finally {
      setLoading(false);
    }
  }, [week, sid, t.network]);

  useEffect(() => {
    setChoice(null);
    void load();
  }, [load]);

  const days = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => {
        const iso = addDays(week, i);
        return {
          iso,
          mine: mine.filter((s) => s.date === iso),
          free: slots.filter((s) => s.date === iso),
        };
      }).filter((d) => d.mine.length || d.free.length),
    [week, slots, mine],
  );

  const send = async (withSlot: boolean): Promise<void> => {
    setBusy(true);
    setErr('');
    try {
      await api('/api/prof/requests', {
        body: {
          session_id: sid,
          kind: 'move',
          reason,
          ...(withSlot && choice
            ? {
                proposed: {
                  date: choice.slot.date,
                  start_min: choice.slot.start_min,
                  end_min: choice.slot.end_min,
                  room_id: choice.room.id,
                },
              }
            : {}),
        },
      });
      Alert.alert(t.sent);
      router.back();
    } catch (e) {
      setErr(e instanceof ApiError && e.message !== 'network' ? e.message : t.network);
    } finally {
      setBusy(false);
    }
  };

  const weeksAhead = Math.round(
    (new Date(week).getTime() - new Date(thisMonday).getTime()) / (7 * 86_400_000),
  );

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <Card>
          <T bold>{p.module}</T>
          <T muted size={13}>{`${dayLabel(p.date)} · ${hm(Number(p.start))}–${hm(Number(p.end))}`}</T>
          <T muted size={13} style={{ marginTop: 6 }}>{t.moveHelp}</T>
        </Card>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <Btn small kind="ghost" label="‹" disabled={week <= thisMonday} onPress={() => setWeek(addDays(week, -7))} />
          <T bold style={{ textAlign: 'center' }}>{`${t.weekOf} ${dmy(week)}`}</T>
          <Btn small kind="ghost" label="›" disabled={weeksAhead >= MAX_WEEKS_AHEAD} onPress={() => setWeek(addDays(week, 7))} />
        </View>

        {loading && <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />}
        {err ? <T style={{ color: colors.danger, marginBottom: 8 }}>{err}</T> : null}
        {!loading && slots.length === 0 && !err && <T muted style={{ textAlign: 'center', marginVertical: 12 }}>{t.noFree}</T>}

        {days.map((d) => (
          <Card key={d.iso}>
            <T bold style={{ marginBottom: 6 }}>{dayLabel(d.iso)}</T>
            {d.mine.map((s) => (
              <View key={`m${s.id}`} style={{ backgroundColor: colors.line, borderRadius: 8, padding: 8, marginBottom: 6 }}>
                <T size={13} muted>{`${hm(s.start_min)}–${hm(s.end_min)} · ${s.module_name}`}</T>
              </View>
            ))}
            {d.free.map((sl) => (
              <View key={`${sl.date}-${sl.start_min}`} style={{ marginBottom: 8 }}>
                <T bold size={14} style={{ color: colors.ok, marginBottom: 4 }}>{`${hm(sl.start_min)}–${hm(sl.end_min)}`}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                  {sl.rooms.map((r) => (
                    <Chip
                      key={r.id}
                      label={`${roomName(r.name, locale)} · ${r.capacity ?? '?'} ${t.seats}`}
                      color={colors.ok}
                      selected={choice?.slot === sl && choice.room.id === r.id}
                      onPress={() => setChoice({ slot: sl, room: r })}
                    />
                  ))}
                </View>
              </View>
            ))}
          </Card>
        ))}

        {slots.length > 0 && !choice && <T muted size={12} style={{ textAlign: 'center' }}>{t.pickRoom}</T>}

        <Card style={{ marginTop: 8 }}>
          {choice && (
            <T bold style={{ marginBottom: 6, color: colors.primary }}>
              {`${t.chosen} : ${dayLabel(choice.slot.date)} ${hm(choice.slot.start_min)}–${hm(choice.slot.end_min)} · ${roomName(choice.room.name, locale)}`}
            </T>
          )}
          <Field label={t.reason} value={reason} onChangeText={setReason} multiline maxLength={500} autoCapitalize="sentences" />
          <Btn label={t.send} onPress={() => void send(true)} busy={busy} disabled={!choice} />
          <T style={{ height: 8 }}>{' '}</T>
          <Btn kind="ghost" label={t.sendNoChoice} onPress={() => void send(false)} disabled={busy} />
        </Card>
        <View style={{ height: 24 }} />
      </ScrollView>
    </Screen>
  );
}
