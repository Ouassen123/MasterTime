import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SessionSlotSheet, type SheetMode } from '@/components/SessionSlotSheet';
import { Btn, Card, Chip, Field, Screen, T, colors } from '@/components/ui';
import { api, ApiError, type ManagedMaster, type WeekSession } from '@/lib/api';
import { addDays, dmy, hmr, mondayOf, todayIso } from '@/lib/dates';
import { roomName, useI18n } from '@/lib/i18n';

type Regime = 'all' | 'normal' | 'amenage';

/** Espace responsable de master : séances de la semaine, report / changement / ajout avec créneaux libres. */
export default function AdminSessionsScreen(): React.JSX.Element {
  const { t, locale, dayLabel } = useI18n();
  const [masters, setMasters] = useState<ManagedMaster[]>([]);
  const [regime, setRegime] = useState<Regime>('all');
  const [query, setQuery] = useState('');
  const [master, setMaster] = useState<ManagedMaster | null>(null);
  const [week, setWeek] = useState(mondayOf(todayIso()));
  const [rows, setRows] = useState<WeekSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [sheet, setSheet] = useState<{ mode: SheetMode; session?: WeekSession } | null>(null);

  const msg = (e: unknown): string =>
    e instanceof ApiError && e.message !== 'network' ? e.message : t.network;

  const loadMasters = useCallback(async (): Promise<void> => {
    try {
      setMasters(await api<ManagedMaster[]>('/api/admin/masters'));
    } catch (e) {
      setErr(msg(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadWeek = useCallback(async (): Promise<void> => {
    if (!master) return;
    setLoading(true);
    setErr('');
    try {
      setRows(await api<WeekSession[]>(`/api/admin/master-week?master_id=${master.id}&week=${week}`));
    } catch (e) {
      setErr(msg(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [master, week]);

  useFocusEffect(
    useCallback(() => {
      void loadMasters();
    }, [loadMasters]),
  );
  useFocusEffect(
    useCallback(() => {
      void loadWeek();
    }, [loadWeek]),
  );

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return masters.filter(
      (m) =>
        (regime === 'all' || (regime === 'amenage' ? m.temps_amenage === 1 : m.temps_amenage !== 1)) &&
        (!q || m.name.toLowerCase().includes(q)),
    );
  }, [masters, regime, query]);

  const statusLabel = (s: WeekSession['status']): string =>
    s === 'ANNULEE' ? t.statusCancelled : s === 'REPORTEE' ? t.statusPostponed : s === 'REALISEE' ? t.statusDone : t.statusPlanned;

  /** Gèle / libère le créneau (migration 0014) puis recharge la semaine. */
  const toggleFixed = async (s: WeekSession): Promise<void> => {
    try {
      await api('/api/admin/session/fixed', {
        method: 'POST',
        body: { id: s.id, fixed: s.is_fixed !== 1 },
      });
      await loadWeek();
    } catch (e) {
      setErr(msg(e));
    }
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 12, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadWeek()} />}
        keyboardShouldPersistTaps="handled"
      >
        <T bold size={18} style={{ marginBottom: 8 }}>{t.manageSessions}</T>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
          <Chip label={t.regimeAll} selected={regime === 'all'} onPress={() => setRegime('all')} />
          <Chip label={t.regimeNormal} selected={regime === 'normal'} onPress={() => setRegime('normal')} />
          <Chip label={t.regimeAmenage} color={colors.gold} selected={regime === 'amenage'} onPress={() => setRegime('amenage')} />
        </View>

        {!master ? (
          <>
            <Field label={t.searchMaster} value={query} onChangeText={setQuery} />
            <T muted size={13} style={{ marginBottom: 6 }}>{t.chooseMasterFirst}</T>
            {shown.map((m) => (
              <Pressable key={m.id} onPress={() => setMaster(m)}>
                <Card>
                  <T bold>{m.name}</T>
                  <T muted size={12}>{`${m.level}${m.temps_amenage ? ` · ${t.regimeAmenage}` : ''}`}</T>
                </Card>
              </Pressable>
            ))}
          </>
        ) : (
          <>
            <Card>
              <T bold>{master.name}</T>
              <T muted size={12}>{`${master.level}${master.temps_amenage ? ` · ${t.regimeAmenage}` : ''}`}</T>
              <View style={{ flexDirection: 'row', marginTop: 8 }}>
                <Btn small kind="ghost" label={t.changeMaster} onPress={() => { setMaster(null); setRows([]); }} />
              </View>
            </Card>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 8 }}>
              <Btn small kind="ghost" label="‹" onPress={() => setWeek(addDays(week, -7))} />
              <T bold style={{ textAlign: 'center' }}>{`${t.weekOf} ${dmy(week)}`}</T>
              <Btn small kind="ghost" label="›" onPress={() => setWeek(addDays(week, 7))} />
            </View>

            <Btn label={`＋ ${t.addExtra}`} onPress={() => setSheet({ mode: 'add' })} />

            {loading && <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />}
            {err ? <T style={{ color: colors.danger, marginVertical: 8 }}>{err}</T> : null}
            {!loading && rows.length === 0 && !err && (
              <T muted style={{ textAlign: 'center', marginVertical: 16 }}>{t.noSessionsWeek}</T>
            )}
            {rows.map((s) => (
              <Card key={s.id} style={s.is_fixed === 1 ? { backgroundColor: '#fdf3c0' } : undefined}>
                <T bold>{s.module_name}</T>
                <T muted size={13}>{`${dayLabel(s.date)} · ${hmr(s.start_min, s.end_min)}`}</T>
                <T muted size={13}>{`${s.professor_name} · ${roomName(s.room_name, locale)}`}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 4 }}>
                  <T size={12} style={{ color: s.status === 'ANNULEE' ? colors.danger : s.status === 'REPORTEE' ? colors.gold : colors.ok }}>
                    {statusLabel(s.status)}
                  </T>
                  {s.is_fixed === 1 && (
                    <T size={12} style={{ color: colors.primary }}>{`🔒 ${t.fixedTag}`}</T>
                  )}
                </View>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {(s.status === 'PREVUE' || s.status === 'REPORTEE') && s.is_fixed !== 1 && (
                    <>
                      <Btn small label={t.postponeBtn} onPress={() => setSheet({ mode: 'postpone', session: s })} />
                      <Btn small kind="ghost" label={t.changeSlotBtn} onPress={() => setSheet({ mode: 'move', session: s })} />
                    </>
                  )}
                  <Btn
                    small
                    kind="ghost"
                    label={s.is_fixed === 1 ? `🔒 ${t.unfixAction}` : `🔓 ${t.fixAction}`}
                    onPress={() => void toggleFixed(s)}
                  />
                </View>
              </Card>
            ))}
          </>
        )}
      </ScrollView>

      {master && sheet && (
        <SessionSlotSheet
          visible
          mode={sheet.mode}
          master={master}
          session={sheet.session}
          onClose={() => setSheet(null)}
          onDone={() => {
            setSheet(null);
            void loadWeek();
          }}
        />
      )}
    </Screen>
  );
}
