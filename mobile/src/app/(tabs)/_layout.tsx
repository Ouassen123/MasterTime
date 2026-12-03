import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { colors } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

export default function TabsLayout(): React.JSX.Element {
  const { t } = useI18n();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.primary },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '700' },
        tabBarActiveTintColor: colors.primary,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t.tabWeek,
          tabBarIcon: ({ color, size }) => <Ionicons name="calendar" color={String(color)} size={size} />,
        }}
      />
      <Tabs.Screen
        name="requests"
        options={{
          title: t.tabRequests,
          tabBarIcon: ({ color, size }) => <Ionicons name="swap-horizontal" color={String(color)} size={size} />,
        }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: t.tabInbox,
          tabBarIcon: ({ color, size }) => <Ionicons name="notifications" color={String(color)} size={size} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t.tabSettings,
          tabBarIcon: ({ color, size }) => <Ionicons name="settings" color={String(color)} size={size} />,
        }}
      />
    </Tabs>
  );
}
