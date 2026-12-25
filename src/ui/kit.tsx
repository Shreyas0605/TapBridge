import React from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import qrcode from 'qrcode-generator';
import { C, S } from './theme';

const ICONS = {
  back: 'M15 5l-7 7 7 7',
  home: 'M4 11l8-7 8 7v9H4z',
  recents: 'M5 5h14v14H5z',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  type: 'M3 6h18v12H3zM7 10h.01M12 10h.01M17 10h.01M8 14h8',
  point: 'M12 4v3M12 17v3M4 12h3M17 12h3M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  quick: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M8 15v4',
  keys: 'M9 9h6v6H9zM9 9V6.500a2.500 2.500 0 1 0-2.500 2.500H9M15 9V6.500a2.500 2.500 0 1 1 2.500 2.500H15M9 15v2.500a2.500 2.500 0 1 1-2.500-2.500H9M15 15v2.500a2.500 2.500 0 1 0 2.500-2.500H15',
  mouse: 'M12 3a6 6 0 0 1 6 6v6a6 6 0 0 1-12 0V9a6 6 0 0 1 6-6zM12 3v7M12 10h6',
  phone: 'M7 2h10v20H7zM11 18h2',
  pc: 'M3 4h18v12H3zM9 20h6M12 16v4',
  gear: 'M12 8.500a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7zM12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  close: 'M6 6l12 12M18 6L6 18',
  del: 'M9 6h11v12H9l-6-6zM12 10l4 4M16 10l-4 4',
  enter: 'M19 6v6H6M10 8l-4 4 4 4',
};
export type IconName = keyof typeof ICONS;

export const Icon = ({ name, color = C.text, size = 24 }: { name: IconName; color?: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d={ICONS[name]} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </Svg>
);

export function Button(p: {
  label: string;
  onPress: () => void;
  kind?: 'go' | 'plain' | 'stop';
  icon?: IconName;
  big?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const kind = p.kind ?? 'go';
  const ink = kind === 'go' ? C.onGo : C.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={p.label}
      disabled={p.disabled}
      onPress={p.onPress}
      style={({ pressed }) => [
        st.btn,
        { backgroundColor: kind === 'go' ? C.go : kind === 'stop' ? C.stop : C.line },
        p.big && { minHeight: 68 },
        (pressed || p.disabled) && { opacity: 0.6 },
        p.style,
      ]}>
      {p.icon && <Icon name={p.icon} color={ink} size={22} />}
      <Text style={{ color: ink, fontSize: p.big ? 21 : 17, lineHeight: p.big ? 31 : 26, fontWeight: '700', textAlign: 'center', flexShrink: 1 }}>
        {p.label}
      </Text>
    </Pressable>
  );
}

export const IconButton = (p: { icon: IconName; label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={p.label} onPress={p.onPress} hitSlop={8} style={st.round}>
    <Icon name={p.icon} color={C.dim} />
  </Pressable>
);

/** A full page: fixed top row, scrolling middle, actions fixed at the bottom. */
export function Page(p: { top?: React.ReactNode; children: React.ReactNode; bottom?: React.ReactNode; center?: boolean }) {
  const i = useSafeAreaInsets();
  return (
    // Android draws apps behind the keyboard now, so pages have to make room for it themselves.
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.bg, paddingTop: i.top, paddingLeft: i.left, paddingRight: i.right }}>
      {p.top && <View style={st.top}>{p.top}</View>}
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[st.col, { flexGrow: 1, gap: 18 }, p.center && { justifyContent: 'center' }]}>
        {p.children}
      </ScrollView>
      {p.bottom && <View style={[st.col, { gap: 10, paddingBottom: Math.max(i.bottom, 20) }]}>{p.bottom}</View>}
    </KeyboardAvoidingView>
  );
}

export const Waiting = () => <ActivityIndicator color={C.go} size="large" style={{ alignSelf: 'flex-start' }} />;

export function Qr({ value, size }: { value: string; size: number }) {
  const qr = qrcode(0, 'M');
  qr.addData(value);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${n + 6} ${n + 6}`} accessibilityLabel="QR code">
      <Rect width={n + 6} height={n + 6} rx={2} fill="#fff" />
      <Path d={d} fill="#000" />
    </Svg>
  );
}

export const Say = ({ t, sub }: { t: string; sub?: string }) => (
  <View style={{ gap: 10 }}>
    <Text accessibilityRole="header" style={S.title}>{t}</Text>
    {sub ? <Text style={S.body}>{sub}</Text> : null}
  </View>
);

const st = StyleSheet.create({
  btn: { minHeight: 54, borderRadius: 14, paddingHorizontal: 20, paddingVertical: 10, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  round: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, minHeight: 56, width: '100%', maxWidth: 640, alignSelf: 'center' },
  col: { paddingHorizontal: 24, paddingVertical: 16, width: '100%', maxWidth: 640, alignSelf: 'center' },
});
