import { router } from 'expo-router';
import { useState } from 'react';
import { anchorNative } from '../services/android-native';
import { useShared } from '../services/shared-session';
import { Action, Heading, Screen } from '../components/ui';

export default function Profile() {
  const shared = useShared();
  const [showSettings, setShowSettings] = useState(false);
  return <Screen>
    <Action primary label="My diary" onPress={() => router.push('/browse')} />
    <Action label="Voice commands" onPress={() => router.push('/commands')} />
    <Action label="Help me" onPress={() => router.push({ pathname: '/contacts', params: { mode: 'help' } })} />
    <Action label={showSettings ? 'Hide settings' : 'Settings'} onPress={() => setShowSettings(value => !value)} />
    {showSettings && <>
      <Heading>Settings</Heading>
      <Action label="Trusted contact" onPress={() => router.push({ pathname: '/contacts', params: { mode: 'family' } })} />
      <Action label="Reminder settings" onPress={() => router.push('/settings')} />
      {shared.configured && <Action label={shared.account ? 'Shared account' : 'Sign in for shared visits'}
        onPress={() => router.push('/shared-review')} />}
      {anchorNative && <Action label="Offline AI setup" onPress={() => router.push('/offline-ai')} />}
    </>}
  </Screen>;
}
