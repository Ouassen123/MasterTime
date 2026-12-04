import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextInputProps, TextStyle, ViewStyle } from 'react-native';
import { useI18n } from '@/lib/i18n';

export const colors = {
  bg: '#f1f5f9',
  card: '#ffffff',
  ink: '#0f172a',
  muted: '#64748b',
  line: '#e2e8f0',
  primary: '#1d4ed8',
  danger: '#b91c1c',
  ok: '#15803d',
  gold: '#b45309',
};

/** Texte aligné selon la langue (RTL pour l'arabe). */
export function T({
  children,
  style,
  muted,
  bold,
  size,
  ...rest
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  muted?: boolean;
  bold?: boolean;
  size?: number;
  numberOfLines?: number;
}): React.JSX.Element {
  const { isRTL } = useI18n();
  return (
    <Text
      {...rest}
      style={[
        {
          color: muted ? colors.muted : colors.ink,
          fontSize: size ?? 15,
          fontWeight: bold ? '700' : '400',
          textAlign: isRTL ? 'right' : 'left',
          writingDirection: isRTL ? 'rtl' : 'ltr',
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}): React.JSX.Element {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Btn({
  label,
  onPress,
  kind = 'primary',
  small,
  busy,
  disabled,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'danger' | 'ghost';
  small?: boolean;
  busy?: boolean;
  disabled?: boolean;
}): React.JSX.Element {
  const bg = kind === 'danger' ? colors.danger : kind === 'ghost' ? colors.line : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        { backgroundColor: bg, opacity: pressed || disabled ? 0.6 : 1 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'ghost' ? colors.ink : '#fff'} />
      ) : (
        <Text style={[s.btnText, small && { fontSize: 13 }, kind === 'ghost' && { color: colors.ink }]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string }): React.JSX.Element {
  const { isRTL } = useI18n();
  const { label, style, ...rest } = props;
  return (
    <View style={{ marginBottom: 12 }}>
      <T muted size={13} style={{ marginBottom: 4 }}>
        {label}
      </T>
      <TextInput
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        {...rest}
        style={[
          s.input,
          { textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' },
          style,
        ]}
      />
    </View>
  );
}

/** Champ mot de passe avec œil afficher/masquer. */
export function PwdField(props: TextInputProps & { label: string }): React.JSX.Element {
  const { isRTL } = useI18n();
  const { label, style, ...rest } = props;
  const [show, setShow] = useState(false);
  return (
    <View style={{ marginBottom: 12 }}>
      <T muted size={13} style={{ marginBottom: 4 }}>
        {label}
      </T>
      <View style={{ justifyContent: 'center' }}>
        <TextInput
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry={!show}
          {...rest}
          style={[
            s.input,
            { textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' },
            isRTL ? { paddingLeft: 44 } : { paddingRight: 44 },
            style,
          ]}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => setShow((v) => !v)}
          hitSlop={10}
          style={{
            position: 'absolute',
            end: 12,
          }}
        >
          <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.muted} />
        </Pressable>
      </View>
    </View>
  );
}

export function Chip({
  label,
  color = colors.primary,
  onPress,
  selected,
}: {
  label: string;
  color?: string;
  onPress?: () => void;
  selected?: boolean;
}): React.JSX.Element {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[
        s.chip,
        { borderColor: color, backgroundColor: selected ? color : 'transparent' },
      ]}
    >
      <Text style={{ color: selected ? '#fff' : color, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function Screen({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { isRTL } = useI18n();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, direction: isRTL ? 'rtl' : 'ltr' }}>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.line,
  },
  btn: {
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  btnSmall: { paddingVertical: 7, paddingHorizontal: 12, minHeight: 34 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.ink,
  },
  chip: {
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginEnd: 6,
    marginBottom: 6,
  },
});
