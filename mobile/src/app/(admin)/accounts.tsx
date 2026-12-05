/**
 * Admin — gestion des comptes professeurs : création en masse ou individuelle,
 * code provisoire à régénérer, activation, message direct, partage WhatsApp.
 */
import * as Linking from 'expo-linking';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  View,
} from 'react-native';
import { Btn, Card, Field, Screen, T, colors } from '@/components/ui';
import {
  api,
  getServerUrl,
  type NewAccount,
  type PortalAccount,
  type ProfessorBrief,
} from '@/lib/api';
import { useI18n } from '@/lib/i18n';

interface Row {
  prof: ProfessorBrief;
  account?: PortalAccount;
}

function shareText(name: string, login: string, code: string): string {
  return `MasterTime — FSJP Tanger\n${name}\nLogin : ${login}\nCode : ${code}\n${getServerUrl()}`;
}

async function shareViaWhatsApp(text: string): Promise<void> {
  if (Platform.OS === 'web') {
    void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
  } else {
    await Share.share({ message: text });
  }
}

async function copyText(text: string): Promise<void> {
  if (Platform.OS === 'web' && navigator.clipboard) {
    await navigator.clipboard.writeText(text);
  } else {
    await Share.share({ message: text });
  }
}

/** Code provisoire côté client (même alphabet que le serveur). */
function genCode(): string {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const pick = (n: number) =>
    Array.from({ length: n }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
  return `${pick(4)}-${pick(4)}`;
}

export default function AccountsScreen(): React.JSX.Element {
  const { t } = useI18n();
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  // identifiants fraîchement générés, affichés une seule fois
  const [creds, setCreds] = useState<Record<number, { login: string; password: string }>>({});
  const [bulk, setBulk] = useState<NewAccount[]>([]);
  const [msgFor, setMsgFor] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState<number | 'bulk' | null>(null);
  const [sentTo, setSentTo] = useState<number | null>(null);
  const [pwdFor, setPwdFor] = useState<number | null>(null);
  const [pwd, setPwd] = useState('');
  const router = useRouter();

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErr('');
    try {
      const [profs, accounts] = await Promise.all([
        api<ProfessorBrief[]>('/api/admin/professors'),
        api<PortalAccount[]>('/api/admin/accounts'),
      ]);
      const byProf = new Map(accounts.map((a) => [a.professor_id, a]));
      setRows(profs.map((p) => ({ prof: p, account: byProf.get(p.id) })));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const shown = useMemo(
    () =>
      rows.filter((r) =>
        (r.prof.full_name + (r.account?.login ?? ''))
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
      ),
    [rows, q],
  );

  const doBulk = async (): Promise<void> => {
    setBusy('bulk');
    try {
      const created = await api<NewAccount[]>('/api/admin/accounts/bulk', {
        method: 'POST',
        body: {},
      });
      setBulk(created);
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const createOne = async (r: Row): Promise<void> => {
    setBusy(r.prof.id);
    try {
      const password = genCode();
      const login = `prof${r.prof.id}`;
      await api('/api/admin/accounts/create', {
        method: 'POST',
        body: { professor_id: r.prof.id, login, password },
      });
      setCreds((c) => ({ ...c, [r.prof.id]: { login, password } }));
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const resetCode = async (r: Row): Promise<void> => {
    setBusy(r.prof.id);
    try {
      const out = await api<{ password: string }>('/api/admin/accounts/reset', {
        method: 'POST',
        body: { id: r.account!.id },
      });
      setCreds((c) => ({
        ...c,
        [r.prof.id]: { login: r.account!.login, password: out.password },
      }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (r: Row): Promise<void> => {
    setBusy(r.prof.id);
    try {
      await api('/api/admin/accounts/toggle', {
        method: 'POST',
        body: { id: r.account!.id, active: !r.account!.is_active },
      });
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const sendMsg = async (profId: number): Promise<void> => {
    if (!msg.trim()) return;
    setBusy(profId);
    try {
      await api('/api/admin/notify', {
        method: 'POST',
        body: { professor_id: profId, message: msg.trim() },
      });
      setMsg('');
      setMsgFor(null);
      setSentTo(profId);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const setPassword = async (r: Row): Promise<void> => {
    if (pwd.trim().length < 6) return;
    setBusy(r.prof.id);
    setErr('');
    try {
      await api('/api/admin/accounts/password', {
        method: 'POST',
        body: { id: r.account!.id, password: pwd.trim() },
      });
      setCreds((c) => ({
        ...c,
        [r.prof.id]: { login: r.account!.login, password: pwd.trim() },
      }));
      setPwdFor(null);
      setPwd('');
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const cred = (id: number) => creds[id];

  /** Présence : session vue il y a < 3 min → en ligne, sinon « il y a… ». */
  const ago = (iso: string | null): { online: boolean; label: string } => {
    if (!iso) return { online: false, label: t.neverConnected };
    const ms = Date.now() - new Date(`${iso.replace(' ', 'T')}Z`).getTime();
    const min = Math.max(0, Math.floor(ms / 60000));
    if (min < 3) return { online: true, label: t.onlineNow };
    if (min < 60) return { online: false, label: `${t.lastSeenPrefix} ${min} ${t.unitMin}` };
    const h = Math.floor(min / 60);
    if (h < 24) return { online: false, label: `${t.lastSeenPrefix} ${h} ${t.unitHour}` };
    return { online: false, label: `${t.lastSeenPrefix} ${Math.floor(h / 24)} ${t.unitDay}` };
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 12 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <T muted size={13} style={{ marginBottom: 10 }}>{t.accountsHelp}</T>
        <Btn
          label={t.createAllAccounts}
          onPress={() => void doBulk()}
          busy={busy === 'bulk'}
        />
        {err ? <T style={{ color: colors.danger, marginTop: 8 }}>{err}</T> : null}

        {bulk.length > 0 && (
          <Card style={{ marginTop: 12 }}>
            <T bold style={{ marginBottom: 6 }}>
              {bulk.length} {t.accountsCreated} — {t.bulkResultTitle}
            </T>
            <Btn
              small
              kind="ghost"
              label={t.copyAll}
              onPress={() =>
                void copyText(
                  bulk
                    .map((a) => shareText(a.professor_name, a.login, a.password))
                    .join('\n\n'),
                )
              }
            />
            {bulk.map((a) => (
              <View
                key={a.login}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingVertical: 6,
                  borderTopWidth: 1,
                  borderTopColor: colors.line,
                  marginTop: 6,
                }}
              >
                <View style={{ flex: 1 }}>
                  <T bold size={14}>{a.professor_name}</T>
                  <T muted size={13}>{a.login} · {a.password}</T>
                </View>
                <Btn
                  small
                  label={t.shareWhatsApp}
                  onPress={() =>
                    void shareViaWhatsApp(shareText(a.professor_name, a.login, a.password))
                  }
                />
              </View>
            ))}
          </Card>
        )}

        <View style={{ marginTop: 12 }}>
          <Field label="" placeholder="🔍" value={q} onChangeText={setQ} />
        </View>

        {shown.map((r) => {
          const c = cred(r.prof.id);
          return (
            <Card key={r.prof.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <T bold style={{ flex: 1 }}>{r.prof.full_name}</T>
                {r.account ? (
                  <T size={12} style={{ color: r.account.is_active ? colors.ok : colors.danger }}>
                    {r.account.login}
                    {!r.account.is_active ? ` · ${t.disabledLabel}` : ''}
                  </T>
                ) : (
                  <T size={12} muted>{t.noAccount}</T>
                )}
              </View>

              {r.account && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  {(() => {
                    const s = ago(r.account!.last_seen_at);
                    return (
                      <T size={12} style={{ color: s.online ? colors.ok : colors.muted }}>
                        {s.online ? `● ${s.label}` : `○ ${s.label}`}
                      </T>
                    );
                  })()}
                  {r.account.must_change_password === 1 && (
                    <T size={11} muted>· {t.provisionalFlag}</T>
                  )}
                  {r.account.nb_notes > 0 && (
                    <T size={11} style={{ color: colors.gold }}>
                      · ★{r.account.avg_rating ?? '—'} ({r.account.nb_notes})
                    </T>
                  )}
                </View>
              )}

              {c && (
                <View
                  style={{
                    backgroundColor: '#ecfdf5',
                    borderRadius: 8,
                    padding: 10,
                    marginTop: 8,
                  }}
                >
                  <T size={13} bold style={{ color: colors.ok }}>{t.accountCreated}</T>
                  <T size={14} style={{ marginTop: 2 }}>
                    {t.loginId} : {c.login} · {t.codeLabel} : {c.password}
                  </T>
                  <T muted size={12}>{t.credentialsHint} — {t.provisionalCode}</T>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                    <Btn
                      small
                      label={t.shareWhatsApp}
                      onPress={() =>
                        void shareViaWhatsApp(shareText(r.prof.full_name, c.login, c.password))
                      }
                    />
                    <Btn
                      small
                      kind="ghost"
                      label={t.copyAll}
                      onPress={() =>
                        void copyText(shareText(r.prof.full_name, c.login, c.password))
                      }
                    />
                  </View>
                </View>
              )}

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                {!r.account && (
                  <Btn
                    small
                    label={t.createAccount}
                    busy={busy === r.prof.id}
                    onPress={() => void createOne(r)}
                  />
                )}
                {r.account && (
                  <>
                    <Btn
                      small
                      kind="ghost"
                      label={t.newCode}
                      busy={busy === r.prof.id}
                      onPress={() => void resetCode(r)}
                    />
                    <Btn
                      small
                      kind={r.account.is_active ? 'danger' : 'primary'}
                      label={r.account.is_active ? t.disableAcc : t.enableAcc}
                      busy={busy === r.prof.id}
                      onPress={() => void toggle(r)}
                    />
                    <Btn
                      small
                      kind="ghost"
                      label={`🔑 ${t.setPassword}`}
                      onPress={() => {
                        setPwdFor(pwdFor === r.prof.id ? null : r.prof.id);
                        setPwd('');
                      }}
                    />
                  </>
                )}
                <Btn
                  small
                  kind="ghost"
                  label={`⭐ ${t.viewNotes}`}
                  onPress={() =>
                    router.push({
                      pathname: '/notes/[id]',
                      params: { id: String(r.prof.id), name: r.prof.full_name },
                    })
                  }
                />
                <Btn
                  small
                  kind="ghost"
                  label={t.sendMessage}
                  onPress={() => {
                    setMsgFor(msgFor === r.prof.id ? null : r.prof.id);
                    setMsg('');
                  }}
                />
              </View>

              {pwdFor === r.prof.id && r.account && (
                <View style={{ marginTop: 8 }}>
                  <Field
                    label=""
                    placeholder={t.passwordPlaceholder}
                    value={pwd}
                    onChangeText={setPwd}
                    autoCapitalize="none"
                  />
                  <Btn
                    small
                    label={t.save}
                    busy={busy === r.prof.id}
                    disabled={pwd.trim().length < 6}
                    onPress={() => void setPassword(r)}
                  />
                </View>
              )}

              {msgFor === r.prof.id && (
                <View style={{ marginTop: 8 }}>
                  <Field
                    label=""
                    placeholder={t.messagePlaceholder}
                    value={msg}
                    onChangeText={setMsg}
                    multiline
                  />
                  <Btn
                    small
                    label={t.send}
                    busy={busy === r.prof.id}
                    onPress={() => void sendMsg(r.prof.id)}
                  />
                </View>
              )}
              {sentTo === r.prof.id && msgFor !== r.prof.id && (
                <T size={12} style={{ color: colors.ok, marginTop: 6 }}>{t.messageSent}</T>
              )}
            </Card>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
