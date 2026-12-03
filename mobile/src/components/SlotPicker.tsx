/**
 * Tableau d'une semaine : séances du prof (occupé, côté prof) + créneaux
 * libres avec salles / amphis disponibles. Touche une salle → onChoice.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Btn, Card, Chip, T, colors } from '@/components/ui';
import { api, ApiError, type FreeSlot, type Role, type SessionItem } from '@/lib/api';
import { addDays, dmy, mondayOf, todayIso, hmr } from '@/lib/dates';
import { roomName, useI18n } from '@/lib/i18n';

export interface Choice {
  slot: FreeSlot;
  room: FreeSlot['rooms'][number];
}

const MAX_WEEKS_AHEAD = 4;

export function SlotPicker({
  sessionId,
  scope,
  onChoice,
}: {
  sessionId: number;
  scope: Role;
  onChoice: (c: Choice | null) => void;
}): React.JSX.Element {
  const { t, locale, dayLabel } = useI18n();
  const thisMonday = mondayOf(todayIso());
  const [week, setWeek] = useState(thisMonday);
  const [slots, setSlots] = useState<FreeSlot[]>([]);
  const [mine, setMine] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErr('');
    const to = addDays(week, 6);
    try {
      const free = await api<FreeSlot[]>(
        `/api/${scope}/free-slots?session_id=${sessionId}&from=${week}&to=${to}`,
      );
      setSlots(free);
      if (scope === 'prof') {
        const own = await api<{ sessions: SessionItem[] }>(`/api/prof/sessions?week=${week}`);
        setMine(own.sessions.filter((s) => s.status !== 'ANNULEE'));
      }
    } catch (e) {
      setErr(e instanceof ApiError && e.message !== 'network' ? e.message : t.network);
    } finally {
      setLoading(false);
    }
  }, [week, sessionId, scope, t.network]);

  useEffect(() => {
    setChoice(null);
    onChoice(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const weeksAhead = Math.round(
    (new Date(week).getTime() - new Date(thisMonday).getTime()) / (7 * 86_400_000),
  );

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <Btn small kind="ghost" label="‹" disabled={week <= thisMonday} onPress={() => setWeek(addDays(week, -7))} />
        <T bold style={{ textAlign: 'center' }}>{`${t.weekOf} ${dmy(week)}`}</T>
        <Btn small kind="ghost" label="›" disabled={weeksAhead >= MAX_WEEKS_AHEAD} onPress={() => setWeek(addDays(week, 7))} />
      </View>

      {loading && <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />}
      {err ? <T style={{ color: colors.danger, marginBottom: 8 }}>{err}</T> : null}
      {!loading && slots.length === 0 && !err && (
        <T muted style={{ textAlign: 'center', marginVertical: 12 }}>{t.noFree}</T>
      )}

      {days.map((d) => (
        <Card key={d.iso}>
          <T bold style={{ marginBottom: 6 }}>{dayLabel(d.iso)}</T>
          {d.mine.map((s) => (
            <View key={`m${s.id}`} style={{ backgroundColor: colors.line, borderRadius: 8, padding: 8, marginBottom: 6 }}>
              <T size={13} muted>{`${hmr(s.start_min, s.end_min)} · ${s.module_name}`}</T>
            </View>
          ))}
          {d.free.map((sl) => (
            <View key={`${sl.date}-${sl.start_min}`} style={{ marginBottom: 8 }}>
              <T bold size={14} style={{ color: colors.ok, marginBottom: 4 }}>{`${hmr(sl.start_min, sl.end_min)}`}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {sl.rooms.map((r) => (
                  <Chip
                    key={r.id}
                    label={`${roomName(r.name, locale)} · ${r.capacity ?? '?'} ${t.seats}`}
                    color={colors.ok}
                    selected={choice?.slot === sl && choice.room.id === r.id}
                    onPress={() => {
                      const c = { slot: sl, room: r };
                      setChoice(c);
                      onChoice(c);
                    }}
                  />
                ))}
              </View>
            </View>
          ))}
        </Card>
      ))}
      {slots.length > 0 && !choice && <T muted size={12} style={{ textAlign: 'center' }}>{t.pickRoom}</T>}
    </View>
  );
}
