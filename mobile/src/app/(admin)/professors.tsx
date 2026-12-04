import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Btn, Card, Chip, Field, Screen, T, colors } from '@/components/ui';
import { api, type ProfessorBrief, type ProfessorForm } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

const EMPTY: ProfessorForm = { full_name: '', internal_ref: null, email: null, phone: null, is_active: true };

export default function ProfessorsScreen(): React.JSX.Element {
  const { t } = useI18n();
  const router = useRouter();
  const [rows, setRows] = useState<ProfessorBrief[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [form, setForm] = useState<ProfessorForm>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      setRows(await api<ProfessorBrief[]>('/api/admin/professors'));
    } catch {
      // conserve l'affichage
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
    () => rows.filter((r) => r.full_name.toLowerCase().includes(q.trim().toLowerCase())),
    [rows, q],
  );

  const openNew = (): void => {
    setForm(EMPTY);
    setEditing('new');
    setMsg('');
    setErr('');
  };

  const openEdit = async (id: number): Promise<void> => {
    setErr('');
    setMsg('');
    try {
      const p = await api<{ id: number; full_name: string; internal_ref: string | null; email: string | null; phone: string | null; is_active: number }>(
        `/api/admin/professor?id=${id}`,
      );
      setForm({
        full_name: p.full_name,
        internal_ref: p.internal_ref,
        email: p.email,
        phone: p.phone,
        is_active: p.is_active === 1,
      });
      setEditing(p.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const save = async (): Promise<void> => {
    if (!form.full_name.trim()) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const body = {
        full_name: form.full_name.trim(),
        internal_ref: form.internal_ref?.trim() || null,
        email: form.email?.trim() || null,
        phone: form.phone?.trim() || null,
        is_active: form.is_active,
      };
      if (editing === 'new') {
        await api('/api/admin/professors/create', { method: 'POST', body: JSON.stringify(body) });
      } else {
        await api('/api/admin/professors/update', { method: 'POST', body: JSON.stringify({ ...body, id: editing }) });
      }
      setMsg(t.profSaved);
      setEditing(null);
      void load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (editing !== null) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={{ padding: 12 }}>
          <Card>
            <T bold size={17} style={{ marginBottom: 10 }}>
              {editing === 'new' ? t.newProf : t.editProf}
            </T>
            <Field
              label={t.profName}
              value={form.full_name}
              onChangeText={(v) => setForm({ ...form, full_name: v })}
            />
            <Field
              label={t.profRef}
              value={form.internal_ref ?? ''}
              onChangeText={(v) => setForm({ ...form, internal_ref: v })}
            />
            <Field
              label={t.profEmail}
              value={form.email ?? ''}
              keyboardType="email-address"
              onChangeText={(v) => setForm({ ...form, email: v })}
            />
            <Field
              label={t.profPhone}
              value={form.phone ?? ''}
              keyboardType="phone-pad"
              onChangeText={(v) => setForm({ ...form, phone: v })}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              <Chip label={t.activeLabel} selected={form.is_active} onPress={() => setForm({ ...form, is_active: true })} />
              <Chip label={t.inactiveLabel} color={colors.danger} selected={!form.is_active} onPress={() => setForm({ ...form, is_active: false })} />
            </View>
            {!!err && <T style={{ color: colors.danger, marginBottom: 8 }}>{err}</T>}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Btn label={t.save} onPress={() => void save()} busy={busy} disabled={!form.full_name.trim()} />
              </View>
              <View style={{ flex: 1 }}>
                <Btn label={t.cancel} kind="ghost" onPress={() => setEditing(null)} />
              </View>
            </View>
          </Card>
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 12 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <Field label="" placeholder="🔍" value={q} onChangeText={setQ} />
        <Btn label={`+ ${t.newProf}`} onPress={openNew} />
        {!!msg && <T style={{ color: colors.ok, textAlign: 'center', marginVertical: 8 }}>{msg}</T>}
        {!!err && <T style={{ color: colors.danger, textAlign: 'center', marginVertical: 8 }}>{err}</T>}
        <View style={{ height: 10 }} />
        {shown.length === 0 && !loading && <T muted style={{ textAlign: 'center' }}>{t.noProfs}</T>}
        {shown.map((p) => (
          <Card key={p.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Pressable
                style={{ flex: 1 }}
                onPress={() => router.push({ pathname: '/notes/[id]', params: { id: String(p.id), name: p.full_name } })}
              >
                <T bold>{p.full_name}</T>
              </Pressable>
              <T style={{ color: colors.gold }}>
                {p.avg_rating ? `★ ${p.avg_rating} (${p.nb_notes})` : p.nb_notes ? `(${p.nb_notes})` : ''}
              </T>
              <Btn small kind="ghost" label={`✏️ ${t.editLabel}`} onPress={() => void openEdit(p.id)} />
            </View>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
