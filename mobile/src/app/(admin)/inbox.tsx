import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { Btn, Card, Screen, T, colors } from '@/components/ui';
import { api, type NotificationItem } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

export default function AdminInboxScreen(): React.JSX.Element {
  const { t, locale } = useI18n();
  const [rows, setRows] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      setRows(await api<NotificationItem[]>('/api/admin/notifications'));
    } catch {
      // conserve l'affichage
    } finally {
      setLoading(false);
    }
  }, []);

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
        {rows.some((r) => !r.is_read) && (
          <Btn small kind="ghost" label={t.markRead} onPress={() => void api('/api/admin/notifications/read', { body: {} }).then(load)} />
        )}
        {rows.length === 0 && !loading && <T muted style={{ textAlign: 'center', marginTop: 24 }}>{t.noNotifications}</T>}
        {rows.map((n) => (
          <Card key={n.id} style={{ marginTop: 10, borderStartWidth: 4, borderStartColor: n.is_read ? colors.line : colors.primary }}>
            <T bold>{locale === 'ar' ? n.title_ar || n.title_fr : n.title_fr}</T>
            <T size={14} style={{ marginTop: 4 }}>{locale === 'ar' ? n.body_ar || n.body_fr : n.body_fr}</T>
            <T muted size={12} style={{ marginTop: 4 }}>{n.created_at}</T>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
