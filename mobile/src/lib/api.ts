/**
 * Client HTTP du portail MasterTime (même serveur que le site web).
 * Authentification par jeton Bearer (stocké dans SecureStore).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { secureDelete, secureGet, secureSet } from './storage';

const TOKEN_KEY = 'mt.token';
const URL_KEY = 'mt.apiUrl';
const ROLE_KEY = 'mt.role';

export type Role = 'prof' | 'admin';
let role: Role = 'prof';
export const getRole = (): Role => role;
export async function setRole(r: Role): Promise<void> {
  role = r;
  await AsyncStorage.setItem(ROLE_KEY, r);
}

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

/** Serveur fixe : l'utilisateur ne saisit plus que identifiant + mot de passe. */
export const SERVER_URL = 'https://mastertime.51.170.129.10.sslip.io';

export async function loadSession(): Promise<{ token: string | null; url: string; role: Role }> {
  role = (await AsyncStorage.getItem(ROLE_KEY)) === 'admin' ? 'admin' : 'prof';
  baseUrl = SERVER_URL;
  token = await secureGet(TOKEN_KEY);
  return { token, url: baseUrl, role };
}

export async function setServerUrl(u: string): Promise<void> {
  baseUrl = normalizeUrl(u);
  await AsyncStorage.setItem(URL_KEY, baseUrl);
}

export const getServerUrl = (): string => baseUrl;

export async function setToken(t: string | null): Promise<void> {
  token = t;
  if (t) await secureSet(TOKEN_KEY, t);
  else await secureDelete(TOKEN_KEY);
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

// --- Types admin -------------------------------------------------------------

export interface AdminMe {
  display_name: string;
  login: string;
  locale: 'ar' | 'fr';
  must_change_password: boolean;
  pending_requests: number;
}

export interface AdminRequest {
  id: number;
  session_id: number;
  professor_name: string;
  kind: 'cancel' | 'move';
  status: 'pending' | 'approved' | 'rejected';
  reason: string;
  admin_note: string;
  created_at: string;
  session_label: string;
  session_date: string;
  session_start_min: number;
  session_end_min: number;
  session_room_name: string | null;
  proposed_date: string | null;
  proposed_start_min: number | null;
  proposed_end_min: number | null;
  proposed_room_name: string | null;
}

export interface AdminAnnouncement {
  id: number;
  title_fr: string;
  title_ar: string;
  body_fr: string;
  body_ar: string;
  is_active: number;
  published_at: string;
}

export interface ProfessorBrief {
  id: number;
  full_name: string;
  nb_notes: number;
  avg_rating: number | null;
}

export interface PortalAccount {
  id: number;
  professor_id: number;
  professor_name: string;
  login: string;
  is_active: number;
  created_at: string;
  must_change_password: number;
  last_seen_at: string | null;
  nb_notes: number;
  avg_rating: number | null;
}

export interface NewAccount {
  professor_name: string;
  login: string;
  password: string;
}

export interface DeviceRow {
  device_id: string;
  professor_name: string | null;
  role: string;
  platform: string;
  app_version: string;
  build_stamp: number;
  last_seen_at: string;
  created_at: string;
}

export interface SiteSettings {
  site_title: string;
  site_subtitle: string;
  footer_text: string;
  color_primary: string;
  color_header: string;
  logo?: string;
}

export interface ProfessorEdit {
  id: number;
  full_name: string;
  internal_ref: string | null;
  email: string | null;
  phone: string | null;
  is_active: number;
}

export interface ProfessorForm {
  full_name: string;
  internal_ref: string | null;
  email: string | null;
  phone: string | null;
  is_active: boolean;
}

// --- Espace responsable de master (gestion des séances) ----------------------

export interface ManagedMaster {
  id: number;
  code: string;
  name: string;
  temps_amenage: number;
  level: 'M1' | 'M2';
}
export interface WeekSession {
  id: number;
  date: string;
  start_min: number;
  end_min: number;
  status: 'PREVUE' | 'REALISEE' | 'ANNULEE' | 'REPORTEE';
  /** 1 = créneau gelé par le responsable (migration 0014). */
  is_fixed: number;
  room_id: number;
  module_name: string;
  professor_name: string;
  room_name: string;
}
export interface MasterModuleItem {
  id: number;
  module_name: string;
  professor_name: string;
  professor_id: number;
  session_duration_min: number;
}
export interface SuggestedSlot {
  date: string;
  start_min: number;
  end_min: number;
  rooms: { room_id: number; name: string; capacity: number | null }[];
}
