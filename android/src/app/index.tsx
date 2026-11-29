import { router, Stack } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Screen, colors } from '../components/ui';

export default function Home() {
  const actions = [
    { icon: '+', label: 'Capture a memory', hint: 'Add a note, voice or photo', go: () => router.push('/capture') },
    { icon: '▤', label: 'Review my diary', hint: 'Read past memories like a book', go: () => router.push('/browse') },
    { icon: '⌕', label: 'Find a memory', hint: 'Ask a question about my life', go: () => router.push('/find') },
    { icon: '▦', label: 'My day', hint: 'See today’s plan and notes', go: () => router.push('/day') },
    { icon: '♙', label: 'My profile', hint: 'Manage contacts and preferences', go: () => router.push('/profile') },
  ];
  return <Screen>
    <Stack.Screen options={{
      headerTitle: () => <Text accessibilityRole="header" style={home.title}>⚓ Anchor</Text>,
      headerRight: () => <Pressable accessibilityRole="button" accessibilityLabel="Check-in settings" onPress={() => router.push('/settings')} style={home.settings}><Text style={home.icon}>⚙</Text></Pressable>,
    }} />
    {actions.map(({ icon, label, hint, go }, index) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={go}
      style={({ pressed }) => [home.row, pressed && { opacity: 0.7 }]}>
      <View style={[home.iconBox, index === 0 && home.primaryIcon]}><Text importantForAccessibility="no" style={[home.icon, index === 0 && { color: colors.white }]}>{icon}</Text></View>
      <View style={home.copy}><Text style={home.label}>{label}</Text><Text style={home.hint}>{hint}</Text></View>
      <View pointerEvents="none" style={home.chevronSlot}><Text accessible={false} importantForAccessibility="no" style={home.chevron}>›</Text></View>
    </Pressable>)}
    <View style={home.tools}>
      <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/contacts', params: { mode: 'family' } })} style={home.tool}><Text style={home.hint}>Call family</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/contacts', params: { mode: 'help' } })} style={home.tool}><Text style={home.hint}>Help me</Text></Pressable>
    </View>
  </Screen>;
}

const home = StyleSheet.create({
  title: { color: colors.ink, fontWeight: '800', fontSize: 25 },
  settings: { paddingHorizontal: 11, minHeight: 48, justifyContent: 'center' },
  row: { minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#e6f2fd', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11 },
  iconBox: { width: 42, height: 42, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  primaryIcon: { backgroundColor: colors.blue },
  icon: { color: '#164e85', fontSize: 28, lineHeight: 34, includeFontPadding: false, fontWeight: '700' },
  copy: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 3 },
  label: { color: colors.ink, fontSize: 18, lineHeight: 23, fontWeight: '800' },
  hint: { color: colors.ink, fontSize: 15, lineHeight: 19 },
  chevronSlot: { width: 18, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  chevron: { color: colors.ink, fontSize: 25, lineHeight: 28, includeFontPadding: false },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tool: { flexGrow: 1, flexBasis: 125, minHeight: 48, padding: 10, alignItems: 'center', justifyContent: 'center', borderColor: colors.line, borderWidth: 1, borderRadius: 11 },
});
