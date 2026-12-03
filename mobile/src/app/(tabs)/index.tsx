import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Btn, Card, Chip, Screen, T, colors } from '@/components/ui';
import { api, type SessionItem } from '@/lib/api';
import { addDays, dmy, hm, mondayOf, todayIso } from '@/lib/dates';
import { roomName, useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { syncReminders } from '@/lib/notifications';

const STATUS_COLOR: Record<SessionItem['status'], string> = {
  PREVUE: colors.primary,
  REALISEE: colors.ok,
  ANNULEE: colors.danger,
  REPORTEE: colors.gold,
  NON_ENCORE_REALISEE: colors.muted,
};

export default function WeekScreen(): React.JSX.Element {
  const { t, locale, dayLabel } = useI18n();
  const { me } = useAuth();
  const router = useRouter();
  const [week, setWeek] = useState(() => mondayOf(todayIso()));
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const weekRef = useRef(week);
  weekRef.current = week;

  const load = useCallback(async (w: string): Promise<void> => {
    setLoading(true);
    try {
      const r = await api<{ sessions: SessionItem[] }>(`/api/prof/sessions?week=${w}`);
      if (weekRef.current === w) setSessions(r.sessions);
    } catch {
      // hors ligne : on garde l'affichage précédent
    } finally {
      setLoading(false);
    }
  }, []);

  // Rafraîchissement au focus + toutes les 30 s (quasi temps réel).
  useFocusEffect(
    useCallback(() => {
      void load(week);
      const id = setInterval(() => void load(week), 30_000);
      return () => clearInterval(id);
    }, [load, week]),
  );

  const days = useMemo(() => {
    const out: { iso: string; items: SessionItem[] }[] = [];
    for (let i = 0; i < 7; i++) {
      const iso = addDays(week, i);
      const items = sessions.filter((s) => s.date === iso);
      if (items.length || i < 6) out.push({ iso, items });
    }
    return out;
  }, [week, sessions]);

  const today = todayIso();

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 12 }}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => {
              void load(week);
              void syncReminders(locale).catch(() => undefined);
            }}
          />
        }
      >
        {me && <T bold size={18}>{`${t.welcome} ${me.full_name}`}</T>}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 10 }}>
          <Btn small kind="ghost" label="‹" onPress={() => setWeek(addDays(week, -7))} />
          <View style={{ alignItems: 'center' }}>
            <T bold style={{ textAlign: 'center' }}>{`${t.weekOf} ${dmy(week)}`}</T>
            <Chip label={t.thisWeek} onPress={() => setWeek(mondayOf(today))} />
          </View>
          <Btn small kind="ghost" label="›" onPress={() => setWeek(addDays(week, 7))} />
        </View>

        {sessions.length === 0 && !loading && <T muted style={{ textAlign: 'center', marginVertical: 20 }}>{t.noSessions}</T>}

        {days.map(({ iso, items }) =>
          items.length === 0 ? null : (
            <View key={iso}>
              <T bold style={{ marginVertical: 6, color: iso === today ? colors.primary : colors.ink }}>
                {dayLabel(iso)}
                {iso === today ? ' •' : ''}
              </T>
              {items.map((s) => {
                const can =
                  (s.status === 'PREVUE' || s.status === 'REPORTEE') &&
                  !s.pending_requests &&
                  s.date >= today;
                return (
                  <Card key={s.id} style={{ borderStartWidth: 4, borderStartColor: STATUS_COLOR[s.status] }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <T bold>{`${hm(s.start_min)} – ${hm(s.end_min)}`}</T>
                      <T bold style={{ color: STATUS_COLOR[s.status] }}>{t[`status_${s.status}` as const]}</T>
                    </View>
                    <T
                      bold
                      style={{ marginTop: 4, textDecorationLine: s.status === 'ANNULEE' ? 'line-through' : 'none' }}
                    >
                      {s.module_name}
                    </T>
                    <T muted size={13}>{s.master_name}</T>
                    <T size={14} style={{ marginTop: 2 }}>{roomName(s.room_name, locale)}</T>
                    {s.pending_requests > 0 && <T style={{ color: colors.gold, marginTop: 4 }} size={13}>{t.pendingBadge}</T>}
                    {can && (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                        <Btn small kind="danger" label={t.cancel} onPress={() => router.push({ pathname: '/cancel/[id]', params: { id: String(s.id), module: s.module_name, date: s.date, start: String(s.start_min) } })} />
                        <Btn small label={t.postpone} onPress={() => router.push({ pathname: '/move/[id]', params: { id: String(s.id), module: s.module_name, date: s.date, start: String(s.start_min), end: String(s.end_min) } })} />
                      </View>
                    )}
                  </Card>
                );
              })}
            </View>
          ),
        )}
        <View style={{ height: 24 }} />
      </ScrollView>
    </Screen>
  );
}
