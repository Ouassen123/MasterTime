/**
 * Pop-up de mise à jour (Android APK). Compare le numéro de build embarqué
 * (EXPO_PUBLIC_BUILD_STAMP, injecté par la CI) au version.json publié sur la
 * release mobile-latest. `mandatory: true` → pop-up bloquante (pas de « Plus
 * tard ») ; sinon facultative. Un tap télécharge l'APK → Android l'installe
 * par-dessus (identifiants et données conservés).
 * iPhone / web : toujours la dernière version servie — rien à afficher.
 */
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import { T, colors } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

const VERSION_URL =
  'https://github.com/Ouassen123/MasterTime/releases/download/mobile-latest/version.json';

interface RemoteVersion {
  build: number;
  apk_url: string;
  mandatory?: boolean;
  notes?: string;
}

const LOCAL_BUILD = Number(process.env.EXPO_PUBLIC_BUILD_STAMP ?? '0');

export function UpdateBanner(): React.JSX.Element | null {
  const { t } = useI18n();
  const [remote, setRemote] = useState<RemoteVersion | null>(null);
  const [later, setLater] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android' || LOCAL_BUILD <= 0) return;
    fetch(`${VERSION_URL}?t=${Date.now()}`)
      .then((r) => (r.ok ? (r.json() as Promise<RemoteVersion>) : null))
      .then((v) => setRemote(v))
      .catch(() => undefined);
  }, []);

  if (!remote || remote.build <= LOCAL_BUILD) return null;
  const mandatory = remote.mandatory === true;
  if (later && !mandatory) return null;

  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => { if (!mandatory) setLater(true); }}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 24 }}>
        <View style={{ backgroundColor: '#fff', borderRadius: 14, padding: 20 }}>
          <T bold size={18} style={{ textAlign: 'center', color: mandatory ? colors.danger : colors.ok }}>
            ⬆ {mandatory ? t.updateRequired : t.updateAvailable}
          </T>
          <T muted style={{ textAlign: 'center', marginTop: 8 }}>
            {mandatory ? t.updateRequiredHint : t.updateHint}
          </T>
          {remote.notes ? (
            <T size={13} style={{ marginTop: 10, textAlign: 'center' }}>
              {remote.notes}
            </T>
          ) : null}
          <Pressable
            onPress={() => void Linking.openURL(remote.apk_url)}
            style={{ backgroundColor: colors.primary, borderRadius: 10, padding: 13, marginTop: 16 }}
          >
            <T bold style={{ color: '#fff', textAlign: 'center' }}>
              {t.updateNow}
            </T>
          </Pressable>
          {!mandatory && (
            <Pressable onPress={() => setLater(true)} style={{ padding: 12, marginTop: 4 }}>
              <T muted style={{ textAlign: 'center' }}>
                {t.updateLater}
              </T>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}
