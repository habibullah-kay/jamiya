// Store: Supabase server when configured below (real data, shared across
// phones); browser localStorage is only a cache / offline fallback.
// Free Supabase project "jamiya" (setup: supabase-setup.sql, see README).
// Anon key is public by design; row access is controlled by the SQL
// functions + RLS. Never put the service_role key here.
const SUPABASE_URL = 'https://acxgtqmpcpzrpvsoubkr.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFjeGd0cW1wY3B6cnB2c291YmtyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgzMzU0MzUsImV4cCI6MjExMzkxMTQzNX0.AfI1MeL6vqwyZkH3a_BpbMUhtdeyhUsMLpOUkJVU85k';
const serverEnabled = () => !!(SUPABASE_URL && SUPABASE_ANON_KEY);
const PHOTO_BUCKET = 'jamiya-photos';
const DB_KEY = 'jamiyaDBv1';
const SESSION_KEY = 'jamiyaSession';
const DAKHILA_PENDING_KEY = 'jamiyaDakhilaPending';
const VERSION_KEY = 'jamiyaStateVersion';
const BASE_KEY = 'jamiyaStateBase';

// Strong password rule (server enforces the same): 10+ characters,
// letters and digits, not a common/weak password, not the user ID.
function strongPasswordError(password, username) {
  const pw = String(password || '');
  if (pw.length < 10) return 'পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের দিন';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw))
    return 'পাসওয়ার্ডে অক্ষর ও সংখ্যা দুটোই থাকতে হবে';
  const weak = ['1234','123456','12345678','123456789','1234567890',
    'password','password1','password123','admin123','qwerty123',
    'jamiya123','madrasa123','bangladesh','iloveyou1'];
  if (weak.includes(pw.toLowerCase()) || /^(.)\1+$/.test(pw))
    return 'এই পাসওয়ার্ড খুব সহজ, অন্য পাসওয়ার্ড দিন';
  if (username && pw.toLowerCase() === String(username).toLowerCase())
    return 'পাসওয়ার্ড ইউজার আইডির মতো হতে পারবে না';
  return '';
}
function generateStrongPassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
  const digits = '23456789';
  const pick = set => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
  let out = '';
  for (let i = 0; i < 8; i++) out += pick(letters);
  for (let i = 0; i < 4; i++) out += pick(digits);
  return out.split('').sort(() =>
    crypto.getRandomValues(new Uint32Array(1))[0] % 3 - 1).join('');
}

// দাখেলা is the student's own four-digit unique ID (0001-9999).
// It is not the jamat/class. Existing students without one (or with a
// duplicate/invalid one) get the smallest unused number, in list order,
// so every student always has exactly one unique দাখেলা.
function normalizeDakhilaValue(v) {
  const d = String(v ?? '')
    .replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c))
    .replace(/\D/g, '');
  return /^\d{4}$/.test(d) && d !== '0000' ? d : '';
}
function ensureStudentDakhila(students) {
  if (!Array.isArray(students)) return false;
  let changed = false;
  const used = new Set();
  for (const st of students) {
    if (!st) continue;
    const v = normalizeDakhilaValue(st.dakhila);
    if (v && !used.has(v)) {
      used.add(v);
      if (st.dakhila !== v) { st.dakhila = v; changed = true; }
    } else if (st.dakhila) { st.dakhila = ''; changed = true; }
  }
  let next = 1;
  for (const st of students) {
    if (!st || st.dakhila) continue;
    while (next <= 9999 && used.has(String(next).padStart(4, '0'))) next++;
    if (next > 9999) break; // four digits hold at most 9999 students
    st.dakhila = String(next).padStart(4, '0');
    used.add(st.dakhila);
    changed = true;
  }
  return changed;
}
function nextDakhila(students) {
  const used = new Set((students || [])
    .map(s => normalizeDakhilaValue(s && s.dakhila)).filter(Boolean));
  for (let n = 1; n <= 9999; n++) {
    const v = String(n).padStart(4, '0');
    if (!used.has(v)) return v;
  }
  return '';
}
// Only a full student list may auto-assign দাখেলা numbers. A guardian
// sees only their own students, so assigning from that subset could
// give a different number than the admin list; guardians only display
// the stored number.
function canAssignDakhila() {
  const s = session();
  return !serverEnabled() || !s || s.role === 'admin' || s.role === 'teacher';
}

