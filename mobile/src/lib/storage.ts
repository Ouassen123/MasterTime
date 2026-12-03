/**
 * Stockage clé/valeur : SecureStore sur mobile (Keychain / Keystore),
 * localStorage en mode web (tests sur PC — SecureStore n'y existe pas).
 */
import * as SecureStore from 'expo-secure-store';
import { Alert, Platform } from 'react-native';

export const secureGet = async (key: string): Promise<string | null> =>
  Platform.OS === 'web' ? globalThis.localStorage?.getItem(key) ?? null : SecureStore.getItemAsync(key);

export const secureSet = async (key: string, value: string): Promise<void> => {
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
};

export const secureDelete = async (key: string): Promise<void> => {
  if (Platform.OS === 'web') globalThis.localStorage?.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
};

/** Message simple (Alert.alert est sans effet sur le web). */
export function say(message: string): void {
  if (Platform.OS === 'web') globalThis.alert?.(message);
  else Alert.alert(message);
}
