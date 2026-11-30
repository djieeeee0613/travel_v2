// 資料層：有 Firebase 設定就用 Firebase（Google 登入 + Firestore 即時同步），
// 沒有就用 localStorage 示範模式。兩者提供一模一樣的 API 給 app.js 使用。
import { firebaseConfig } from './firebase-config.js';

export const isDemo = !firebaseConfig || !firebaseConfig.apiKey;
export const COLLS = ['plans', 'expenses', 'packing', 'wishes', 'bookings'];

const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/* ------------------------------------------------------------------ */
/* 示範模式（localStorage）                                             */
/* ------------------------------------------------------------------ */
function createLocalStore() {
  const KEY = 'couple-trip-demo-v1';
  const UKEY = 'couple-trip-demo-user';
  const empty = () => ({ trips: {}, items: {} });
  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || empty(); } catch { return empty(); }
  };
  let db = load();
  let user = null;
  try { user = JSON.parse(localStorage.getItem(UKEY) || 'null'); } catch { /* ignore */ }

  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn());
  const save = () => { localStorage.setItem(KEY, JSON.stringify(db)); emit(); };
  window.addEventListener('storage', (e) => { if (e.key === KEY) { db = load(); emit(); } });
  const watch = (fn) => { listeners.add(fn); queueMicrotask(fn); return () => listeners.delete(fn); };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const bucket = (t, c) => ((db.items[t] ||= {})[c] ||= {});
  const authCbs = new Set();

  return {
    onAuth(cb) { authCbs.add(cb); queueMicrotask(() => cb(user)); return () => authCbs.delete(cb); },
    async signIn() {
      user = { uid: 'demo-me', name: 'Demo', email: 'demo@example.com', photo: '' };
      localStorage.setItem(UKEY, JSON.stringify(user));
      if (!Object.keys(db.trips).length) { seedDemo(db, user); save(); }
      authCbs.forEach((cb) => cb(user));
    },
    async signOut() { user = null; localStorage.removeItem(UKEY); authCbs.forEach((cb) => cb(null)); },

    watchTrips(uid, cb) {
      return watch(() => cb(Object.values(db.trips).filter((t) => t.members.includes(uid)).map(clone)));
    },
    watchTrip(id, cb) { return watch(() => cb(db.trips[id] ? clone(db.trips[id]) : null)); },
    newTripId: rid,
    async setTrip(id, data) { db.trips[id] = { ...clone(data), id }; save(); },
    async updateTrip(id, patch) { Object.assign(db.trips[id], clone(patch)); save(); },
    async deleteTrip(id) { delete db.trips[id]; delete db.items[id]; save(); },
    async joinTrip(id, u) {
      const t = db.trips[id];
      if (!t.members.includes(u.uid)) t.members.push(u.uid);
      t.memberInfo[u.uid] = { name: u.name, photo: u.photo, email: u.email };
      save();
    },
    async leaveTrip(id, uid) {
      const t = db.trips[id];
      t.members = t.members.filter((m) => m !== uid);
      delete t.memberInfo[uid];
      save();
    },

    watchColl(tripId, coll, cb) {
      return watch(() => cb(Object.values(db.items[tripId]?.[coll] || {}).map(clone)));
    },
    async addItem(tripId, coll, data) {
      const id = rid();
      bucket(tripId, coll)[id] = { ...clone(data), id, createdAt: Date.now() };
      save();
    },
    async updateItem(tripId, coll, id, patch) { Object.assign(bucket(tripId, coll)[id], clone(patch)); save(); },
    async deleteItem(tripId, coll, id) { delete bucket(tripId, coll)[id]; save(); },
  };
}