function seedDB() {
  return {
    settings: {
      name: 'জামিয়া কুরআনিয়া ইমদাদিয়া',
      address: 'আলীগঞ্জ, ফতুল্লা, নারায়ণগঞ্জ',
      phone: '০১৩৪২৭৩৯৭৩৫',
      badge: 'আবেদন চলছে',
      notice: 'ভর্তি আবেদন গ্রহণ করা হচ্ছে। আবেদনের আগে জামিয়া পরিচিতি দেখে নিন।'
    },
    sections: [
      { id: 's1', name: 'নূরানী বিভাগ', points: ['বয়সসীমা এডমিন থেকে', 'সহজ বাংলা পড়তে পারা', 'আরবী হরফ চিনতে পারা'] },
      { id: 's2', name: 'হিফজ বিভাগ', points: ['বয়সসীমা এডমিন থেকে', 'নাযেরা সহীহ-শুদ্ধ পড়া', 'মৌখিক পরীক্ষায় উত্তীর্ণ হওয়া'] },
      { id: 's3', name: 'কিতাব বিভাগ', points: ['বয়সসীমা এডমিন থেকে', 'পূর্বশিক্ষার সনদ', 'ভর্তি পরীক্ষায় উত্তীর্ণ হওয়া'] },
      { id: 's4', name: 'দাওরায়ে হাদীস', points: ['কিতাব বিভাগ সমাপ্ত', 'ভর্তি পরীক্ষায় উত্তীর্ণ হওয়া'] }
    ],
    fees: [
      { id: 'f1', label: 'আবেদনপত্র', amount: 'এডমিন থেকে' },
      { id: 'f2', label: 'ভর্তি ফি', amount: 'এডমিন থেকে' },
      { id: 'f3', label: 'বিবিধ', amount: 'এডমিন থেকে' },
      { id: 'f4', label: 'পরীক্ষা ফি', amount: 'এডমিন থেকে' },
      { id: 'f5', label: 'প্রথম মাসের বেতন', amount: 'এডমিন থেকে' }
    ],
    notices: [
      { id: 'n1', title: 'নতুন ভর্তি', body: 'নমুনা নোটিশ — এডমিন প্যানেল থেকে বদলানো যাবে।' }
    ],
    // First login only (admin / teacher / guardian): the demo password
    // must be changed to a strong one before any panel opens.
    users: [
      { id: 'u1', username: '1234', password: '1234', mustChange: true, role: 'admin', name: 'প্রধান এডমিন' },
      { id: 'u3', username: '1234', password: '1234', mustChange: true, role: 'teacher', name: 'নমুনা শিক্ষক' },
      { id: 'u5', username: '1234', password: '1234', mustChange: true, role: 'guardian', name: 'নমুনা অভিভাবক', phone: '', studentIds: ['st1'] }
    ],
    students: [
      { id: 'st1', dakhila: '0001', name: 'নমুনা ছাত্র', className: 'হিফজ বিভাগ', guardian: 'নমুনা অভিভাবক', phone: '', address: '', dob: '', status: 'ভর্তি সম্পন্ন', note: 'নমুনা ডেটা', update: '' }
    ],
    applications: [],
    photos: [],
    // Result management (admin ফলাফল page): subjects, grade scale,
    // merge groups and marks. Private data only (see pickPrivate),
    // so guardians never receive other students' marks.
    resultMgmt: {},
    // Home-page example content (screenshot layout, own short wording).
    // Every field is editable from the admin panel.
    content: defaultContent()
  };
}

