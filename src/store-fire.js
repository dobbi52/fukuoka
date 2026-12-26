import { initializeApp } from 'firebase/app';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, collection, getDoc, getDocFromServer, setDoc, updateDoc, deleteDoc, deleteField, onSnapshot, writeBatch } from 'firebase/firestore';
let db;
const K = new Set();
export function init(cfg) {
  db = initializeFirestore(initializeApp(cfg), { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
}
const fix = p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === null ? deleteField() : v]));
export const claimed = async () => (await getDocFromServer(doc(db, 'config', 'claimed'))).exists();
export const getTrip = async key => { const s = await getDocFromServer(doc(db, 'trips', key)); return s.exists() ? s.data() : null; };
export async function createTrip(key, trip) {
  const b = writeBatch(db);
  b.set(doc(db, 'config', 'claimed'), { v: true });
  b.set(doc(db, 'trips', key), { ...trip, seeded: false });
  await b.commit();
}
export async function seedTrip(key, items) {
  await Promise.all(items.map(({ id, ...d }) => setDoc(doc(db, 'trips', key, 'items', id), d)));
  await updateDoc(doc(db, 'trips', key), { seeded: true });
}
export function watch(key, cb, err) {
  let trip = null, items = null, meta = {};
  const go = () => trip && items && cb(trip, items, meta);
  const a = onSnapshot(doc(db, 'trips', key), s => { if (s.exists()) { trip = s.data(); go(); } else if (!s.metadata.fromCache) err({ code: 'gone' }); }, err);
  const b = onSnapshot(collection(db, 'trips', key, 'items'), { includeMetadataChanges: true }, s => {
    items = s.docs.map(d => ({ id: d.id, ...d.data() }));
    meta = { cached: s.metadata.fromCache, pending: s.metadata.hasPendingWrites }; go();
  }, err);
  return () => { a(); b(); };
}
const ref = (key, id) => doc(db, 'trips', key, 'items', id);
export const add = (key, d) => setDoc(doc(collection(db, 'trips', key, 'items')), d);
export const update = (key, id, p) => updateDoc(ref(key, id), fix(p));
export const remove = (key, id) => deleteDoc(ref(key, id));
export const restore = (key, id, d) => setDoc(ref(key, id), d);
