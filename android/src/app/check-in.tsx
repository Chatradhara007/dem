import { router } from 'expo-router';
import { Action, Heading, Screen } from '../components/ui';

export default function CheckIn() {
  return <Screen>
    <Heading>Would you like to save a memory?</Heading>
    <Action primary label="Save a memory" onPress={() => router.replace('/capture')} />
    <Action label="Not now" onPress={() => router.replace('/')} />
  </Screen>;
}
