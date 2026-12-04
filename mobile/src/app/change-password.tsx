import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Btn, Card, PwdField, Screen, T, colors } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/storage';

export default function ChangePasswordScreen(): React.JSX.Element {
  const { t } = useI18n();
  const { mustChangePassword, changePassword, logout } = useAuth();
  const router = useRouter();
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const forced = mustChangePassword;

  const submit = async (): Promise<void> => {
    setErr('');
    if (newPwd !== again) return setErr(t.mismatch);
    setBusy(true);
    try {
      await changePassword(oldPwd, newPwd);
      say(t.passwordChanged);
      if (!forced && router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      setErr(e instanceof ApiError && e.message !== 'network' ? e.message : t.network);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        <Card>
          {forced && (
            <>
              <T bold size={18}>{t.firstLoginTitle}</T>
              <T muted style={{ marginBottom: 12 }}>{t.firstLoginHelp}</T>
            </>
          )}
          <PwdField label={t.oldPassword} value={oldPwd} onChangeText={setOldPwd} />
          <PwdField label={t.newPassword} value={newPwd} onChangeText={setNewPwd} />
          <PwdField label={t.confirmPassword} value={again} onChangeText={setAgain} />
          {err ? <T style={{ color: colors.danger, marginBottom: 10 }}>{err}</T> : null}
          <Btn
            label={t.confirm}
            onPress={() => void submit()}
            busy={busy}
            disabled={!oldPwd || newPwd.length < 8}
          />
          {forced && (
            <>
              <T style={{ height: 8 }}>{' '}</T>
              <Btn label={t.signOut} kind="ghost" onPress={() => void logout()} />
            </>
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}