function defaultContent() {
  return {
    welcome: 'স্বাগতম — আপনি এখন জামিয়া কুরআনিয়া ইমদাদিয়ায়।',
    intro: 'কুরআন ও সুন্নাহর আলোকে দ্বীনি শিক্ষা ও সুন্দর চরিত্র গঠনের একটি প্রতিষ্ঠান। (নমুনা লেখা — এডমিন থেকে বদলানো যাবে)',
    admKicker: 'নতুন দাখেলা · শিক্ষাবর্ষ',
    admTitle: 'আলহামদুলিল্লাহ, আবেদন গ্রহণ করা হচ্ছে',
    admText: 'জামিয়া পরিচিতি দেখে আবেদন করুন।',
    profileIntro: 'জামিয়া কুরআনিয়া ইমদাদিয়া (আলীগঞ্জ মাদ্রাসা) নারায়ণগঞ্জ জেলার ফতুল্লা থানাধীন আলীগঞ্জে ডি এন রোডের পাশে, বুড়িগঙ্গা নদীর তীরে মনোরম পরিবেশে অবস্থিত। সম্পূর্ণ বেসরকারি খালেছ দ্বীনি শিক্ষা প্রতিষ্ঠানটি জামিয়া রাব্বানিয়া আরাবিয়ার আদলে পরিচালিত; ছাত্রদের তালিম-তরবিয়াতে উন্নতি সাধনই এর মূল লক্ষ্য।',
    profilePoints: [
      'প্রতিষ্ঠা: ১৯৭৪ খ্রিষ্টাব্দে মরহুম হাজী আব্দুল মতিন (তোতা হাজী) রহ. প্রতিষ্ঠা করেন।',
      'নেতৃত্ব: পুনঃপ্রতিষ্ঠাতা সভাপতি আলহাজ্ব কাউসার আহমাদ পলাশ সাহেব; শাইখুল হাদিস আরেফ বিল্লাহ আল্লামা মুফতি আব্দুল গফফার সাহেব; মহাপরিচালক আরেফ বিল্লাহ মুফতি নজরুল ইসলাম ভাসানী সাহেব; মুহতামিম হাফেজ মাওলানা মুফতি শহীদুল ইসলাম রাব্বানী সাহেব।',
      'শিক্ষা পদ্ধতি: দারুল উলুম দেওবন্দের শিক্ষা সিলেবাসের আলোকে এবং বেফাকুল মাদারিসিল আরাবিয়া বাংলাদেশ প্রণীত সিলেবাস অনুযায়ী পাঠদান।',
      'বিভাগ: মক্তব ও নাজেরা, হিফজ ও রিভিশন এবং কিতাব বিভাগ।',
      'বৈশিষ্ট্য: তালিম-তরবিয়াত ও ইসলাহী মজলিস, ছাত্র পাঠাগার ও সমৃদ্ধ মাকতাবা, দাওয়াত ও তাবলীগের ব্যবস্থা রয়েছে। গোরাবা ফান্ড থেকে গরিব ছাত্রদের ফ্রি খানা, চিকিৎসা ও সার্বিক সহযোগিতা করা হয়।'
    ],
    conditions: [
      'দাখেলা সংক্রান্ত দায়িত্ব অভিভাবক নিজে পালন করবেন।',
      'মাদ্রাসার নেসাব ও নিয়ম সম্পর্কে ধারণা নিয়ে আবেদন করুন।',
      'পূর্ণ কোর্স সমাপ্ত করার মানসিকতা থাকলে আবেদন করুন।',
      'অভিভাবকের পূর্ণ সহযোগিতা জরুরি।',
      'অসুস্থতা বা অন্য কারণে মাদ্রাসার খাবার গ্রহণে কষ্ট হলে আবেদন থেকে বিরত থাকুন।'
    ],
    items: 'বিছানা, মশারী, সুটকেস ও গোসলের সামান সাথে আনতে হবে। কাঁথা, বালিশ ও বিছানার চাদরও সাথে আনতে হবে। (নমুনা — এডমিন থেকে বদলানো যাবে)',
    breakText: 'মাদ্রাসার বিরতিবিধি কঠোরভাবে পালন করতে হবে। বিরতির দিনগুলো এডমিন থেকে জানানো হবে।',
    meet: 'নির্ধারিত দিনে দফতরের মাধ্যমে',
    meetNote: 'অভিভাবক ছাড়া অন্য কেউ সরাসরি ছাত্রের সাথে যোগাযোগ করবেন না; প্রয়োজন হলে দফতরের সাথে যোগাযোগ করুন।',
    food: 'মাদ্রাসার দস্তরখানে পরিবেশিত খাবারই গ্রহণ করতে হবে। নির্ধারিত পোশাকের নিয়ম এডমিন থেকে প্রকাশ করা হবে।',
    finance: 'বেতন ও অন্যান্য লেনদেন দফতরের নির্দেশনা অনুযায়ী হবে। কোনো অবস্থাতেই ছাত্রের মাধ্যমে আর্থিক লেনদেন করা যাবে না।',
    discipline: [
      'দাখেলার সময় অসত্য তথ্য দেওয়া।',
      'মোবাইল বা এ জাতীয় কিছু রাখা।',
      'কারো সাথে আর্থিক লেনদেন করা।',
      'কারো গায়ে হাত তোলা।'
    ],
    disciplineNote: 'শৃঙ্খলার ব্যাপারে মাদ্রাসা কর্তৃপক্ষের সিদ্ধান্তই চূড়ান্ত।',
    successTitle: 'বিগত বছরের সফলতা',
    successText: 'বেফাক বোর্ডের কেন্দ্রীয় পরীক্ষায় জামিয়ার ছাত্ররা ধারাবাহিকভাবে মেধা তালিকায় স্থান লাভ করে আসছে।',
    success: [
      '২০২৪ সালে ৪৩ জন, ২০২৫ সালে ৩৫ জন ও ২০২৬ সালে ৩৩ জন মেধা তালিকায় স্থান লাভ করেছে।',
      'হিফজ বিভাগে ১ম, ২য় ও ৩য় স্থান এবং মুতাওয়াসসিতায় ২য়, ৫ম ও ৯ম স্থান রয়েছে।',
      'ইবতেদাইয়ায় ১০ম, ১৪তম ও ১৫তম স্থান রয়েছে।'
    ]
  };
}

