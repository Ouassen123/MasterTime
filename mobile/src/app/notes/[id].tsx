import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Btn, Card, Chip, Field, Screen, T, colors } from '@/components/ui';
import { api, ApiError, type NoteItem } from '@/lib/api';
import { dmy } from '@/lib/dates';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/storage';

export default function ProfessorNotesScreen(): React.JSX.Element {
  const { t } = useI18n();
  const p = useLocalSearchParams<{ id: string; name: string }>();
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [rating, setRating] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async (): Promise<void> => {
    try {
      setNotes(await api<NoteItem[]>(`/api/admin/notes?professor_id=${p.id}`));
    } catch {
      // conserve l'affichage
    }
  }, [p.id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const add = async (): Promise<void> => {
    setBusy(true);
    setErr('');
    try {
      await api('/api/admin/notes', { body: { professor_id: Number(p.id), rating, note: text } });
      setRating(null);
      setText('');
      say(t.saved);
      await load();
    } catch (e) {
      setErr(e instanceof ApiError && e.message !== 'network' ? e.message : t.network);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: String(p.name ?? '') }} />
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <Card>
          <T bold style={{ marginBottom: 6 }}>{t.addNote}</T>
          <T muted size={13} style={{ marginBottom: 4 }}>{t.rating}</T>
          <View style={{ flexDirection: 'row', marginBottom: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Chip key={n} label={`${n} ★`} color={colors.gold} selected={rating === n} onPress={() => setRating(rating === n ? null : n)} />
            ))}
          </View>
          <T muted size={13} style={{ marginBottom: 4 }}>{t.noteSuggestionsLabel}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {t.noteSuggestions.map((s) => (
              <Chip
                key={s}
                label={s}
                color={colors.ink}
                onPress={() => setText((cur) => (cur.trim() ? `${cur.trim()} — ${s}` : s))}
              />
            ))}
          </View>
          <Field label={t.noteText} value={text} onChangeText={setText} multiline style={{ minHeight: 80 }} autoCapitalize="sentences" />
          {err ? <T style={{ color: colors.danger, marginBottom: 8 }}>{err}</T> : null}
          <Btn label={t.save} onPress={() => void add()} busy={busy} disabled={rating == null && !text.trim()} />
        </Card>
        {notes.length === 0 && <T muted style={{ textAlign: 'center' }}>{t.noNotes}</T>}
        {notes.map((n) => (
          <Card key={n.id}>
            <T muted size={12}>{`${dmy(n.created_at.slice(0, 10))}${n.rating ? ` · ${'★'.repeat(n.rating)}` : ''}`}</T>
            {n.note ? <T>{n.note}</T> : null}
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
