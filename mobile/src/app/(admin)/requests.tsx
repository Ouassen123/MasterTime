import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Btn, Card, Chip, Screen, T, colors } from '@/components/ui';
import { api, type AdminRequest } from '@/lib/api';
import { dmy, hmr } from '@/lib/dates';
import { roomName, useI18n } from '@/lib/i18n';

const COLOR = { pending: colors.gold, approved: colors.ok, rejected: colors.danger } as const;

export default function AdminRequestsScreen(): React.JSX.Element {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [rows, setRows] = useState<AdminRequest[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      setRows(await api<AdminRequest[]>(`/api/admin/requests?status=${filter}`));
    } catch {
      // conserve l'affichage
    } finally {
      setLoading(false);
    }
  }, [filter]);

  // Quasi temps réel : rafraîchi toutes les 15 s tant que l'écran est actif.
  useFocusEffect(
    useCallback(() => {
      void load();
      const id = setInterval(() => void load(), 15_000);
      return () => clearInterval(id);
    }, [load]),
  );

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 12 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <View style={{ flexDirection: 'row' }}>
          <Chip label={t.statusFilterPending} selected={filter === 'pending'} onPress={() => setFilter('pending')} />
          <Chip label={t.statusFilterAll} selected={filter === 'all'} onPress={() => setFilter('all')} />
        </View>
        {rows.length === 0 && !loading && <T muted style={{ textAlign: 'center', marginTop: 24 }}>{t.noPending}</T>}
        {rows.map((r) => (
          <Card key={r.id} style={{ borderStartWidth: 4, borderStartColor: COLOR[r.status] }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T bold>{t[`kind_${r.kind}` as const]}</T>
              <T bold style={{ color: COLOR[r.status] }}>{t[`req_${r.status}` as const]}</T>
            </View>
            <T style={{ marginTop: 4 }}>{`${t.requestedBy} : ${r.professor_name}`}</T>
            <T muted size={13}>{`${dmy(r.session_date)} ${hmr(r.session_start_min, r.session_end_min)} · ${r.session_label.split(' · ').slice(0, 2).join(' · ')}`}</T>
            {r.reason ? <T size={13} style={{ marginTop: 4 }}>{r.reason}</T> : null}
            {r.kind === 'move' && (
              <T size={14} style={{ marginTop: 4, color: colors.primary }}>
                {r.proposed_date
                  ? `→ ${dmy(r.proposed_date)} ${hmr(r.proposed_start_min ?? 0, r.proposed_end_min ?? 0)} · ${roomName(r.proposed_room_name ?? '', locale)}`
                  : t.adminChooses}
              </T>
            )}
            {r.admin_note ? <T size={13} muted style={{ marginTop: 4 }}>{`${t.adminNote} : ${r.admin_note}`}</T> : null}
            {r.status === 'pending' && (
              <View style={{ marginTop: 10 }}>
                <Btn
                  small
                  label={t.review}
                  onPress={() => router.push({ pathname: '/review/[id]', params: { id: String(r.id), data: JSON.stringify(r) } })}
                />
              </View>
            )}
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
