/**
 * Client HTTP du portail MasterTime (même serveur que le site web).
 * Authentification par jeton Bearer (stocké dans SecureStore).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'mt.token';
const URL_KEY = 'mt.apiUrl';

let baseUrl = '';
let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export const normalizeUrl = (u: string): string => {
  const v = u.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(v) ? v : v ? `https://${v}` : '';
};

export async function loadSession(): Promise<{ token: string | null; url: string }> {
  const savedUrl = (await AsyncStorage.getItem(URL_KEY)) ?? '';
  const fromConfig = String(Constants.expoConfig?.extra?.apiUrl ?? '');
  baseUrl = normalizeUrl(savedUrl || fromConfig);
  token = await SecureStore.getItemAsync(TOKEN_KEY);
  return { token, url: baseUrl };
}

export async function setServerUrl(u: string): Promise<void> {
  baseUrl = normalizeUrl(u);
  await AsyncStorage.setItem(URL_KEY, baseUrl);
}

export const getServerUrl = (): string => baseUrl;

export async function setToken(t: string | null): Promise<void> {
  token = t;
  if (t) await SecureStore.setItemAsync(TOKEN_KEY, t);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export const setUnauthorizedHandler = (fn: () => void): void => {
  onUnauthorized = fn;
};

export async function api<T = unknown>(
  path: string,
  opts: { method?: string; body?: unknown } = {},
): Promise<T> {
  if (!baseUrl) throw new ApiError('Serveur non configuré', 0);
  let res: Response;
  try {
    res = await fetch(baseUrl + path, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError('network', 0);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (res.status === 401 && token && !path.endsWith('/login')) onUnauthorized?.();
  if (!res.ok) throw new ApiError(data.error ?? `HTTP ${res.status}`, res.status);
  return data;
}

// --- Types de l'API --------------------------------------------------------

export interface Me {
  id: number;
  full_name: string;
  masters: { id: number; name: string }[];
  must_change_password: boolean;
  locale: 'ar' | 'fr';
}

export interface SessionItem {
  id: number;
  date: string;
  start_min: number;
  end_min: number;
  status: 'PREVUE' | 'REALISEE' | 'ANNULEE' | 'REPORTEE' | 'NON_ENCORE_REALISEE';
  module_name: string;
  room_name: string;
  master_name: string;
  pending_requests: number;
}

export interface FreeSlot {
  date: string;
  weekday: number;
  start_min: number;
  end_min: number;
  rooms: { id: number; name: string; capacity: number | null }[];
}

export interface RequestItem {
  id: number;
  kind: 'cancel' | 'move';
  status: 'pending' | 'approved' | 'rejected';
  reason: string;
  admin_note: string;
  session_date: string;
  start_min: number;
  end_min: number;
  module_name: string;
  master_name: string;
  proposed_date: string | null;
  proposed_start_min: number | null;
  proposed_end_min: number | null;
  proposed_room_name: string | null;
}

export interface NotificationItem {
  id: number;
  kind: string;
  title_fr: string;
  title_ar: string;
  body_fr: string;
  body_ar: string;
  is_read: number;
  created_at: string;
}

export interface NoteItem {
  id: number;
  rating: number | null;
  note: string;
  created_at: string;
}
