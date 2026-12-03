import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { I18nProvider, useI18n } from '@/lib/i18n';
import { colors } from '@/components/ui';

function Gate(): React.JSX.Element {
  const { status, me } = useAuth();
  const { t, isRTL } = useI18n();
  const segments = useSegments();
  const router = useRouter();
  const seg = segments[0] as string | undefined;

  useEffect(() => {
    if (status === 'loading') return;
    if (status === 'out' && seg !== 'login') router.replace('/login');
    else if (status === 'in' && me?.must_change_password && seg !== 'change-password')
      router.replace('/change-password');
    else if (status === 'in' && me && !me.must_change_password && (seg === 'login' || seg === 'change-password'))
      router.replace('/');
  }, [status, me, seg, router]);

  // Toucher une notification ouvre l'onglet notifications / séances.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const kind = resp.notification.request.content.data?.kind;
      router.push(kind === 'decision' ? '/inbox' : '/');
    });
    return () => sub.remove();
  }, [router]);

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
        <Stack.Screen name="change-password" options={{ title: t.changePassword }} />
        <Stack.Screen name="cancel/[id]" options={{ title: t.cancelSession, presentation: 'modal' }} />
        <Stack.Screen name="move/[id]" options={{ title: t.moveSession }} />
      </Stack>
      {status === 'loading' && (
        <View
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.bg,
          }}
        >
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      )}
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
        </AuthProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
