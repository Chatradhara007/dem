import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { colors } from '../components/ui';
import { NavigationMenu } from '../components/navigation';
import { initialize } from '../services/diary';

export default function Layout() {
  return <SQLiteProvider databaseName="anchor-local.db" onInit={initialize}>
    <StatusBar style="dark" />
    <Stack screenOptions={{ headerTintColor: colors.ink, headerStyle: { backgroundColor: colors.paper }, headerShadowVisible: false, headerRight: () => <NavigationMenu /> }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="capture" options={{ title: 'Capture a memory' }} />
      <Stack.Screen name="find" options={{ title: 'Find a memory' }} />
      <Stack.Screen name="diary" options={{ title: 'Diary — Review' }} />
      <Stack.Screen name="browse" options={{ title: 'My diary' }} />
      <Stack.Screen name="profile" options={{ title: 'My profile' }} />
      <Stack.Screen name="day" options={{ title: 'My day' }} />
      <Stack.Screen name="contacts" options={{ title: 'Trusted contacts' }} />
      <Stack.Screen name="settings" options={{ title: 'Check-in settings' }} />
      <Stack.Screen name="commands" options={{ title: 'Anchor commands' }} />
      <Stack.Screen name="check-in" options={{ title: 'Anchor check-in' }} />
      <Stack.Screen name="shared-review" options={{ title: 'Review shared items' }} />
    </Stack>
  </SQLiteProvider>;
}
