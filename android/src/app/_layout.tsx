import { Stack } from 'expo-router';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { colors } from '../components/ui';
import { initialize, nanoPreviewPreference } from '../services/diary';
import { initializeRole2Database } from '../storage/role2Database';
import { SharedSessionProvider, useShared } from '../services/shared-session';
import { setPreviewNano } from '../services/android-native';

async function initializeAnchor(db: SQLiteDatabase) {
  await initialize(db);
  setPreviewNano(await nanoPreviewPreference());
}

export default function Layout() {
  return <SQLiteProvider databaseName="anchor-shared.db">
    <SharedSessionProvider>
      <ScopedScreens />
    </SharedSessionProvider>
  </SQLiteProvider>;
}

async function initializeAccountDiary(db: SQLiteDatabase) {
  await initializeAnchor(db);
  await initializeRole2Database(db);
}

function ScopedScreens() {
  const { account } = useShared();
  const key = account ? 'anchor-account-' + encodeURIComponent(account.uid) + '.db' : 'anchor-local.db';
  return <SQLiteProvider key={key} databaseName={key} onInit={account ? initializeAccountDiary : initializeAnchor}>
    <StatusBar style="dark" />
    <Stack screenOptions={{ headerTintColor: colors.ink, headerStyle: { backgroundColor: colors.paper }, headerShadowVisible: false }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="capture" options={{ title: 'Save a memory' }} />
      <Stack.Screen name="find" options={{ title: 'Find a memory' }} />
      <Stack.Screen name="diary" options={{ title: 'Memory' }} />
      <Stack.Screen name="browse" options={{ title: 'My diary' }} />
      <Stack.Screen name="profile" options={{ title: 'More options' }} />
      <Stack.Screen name="day" options={{ title: 'My plans' }} />
      <Stack.Screen name="contacts" options={{ title: 'Trusted contacts' }} />
      <Stack.Screen name="settings" options={{ title: 'Check-in settings' }} />
      <Stack.Screen name="offline-ai" options={{ title: 'Offline AI setup' }} />
      <Stack.Screen name="commands" options={{ title: 'Anchor commands' }} />
      <Stack.Screen name="check-in" options={{ title: 'Anchor check-in' }} />
      <Stack.Screen name="shared-review" options={{ title: 'Review shared items' }} />
    </Stack>
  </SQLiteProvider>;
}
