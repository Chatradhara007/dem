import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Alert, Image, Linking, TextInput } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Action, Body, Card, Heading, Screen, styles } from '../components/ui';
import { persistContactPhoto, readPreference, writePreference } from '../services/diary';

type Contact = { name: string; phone: string; photo?: string };
const empty: Contact = { name: '', phone: '' };

export default function Contacts() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const help = mode === 'help';
  const db = useSQLiteContext();
  const [contact, setContact] = useState<Contact>(empty);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Contact>(empty);
  const [message, setMessage] = useState('');
  useEffect(() => {
    void readPreference(db, 'trustedContact', empty).then(setContact).catch(() => setMessage('Could not load the trusted contact.'));
  }, [db]);

  function dial() {
    Alert.alert(`Open the dialer for ${contact.name}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Open dialer', onPress: () => void Linking.openURL(`tel:${contact.phone}`).catch(() => setMessage('The phone dialer could not be opened.')) },
    ]);
  }

  async function save() {
    const phone = draft.phone.trim().replace(/[\s().-]/g, '');
    if (!draft.name.trim() || !/^\+?\d{3,15}$/.test(phone)) {
      setMessage('Enter a name and phone number.');
      return;
    }
    try {
      const next = { name: draft.name.trim(), phone, photo: draft.photo ? await persistContactPhoto(draft.photo) : undefined };
      await writePreference(db, 'trustedContact', next);
      setContact(next);
      setEditing(false);
      setMessage('');
    } catch { setMessage('Could not save this contact.'); }
  }

  return <Screen>
    <Stack.Screen options={{ title: help ? 'Help me' : 'Call family' }} />
    <Heading>{help ? 'Contact someone you trust' : 'Call family'}</Heading>
    {help && <Body>Anchor can open the dialer for a trusted person. It provides no emergency monitoring or response.</Body>}
    <Card>{editing ? <>
      <TextInput style={styles.input} accessibilityLabel="Trusted contact name" placeholder="Name" value={draft.name} onChangeText={name => setDraft({ ...draft, name })} />
      <TextInput style={styles.input} accessibilityLabel="Trusted contact phone" placeholder="Phone number" keyboardType="phone-pad" value={draft.phone} onChangeText={phone => setDraft({ ...draft, phone })} />
      <Action label="Choose contact photo" onPress={() => void ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] }).then(result => {
        if (!result.canceled) setDraft(current => ({ ...current, photo: result.assets[0].uri }));
      }).catch(() => setMessage('Could not open your photos.'))} />
      {draft.photo && <Image source={{ uri: draft.photo }} style={styles.photo} accessibilityLabel="Selected contact photo" />}
      <Action primary label="Save trusted contact" onPress={() => void save()} />
      <Action label="Cancel" onPress={() => { setEditing(false); setMessage(''); }} />
    </> : <>
      {contact.photo && <Image source={{ uri: contact.photo }} style={styles.photo} accessibilityLabel={`Photo of ${contact.name}`} />}
      {contact.name ? <><Body>{contact.name}</Body><Action primary label={`Call ${contact.name}`} onPress={dial} /></> : <Body>Set up a trusted contact to use this feature.</Body>}
      <Action label={contact.name ? 'Edit trusted contact' : 'Set up trusted contact'} onPress={() => { setDraft(contact); setEditing(true); }} />
    </>}</Card>
    {message ? <Body>{message}</Body> : null}
  </Screen>;
}