function normalizeContent(content) {
  const d = defaultContent();
  const c = Object.assign({}, d, content || {});
  // Replace only the old sample/conditions wording; admin edits stay.
  if (c.admText === 'দাখেলার শর্তসমূহ মিলিয়ে নিন।') c.admText = d.admText;
  if (String(c.successText || '').startsWith('নমুনা লেখা')) {
    c.successTitle = d.successTitle; c.successText = d.successText; c.success = d.success;
  }
  for (const k of ['conditions', 'profilePoints', 'discipline', 'success'])
    if (!Array.isArray(c[k])) c[k] = d[k];
  return c;
}
function normalizeSettings(settings) {
  const s = Object.assign(seedDB().settings, settings || {});
  if (s.notice === 'ভর্তি আবেদন গ্রহণ করা হচ্ছে। আবেদনের আগে শর্তসমূহ মিলিয়ে নিন।')
    s.notice = seedDB().settings.notice;
  return s;
}

function loadDB() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const db = JSON.parse(raw);
      // Migrate older demo data: fill in new home content defaults.
      db.content = normalizeContent(db.content);
      db.settings = normalizeSettings(db.settings);
      if (!Array.isArray(db.photos)) db.photos = [];
      if (!Array.isArray(db.users)) db.users = seedDB().users;
      if (!Array.isArray(db.students)) db.students = [];
      if (!Array.isArray(db.applications)) db.applications = [];
      if (!Array.isArray(db.notices)) db.notices = [];
      if (!Array.isArray(db.sections)) db.sections = [];
      if (!Array.isArray(db.fees)) db.fees = [];
      if (!db.resultMgmt || typeof db.resultMgmt !== 'object') db.resultMgmt = {};
      for (const x of db.sections) if (!Array.isArray(x.points)) x.points = [];
      for (const k of ['conditions', 'profilePoints', 'discipline', 'success'])
        if (!Array.isArray(db.content[k])) db.content[k] = [];
      if (canAssignDakhila()) ensureStudentDakhila(db.students);
      if (serverEnabled()) return db; // server data is authoritative
      // Older demo data has no guardian account: add the demo one so the
      // guardian panel can be opened (linked to the sample student).
      let migrated = false;
      // Student panel removed: purge any legacy student-role accounts.
      const userCount = db.users.length;
      db.users = db.users.filter(u => u.role !== 'student');
      if (db.users.length !== userCount) migrated = true;
      if (!db.users.some(u => u.role === 'guardian')) {
        db.users.push({ id: 'u5', username: '1234', password: '1234', mustChange: true,
          role: 'guardian', name: 'নমুনা অভিভাবক', phone: '',
          studentIds: db.students.some(s => s.id === 'st1') ? ['st1'] : [] });
        migrated = true;
      }
      // Any account still on the demo password must change it first.
      for (const u of db.users)
        if (u.password === '1234' && !u.mustChange) {
          u.mustChange = true; migrated = true;
        }
      for (const u of db.users)
        if (u.role === 'guardian' && !Array.isArray(u.studentIds)) { u.studentIds = []; migrated = true; }
      if (migrated) saveDB(db);
      // Remove duplicate photos (same image saved twice) so each shows once.
      const seen = new Set();
      const before = db.photos.length;
      db.photos = db.photos.filter(p => {
        if (!p || !p.src || seen.has(p.src)) return false;
        seen.add(p.src); return true;
      });
      if (db.photos.length !== before) saveDB(db);
      return db;
    }
  } catch (e) { console.warn('DB load failed', e); }
  const db = seedDB();
  saveDB(db);
  return db;
}
let serverSaveChain = Promise.resolve();
let serverDirty = false;
let serverSavesPending = 0;
function cacheDB(db) {
  const copy = JSON.parse(JSON.stringify(db));
  if (serverEnabled() && Array.isArray(copy.users))
    for (const u of copy.users) delete u.password;
  // Marks are admin-only: never cache them for teacher/guardian/public.
  const sess = session();
  if (!sess || sess.role !== 'admin') delete copy.resultMgmt;
  try { localStorage.setItem(DB_KEY, JSON.stringify(copy)); }
  catch (e) { console.warn('DB cache save failed (storage full?)', e); }
}
function knownVersion() {
  const v = Number(localStorage.getItem(VERSION_KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}
function rememberState(state, version) {
  if (version) {
    try { localStorage.setItem(VERSION_KEY, String(version)); }
    catch (e) { console.warn('version save failed', e); }
  }
  if (state) {
    try {
      localStorage.setItem(BASE_KEY, JSON.stringify({
        ...pickPublic(state), ...pickPrivate(state) }));
    } catch (e) { console.warn('base state save failed', e); }
  }
}
function baseState() {
  try { return JSON.parse(localStorage.getItem(BASE_KEY) || 'null'); }
  catch (e) { console.warn('base state parse failed', e); return null; }
}
const sameJson = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// Three-way merge after a version conflict: server additions (e.g. a
// new admission application) and local edits both survive; only a
// record changed on both sides is a real conflict (null).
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
      const bv = b.get(id), lv = l.get(id), svv = sv.get(id);
      if (sameJson(lv, bv)) { if (svv) merged.push(svv); }
      else if (sameJson(svv, bv)) { if (lv) merged.push(lv); }
      else if (sameJson(lv, svv)) { if (lv) merged.push(lv); }
      else return null;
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
  for (const key of ['settings', 'content', 'resultMgmt']) {
    if (sameJson(local[key], base[key])) out[key] = server[key];
    else if (sameJson(server[key], base[key]) ||
             sameJson(local[key], server[key])) out[key] = local[key];
    else return null;
  }
  return out;
}
async function saveToServer(snapshot, token) {
  const args = { p_token: token, p_public: pickPublic(snapshot),
    p_private: pickPrivate(snapshot), p_users: snapshot.users || [],
    p_version: knownVersion() };
  try {
    return await rpc('jamiya_save', args);
  } catch (e) {
    const msg = String(e && e.message || e);
    // Before the security SQL runs, the old 4-argument save still
    // exists; after it runs, only the version-checked save exists.
    if (/PGRST202|Could not find the function/i.test(msg)) {
      const { p_version, ...oldArgs } = args;
      return rpc('jamiya_save', oldArgs);
    }
    if (!/version_conflict/i.test(msg)) throw e;
  }
  // Stale copy: fetch fresh server state and merge, never overwrite.
  const server = await rpc('jamiya_state', { p_token: token });
  if (!server) throw new Error('version_conflict');
  const local = { ...pickPublic(snapshot), ...pickPrivate(snapshot) };
  const merged = mergeStates(baseState(), local, server);
  if (!merged) {
    toast('অন্য জায়গা থেকে তথ্য বদলেছে — পেজ রিফ্রেশ করে আবার করুন');
    throw new Error('version_conflict');
  }
  const version = await rpc('jamiya_save', { p_token: token,
    p_public: pickPublic(merged), p_private: pickPrivate(merged),
    p_users: merged.users || [], p_version: server._version });
  // Bring the merged data (e.g. the new application) into this page.
  cacheDB(merged);
  try {
    if (typeof db !== 'undefined') db = merged;
    if (typeof render === 'function') render();
  } catch (e) { console.warn('merged state redraw failed', e); }
  return version;
}
function saveDB(db) {
  cacheDB(db);
  if (!serverEnabled()) return;
  const s = session();
  if (!s || !s.token || s.role !== 'admin') return;
  serverDirty = true;
  serverSavesPending++;
  const snapshot = JSON.parse(JSON.stringify(db));
  serverSaveChain = serverSaveChain
    .catch(e => console.warn('previous server save failed', e))
    .then(async () => {
      try {
        const version = await saveToServer(snapshot, s.token);
        if (typeof version === 'number')
          rememberState(snapshot, version);
      } catch (e) {
        console.warn('server save failed', e);
        if (!/version_conflict/i.test(String(e && e.message || e)))
          toast('সার্ভারে সেভ হয়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন');
        throw e;
      } finally {
        serverSavesPending--;
        serverDirty = serverSavesPending > 0;
      }
    });
  return serverSaveChain;
}
function pickPublic(db) {
  return { settings: db.settings, sections: db.sections, fees: db.fees,
    notices: db.notices, photos: db.photos || [], content: db.content };
}
function pickPrivate(db) {
  return { students: db.students || [], applications: db.applications || [],
    resultMgmt: db.resultMgmt || {},
    users: (db.users || []).map(u => { const c = { ...u }; delete c.password; return c; }) };
}
// Photos live in Supabase Storage bucket "jamiya-photos" (gallery
// public, student photos not listable, gallery upload admin-only;
// see supabase-security-fixes.sql) so the database JSON
// stays light. Returns the public URL, or the original data URL as a
// fallback if the bucket is not set up yet / upload fails.
async function uploadPhoto(dataUrl, folder) {
  if (!serverEnabled() || !/^data:image\//.test(dataUrl || '')) return dataUrl;
  try {
    const blob = await (await fetch(dataUrl)).blob();
    const id = (crypto.randomUUID ? crypto.randomUUID()
      : Date.now() + '-' + Math.random().toString(36).slice(2));
    const path = (folder === 'students' ? 'students/' : 'gallery/') + id + '.jpg';
    const sess = session();
    const r = await fetch(SUPABASE_URL + '/storage/v1/object/' + PHOTO_BUCKET + '/' + path, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY,
        Authorization: 'Bearer ' + SUPABASE_ANON_KEY,
        ...(sess && sess.token ? { 'x-jamiya-token': sess.token } : {}),
        'Content-Type': 'image/jpeg', 'x-upsert': 'false' },
      body: blob
    });
    if (!r.ok) throw new Error('photo upload ' + r.status);
    return SUPABASE_URL + '/storage/v1/object/public/' + PHOTO_BUCKET + '/' + path;
  } catch (e) {
    console.warn('photo bucket upload failed, keeping inline photo', e);
    return dataUrl;
  }
}
// Bucket path from a public photo URL, or '' for external/inline photos.
function photoBucketPath(url) {
  const marker = '/storage/v1/object/public/' + PHOTO_BUCKET + '/';
  const i = String(url || '').indexOf(marker);
  if (i < 0) return '';
  return decodeURIComponent(String(url).slice(i + marker.length).split(/[?#]/)[0]);
}
// Delete a replaced/removed photo from the server bucket so old profile
// photos do not pile up. Admin-only: the delete policy checks the admin
// session token header (see supabase-photo-delete.sql). Best-effort:
// returns false (and keeps going) if the policy SQL has not run yet.
async function deletePhotoFromServer(url) {
  const path = photoBucketPath(url);
  const s = session();
  if (!path || !serverEnabled() || !s || !s.token || s.role !== 'admin') return false;
  try {
    const r = await fetch(SUPABASE_URL + '/storage/v1/object/' + PHOTO_BUCKET + '/' + path, {
      method: 'DELETE',
      headers: { apikey: SUPABASE_ANON_KEY,
        Authorization: 'Bearer ' + SUPABASE_ANON_KEY,
        'x-jamiya-token': s.token }
    });
    if (!r.ok) throw new Error('photo delete ' + r.status);
    return true;
  } catch (e) {
    console.warn('old photo delete failed', e);
    return false;
  }
}
async function rpc(name, args) {
  const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY,
      Authorization: 'Bearer ' + SUPABASE_ANON_KEY,
      'Content-Type': 'application/json' },
    body: JSON.stringify(args || {})
  });
  if (!r.ok) {
    const detail = await r.text().catch(() => '');
    throw new Error(name + ' ' + r.status + ' ' + detail.slice(0, 300));
  }
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
// Pull fresh server data into the cache; reload once if it changed so the
// synchronous page code renders server data. Forms are not reloaded.
async function syncFromServer() {
  if (!serverEnabled() || serverDirty) return;
  try {
    const s = session();
    const state = (s && s.token)
      ? await rpc('jamiya_state', { p_token: s.token })
      : await rpc('jamiya_public', {});
    if (!state) {
      // Session expired or account deleted: do not keep showing the
      // cached private panel. Clear it and send panels to login.
      if (s && s.token) {
        localStorage.removeItem(SESSION_KEY);
        const page = location.pathname.split('/').pop();
        const loginFor = { 'admin.html': 'adminj/', 'teacher.html': 'shikkhokj/',
          'guardian.html': 'login.html?role=guardian',
          'guardian-fee.html': 'login.html?role=guardian',
          'guardian-result.html': 'login.html?role=guardian',
          'guardian-notice.html': 'login.html?role=guardian',
          'guardian-password.html': 'login.html?role=guardian' };
        if (loginFor[page]) location.replace(loginFor[page]);
      }
      return;
    }
    const cur = loadDB();
    const merged = { ...cur, ...state };
    if (!s || !s.token) { // public only: keep local private cache untouched
      Object.assign(merged, pickPublic(state));
      merged.students = cur.students; merged.applications = cur.applications;
      merged.users = cur.users;
    }
    // Normalize like loadDB() does, else empty server content would
    // differ from local defaults on every sync and reload forever.
    merged.content = normalizeContent(merged.content);
    merged.settings = normalizeSettings(merged.settings);
    for (const k of ['sections', 'fees', 'notices', 'photos', 'students', 'applications', 'users'])
      if (!Array.isArray(merged[k])) merged[k] = cur[k] || [];
    if (!s || s.role !== 'admin') delete merged.resultMgmt;
    else if (!merged.resultMgmt || typeof merged.resultMgmt !== 'object')
      merged.resultMgmt = cur.resultMgmt || {};
    // Students saved before দাখেলা existed get their unique number here;
    // an admin session saves it back so it is stored on the server.
    if (canAssignDakhila() && ensureStudentDakhila(merged.students)) {
      try { localStorage.setItem(DAKHILA_PENDING_KEY, '1'); }
      catch (e) { console.warn('dakhila pending flag failed', e); }
      if (s && s.role === 'admin') {
        const r = saveDB(merged);
        if (r) r.then(() => localStorage.removeItem(DAKHILA_PENDING_KEY))
          .catch(e => console.warn('dakhila save failed', e));
      }
    }
    if (s && s.token) rememberState(merged, state._version);
    delete merged._version;
    const before = JSON.stringify(cur), after = JSON.stringify(merged);
    if (before === after) return;
    cacheDB(merged);
    if (!/admission\.html|login\.html/.test(location.pathname)) location.reload();
  } catch (e) { console.warn('server sync failed', e); }
}
if (typeof window !== 'undefined')
  window.addEventListener('load', () => setTimeout(syncFromServer, 50));
async function serverLogin(role, username, password) {
  const res = await rpc('jamiya_login',
    { p_role: role || '', p_username: username, p_password: password });
  if (!res) return null;
  if (res.error === 'locked')
    return { locked: true, retryMinutes: res.retry_minutes || 15 };
  if (res.must_change) {
    sessionStorage.setItem('jamiyaMustChange', JSON.stringify({
      token: res.token, role: res.user.role,
      username: res.user.username }));
    return { mustChange: true, role: res.user.role };
  }
  if (!res.token) return null;
  if (res.state) {
    const merged = { ...loadDB(), ...res.state };
    if ((role === 'admin' || role === 'teacher')
        && ensureStudentDakhila(merged.students)) {
      try { localStorage.setItem(DAKHILA_PENDING_KEY, '1'); }
      catch (e) { console.warn('dakhila pending flag failed', e); }
    }
    rememberState(merged, res.state._version);
    delete merged._version;
    cacheDB(merged);
  }
  setSession({ ...res.user, token: res.token });
  return res.user;
}
async function submitApplication(app) {
  return rpc('jamiya_submit_application', { p_app: app });
}
async function changePassword(password, token) {
  const s = session();
  const useToken = token || (s && s.token);
  if (serverEnabled() && useToken)
    await rpc('jamiya_change_password',
      { p_token: useToken, p_password: password });
}
// SMS secret: set by the admin, typed into the SMS Forwarder app.
// The server stores only its hash; nobody can read it back.
async function setSmsSecret(secret) {
  const s = session();
  if (!serverEnabled() || !s || !s.token || s.role !== 'admin')
    throw new Error('admin login required');
  return rpc('jamiya_set_sms_secret', { p_token: s.token, p_secret: secret });
}
async function smsSecretSet() {
  const s = session();
  if (!serverEnabled() || !s || !s.token || s.role !== 'admin') return null;
  return rpc('jamiya_sms_secret_set', { p_token: s.token });
}
// Guardian fee payment: the server matches the TrxID against the SMS
// transaction recorded by the receiver phone, locks it as used, and
// returns the receipt. See supabase-fee-payment.sql.
async function verifyFeePayment(payment) {
  const s = session();
  if (!serverEnabled() || !s || !s.token || s.role !== 'guardian')
    throw new Error('guardian login required');
  return rpc('jamiya_verify_fee_payment', {
    p_token: s.token,
    p_student_id: payment.studentId,
    p_month: payment.month,
    p_amount: payment.amount,
    p_method: payment.method,
    p_sender: payment.sender,
    p_trx_id: payment.trxId
  });
}
async function myFeePayments() {
  const s = session();
  if (!serverEnabled() || !s || !s.token || s.role !== 'guardian') return [];
  const rows = await rpc('jamiya_my_fee_payments', { p_token: s.token });
  return Array.isArray(rows) ? rows : [];
}
// Admin transaction list: every SMS-recorded payment (bKash/Nagad/...),
// newest first, with receipt/student when already verified as fee.
// See supabase-transactions-list.sql. Returns null when not admin.
async function adminTransactions() {
  const s = session();
  if (!serverEnabled() || !s || !s.token || s.role !== 'admin') return null;
  const rows = await rpc('jamiya_admin_transactions', { p_token: s.token });
  return Array.isArray(rows) ? rows : null;
}
// Admin fee page: all fee payments (online verified + manual) and
// manual fee entry per student. Admin session only; see
// supabase-admin-student-fees.sql. Returns null when not admin.
async function adminFeePayments() {
  const s = session();
  if (!serverEnabled() || !s || !s.token || s.role !== 'admin') return null;
  const rows = await rpc('jamiya_admin_fee_payments', { p_token: s.token });
  return Array.isArray(rows) ? rows : null;
}
async function adminManualFee(payment) {
  const s = session();
  if (!serverEnabled() || !s || !s.token || s.role !== 'admin')
    throw new Error('admin login required');
  return rpc('jamiya_admin_manual_fee', {
    p_token: s.token,
    p_student_id: payment.studentId,
    p_month: payment.month,
    p_amount: payment.amount,
    p_method: payment.method,
    p_note: payment.note || ''
  });
}
async function adminDeleteManualFee(id) {
  const s = session();
  if (!serverEnabled() || !s || !s.token || s.role !== 'admin')
    throw new Error('admin login required');
  return rpc('jamiya_admin_delete_manual_fee', { p_token: s.token, p_id: id });
}
// IDs interpolated into inline onclick handlers must be plain tokens;
// anything else (e.g. a crafted application id) is stripped, so it can
// never break out of the handler string.
function idArg(id) { return String(id ?? '').replace(/[^A-Za-z0-9_-]/g, ''); }
function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}
function session() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
  catch (e) { console.warn('session parse failed', e); return null; }
}
function setSession(u) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: u.id, role: u.role, name: u.name, username: u.username,
    phone: u.phone || '', token: u.token || '',
    studentIds: Array.isArray(u.studentIds) ? u.studentIds : [] }));
}
function logout() {
  const s = session();
  if (serverEnabled() && s && s.token) rpc('jamiya_logout', { p_token: s.token }).catch(e => console.warn('logout failed', e));
  localStorage.removeItem(SESSION_KEY);
  // Private cache (students, marks) must not stay on a shared phone.
  localStorage.removeItem(DB_KEY);
  localStorage.removeItem(VERSION_KEY);
  localStorage.removeItem(BASE_KEY);
  try { sessionStorage.removeItem('jamiyaResultDraft'); }
  catch (e) { console.warn('draft clear failed', e); }
  location.href = 'index.html';
}
// Guard runs before panel content renders.
// Hidden login paths: admin -> /adminj , teacher -> /shikkhokj
// (no admin/teacher login option on the home page).
function guard(role) {
  const s = session();
  if (!s || s.role !== role) {
    const paths = { admin: 'adminj/', teacher: 'shikkhokj/', guardian: 'login.html?role=guardian' };
    location.replace(paths[role] || 'login.html');
    return null;
  }
  return s;
}
