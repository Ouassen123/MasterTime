/**
 * Bannière « mise à jour disponible » (Android APK).
 * Compare le numéro de build embarqué (EXPO_PUBLIC_BUILD_STAMP, injecté par
 * la CI GitHub) avec le version.json publié sur la release mobile-latest.
 * Un tap télécharge l'APK → Android propose l'installation par-dessus
 * (identifiants et données conservés, pas de réinstallation complète).
 */
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Platform, Pressable } from 'react-native';
import { T, colors } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

const VERSION_URL =
  'https://github.com/Ouassen123/MasterTime/releases/download/mobile-latest/version.json';

interface RemoteVersion {
  build: number;
  apk_url: string;
}

const LOCAL_BUILD = Number(process.env.EXPO_PUBLIC_BUILD_STAMP ?? '0');

export function UpdateBanner(): React.JSX.Element | null {
  const { t } = useI18n();
  const [remote, setRemote] = useState<RemoteVersion | null>(null);

  useEffect(() => {
    // Web app / iPhone : toujours la dernière version servie — rien à afficher.
    if (Platform.OS !== 'android' || LOCAL_BUILD <= 0) return;
    fetch(`${VERSION_URL}?t=${Date.now()}`)
      .then((r) => (r.ok ? (r.json() as Promise<RemoteVersion>) : null))
      .then((v) => setRemote(v))
      .catch(() => undefined);
  }, []);

  if (!remote || remote.build <= LOCAL_BUILD) return null;

  return (
    <Pressable
      onPress={() => void Linking.openURL(remote.apk_url)}
      style={{
        backgroundColor: '#ecfdf5',
        borderColor: colors.ok,
        borderWidth: 1,
        borderRadius: 10,
        padding: 12,
        marginTop: 12,
      }}
    >
      <T bold style={{ color: colors.ok, textAlign: 'center' }}>
        ⬆ {t.updateAvailable}
      </T>
      <T size={12} muted style={{ textAlign: 'center' }}>
        {t.updateHint}
      </T>
    </Pressable>
  );
}
