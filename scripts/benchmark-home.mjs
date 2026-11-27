import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { collection, connectFirestoreEmulator, doc, getFirestore, onSnapshot, orderBy, query, terminate, Timestamp, where, writeBatch } from 'firebase/firestore';

const projectId = 'demo-budgettracker';
const families = ['expenses', 'incomes', 'investments', 'ious', 'repayments'];
const results = [];
for (const history of [0, 60]) {
  const uid = 'fixture-' + history + '-' + Date.now();
  const app = initializeApp({ projectId, apiKey: 'demo', appId: 'demo' }, uid);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8180, { mockUserToken: { sub: uid } });
  const batch = writeBatch(db);
  for (let offset = 0; offset <= history; offset++) {
    const date = new Date(2026, 10 - offset, 15);
    const stamp = Timestamp.fromDate(date);
    for (const family of families) batch.set(doc(db, 'users', uid, family, String(offset)), {
      date: stamp, createdAt: stamp, amount: 1, amountLeft: 1, initialAmount: 1,
    });
  }
  await batch.commit();
  for (const mode of ['baseline', 'bounded']) {
    for (const pass of ['first attach', 'reattach']) {
      const start = performance.now();
      const selected = mode === "baseline" ? families.slice(0,4) : families;
      const counts = await Promise.all(selected.map(family => new Promise((resolve, reject) => {
        const field = family === 'ious' ? 'createdAt' : 'date';
        const filters = mode === 'bounded' ? [where(field, '>=', new Date(2026, 10, 1)), where(field, '<', new Date(2026, 11, 1))] : [];
        const stop = onSnapshot(query(collection(db, 'users', uid, family), ...filters, orderBy(field, 'desc')), { includeMetadataChanges: true }, snapshot => {
          if (snapshot.metadata.fromCache) return;
          stop();
          resolve(snapshot.size);
        }, reject);
      })));
      if (mode === 'bounded') assert.deepEqual(counts, [1,1,1,1,1]);
      results.push({ history, mode, pass, listeners: selected.length, counts:counts.join("/"), verifiedMs: Math.round(performance.now() - start) });
    }
  }
  await terminate(db);
  await deleteApp(app);
}
console.table(results);
