import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { Btn, Card, Chip, Screen, T, colors } from '@/components/ui';
import { api, type NoteItem } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dmy } from '@/lib/dates';
import { useI18n, type Locale } from '@/lib/i18n';
import { remindersEnabled, setRemindersEnabled } from '@/lib/notifications';

export default function SettingsScreen(): React.JSX.Element {
  const { t, locale, setLocale } = useI18n();
  const { me, logout } = useAuth();
  const router = useRouter();
  const [reminders, setReminders] = useState(true);
  const [notes, setNotes] = useState<NoteItem[]>([]);

  useEffect(() => {
    void remindersEnabled().then(setReminders);
    void api<NoteItem[]>('/api/prof/notes').then(setNotes).catch(() => undefined);
  }, []);

  const pickLocale = async (l: Locale): Promise<void> => {
    await setLocale(l);
    await api('/api/prof/locale', { body: { locale: l } }).catch(() => undefined);
    // les rappels déjà planifiés doivent changer de langue
    await setRemindersEnabled(reminders, l).catch(() => undefined);
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <Card>
          <T bold size={17}>{me?.full_name}</T>
          <T muted size={13}>{me?.masters.map((m) => m.name).join(' · ')}</T>
        </Card>

        <Card>
          <T bold style={{ marginBottom: 8 }}>{t.language}</T>
          <View style={{ flexDirection: 'row' }}>
            <Chip label="العربية" selected={locale === 'ar'} onPress={() => void pickLocale('ar')} />
            <Chip label="Français" selected={locale === 'fr'} onPress={() => void pickLocale('fr')} />
          </View>
        </Card>

        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1, paddingEnd: 12 }}>
              <T bold>{t.reminders}</T>
              <T muted size={12}>{t.remindersHelp}</T>
            </View>
            <Switch
              value={reminders}
              onValueChange={(v) => {
                setReminders(v);
                void setRemindersEnabled(v, locale).catch(() => undefined);
              }}
              trackColor={{ true: colors.primary }}
            />
          </View>
        </Card>

        <Card>
          <T bold style={{ marginBottom: 6 }}>{t.notes}</T>
          {notes.length === 0 && <T muted size={13}>{t.noNotes}</T>}
          {notes.map((n) => (
            <View key={n.id} style={{ marginBottom: 6 }}>
              <T size={13} muted>{`${dmy(n.created_at.slice(0, 10))}${n.rating ? ` · ${'★'.repeat(n.rating)}` : ''}`}</T>
              {n.note ? <T>{n.note}</T> : null}
            </View>
          ))}
        </Card>

        <Btn kind="ghost" label={t.changePassword} onPress={() => router.push('/change-password')} />
        <View style={{ height: 10 }} />
        <Btn kind="danger" label={t.signOut} onPress={() => void logout()} />
      </ScrollView>
    </Screen>
  );
}
