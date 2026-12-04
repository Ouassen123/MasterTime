/**
 * Admin — réglages du site public : titre, sous-titre, pied de page, couleurs
 * et logo. Appliqués immédiatement aux pages publiques.
 */
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { Btn, Card, Field, Screen, T, colors } from '@/components/ui';
import { api, type SiteSettings } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

const EMPTY: SiteSettings = {
  site_title: '',
  site_subtitle: '',
  footer_text: '',
  color_primary: '',
  color_header: '',
  logo: '',
};

const valid = (c: string): boolean => /^#[0-9a-fA-F]{3,8}$/.test(c.trim());

export default function SiteScreen(): React.JSX.Element {
  const { t } = useI18n();
  const [form, setForm] = useState<SiteSettings>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErr('');
    try {
      const s = await api<SiteSettings>('/api/admin/site-settings');
      setForm({ ...EMPTY, ...s });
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

  const set = (k: keyof SiteSettings) => (v: string) =>
    setForm((f) => ({ ...f, [k]: v }));

  const save = async (): Promise<void> => {
    setSaving(true);
    setErr('');
    setSaved(false);
    try {
      await api('/api/admin/site-settings', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setSaved(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const pickLogo = async (): Promise<void> => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    });
    if (result.canceled || !result.assets[0]?.base64) return;
    const mime = result.assets[0].mimeType ?? 'image/png';
    set('logo')(`data:${mime};base64,${result.assets[0].base64}`);
  };

  const headerColor = valid(form.color_header) ? form.color_header.trim() : colors.primary;

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <T muted size={13} style={{ marginBottom: 10 }}>{t.siteHelp}</T>

        {/* Aperçu de l'en-tête du site */}
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <View style={{ backgroundColor: headerColor, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {!!form.logo && (
              <Image source={{ uri: form.logo }} style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#fff' }} />
            )}
            <View style={{ flex: 1 }}>
              <T bold style={{ color: '#fff', fontSize: 17 }} numberOfLines={1}>
                {form.site_title || '—'}
              </T>
              <T size={13} style={{ color: 'rgba(255,255,255,.85)' }} numberOfLines={1}>
                {form.site_subtitle || '—'}
              </T>
            </View>
          </View>
          <View style={{ padding: 10 }}>
            <T size={12} muted>
              {t.previewLabel} · {form.footer_text || '—'}
            </T>
          </View>
        </Card>

        <Card style={{ marginTop: 12 }}>
          {/* Logo */}
          <T muted size={13} style={{ marginBottom: 6 }}>{t.logoLabel}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: colors.line,
                backgroundColor: colors.bg,
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              {form.logo ? (
                <Image source={{ uri: form.logo }} style={{ width: 64, height: 64 }} />
              ) : (
                <T muted size={11} style={{ textAlign: 'center' }}>{t.logoEmpty}</T>
              )}
            </View>
            <View style={{ flex: 1, gap: 8 }}>
              <Btn small label={t.logoPick} onPress={() => void pickLogo()} />
              {!!form.logo && (
                <Btn small kind="danger" label={t.logoRemove} onPress={() => set('logo')('')} />
              )}
            </View>
          </View>

          <Field label={t.siteTitle} value={form.site_title} onChangeText={set('site_title')} />
          <Field label={t.siteSubtitle} value={form.site_subtitle} onChangeText={set('site_subtitle')} />
          <Field label={t.footerText} value={form.footer_text} onChangeText={set('footer_text')} />

          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Field
                label={t.colorPrimary}
                placeholder={t.colorHint}
                value={form.color_primary}
                onChangeText={set('color_primary')}
                style={{ textAlign: 'left', writingDirection: 'ltr' }}
              />
              <View
                style={{
                  height: 14,
                  borderRadius: 4,
                  backgroundColor: valid(form.color_primary) ? form.color_primary.trim() : colors.line,
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label={t.colorHeader}
                placeholder={t.colorHint}
                value={form.color_header}
                onChangeText={set('color_header')}
                style={{ textAlign: 'left', writingDirection: 'ltr' }}
              />
              <View
                style={{
                  height: 14,
                  borderRadius: 4,
                  backgroundColor: valid(form.color_header) ? form.color_header.trim() : colors.line,
                }}
              />
            </View>
          </View>

          {err ? <T style={{ color: colors.danger, marginTop: 8 }}>{err}</T> : null}
          {saved && <T style={{ color: colors.ok, marginTop: 8 }}>{t.siteSaved}</T>}

          <View style={{ marginTop: 12 }}>
            <Btn label={t.save} onPress={() => void save()} busy={saving || loading} />
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}
