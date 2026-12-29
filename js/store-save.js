// Admin server save: version-checked, merge on conflict.
// Loaded only by admin.html, after js/store.js. See store.js for
// tabVersion/tabBase (this tab's memory, never shared localStorage).
// Three-way merge after a version conflict: server additions (e.g. a
// new admission application) and local edits both survive. Records
// merge field by field, so a second queued save that edits the same
// student again still merges with the first save's result; only the
// same field changed to different values on both sides is a real
// conflict (null).
function mergeRecord(bv, lv, svv) {
  if (sameJson(lv, bv)) return svv;
  if (sameJson(svv, bv) || sameJson(lv, svv)) return lv;
  if (!bv || !lv || !svv) return null; // delete vs edit
  const out = {};
  const keys = new Set([...Object.keys(bv), ...Object.keys(lv),
    ...Object.keys(svv)]);
  for (const k of keys) {
    if (sameJson(lv[k], bv[k])) { if (k in svv) out[k] = svv[k]; }
    else if (sameJson(svv[k], bv[k]) || sameJson(lv[k], svv[k])) {
      if (k in lv) out[k] = lv[k];
    } else return null;
  }
  return out;
}
function mergeStates(base, local, server) {
  if (!base) return null;
  const out = JSON.parse(JSON.stringify(server));
  const collections = ['sections', 'fees', 'notices', 'photos',
    'students', 'applications', 'users'];
  for (const key of collections) {
    const byId = arr => new Map((arr || []).map(x => [String(x.id), x]));
    const b = byId(base[key]), l = byId(local[key]), sv = byId(server[key]);
    const ids = new Set([...b.keys(), ...l.keys(), ...sv.keys()]);
    const merged = [];
    for (const id of ids) {
      const rec = mergeRecord(b.get(id), l.get(id), sv.get(id));
      if (rec === null && (l.get(id) || sv.get(id))) return null;
      if (rec) merged.push(rec);
    }
    // Keep local order first, then server-only rows in server order.
    const order = new Map(merged.map((x, i) => [String(x.id), i]));
    const localOrder = (local[key] || []).map(x => String(x.id));
    merged.sort((x, y) => {
      const xi = localOrder.indexOf(String(x.id));
      const yi = localOrder.indexOf(String(y.id));
      if (xi >= 0 && yi >= 0) return xi - yi;
      if (xi >= 0) return -1;
      if (yi >= 0) return 1;
      return order.get(String(x.id)) - order.get(String(y.id));
    });
    out[key] = merged;
  }
  for (const key of ['settings', 'content', 'resultMgmt', 'attendance']) {
    const rec = mergeRecord(base[key], local[key], server[key]);
    if (rec === null) return null;
    out[key] = rec;
  }
  return out;
}
const normState = st => ({ ...pickPublic(st), ...pickPrivate(st) });
// Save with the version/base captured when saveDB was CALLED, never
// the version current when the queued save finally runs. A second
// queued save (or a second tab) therefore conflicts, merges with the
// fresh server state, and retries -- it can never overwrite a new
// application that arrived between the two saves. Returns the state
// actually saved (the merged one after a conflict), so the caller
// remembers that, not the stale snapshot.
async function saveToServer(snapshot, token, capturedVersion, capturedBase) {
  let local = normState(snapshot);
  let base = capturedBase;
  let version = capturedVersion;
  // Account rows to sync: the merged list (so an account another
  // admin just created is not deleted), with any new passwords from
  // this snapshot carried over by id.
  const usersForSave = () => (local.users || []).map(u => {
    const snap = (snapshot.users || []).find(x => x.id === u.id);
    return snap && snap.password ? { ...u, password: snap.password } : u;
  });
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const saved = await rpc('jamiya_save', { p_token: token,
        p_public: pickPublic(local), p_private: pickPrivate(local),
        p_users: usersForSave(), p_version: version });
      return { version: typeof saved === 'number' ? saved : null,
        state: local };
    } catch (e) {
      const msg = String(e && e.message || e);
      // Before the security SQL runs, the old 4-argument save exists.
      if (/PGRST202|Could not find the function/i.test(msg)) {
        await rpc('jamiya_save', { p_token: token,
          p_public: pickPublic(local), p_private: pickPrivate(local),
          p_users: usersForSave() });
        return { version: null, state: local };
      }
      if (!/version_conflict/i.test(msg)) throw e;
    }
    const server = await rpc('jamiya_state', { p_token: token });
    if (!server) throw new Error('version_conflict');
    const serverState = normState(server);
    const merged = mergeStates(base, local, serverState);
    if (!merged) {
      toast('অন্য জায়গা থেকে তথ্য বদলেছে — পেজ রিফ্রেশ করে আবার করুন');
      throw new Error('version_conflict');
    }
    base = serverState;
    local = merged;
    version = server._version;
  }
  toast('অন্য জায়গা থেকে তথ্য বদলেছে — পেজ রিফ্রেশ করে আবার করুন');
  throw new Error('version_conflict');
}
// Adopt the saved (possibly merged) state as this tab's base and into
// the page, without losing edits made while the save was in flight:
// those are merged on top. If they truly conflict with the server
// merge, keep the page edits and force the next save to merge from
// the pre-save base, so server additions are not read as deletions.
function adoptSaved(snapshot, saved, capturedVersion, capturedBase) {
  rememberState(saved.state, saved.version);
  try {
    if (typeof db === 'undefined' || !db) { cacheDB(saved.state); return; }
    const snap = normState(snapshot);
    const current = normState(db);
    let page = null;
    if (sameJson(current, snap)) page = saved.state;
    else page = mergeStates(snap, current, saved.state);
    if (!page) {
      tabVersion = capturedVersion;
      tabBase = capturedBase;
      cacheDB(db);
      toast('অন্য জায়গা থেকে তথ্য বদলেছে — পেজ রিফ্রেশ করে আবার করুন');
      return;
    }
    db = { ...db, ...page };
    cacheDB(db);
    if (typeof render === 'function') render();
  } catch (e) { console.warn('merged state redraw failed', e); }
}
function serverSaveDB(db) {
  cacheDB(db);
  if (!serverEnabled()) return;
  const s = session();
  if (!s || !s.token || s.role !== 'admin') return;
  serverDirty = true;
  serverSavesPending++;
  const snapshot = JSON.parse(JSON.stringify(db));
  const capturedVersion = tabVersion;
  const capturedBase = baseState();
  const run = async () => {
    try {
      const saved = await saveToServer(
        snapshot, s.token, capturedVersion, capturedBase);
      adoptSaved(snapshot, saved, capturedVersion, capturedBase);
    } catch (e) {
      console.warn('server save failed', e);
      if (!/version_conflict/i.test(String(e && e.message || e)))
        toast('সার্ভারে সেভ হয়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন');
      throw e;
    } finally {
      serverSavesPending--;
      serverDirty = serverSavesPending > 0;
    }
  };
  // Serialize saves in this tab (chain) and across tabs (Web Lock);
  // a waiting tab's stale snapshot then merges instead of overwriting.
  serverSaveChain = serverSaveChain
    .catch(e => console.warn('previous server save failed', e))
    .then(() => (navigator.locks && navigator.locks.request)
      ? navigator.locks.request('jamiya-admin-save', run)
      : run());
  return serverSaveChain;
}
