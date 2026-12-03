import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  api,
  loadSession,
  setServerUrl,
  setToken,
  setUnauthorizedHandler,
  type Me,
} from './api';
import { useI18n } from './i18n';
import { clearReminders, registerPush, syncReminders } from './notifications';

type Status = 'loading' | 'out' | 'in';

interface AuthValue {
  status: Status;
  me: Me | null;
  login: (url: string, login: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  changePassword: (oldPassword: string, newPassword: string) => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { setLocale, locale } = useI18n();
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<Me | null>(null);

  const afterSignIn = useCallback(
    async (profile: Me): Promise<void> => {
      setMe(profile);
      await setLocale(profile.locale);
      setStatus('in');
      if (!profile.must_change_password) {
        void registerPush();
        void syncReminders(profile.locale).catch(() => undefined);
      }
    },
    [setLocale],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await api('/api/prof/logout', { method: 'POST', body: {} });
    } catch {
      // déconnexion locale quoi qu'il arrive
    }
    await setToken(null);
    await clearReminders().catch(() => undefined);
    setMe(null);
    setStatus('out');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void setToken(null);
      setMe(null);
      setStatus('out');
    });
    void (async () => {
      const s = await loadSession();
      if (!s.token || !s.url) return setStatus('out');
      try {
        await afterSignIn(await api<Me>('/api/prof/me'));
      } catch {
        setStatus('out');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      me,
      logout,
      login: async (url, loginId, password) => {
        await setServerUrl(url);
        const r = await api<{ token?: string }>('/api/prof/login', {
          body: { login: loginId, password, client: 'mobile' },
        });
        if (!r.token) throw new Error('Jeton absent');
        await setToken(r.token);
        await afterSignIn(await api<Me>('/api/prof/me'));
      },
      refreshMe: async () => setMe(await api<Me>('/api/prof/me')),
      changePassword: async (oldPassword, newPassword) => {
        await api('/api/prof/change-password', {
          body: { old_password: oldPassword, new_password: newPassword },
        });
        const profile = await api<Me>('/api/prof/me');
        setMe(profile);
        void registerPush();
        void syncReminders(locale).catch(() => undefined);
      },
    }),
    [status, me, logout, afterSignIn, locale],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('AuthProvider manquant');
  return v;
}
