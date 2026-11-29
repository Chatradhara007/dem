import { router } from 'expo-router';
import { Action, Body, Screen } from '../components/ui';

export default function Profile() {
  return <Screen>
    <Body>Preferences for this device.</Body>
    <Action label="Trusted contact" onPress={() => router.push({ pathname: '/contacts', params: { mode: 'family' } })} />
    <Action label="Check-in settings" onPress={() => router.push('/settings')} />
    <Action label="Anchor commands" onPress={() => router.push('/commands')} />
  </Screen>;
}
