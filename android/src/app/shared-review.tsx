import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { TextInput } from 'react-native';
import { Action, Body, Card, Heading, Screen, styles } from '../components/ui';
import { readPreference, writePreference } from '../services/diary';

import { ensureNotificationPermission } from '../services/android-native';
import { useShared } from '../services/shared-session';

type ReviewState = 'pending' | 'approved' | 'rejected';
const demo = [
  { id: 'memory', heading: 'Family memory from Anya', summary: 'We had tea on the balcony after Sunday lunch.' },
  { id: 'visit', heading: 'Visit proposal from Anya', summary: 'Sunday, 6 December 2026 at 3:00 PM · Asia/Kolkata' },
];

export default function SharedReview() {
  const shared = useShared();
  return shared.configured ? <LiveSharedReview /> : <PreviewSharedReview />;
}

function LiveSharedReview() {
  const shared = useShared();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not complete that action.'); }
    finally { setBusy(false); }
  }

  const pending = shared.proposals.filter(proposal => proposal.status === 'pending');
  return <Screen>
    <Heading>Review shared items</Heading>
    {!shared.account ? <>
      <TextInput style={styles.input} accessibilityLabel="Email" placeholder="Email" value={email}
        onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      <TextInput style={styles.input} accessibilityLabel="Password" placeholder="Password" value={password}
        onChangeText={setPassword} secureTextEntry />
      {shared.setup?.demo && <TextInput style={styles.input}
        accessibilityLabel="Registered App Check test token" placeholder={shared.setup.configured ? 'Replace App Check test token (optional)' : 'App Check test token'}
        value={token} onChangeText={setToken} autoCapitalize="none" secureTextEntry />}
      <Action primary disabled={busy || !email.trim() || !password || !shared.setup || (shared.setup.demo && !shared.setup.configured && !token.trim())}
        label="Sign in" onPress={() => void run(async () => {
          try { await shared.signIn(email, password, token); }
          catch { throw new Error('Sign-in failed. Check the account and registered App Check token.'); }
          setPassword(''); setToken('');
        })} />
    </> : <>
      <Body>Signed in as {shared.account.displayName}</Body>
      {!pending.length && <Body>No pending visits.</Body>}
      {pending.map(proposal => {
        const state = shared.states[proposal.id];
        return <Card key={proposal.id}>
          <Heading>{proposal.title}</Heading>
          <Body>{proposal.startDate} · {proposal.scheduledTime} · {proposal.zone}</Body>
          {state?.status === 'queued' && <Body>Waiting to sync</Body>}
          {state?.status === 'needsReview' && <Body>The proposal changed. Review the latest time before accepting again.</Body>}
          {state?.status === 'confirmed' && <Body>Accepted</Body>}
          {(state?.status !== 'queued' && state?.status !== 'confirmed') && <>
            <Action primary disabled={busy || !shared.session} label="Accept visit" onPress={() => void run(async () => {
              const allowed = await ensureNotificationPermission();
              await shared.accept(proposal);
              if (!allowed) setMessage('Visit saved for sync. Enable notifications in Android to get the reminder.');
            })} />
            <Action disabled={busy} label="Decline visit" onPress={() => void run(() => shared.decline(proposal))} />
          </>}
        </Card>;
      })}
      {shared.memories.map(memory => <Card key={memory.id}>
        <Heading>Memory from {memory.authorName || 'family'}</Heading>
        <Body>{memory.value}</Body>
        <Body>{memory.source}</Body>
        {memory.approvalStatus === 'approved' ? <>
          <Body>Approved</Body>
          <Action disabled={busy} label="Revoke memory" onPress={() => void run(() => shared.review(memory, 'revoked'))} />
        </> : <>
          <Action primary disabled={busy} label="Approve memory" onPress={() => void run(() => shared.review(memory, 'approved'))} />
          <Action disabled={busy} label="Reject memory" onPress={() => void run(() => shared.review(memory, 'rejected'))} />
        </>}
      </Card>)}
      <Action disabled={busy} label="Sign out" onPress={() => void run(shared.signOut)} />
    </>}
    {message || shared.error ? <Body>{message || shared.error}</Body> : null}
  </Screen>;
}

function PreviewSharedReview() {
  const db = useSQLiteContext();
  const [states, setStates] = useState<Record<string, ReviewState>>({});
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const locked = useRef(true);

  useEffect(() => {
    void readPreference<Record<string, ReviewState>>(db, 'demoSharedReview', {}).then(setStates)
      .catch(() => setError(true)).finally(() => { locked.current = false; setBusy(false); });
  }, [db]);

  async function update(id: string, status: ReviewState) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      const next = { ...states, [id]: status };
      await writePreference(db, 'demoSharedReview', next);
      setStates(next);
      setError(false);
    } catch { setError(true); }
    finally { locked.current = false; setBusy(false); }
  }

  return <Screen>
    <Heading>Review shared items</Heading>
    <Body>These are fictional examples. Changes stay in this preview.</Body>
    {demo.map(item => {
      const state = states[item.id] ?? 'pending';
      return <Card key={item.id}>
        <Heading>{item.heading}</Heading>
        <Body>{item.summary}</Body>
        {state === 'pending' ? <>
          <Action primary disabled={busy} label={item.id === 'visit' ? 'Accept visit' : 'Approve memory'} onPress={() => void update(item.id, 'approved')} />
          <Action disabled={busy} label={item.id === 'visit' ? 'Decline visit' : 'Reject memory'} onPress={() => void update(item.id, 'rejected')} />
        </> : <>
          <Body>{state === 'approved' ? 'Approved in this preview' : 'Declined in this preview'}</Body>
          <Action disabled={busy} label="Reset example" onPress={() => void update(item.id, 'pending')} />
        </>}
      </Card>;
    })}
    {error && <Body>Could not update the preview.</Body>}
  </Screen>;
}
