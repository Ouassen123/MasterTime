import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Card, Field, Screen, T, colors } from '@/components/ui';
import { api, type ProfessorBrief } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

export default function ProfessorsScreen(): React.JSX.Element {
  const { t } = useI18n();
  const router = useRouter();
  const [rows, setRows] = useState<ProfessorBrief[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      setRows(await api<ProfessorBrief[]>('/api/admin/professors'));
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

  const shown = useMemo(
    () => rows.filter((r) => r.full_name.toLowerCase().includes(q.trim().toLowerCase())),
    [rows, q],
  );

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 12 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <Field label="" placeholder="🔍" value={q} onChangeText={setQ} />
        {shown.length === 0 && !loading && <T muted style={{ textAlign: 'center' }}>{t.noProfs}</T>}
        {shown.map((p) => (
          <Pressable key={p.id} onPress={() => router.push({ pathname: '/notes/[id]', params: { id: String(p.id), name: p.full_name } })}>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <T bold style={{ flex: 1 }}>{p.full_name}</T>
                <T style={{ color: colors.gold }}>
                  {p.avg_rating ? `★ ${p.avg_rating} (${p.nb_notes})` : p.nb_notes ? `(${p.nb_notes})` : ''}
                </T>
              </View>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
    </Screen>
  );
}
