import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import type { AcceptanceState } from '../../../shared/role2/contracts';
import { anchorNative, type FirebaseAccount } from './android-native';
import { readOccurrence, readProposal, resolveVisitTime, type Occurrence, type Proposal, type Task } from './shared-visits';
import { openSharedAndroidSession } from './visit-reminder-sync';

const api = process.env.EXPO_PUBLIC_ANCHOR_API_URL?.replace(/\/+$/, '');
const circle = process.env.EXPO_PUBLIC_ANCHOR_CIRCLE_ID;
const configured = Boolean(api?.startsWith('https://') && circle && anchorNative?.firebaseSetup);

const present = <T,>(value: T | null): value is T => value !== null;
export type SharedMemory = {
  id: string; value: string; source: string; authorName: string; approvalStatus: string; revision: number;
};
type MemoryDecision = 'approved' | 'rejected' | 'revoked';
type Session = Awaited<ReturnType<typeof openSharedAndroidSession>>;
type ActionStatus = 'scheduled' | 'snoozed' | 'done';

type Shared = {
  configured: boolean;
  account: FirebaseAccount | null;
  setup: { demo: boolean; configured: boolean } | null;
  session: Session | null;
  proposals: Proposal[];
  memories: SharedMemory[];
  tasks: Task[];
  occurrences: Occurrence[];
  states: Record<string, AcceptanceState>;
  error: string;
  signIn(email: string, password: string, token: string): Promise<void>;
  signOut(): Promise<void>;
  accept(proposal: Proposal): Promise<void>;
  review(memory: SharedMemory, decision: MemoryDecision): Promise<void>;
  decline(proposal: Proposal): Promise<void>;
  update(occurrence: Occurrence, status: ActionStatus): Promise<void>;
};

const SharedContext = createContext<Shared | null>(null);

export function useShared() {
  const value = useContext(SharedContext);
  if (!value) throw new Error('SharedSessionProvider is required.');
  return value;
}