function seedDemo(db, me) {
  const day = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return ymd(x); };
  const id = 'demo-kyoto';
  const bf = me.uid;
  const gf = 'demo-partner';
  db.trips[id] = {
    id, name: '京都賞楓 4 日', destination: '京都', weatherCity: 'Kyoto',
    startDate: day(9), endDate: day(12), icon: 'leaf', color: '#e07a5f',
    currency: 'TWD', budget: 60000, ownerId: bf, members: [bf, gf],
    memberInfo: { [bf]: { name: me.name }, [gf]: { name: '寶貝' } },
    rates: { JPY: 4.7 }, ratesAt: day(0), createdAt: Date.now(),
  };
  let t = 0;
  const add = (coll, obj) => {
    const iid = rid() + (t++);
    (((db.items[id] ||= {})[coll] ||= {})[iid] = { ...obj, id: iid, createdAt: Date.now() + t });
  };
  [
    [0, '07:30', '桃園機場集合', 'move', '桃園國際機場第二航廈', '記得提早 2.5 小時到', [25.0777, 121.2328]],
    [0, '15:00', '飯店 check-in', 'stay', '京都 河原町', '', [35.0037, 135.769]],
    [0, '18:00', '錦市場吃晚餐', 'food', '錦市場', '玉子燒、章魚燒、豆乳甜甜圈', [35.005, 135.7655]],
    [1, '08:00', '清水寺', 'sight', '清水寺', '早上人比較少，可以拍楓葉', [34.9949, 135.785], 'https://www.google.com/maps/search/?api=1&query=34.9949,135.785'],
    [1, '10:30', '二年坂・三年坂散步', 'sight', '二年坂', '', [34.9968, 135.7805]],
    [1, '12:30', '湯豆腐午餐', 'food', '奥丹 清水', '', [34.9962, 135.7818]],
    [1, '16:30', '八坂神社', 'sight', '八坂神社', '', [35.0036, 135.7782]],
    [2, '07:30', '伏見稻荷大社千本鳥居', 'sight', '伏見稲荷大社', '穿好走的鞋', [34.9675, 135.7797]],
    [2, '13:00', '嵐山竹林', 'sight', '嵐山竹林の小径', '', [35.017, 135.6717]],
    [3, '10:00', '京都車站買伴手禮', 'shop', '京都駅', '生八橋、抹茶餅乾', [34.9858, 135.7588]],
  ].forEach(([d, time, title, cat, place, note, [lat, lng], link = ''], i) =>
    add('plans', { day: day(9 + d), time, title, cat, place, note, lat, lng, geo: link || i === 0 ? 'link' : 'search', link, done: false, by: i % 2 ? gf : bf }));
  [
    ['來回機票 x2', 18400, 'TWD', 'move', bf, [bf, gf], day(-20)],
    ['飯店 3 晚', 21000, 'TWD', 'stay', gf, [bf, gf], day(-18)],
    ['ICOCA 加值', 4000, 'JPY', 'move', bf, [bf, gf], day(0)],
    ['她的新外套', 3200, 'TWD', 'shop', gf, [gf], day(-2)],
  ].forEach(([title, amount, currency, cat, payer, split, date]) =>
    add('expenses', { title, amount, currency, cat, payer, split, date, note: '' }));
  [
    ['護照', '證件', '', true], ['日幣現金', '證件', '', true], ['網卡 / eSIM', '電子', '', false],
    ['行動電源', '電子', bf, false], ['底片相機', '電子', gf, false], ['保暖外套', '衣物', '', false],
    ['保養品', '盥洗', gf, false], ['常備藥', '藥品', '', false],
  ].forEach(([name, cat, owner, done]) => add('packing', { name, cat, owner, done, qty: 1 }));
  [
    ['% Arabica 嵐山', 'food', '超有名的拿鐵，臨河的店'], ['中村藤吉 抹茶聖代', 'food', ''],
    ['南禪寺水路閣', 'sight', '紅磚拱橋很好拍'], ['永觀堂夜楓', 'sight', '要確認夜間參拜時間'],
  ].forEach(([name, type, note]) => add('wishes', { name, type, note, link: '', done: false }));
  [
    ['flight', '去程 BR132 台北 → 大阪關西', day(9), '07:30', 'X7K2QP', '桃園 T2'],
    ['hotel', 'Hotel Kyoto Kawaramachi', day(9), '15:00', '88241957', '京都 河原町'],
    ['flight', '回程 BR131 大阪關西 → 台北', day(12), '18:20', 'X7K2QP', '關西機場 T1'],
  ].forEach(([type, title, date, time, code, place]) =>
    add('bookings', { type, title, date, time, code, place, link: '', note: '' }));
}

