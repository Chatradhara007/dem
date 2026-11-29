import {
  collection,
  doc,
  onSnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./init";
import type {
  CheckInPreference,
  CircleMember,
  Occurrence,
  Proposal,
  SharedMemory,
  Task,
} from "../../../shared/contracts/types";

export function subscribeMembers(
  circleId: string,
  onData: (items: CircleMember[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, "circles", circleId, "members"),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          uid: d.id,
          ...(d.data() as Omit<CircleMember, "uid">),
        }))
      );
    },
    onError
  );
}

export function subscribeSharedMemories(
  circleId: string,
  onData: (items: SharedMemory[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, "circles", circleId, "sharedMemories"),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as SharedMemory),
          id: d.id,
        }))
      );
    },
    onError
  );
}

export function subscribeProposals(
  circleId: string,
  onData: (items: Proposal[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, "circles", circleId, "proposals"),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as Proposal),
          id: d.id,
        }))
      );
    },
    onError
  );
}

export function subscribeTasks(
  circleId: string,
  onData: (items: Task[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, "circles", circleId, "tasks"),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as Task),
          id: d.id,
        }))
      );
    },
    onError
  );
}

export function subscribeOccurrences(
  circleId: string,
  onData: (items: Occurrence[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, "circles", circleId, "occurrences"),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as Occurrence),
          id: d.id,
        }))
      );
    },
    onError
  );
}

export function subscribePreferences(
  circleId: string,
  recipientId: string,
  onData: (pref: CheckInPreference | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, "circles", circleId, "preferences", recipientId),
    (snap) => {
      onData(
        snap.exists()
          ? ({ ...(snap.data() as CheckInPreference), id: snap.id })
          : null
      );
    },
    onError
  );
}