import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  api,
  getRole,
  loadSession,
  setRole,
  setServerUrl,
  setToken,
  setUnauthorizedHandler,
  type AdminMe,
  type Me,
  type Role,
} from './api';
import { useI18n } from './i18n';
import { registerDevice } from './device';
import { clearReminders, registerPush, syncReminders } from './notifications';

type Status = 'loading' | 'out' | 'in';

interface AuthValue {
  status: Status;
  role: Role;
  /** Profil prof (role = prof) ou admin (role = admin). */
  me: Me | null;
  adminMe: AdminMe | null;
  mustChangePassword: boolean;
  login: (role: Role, url: string, login: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAdmin: () => Promise<void>;
  changePassword: (oldPassword: string, newPassword: string) => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);
const base = (r: Role): string => (r === 'admin' ? '/api/admin' : '/api/prof');

export function AuthProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { setLocale, locale } = useI18n();
  const [status, setStatus] = useState<Status>('loading');
  const [role, setRoleState] = useState<Role>('prof');
  const [me, setMe] = useState<Me | null>(null);
  const [adminMe, setAdminMe] = useState<AdminMe | null>(null);

  const afterSignIn = useCallback(
    async (r: Role): Promise<void> => {
      setRoleState(r);
      if (r === 'admin') {
        const profile = await api<AdminMe>('/api/admin/me');
        setAdminMe(profile);
        setMe(null);
        await setLocale(profile.locale);
        setStatus('in');
        void registerDevice('admin');
        if (!profile.must_change_password) void registerPush('admin');
      } else {
        const profile = await api<Me>('/api/prof/me');
        setMe(profile);
        setAdminMe(null);
        await setLocale(profile.locale);
        setStatus('in');
        void registerDevice('prof');
        if (!profile.must_change_password) {
          void registerPush('prof');
          void syncReminders(profile.locale).catch(() => undefined);
        }
      }
    },
    [setLocale],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await api(`${base(getRole())}/logout`, { method: 'POST', body: {} });
    } catch {
      // déconnexion locale quoi qu'il arrive
    }
    await setToken(null);
    await clearReminders().catch(() => undefined);
    setMe(null);
    setAdminMe(null);
    setStatus('out');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void setToken(null);
      setMe(null);
      setAdminMe(null);
      setStatus('out');
    });
    void (async () => {
      const s = await loadSession();
      if (!s.token || !s.url) return setStatus('out');
      try {
        await afterSignIn(s.role);
      } catch {
        setStatus('out');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      role,
      me,
      adminMe,
      mustChangePassword: !!(me?.must_change_password ?? adminMe?.must_change_password),
      logout,
      login: async (r, url, loginId, password) => {
        await setServerUrl(url);
        const res = await api<{ token?: string }>(`${base(r)}/login`, {
          body: { login: loginId, password, client: 'mobile' },
        });
        if (!res.token) throw new Error('Jeton absent');
        await setRole(r);
        await setToken(res.token);
        await afterSignIn(r);
      },
      refreshAdmin: async () => setAdminMe(await api<AdminMe>('/api/admin/me')),
      changePassword: async (oldPassword, newPassword) => {
        await api(`${base(role)}/change-password`, {
          body: { old_password: oldPassword, new_password: newPassword },
        });
        await afterSignIn(role);
        if (role === 'prof') void syncReminders(locale).catch(() => undefined);
      },
    }),
    [status, role, me, adminMe, logout, afterSignIn, locale],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('AuthProvider manquant');
  return v;
}
