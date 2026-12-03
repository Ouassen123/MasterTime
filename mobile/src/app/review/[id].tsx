/**
 * Traitement d'une demande par l'admin : accepter (avec choix du créneau
 * pour un report sans proposition) ou refuser, avec une note facultative.
 * L'application passe par la même logique que le desktop (gardes de
 * conflit, historique, avis FR/AR publié automatiquement).
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Btn, Card, Field, Screen, T, colors } from '@/components/ui';
import { SlotPicker, type Choice } from '@/components/SlotPicker';
import { api, ApiError, type AdminRequest } from '@/lib/api';
import { dmy, hmr } from '@/lib/dates';
import { roomName, useI18n } from '@/lib/i18n';
import { say } from '@/lib/storage';

export default function ReviewScreen(): React.JSX.Element {
  const { t, locale, dayLabel } = useI18n();
  const router = useRouter();
  const p = useLocalSearchParams<{ id: string; data: string }>();
  const req = useMemo(() => JSON.parse(String(p.data)) as AdminRequest, [p.data]);
  const needsSlot = req.kind === 'move' && !req.proposed_date;
  const [choice, setChoice] = useState<Choice | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const act = async (action: 'approve' | 'reject'): Promise<void> => {
    setBusy(true);
    setErr('');
    try {
      await api(`/api/admin/requests/${action}`, {
        body: {
          id: req.id,
          note,
          ...(action === 'approve' && needsSlot && choice
            ? {
                slot: {
                  date: choice.slot.date,
                  start_min: choice.slot.start_min,
                  end_min: choice.slot.end_min,
                  room_id: choice.room.id,
                },
              }
            : {}),
        },
      });
      say(t.handled);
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
          <T bold>{t[`kind_${req.kind}` as const]}</T>
          <T>{`${t.requestedBy} : ${req.professor_name}`}</T>
          <T muted size={13}>{`${t.currentSlot} : ${dmy(req.session_date)} ${hmr(req.session_start_min, req.session_end_min)}`}</T>
          <T muted size={13}>{req.session_label}</T>
          {req.reason ? <T style={{ marginTop: 6 }}>{req.reason}</T> : null}
          {req.kind === 'move' && req.proposed_date && (
            <T bold style={{ marginTop: 6, color: colors.primary }}>
              {`${t.requestedSlot} : ${dmy(req.proposed_date)} ${hmr(req.proposed_start_min ?? 0, req.proposed_end_min ?? 0)} · ${roomName(req.proposed_room_name ?? '', locale)}`}
            </T>
          )}
        </Card>

        {needsSlot && (
          <>
            <T bold style={{ marginVertical: 6 }}>{t.chooseSlotAdmin}</T>
            <SlotPicker sessionId={req.session_id} scope="admin" onChoice={setChoice} />
          </>
        )}

        <Card style={{ marginTop: 8 }}>
          {needsSlot && choice && (
            <T bold style={{ marginBottom: 6, color: colors.primary }}>
              {`${t.chosen} : ${dayLabel(choice.slot.date)} ${hmr(choice.slot.start_min, choice.slot.end_min)} · ${roomName(choice.room.name, locale)}`}
            </T>
          )}
          <Field label={t.adminNoteLabel} value={note} onChangeText={setNote} multiline maxLength={500} autoCapitalize="sentences" />
          {err ? <T style={{ color: colors.danger, marginBottom: 8 }}>{err}</T> : null}
          <Btn label={t.approve} onPress={() => void act('approve')} busy={busy} disabled={needsSlot && !choice} />
          <View style={{ height: 8 }} />
          <Btn kind="danger" label={t.reject} onPress={() => void act('reject')} disabled={busy} />
        </Card>
        <View style={{ height: 24 }} />
      </ScrollView>
    </Screen>
  );
}