export function SharedSessionProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [account, setAccount] = useState<FirebaseAccount | null>(null);
  const [setup, setSetup] = useState<Shared['setup']>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [memories, setMemories] = useState<SharedMemory[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [occurrences, setOccurrences] = useState<Occurrence[]>([]);
  const [states, setStates] = useState<Shared['states']>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!configured || !anchorNative) return;
    void Promise.all([anchorNative.firebaseSetup(), anchorNative.firebaseAccount()])
      .then(([nextSetup, nextAccount]) => { setSetup(nextSetup); setAccount(nextAccount); })
      .catch(() => setError('Could not start Firebase on this build.'));
  }, []);

  useEffect(() => {
    if (!account || !anchorNative || !api || !circle) return;
    const native = anchorNative;
    let active = true;
    let opened: Session | undefined;
    let unsubscribeQueue: (() => void) | undefined;
    let current: Occurrence[] | undefined;
    const listeners = new Set<() => void>();

    function refreshQueue() {
      void opened?.acceptances.listProposalAcceptances(circle!).then(result => {
        if (active) setStates(result);
      }).catch(() => { if (active) setError('Could not read queued visits.'); });
    }
    function replay() {
      if (!active || AppState.currentState !== 'active') return;
      void opened?.acceptances.replayQueuedAcceptances().then(result => {
        if (active && result.some(item => item.result === 'deferred' && (item.httpStatus === 401 || item.httpStatus === 403))) {
          setError('The test API rejected this Android session. Check App Check and circle access.');
        }
      }).catch(() => { if (active) setError('Could not sync queued visits.'); });
    }
    const subscription = native.addListener('onSharedSnapshot', snapshot => {
      if (!active || snapshot.uid !== account.uid) return;
      if (snapshot.error) {
        setError('Could not read shared items from Firestore (' + snapshot.error + ').');
        return;
      }
      const records = snapshot.records ?? [];
      if (snapshot.collection === 'sharedMemories') {
        setMemories(records.flatMap(({ id, value, source, authorName, approvalStatus, revision }) =>
          typeof id === 'string' && typeof value === 'string' && typeof source === 'string'
            && typeof approvalStatus === 'string' && typeof revision === 'number'
            && ['proposed', 'approved', 'revised'].includes(approvalStatus)
            ? [{ id, value, source, authorName: typeof authorName === 'string' ? authorName : '', approvalStatus, revision }] : []));
      }
      if (snapshot.collection === 'proposals') setProposals(records.map(readProposal).filter(present));
      if (snapshot.collection === 'tasks') {
        setTasks(records.flatMap(({ id, title }) => typeof id === 'string' && typeof title === 'string' ? [{ id, title }] : []));
      }
      if (snapshot.collection === 'occurrences') {
        current = records.map(readOccurrence).filter(present);
        setOccurrences(current);
        listeners.forEach(listener => listener());
      }
    });

    void openSharedAndroidSession(db, account, {
      baseUrl: api,
      getCredentials: () => native.firebaseCredentials(account.uid),
      occurrences: {
        async readOccurrence(id) {
          if (!current) throw new Error('Waiting for authorized occurrences.');
          return current.find(occurrence => occurrence.id === id) ?? null;
        },
        subscribeToOccurrenceChanges(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
      onReminderError: () => { if (active && current) setError('Could not update Android visit reminders.'); },
    }).then(async next => {
      if (!active) { await next.stopVisitReminders(false); return; }
      opened = next;
      setSession(next);
      unsubscribeQueue = next.acceptances.subscribeToAcceptanceChanges(refreshQueue);
      refreshQueue();
      await native.firebaseWatchShared(circle);
      replay();
    }).catch(() => { if (active) setError('Could not open the shared session.'); });

    const state = AppState.addEventListener('change', next => { if (next === 'active') replay(); });
    const retry = setInterval(replay, 15_000);
    return () => {
      active = false;
      subscription.remove();
      unsubscribeQueue?.();
      state.remove();
      clearInterval(retry);
      void opened?.stopVisitReminders(false);
    };
  }, [account, db]);

  async function signIn(email: string, password: string, token: string) {
    if (!anchorNative || !configured) throw new Error('Shared mode is unavailable in this build.');
    if (setup?.demo && token.trim()) {
      await anchorNative.firebaseConfigureDemo(token.trim());
      setSetup(await anchorNative.firebaseSetup());
    }
    setError('');
    setAccount(await anchorNative.firebaseSignIn(email.trim(), password));
  }
  async function signOut() {
    await session?.stopVisitReminders();
    await anchorNative?.replaceConfirmedVisitReminders('[]');
    await anchorNative?.firebaseSignOut();
    setAccount(null);
    setSession(null);
    setProposals([]);
    setMemories([]);
    setTasks([]);
    setOccurrences([]);
    setStates({});
    setError('');
  }

  async function write(path: string, method: 'POST' | 'PATCH', body: object) {
    if (!account || !api || !circle || !anchorNative) throw new Error('Sign in to update the shared plan.');
    const credentials = await anchorNative.firebaseCredentials(account.uid);
    if (!credentials?.appCheckToken) throw new Error('Android App Check is unavailable.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(api + '/api/v1/circles/' + encodeURIComponent(circle) + path, {
        method, signal: controller.signal, headers: {
          Authorization: 'Bearer ' + credentials.idToken, 'X-Firebase-AppCheck': credentials.appCheckToken,
          'Content-Type': 'application/json',
        }, body: JSON.stringify(body),
      });
      if (response.status === 409) throw new Error('This shared item changed. Review the latest version and try again.');
      if (!response.ok) throw new Error('Could not update the shared plan. Try again when online.');
    } finally { clearTimeout(timeout); }
  }

  async function accept(proposal: Proposal) {
    if (!session || !circle) throw new Error('The shared session is still opening.');
    await session.acceptances.enqueueAcceptance({
      circleId: circle, proposalId: proposal.id, baseRevision: proposal.revision,
      scheduledAtIso: resolveVisitTime(proposal), timeZone: proposal.zone,
    });
    void session.acceptances.replayQueuedAcceptances().catch(() => setError('Could not sync the acceptance.'));
  }

  return <SharedContext.Provider value={{ configured, setup, account, session, proposals, memories, occurrences, tasks, states, error,
    signIn, signOut, accept,
    review: (memory, approvalStatus) => write('/memories/' + encodeURIComponent(memory.id), 'PATCH', {
      baseRevision: memory.revision, approvalStatus,
    }),
    decline: proposal => write('/proposals/' + encodeURIComponent(proposal.id) + '/reject', 'POST', { baseRevision: proposal.revision }),
    update: (occurrence, status) => write('/occurrences/' + encodeURIComponent(occurrence.id), 'PATCH', {
      baseRevision: occurrence.revision, status,
      doneAt: status === 'done' ? new Date().toISOString() : null,
      snoozeUntil: status === 'snoozed' ? new Date(Date.now() + 10 * 60_000).toISOString() : null,
    }),
  }}>{children}</SharedContext.Provider>;
}
