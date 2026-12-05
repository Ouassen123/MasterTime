import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Card, Screen, T, colors } from '@/components/ui';
import { api, type DeviceRow } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

const VERSION_URL =
  'https://github.com/Ouassen123/MasterTime/releases/download/mobile-latest/version.json';

interface RemoteVersion {
  build: number;
}

const ICONS: Record<string, string> = { android: '🤖', ios: '🍎', web: '🌐' };

export default function AdminDevicesScreen(): React.JSX.Element {
  const { t } = useI18n();
  const [rows, setRows] = useState<DeviceRow[]>([]);
  const [latestBuild, setLatestBuild] = useState(0);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      setRows(await api<DeviceRow[]>('/api/admin/devices'));
    } catch {
      // conserve l'affichage
    } finally {
      setLoading(false);
    }
    fetch(`${VERSION_URL}?t=${Date.now()}`)
      .then((r) => (r.ok ? (r.json() as Promise<RemoteVersion>) : null))
      .then((v) => setLatestBuild(v?.build ?? 0))
      .catch(() => undefined);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /** Présence : appareil vu il y a < 3 min → en ligne, sinon « il y a… ». */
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
        {rows.length === 0 && !loading && (
          <T muted style={{ textAlign: 'center', marginTop: 24 }}>{t.noDevices}</T>
        )}
        {rows.map((d) => {
          const s = ago(d.last_seen_at);
          const outdated =
            latestBuild > 0 && d.platform === 'android' && d.build_stamp > 0 && d.build_stamp < latestBuild;
          return (
            <Card key={d.device_id} style={{ marginTop: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <T size={20}>{ICONS[d.platform] ?? '📱'}</T>
                <View style={{ flex: 1, marginStart: 8 }}>
                  <T bold>
                    {d.professor_name ?? (d.role === 'admin' ? t.deviceAdmin : t.deviceUnknown)}
                  </T>
                  <T size={12} muted>
                    {d.app_version ? `v${d.app_version}` : '—'}
                    {d.build_stamp > 0 ? ` • build ${d.build_stamp}` : ''}
                    {' • '}{d.platform}
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View
                      style={{
                        width: 8, height: 8, borderRadius: 4, marginEnd: 4,
                        backgroundColor: s.online ? colors.ok : colors.line,
                      }}
                    />
                    <T size={12} style={{ color: s.online ? colors.ok : colors.muted }}>
                      {s.label}
                    </T>
                  </View>
                  {outdated && (
                    <T size={12} bold style={{ color: colors.gold, marginTop: 2 }}>
                      ⬆ v.{latestBuild}
                    </T>
                  )}
                </View>
              </View>
            </Card>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
