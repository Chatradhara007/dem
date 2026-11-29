import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { TextInput } from 'react-native';
import { Action, Body, Card, Heading, Screen, styles } from '../components/ui';
import { anchorNative, ensureNotificationPermission } from '../services/android-native';
import { readPreference, writePreference } from '../services/diary';

export type CheckIns = { mode: 'times' | 'interval'; times: string; minutes: string; quietStart: string; quietEnd: string; enabled: boolean; paused: boolean; zone: string; revision: number };
const defaults: CheckIns = { mode: 'times', times: '09:00', minutes: '120', quietStart: '21:00', quietEnd: '08:00', enabled: false, paused: false, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, revision: 0 };
const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export default function Settings() {
  const db = useSQLiteContext();
  const [value, setValue] = useState(defaults);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    void readPreference(db, 'checkIns', defaults).then(setValue)
      .catch(() => setMessage('Could not load settings.')).finally(() => setBusy(false));
  }, [db]);

  async function save() {
    const times = value.times.split(',').map(time => time.trim());
    const minutes = Number(value.minutes);
    if ((value.mode === 'times' && !times.every(time => validTime.test(time))) ||
        (value.mode === 'interval' && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) ||
        !validTime.test(value.quietStart) || !validTime.test(value.quietEnd) || value.quietStart === value.quietEnd) {
      setMessage('Use 24-hour times such as 09:00. Quiet-hour times must differ. Intervals must be 1–1440 minutes.');
      return;
    }
    setBusy(true);
    try {
      const next = { ...value, times: [...new Set(times)].join(', '), revision: value.revision + 1 };
      await writePreference(db, 'checkIns', next);
      setValue(next);
      if (!anchorNative) {
        setMessage('Preferences saved on this device. Notifications require the native Anchor APK.');
        return;
      }
      const scheduled = await anchorNative.applyCheckIns(JSON.stringify(next));
      if (next.enabled && !next.paused && !(await ensureNotificationPermission())) {
        setMessage('Preferences saved. Allow notifications to receive check-ins.');
      } else {
        setMessage(scheduled ? 'Next check-in around ' + new Date(scheduled).toLocaleString() + '.' : 'Check-ins are off or fall within quiet hours.');
      }
    } catch { setMessage('Could not save preferences.'); }
    finally { setBusy(false); }
  }

  async function testNotification() {
    if (!anchorNative) return;
    setBusy(true);
    try {
      if (!(await ensureNotificationPermission())) {
        setMessage('Allow notifications to test a locked-screen check-in.');
        return;
      }
      await anchorNative.scheduleTestCheckIn();
      setMessage('Test scheduled. Lock the phone. Android may delay the notification.');
    } catch {
      setMessage('Could not schedule the test notification.');
    } finally {
      setBusy(false);
    }
  }

  return <Screen>
    <Heading>Check-in settings</Heading>
    <Body>Check-ins run on this phone. Android may deliver them after the selected time.</Body>
    <Card>
      <Body>Time zone · {value.zone}</Body>
      <Action primary={value.mode === 'times'} label="Daily times" onPress={() => setValue({ ...value, mode: 'times' })} />
      <Action primary={value.mode === 'interval'} label="Interval" onPress={() => setValue({ ...value, mode: 'interval' })} />
      {value.mode === 'times' ? <><Body>Times, separated by commas</Body><TextInput accessibilityLabel="Daily times" style={styles.input} value={value.times} onChangeText={times => setValue({ ...value, times })} /></>
        : <><Body>Minutes between check-ins</Body><TextInput accessibilityLabel="Minutes between check-ins" style={styles.input} value={value.minutes} onChangeText={minutes => setValue({ ...value, minutes })} keyboardType="number-pad" /></>}
      <Body>Quiet hours start</Body><TextInput accessibilityLabel="Quiet hours start" style={styles.input} value={value.quietStart} onChangeText={quietStart => setValue({ ...value, quietStart })} />
      <Body>Quiet hours end</Body><TextInput accessibilityLabel="Quiet hours end" style={styles.input} value={value.quietEnd} onChangeText={quietEnd => setValue({ ...value, quietEnd })} />
      <Action label={value.enabled ? 'Disable check-ins' : 'Enable check-ins'} onPress={() => setValue({ ...value, enabled: !value.enabled })} />
      <Action label={value.paused ? 'Resume check-ins' : 'Pause check-ins'} onPress={() => setValue({ ...value, paused: !value.paused })} />
    </Card>
    <Action primary disabled={busy} label="Save preferences" onPress={() => void save()} />
    {anchorNative && <Action disabled={busy} label="Test lock-screen notification" onPress={() => void testNotification()} />}
    <Action label="Preview check-in" onPress={() => router.push('/check-in')} />
    {message ? <Body>{message}</Body> : null}
  </Screen>;
}
