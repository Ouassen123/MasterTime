import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Btn, Card, Field, Screen, T, colors } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { hm } from '@/lib/dates';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/storage';

export default function CancelScreen(): React.JSX.Element {
  const { t, dayLabel } = useI18n();
  const router = useRouter();
  const p = useLocalSearchParams<{ id: string; module: string; date: string; start: string }>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const send = async (): Promise<void> => {
    setBusy(true);
    setErr('');
    try {
      await api('/api/prof/requests', {
        body: { session_id: Number(p.id), kind: 'cancel', reason },
      });
      say(t.sent);
      router.back();
    } catch (e) {
      setErr(e instanceof ApiError && e.message !== 'network' ? e.message : t.network);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Card>
          <T bold>{p.module}</T>
          <T muted>{`${dayLabel(p.date)} · ${hm(Number(p.start))}`}</T>
          <T muted size={13} style={{ marginVertical: 10 }}>{t.cancelHelp}</T>
          <Field label={t.reason} value={reason} onChangeText={setReason} multiline maxLength={500} autoCapitalize="sentences" />
          {err ? <T style={{ color: colors.danger, marginBottom: 8 }}>{err}</T> : null}
          <Btn kind="danger" label={t.cancelSession} onPress={() => void send()} busy={busy} />
          <T style={{ height: 8 }}>{' '}</T>
          <Btn kind="ghost" label={t.back} onPress={() => router.back()} />
        </Card>
      </ScrollView>
    </Screen>
  );
}
