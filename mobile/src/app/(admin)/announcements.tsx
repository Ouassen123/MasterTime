import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Btn, Card, Screen, T, colors } from '@/components/ui';
import { api, type AdminAnnouncement } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

export default function AnnouncementsScreen(): React.JSX.Element {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [rows, setRows] = useState<AdminAnnouncement[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      setRows(await api<AdminAnnouncement[]>('/api/admin/announcements'));
    } catch {
      // conserve l'affichage
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const toggle = async (a: AdminAnnouncement): Promise<void> => {
    await api('/api/admin/announcements/active', { body: { id: a.id, active: !a.is_active } }).catch(() => undefined);
    void load();
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 12 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <Btn label={t.newAnnouncement} onPress={() => router.push({ pathname: '/announcement/[id]', params: { id: 'new' } })} />
        {rows.length === 0 && !loading && <T muted style={{ textAlign: 'center', marginTop: 24 }}>{t.noAnnouncements}</T>}
        {rows.map((a) => (
          <Card key={a.id} style={{ marginTop: 10, borderStartWidth: 4, borderStartColor: a.is_active ? colors.ok : colors.line }}>
            <T bold>{locale === 'ar' ? a.title_ar || a.title_fr : a.title_fr}</T>
            <T size={13} style={{ marginTop: 2 }} numberOfLines={3}>{locale === 'ar' ? a.body_ar || a.body_fr : a.body_fr}</T>
            <T muted size={12} style={{ marginTop: 4 }}>{`${a.is_active ? t.published : t.hidden} · ${a.published_at}`}</T>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Btn small kind="ghost" label={a.is_active ? t.hideLabel : t.publishLabel} onPress={() => void toggle(a)} />
              <Btn small label={t.editAnnouncement} onPress={() => router.push({ pathname: '/announcement/[id]', params: { id: String(a.id), data: JSON.stringify(a) } })} />
            </View>
          </Card>
        ))}
        <View style={{ height: 24 }} />
      </ScrollView>
    </Screen>
  );
}
