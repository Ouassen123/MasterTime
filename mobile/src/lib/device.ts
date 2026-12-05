/**
 * Enregistrement léger de l'appareil à chaque connexion — indépendant du
 * push (aucun projectId EAS requis). Permet à l'admin de voir la flotte :
 * qui utilise l'app, sur quelle plateforme, quelle version/build.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { api } from './api';

const DEVICE_KEY = 'mt.device_id';

async function deviceId(): Promise<string> {
  let id = await AsyncStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    await AsyncStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export async function registerDevice(role: 'prof' | 'admin'): Promise<void> {
  try {
    const id = await deviceId();
    await api(`/api/${role}/device`, {
      method: 'POST',
      body: {
        device_id: id,
        platform: Platform.OS,
        app_version: Constants.expoConfig?.version ?? '',
        build_stamp: Number(process.env.EXPO_PUBLIC_BUILD_STAMP ?? '0'),
      },
    });
  } catch {
    // Enregistrement non critique : l'app fonctionne sans.
  }
}
