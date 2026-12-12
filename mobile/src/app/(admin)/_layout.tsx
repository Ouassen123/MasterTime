import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { colors } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

export default function AdminTabsLayout(): React.JSX.Element {
  const { t } = useI18n();
  const icon =
    (name: React.ComponentProps<typeof Ionicons>['name']) =>
    ({ color, size }: { color: unknown; size: number }) => (
      <Ionicons name={name} color={String(color)} size={size} />
    );
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.primary },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '700' },
        tabBarActiveTintColor: colors.primary,
      }}
    >
      <Tabs.Screen name="requests" options={{ title: t.tabRequestsAdmin, tabBarIcon: icon('swap-horizontal') }} />
      <Tabs.Screen name="sessions" options={{ title: t.tabSessions, tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="announcements" options={{ title: t.tabAnnouncements, tabBarIcon: icon('megaphone') }} />
      <Tabs.Screen name="professors" options={{ title: t.tabProfs, tabBarIcon: icon('people') }} />
      <Tabs.Screen name="accounts" options={{ title: t.tabAccounts, tabBarIcon: icon('key') }} />
      <Tabs.Screen name="devices" options={{ title: t.tabDevices, tabBarIcon: icon('phone-portrait') }} />
      <Tabs.Screen name="site" options={{ title: t.tabSite, tabBarIcon: icon('globe') }} />
      <Tabs.Screen name="inbox" options={{ title: t.tabInbox, tabBarIcon: icon('notifications') }} />
      <Tabs.Screen name="settings" options={{ title: t.tabSettings, tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
