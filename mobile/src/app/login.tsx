import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn, Card, Chip, Field, PwdField, Screen, T, colors } from '@/components/ui';
import { UpdateBanner } from '@/components/UpdateBanner';
import { ApiError, getRole, getServerUrl, type Role } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';

export default function LoginScreen(): React.JSX.Element {
  const { t, locale, setLocale } = useI18n();
  const { login } = useAuth();
  const [url, setUrl] = useState(getServerUrl());
  const [showServer, setShowServer] = useState(!getServerUrl());
  const [role, setRoleSel] = useState<Role>(getRole());
  const [id, setId] = useState('');
  const [pwd, setPwd] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (): Promise<void> => {
    setErr('');
    setBusy(true);
    try {
      await login(role, url, id.trim(), pwd);
    } catch (e) {
      setErr(e instanceof ApiError && e.message !== 'network' ? e.message : t.network);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={{ padding: 20, flexGrow: 1, justifyContent: 'center' }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={{ alignItems: 'center', marginBottom: 20 }}>
              <T bold size={24} style={{ color: colors.primary, textAlign: 'center' }}>
                {t.appName}
              </T>
              <T muted style={{ textAlign: 'center' }}>FSJP Tanger</T>
            </View>
            <View style={{ flexDirection: 'row', marginBottom: 12 }}>
              <Chip label="العربية" selected={locale === 'ar'} onPress={() => void setLocale('ar')} />
              <Chip label="Français" selected={locale === 'fr'} onPress={() => void setLocale('fr')} />
            </View>
            <Card>
              <View style={{ flexDirection: 'row', marginBottom: 10 }}>
                <Chip label={t.roleProf} selected={role === 'prof'} onPress={() => setRoleSel('prof')} />
                <Chip label={t.roleAdmin} selected={role === 'admin'} onPress={() => setRoleSel('admin')} />
              </View>
              <T bold size={18} style={{ marginBottom: 10 }}>{t.login}</T>

              {showServer ? (
                <>
                  <Field label={t.server} value={url} onChangeText={setUrl} keyboardType="url" placeholder="https://…" />
                  <T muted size={12} style={{ marginTop: -8, marginBottom: 12 }}>{t.serverHint}</T>
                </>
              ) : (
                <Pressable onPress={() => setShowServer(true)} style={{ marginBottom: 12 }}>
                  <T muted size={13}>⚙ {t.server} — {url}</T>
                </Pressable>
              )}

              <Field label={t.loginId} value={id} onChangeText={setId} />
              <PwdField label={t.password} value={pwd} onChangeText={setPwd} onSubmitEditing={() => void submit()} />
              {err ? <T style={{ color: colors.danger, marginBottom: 10 }}>{err}</T> : null}
              <Btn label={t.signIn} onPress={() => void submit()} busy={busy} disabled={!url || !id || !pwd} />
              <UpdateBanner />
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Screen>
  );
}
