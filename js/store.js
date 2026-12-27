// Demo store: browser localStorage. Production needs a real backend
// (auth + database + row-level permissions) before real student data.
const DB_KEY = 'jamiyaDBv1';
const SESSION_KEY = 'jamiyaSession';

function seedDB() {
  return {
    settings: {
      name: 'জামিয়া কুরআনিয়া ইমদাদিয়া',
      address: 'আলীগঞ্জ, ফতুল্লা, নারায়ণগঞ্জ',
      phone: '০১৩৪২৭৩৯৭৩৫',
      badge: 'আবেদন চলছে',
      notice: 'ভর্তি আবেদন গ্রহণ করা হচ্ছে। আবেদনের আগে শর্তসমূহ মিলিয়ে নিন।'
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
    // Demo login for every login page (admin / teacher / guardian):
    // user ID 1234, password 1234. Role decides which panel opens.
    users: [
      { id: 'u1', username: '1234', password: '1234', role: 'admin', name: 'প্রধান এডমিন' },
      { id: 'u3', username: '1234', password: '1234', role: 'teacher', name: 'নমুনা শিক্ষক' },
      { id: 'u5', username: '1234', password: '1234', role: 'guardian', name: 'নমুনা অভিভাবক', phone: '', studentIds: ['st1'] }
    ],
    students: [
      { id: 'st1', name: 'নমুনা ছাত্র', className: 'হিফজ বিভাগ', guardian: 'নমুনা অভিভাবক', phone: '', address: '', dob: '', status: 'ভর্তি সম্পন্ন', note: 'নমুনা ডেটা', update: '' }
    ],
    applications: [],
    photos: [],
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
    admText: 'দাখেলার শর্তসমূহ মিলিয়ে নিন।',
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
    successText: 'নমুনা লেখা — আসল সফলতা এডমিন প্যানেল থেকে বসানো যাবে।',
    success: [
      'নমুনা বছর — পরীক্ষার ফলাফল এডমিন থেকে',
      'নমুনা বছর — হিফজ সমাপ্তির তথ্য এডমিন থেকে',
      'নমুনা বছর — প্রতিযোগিতা / বিশেষ অর্জন এডমিন থেকে'
    ]
  };
}

function loadDB() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const db = JSON.parse(raw);
      // Migrate older demo data: fill in new home content defaults.
      db.content = Object.assign(defaultContent(), db.content || {});
      db.settings = Object.assign(seedDB().settings, db.settings || {});
      if (!Array.isArray(db.photos)) db.photos = [];
      if (!Array.isArray(db.users)) db.users = seedDB().users;
      if (!Array.isArray(db.students)) db.students = [];
      if (!Array.isArray(db.applications)) db.applications = [];
      if (!Array.isArray(db.notices)) db.notices = [];
      // Older demo data has no guardian account: add the demo one so the
      // guardian panel can be opened (linked to the sample student).
      let migrated = false;
      // Student panel removed: purge any legacy student-role accounts.
      const userCount = db.users.length;
      db.users = db.users.filter(u => u.role !== 'student');
      if (db.users.length !== userCount) migrated = true;
      if (!db.users.some(u => u.role === 'guardian')) {
        db.users.push({ id: 'u5', username: '1234', password: '1234',
          role: 'guardian', name: 'নমুনা অভিভাবক', phone: '',
          studentIds: db.students.some(s => s.id === 'st1') ? ['st1'] : [] });
        migrated = true;
      }
      // Demo login is now 1234 / 1234 on every login page. Convert the
      // old demo accounts in existing browser data once; after that,
      // password changes or deletions in the panel stay as they are.
      if (!db.demoLogin1234) {
        db.users = db.users.filter(u =>
          !(u.username === 'admin2' && u.password === 'admin123' && u.role === 'admin'));
        const demoLogins = [
          { id: 'u1', role: 'admin', name: 'প্রধান এডমিন' },
          { id: 'u3', role: 'teacher', name: 'নমুনা শিক্ষক' },
          { id: 'u5', role: 'guardian', name: 'নমুনা অভিভাবক', phone: '',
            studentIds: db.students.some(s => s.id === 'st1') ? ['st1'] : [] }
        ];
        for (const demo of demoLogins) {
          if (db.users.some(u => u.username === '1234' && u.role === demo.role)) continue;
          const legacy = db.users.find(u => u.id === demo.id && u.role === demo.role);
          if (legacy) { legacy.username = '1234'; legacy.password = '1234'; }
          else db.users.push(Object.assign({}, demo, { username: '1234', password: '1234' }));
        }
        db.demoLogin1234 = true;
        migrated = true;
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
function saveDB(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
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
    phone: u.phone || '', studentIds: Array.isArray(u.studentIds) ? u.studentIds : [] }));
}
function logout() { localStorage.removeItem(SESSION_KEY); location.href = 'index.html'; }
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
