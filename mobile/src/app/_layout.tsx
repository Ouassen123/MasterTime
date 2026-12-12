import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { I18nProvider, useI18n } from '@/lib/i18n';
import { colors } from '@/components/ui';
import { UpdateBanner } from '@/components/UpdateBanner';

function Gate(): React.JSX.Element {
  const { status, role, mustChangePassword } = useAuth();
  const { t, isRTL } = useI18n();
  const segments = useSegments();
  const router = useRouter();
  const seg = segments[0] as string | undefined;

  useEffect(() => {
    if (status === 'loading') return;
    const home = role === 'admin' ? '/requests' : '/';
    if (status === 'out') {
      if (seg !== 'login') router.replace('/login');
    } else if (mustChangePassword) {
      if (seg !== 'change-password') router.replace('/change-password');
    } else if (seg === 'login' || seg === 'change-password') {
      router.replace(home);
    } else if (role === 'admin' && seg === '(tabs)') {
      router.replace('/requests');
    } else if (role === 'prof' && seg === '(admin)') {
      router.replace('/');
    }
  }, [status, role, mustChangePassword, seg, router]);

  // Toucher une notification ouvre l'onglet notifications / séances.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const kind = resp.notification.request.content.data?.kind;
      router.push(kind === 'request' ? '/requests' : kind === 'decision' || kind === 'note' ? '/inbox' : '/');
    });
    return () => sub.remove();
  }, [router]);

  // Tant que la session n'est pas restaurée, aucun écran ne doit se monter
  // (sinon ses premiers appels API partiraient sans serveur ni jeton).
  if (status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, direction: isRTL ? 'rtl' : 'ltr' }}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.primary },
          headerTintColor: '#fff',
          headerTitleStyle: { fontWeight: '700' },
        }}
      >
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(admin)" options={{ headerShown: false }} />
        <Stack.Screen name="review/[id]" options={{ title: t.review }} />
        <Stack.Screen name="announcement/[id]" options={{ title: t.newAnnouncement }} />
        <Stack.Screen name="notes/[id]" options={{ title: t.notes }} />
        <Stack.Screen name="change-password" options={{ title: t.changePassword }} />
        <Stack.Screen name="cancel/[id]" options={{ title: t.cancelSession, presentation: 'modal' }} />
        <Stack.Screen name="move/[id]" options={{ title: t.moveSession }} />
      </Stack>
    </View>
  );
}

export default function RootLayout(): React.JSX.Element {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <AuthProvider>
          <StatusBar style="light" />
          <Gate />
          <UpdateBanner />
        </AuthProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
