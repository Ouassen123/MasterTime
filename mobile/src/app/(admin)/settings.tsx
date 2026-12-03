import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { Btn, Card, Chip, Screen, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n, type Locale } from '@/lib/i18n';

export default function AdminSettingsScreen(): React.JSX.Element {
  const { t, locale, setLocale } = useI18n();
  const { adminMe, logout } = useAuth();
  const router = useRouter();

  const pick = async (l: Locale): Promise<void> => {
    await setLocale(l);
    await api('/api/admin/locale', { body: { locale: l } }).catch(() => undefined);
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <Card>
          <T bold size={17}>{adminMe?.display_name || adminMe?.login}</T>
          <T muted size={13}>{t.roleAdmin}</T>
        </Card>
        <Card>
          <T bold style={{ marginBottom: 8 }}>{t.language}</T>
          <View style={{ flexDirection: 'row' }}>
            <Chip label="العربية" selected={locale === 'ar'} onPress={() => void pick('ar')} />
            <Chip label="Français" selected={locale === 'fr'} onPress={() => void pick('fr')} />
          </View>
        </Card>
        <Btn kind="ghost" label={t.changePassword} onPress={() => router.push('/change-password')} />
        <View style={{ height: 10 }} />
        <Btn kind="danger" label={t.signOut} onPress={() => void logout()} />
      </ScrollView>
    </Screen>
  );
}
