import Feather from '@expo/vector-icons/Feather';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, Screen, colors } from '../components/ui';

function HomeTask({ label, icon, primary, onPress }: {
  label: string; icon: ComponentProps<typeof Feather>['name']; primary?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" onPress={onPress}
    style={({ pressed }) => [home.task, primary && home.primary, pressed && home.pressed]}>
    <Feather accessible={false} name={icon} size={30} color={primary ? colors.white : colors.blue} />
    <Text style={[home.taskLabel, primary && home.primaryLabel]}>{label}</Text>
  </Pressable>;
}

export default function Home() {
  const [today, setToday] = useState(() => new Date());
  useFocusEffect(useCallback(() => { setToday(new Date()); }, []));
  return <SafeAreaView style={home.safe}>
    <Screen contentContainerStyle={home.content}>
      <View style={home.heading}>
        <Text accessibilityRole="header" style={home.title}>Anchor</Text>
        <Text style={home.date}>{today.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
      </View>
      <HomeTask primary label="Save a memory" icon="edit-3" onPress={() => router.push('/capture')} />
      <HomeTask label="Find a memory" icon="search" onPress={() => router.push('/find')} />
      <View style={home.other}>
        <Action label="My plans" onPress={() => router.push('/day')} />
        <Action label="Call family" onPress={() => router.push({ pathname: '/contacts', params: { mode: 'family' } })} />
      </View>
      <Action label="More options" onPress={() => router.push('/profile')} />
    </Screen>
  </SafeAreaView>;
}

const home = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  content: { paddingTop: 20, gap: 16 },
  heading: { gap: 4, paddingBottom: 10 },
  title: { color: colors.ink, fontSize: 36, fontWeight: '800' },
  date: { color: colors.muted, fontSize: 19, lineHeight: 27 },
  task: { minHeight: 100, flexDirection: 'row', alignItems: 'center', gap: 16, padding: 20,
    borderRadius: 18, borderWidth: 2, borderColor: colors.blue, backgroundColor: colors.white },
  primary: { backgroundColor: colors.blue },
  primaryLabel: { color: colors.white },
  taskLabel: { flex: 1, color: colors.ink, fontSize: 25, fontWeight: '800' },
  other: { gap: 12, marginTop: 6 },
  pressed: { opacity: 0.75 },
});