/* ------------------------------------------------------------------ */
/* Firebase 模式                                                        */
/* ------------------------------------------------------------------ */
async function createFirebaseStore() {
  const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [{ initializeApp }, A, F] = await Promise.all([
    import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js'),
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  let db;
  try {
    db = F.initializeFirestore(app, {
      ignoreUndefinedProperties: true,
      localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
    });
  } catch {
    db = F.getFirestore(app);
  }
  A.getRedirectResult(auth).catch((e) => console.warn('redirect sign-in', e));

  const toUser = (u) => u && {
    uid: u.uid,
    name: u.displayName || (u.email || '').split('@')[0] || '旅伴',
    email: u.email || '',
    photo: u.photoURL || '',
  };
  const tripRef = (id) => F.doc(db, 'trips', id);
  const collRef = (t, c) => F.collection(db, 'trips', t, c);
  const withId = (d) => ({ ...d.data(), id: d.id });

  return {
    onAuth: (cb) => A.onAuthStateChanged(auth, (u) => cb(toUser(u))),
    async signIn() {
      const p = new A.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      try {
        await A.signInWithPopup(auth, p);
      } catch (e) {
        if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
        if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
          return A.signInWithRedirect(auth, p);
        }
        throw e;
      }
    },
    signOut: () => A.signOut(auth),

    watchTrips(uid, cb, onErr) {
      const q = F.query(F.collection(db, 'trips'), F.where('members', 'array-contains', uid));
      return F.onSnapshot(q, (s) => cb(s.docs.map(withId)), onErr);
    },
    watchTrip(id, cb) {
      return F.onSnapshot(tripRef(id), (d) => cb(d.exists() ? withId(d) : null), () => cb(null));
    },
    newTripId: () => F.doc(F.collection(db, 'trips')).id,
    setTrip: (id, data) => F.setDoc(tripRef(id), data),
    updateTrip: (id, patch) => F.updateDoc(tripRef(id), patch),
    async deleteTrip(id) {
      for (const c of COLLS) {
        const snap = await F.getDocs(collRef(id, c));
        const docs = snap.docs;
        for (let i = 0; i < docs.length; i += 400) {
          const b = F.writeBatch(db);
          docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
          await b.commit();
        }
      }
      await F.deleteDoc(tripRef(id));
    },
    joinTrip: (id, u) => F.updateDoc(tripRef(id), {
      members: F.arrayUnion(u.uid),
      [`memberInfo.${u.uid}`]: { name: u.name, photo: u.photo, email: u.email },
    }),
    leaveTrip: (id, uid) => F.updateDoc(tripRef(id), {
      members: F.arrayRemove(uid),
      [`memberInfo.${uid}`]: F.deleteField(),
    }),

    watchColl(tripId, coll, cb) {
      return F.onSnapshot(collRef(tripId, coll), (s) => cb(s.docs.map(withId)), (e) => {
        console.warn(coll, e);
        cb([]);
      });
    },
    addItem: (t, c, data) => F.addDoc(collRef(t, c), { ...data, createdAt: Date.now() }),
    updateItem: (t, c, id, patch) => F.updateDoc(F.doc(db, 'trips', t, c, id), patch),
    deleteItem: (t, c, id) => F.deleteDoc(F.doc(db, 'trips', t, c, id)),
  };
}

export const store = isDemo ? createLocalStore() : await createFirebaseStore();
