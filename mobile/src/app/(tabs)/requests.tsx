import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Card, Screen, T, colors } from '@/components/ui';
import { api, type RequestItem } from '@/lib/api';
import { hm } from '@/lib/dates';
import { roomName, useI18n } from '@/lib/i18n';

const COLOR = { pending: colors.gold, approved: colors.ok, rejected: colors.danger } as const;

export default function RequestsScreen(): React.JSX.Element {
  const { t, locale, dayLabel } = useI18n();
  const [rows, setRows] = useState<RequestItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      setRows(await api<RequestItem[]>('/api/prof/requests'));
    } catch {
      // conserve l'affichage
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      const id = setInterval(() => void load(), 30_000);
      return () => clearInterval(id);
    }, [load]),
  );

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 12 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        {rows.length === 0 && !loading && <T muted style={{ textAlign: 'center', marginTop: 24 }}>{t.noRequests}</T>}
        {rows.map((r) => (
          <Card key={r.id} style={{ borderStartWidth: 4, borderStartColor: COLOR[r.status] }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T bold>{t[`kind_${r.kind}` as const]}</T>
              <T bold style={{ color: COLOR[r.status] }}>{t[`req_${r.status}` as const]}</T>
            </View>
            <T style={{ marginTop: 4 }}>{`${dayLabel(r.session_date)} · ${hm(r.start_min)}–${hm(r.end_min)}`}</T>
            <T muted size={13}>{`${r.module_name} · ${r.master_name}`}</T>
            {r.kind === 'move' && (
              <T size={14} style={{ marginTop: 4 }}>
                {r.proposed_date
                  ? `→ ${dayLabel(r.proposed_date)} ${hm(r.proposed_start_min ?? 0)}–${hm(r.proposed_end_min ?? 0)} · ${roomName(r.proposed_room_name ?? '', locale)}`
                  : t.adminChooses}
              </T>
            )}
            {r.admin_note ? <T size={13} style={{ marginTop: 4 }}>{`${t.adminNote} : ${r.admin_note}`}</T> : null}
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
