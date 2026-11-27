import {
  onSnapshotsInSync,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";

// Emit all related ledger changes together after Firestore has delivered the
// snapshots for a watch event. A summary and its raw collections share a frame.
const groups = new WeakMap<
  Firestore,
  { pending: Set<() => void>; users: number; stop: Unsubscribe }
>();
export function synchronizedListener<T>(
  db: Firestore,
  subscribe: (receive: (value: T) => void) => Unsubscribe,
  receive: (value: T) => void,
) {
  let group = groups.get(db);
  if (!group) {
    const pending = new Set<() => void>();
    const stop = onSnapshotsInSync(db, () => {
      const callbacks = [...pending];
      pending.clear();
      callbacks.forEach((fn) => fn());
    });
    group = { pending, stop, users: 0 };
    groups.set(db, group);
  }
  group.users++;
  let latest: T;
  const publish = () => receive(latest);
  const stop = subscribe((value) => {
    latest = value;
    group.pending.add(publish);
  });
  return () => {
    stop();
    group.pending.delete(publish);
    if (!--group.users) {
      group.stop();
      groups.delete(db);
    }
  };
}
