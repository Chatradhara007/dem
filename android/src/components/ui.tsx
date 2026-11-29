import type { PropsWithChildren } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewProps } from 'react-native';

export const colors = { ink: '#172c42', muted: '#4c6277', blue: '#22557d', line: '#d8e3e9', mist: '#e7f0f6', paper: '#f5f8fa', white: '#ffffff' };

export function Screen({ children, contentContainerStyle, ...props }: ScrollViewProps) {
  return <ScrollView keyboardShouldPersistTaps="handled" {...props} style={[styles.scroll, props.style]} contentContainerStyle={[styles.screen, contentContainerStyle]}>{children}</ScrollView>;
}

export function Heading({ children }: PropsWithChildren) {
  return <Text accessibilityRole="header" style={styles.heading}>{children}</Text>;
}

export function Body({ children }: PropsWithChildren) {
  return <Text style={styles.body}>{children}</Text>;
}

export function Card({ children }: PropsWithChildren) {
  return <View style={styles.card}>{children}</View>;
}

export function Action({ label, onPress, primary, disabled }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, primary && styles.primary, (pressed || disabled) && { opacity: 0.65 }]}>
    <Text style={[styles.label, primary && { color: colors.white }]}>{label}</Text>
  </Pressable>;
}

export const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.paper },
  screen: { width: '100%', maxWidth: 620, alignSelf: 'center', padding: 18, paddingBottom: 40, gap: 13, flexGrow: 1 },
  fieldLabel: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  heading: { color: colors.ink, fontFamily: 'serif', fontSize: 30, fontWeight: '700', lineHeight: 38 },
  body: { color: colors.ink, fontSize: 17, lineHeight: 25 },
  card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 18, gap: 12 },
  button: { minHeight: 54, justifyContent: 'center', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.mist, borderRadius: 12, padding: 13 },
  primary: { backgroundColor: colors.blue, borderColor: colors.blue },
  label: { textAlign: 'center', color: colors.ink, fontWeight: '700', fontSize: 18 },
  input: { color: colors.ink, backgroundColor: colors.white, borderColor: colors.line, borderWidth: 1, borderRadius: 12, padding: 14, fontSize: 18, minHeight: 54 },
  photo: { width: '100%', aspectRatio: 1.5, borderRadius: 10, backgroundColor: colors.mist },
});
