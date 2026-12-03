/**
 * Notifications : enregistrement du jeton push Expo + rappels LOCAUX la
 * veille de chaque séance (18h00, avec salle) — les rappels fonctionnent
 * hors ligne et sans serveur push.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api, type SessionItem } from './api';
import { addDays, fromIso, todayIso, hmr } from './dates';
import { roomName, type Locale } from './i18n';

export const REMINDER_KEY = 'mt.reminders';
const REMINDER_HOUR = 18;
const HORIZON_DAYS = 14;

const isWeb = Platform.OS === 'web';

if (!isWeb) Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function ensureChannel(): Promise<void> {
  if (isWeb) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'MasterTime',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
    });
  }
}

async function ensurePermission(): Promise<boolean> {
  if (isWeb) return false;
  await ensureChannel();
  const cur = await Notifications.getPermissionsAsync();
  if (cur.status === 'granted') return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.status === 'granted';
}

/** Enregistre l'appareil pour les push (nécessite un build de développement sur Android). */
export async function registerPush(role: 'prof' | 'admin' = 'prof'): Promise<void> {
  if (isWeb || !Device.isDevice) return;
  if (!(await ensurePermission())) return;
  try {
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api(`/api/${role}/push-token`, {
      body: { token: data, platform: Platform.OS },
    });
  } catch {
    // Push indisponible (Expo Go Android, pas de projectId…) : les rappels locaux restent actifs.
  }
}

export async function remindersEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(REMINDER_KEY)) !== 'off';
}

export async function setRemindersEnabled(on: boolean, locale: Locale): Promise<void> {
  await AsyncStorage.setItem(REMINDER_KEY, on ? 'on' : 'off');
  await syncReminders(locale);
}

export async function clearReminders(): Promise<void> {
  if (isWeb) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/**
 * Replanifie les rappels des 14 prochains jours : un par séance non
 * annulée, la veille à 18h00. À rappeler à chaque rafraîchissement.
 */
export async function syncReminders(locale: Locale): Promise<void> {
  if (isWeb) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!(await remindersEnabled())) return;
  if (!(await ensurePermission())) return;
  const from = todayIso();
  const to = addDays(from, HORIZON_DAYS);
  const res = await api<{ sessions: SessionItem[] }>(
    `/api/prof/sessions?from=${from}&to=${to}`,
  );
  const now = Date.now();
  const title =
    locale === 'ar' ? 'تذكير: حصة غداً' : 'Rappel : séance demain';
  for (const s of res.sessions) {
    if (s.status !== 'PREVUE' && s.status !== 'REPORTEE') continue;
    const when = fromIso(addDays(s.date, -1));
    when.setHours(REMINDER_HOUR, 0, 0, 0);
    if (when.getTime() <= now) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: `reminder-${s.id}`,
      content: {
        title,
        body: `${s.module_name}\n${hmr(s.start_min, s.end_min)} · ${roomName(s.room_name, locale)} · ${s.master_name}`,
        data: { sessionId: s.id },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
    });
  }
}
