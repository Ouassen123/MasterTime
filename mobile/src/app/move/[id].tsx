/**
 * Report d'une séance : tableau de la semaine choisie avec les séances du
 * prof (occupé) et les créneaux libres + salles / amphis disponibles.
 * Le prof touche une salle → récapitulatif → envoi ; l'admin valide.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Btn, Card, Field, Screen, T, colors } from '@/components/ui';
import { SlotPicker, type Choice } from '@/components/SlotPicker';
import { api, ApiError } from '@/lib/api';
import { hmr } from '@/lib/dates';
import { roomName, useI18n } from '@/lib/i18n';
import { say } from '@/lib/storage';

export default function MoveScreen(): React.JSX.Element {
  const { t, locale, dayLabel } = useI18n();
  const router = useRouter();
  const p = useLocalSearchParams<{ id: string; module: string; date: string; start: string; end: string }>();
  const sid = Number(p.id);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const send = async (withSlot: boolean): Promise<void> => {
    setBusy(true);
    setErr('');
    try {
      await api('/api/prof/requests', {
        body: {
          session_id: sid,
          kind: 'move',
          reason,
          ...(withSlot && choice
            ? {
                proposed: {
                  date: choice.slot.date,
                  start_min: choice.slot.start_min,
                  end_min: choice.slot.end_min,
                  room_id: choice.room.id,
                },
              }
            : {}),
        },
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
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <Card>
          <T bold>{p.module}</T>
          <T muted size={13}>{`${dayLabel(p.date)} · ${hmr(Number(p.start), Number(p.end))}`}</T>
          <T muted size={13} style={{ marginTop: 6 }}>{t.moveHelp}</T>
        </Card>

        <SlotPicker sessionId={sid} scope="prof" onChoice={setChoice} />

        <Card style={{ marginTop: 8 }}>
          {choice && (
            <T bold style={{ marginBottom: 6, color: colors.primary }}>
              {`${t.chosen} : ${dayLabel(choice.slot.date)} ${hmr(choice.slot.start_min, choice.slot.end_min)} · ${roomName(choice.room.name, locale)}`}
            </T>
          )}
          <Field label={t.reason} value={reason} onChangeText={setReason} multiline maxLength={500} autoCapitalize="sentences" />
          {err ? <T style={{ color: colors.danger, marginBottom: 8 }}>{err}</T> : null}
          <Btn label={t.send} onPress={() => void send(true)} busy={busy} disabled={!choice} />
          <T style={{ height: 8 }}>{' '}</T>
          <Btn kind="ghost" label={t.sendNoChoice} onPress={() => void send(false)} disabled={busy} />
        </Card>
        <View style={{ height: 24 }} />
      </ScrollView>
    </Screen>
  );
}
