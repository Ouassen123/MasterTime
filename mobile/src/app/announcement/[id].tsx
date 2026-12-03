import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Btn, Card, Field, Screen, T, colors } from '@/components/ui';
import { api, ApiError, type AdminAnnouncement } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/storage';

export default function AnnouncementForm(): React.JSX.Element {
  const { t } = useI18n();
  const router = useRouter();
  const p = useLocalSearchParams<{ id: string; data?: string }>();
  const isNew = p.id === 'new';
  const initial = p.data ? (JSON.parse(String(p.data)) as AdminAnnouncement) : null;
  const [titleFr, setTitleFr] = useState(initial?.title_fr ?? '');
  const [bodyFr, setBodyFr] = useState(initial?.body_fr ?? '');
  const [titleAr, setTitleAr] = useState(initial?.title_ar ?? '');
  const [bodyAr, setBodyAr] = useState(initial?.body_ar ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);

  const run = async (path: string, body: object, okMsg: string): Promise<void> => {
    setBusy(true);
    setErr('');
    try {
      await api(path, { body });
      say(okMsg);
      router.back();
    } catch (e) {
      setErr(e instanceof ApiError && e.message !== 'network' ? e.message : t.network);
    } finally {
      setBusy(false);
    }
  };

  const fields = { title_fr: titleFr, body_fr: bodyFr, title_ar: titleAr, body_ar: bodyAr };

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? t.newAnnouncement : t.editAnnouncement }} />
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <Card>
          <Field label={t.titleFr} value={titleFr} onChangeText={setTitleFr} autoCapitalize="sentences" />
          <Field label={t.bodyFr} value={bodyFr} onChangeText={setBodyFr} multiline style={{ minHeight: 90 }} autoCapitalize="sentences" />
          <Field label={t.titleAr} value={titleAr} onChangeText={setTitleAr} />
          <Field label={t.bodyAr} value={bodyAr} onChangeText={setBodyAr} multiline style={{ minHeight: 90 }} />
          {err ? <T style={{ color: colors.danger, marginBottom: 8 }}>{err}</T> : null}
          <Btn
            label={t.save}
            busy={busy}
            disabled={!titleFr.trim() || !bodyFr.trim()}
            onPress={() =>
              void run(
                isNew ? '/api/admin/announcements/create' : '/api/admin/announcements/update',
                isNew ? fields : { id: Number(p.id), ...fields },
                t.saved,
              )
            }
          />
          {!isNew && (
            <View style={{ marginTop: 8 }}>
              <Btn
                kind="danger"
                label={confirmDel ? t.confirmDelete : t.deleteLabel}
                disabled={busy}
                onPress={() =>
                  confirmDel
                    ? void run('/api/admin/announcements/delete', { id: Number(p.id) }, t.saved)
                    : setConfirmDel(true)
                }
              />
            </View>
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}
