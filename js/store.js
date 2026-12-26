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
      notice: 'ভর্তি আবেদন গ্রহণ করা হচ্ছে। আবেদনের আগে শর্তসমূহ মিলিয়ে নিন।',
      heroCaption: 'মাদ্রাসা প্রাঙ্গণের ছবি এখানে বসবে — এডমিন প্যানেল থেকে যোগ করা যাবে।'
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
    users: [
      { id: 'u1', username: 'admin', password: 'admin123', role: 'admin', name: 'প্রধান এডমিন' },
      { id: 'u2', username: 'admin2', password: 'admin123', role: 'admin', name: 'দ্বিতীয় এডমিন (নমুনা)' },
      { id: 'u3', username: 'teacher', password: 'teacher123', role: 'teacher', name: 'নমুনা শিক্ষক' },
      { id: 'u4', username: 'student', password: 'student123', role: 'student', name: 'নমুনা ছাত্র', studentId: 'st1' }
    ],
    students: [
      { id: 'st1', name: 'নমুনা ছাত্র', className: 'হিফজ বিভাগ', guardian: 'নমুনা অভিভাবক', phone: '', address: '', dob: '', status: 'ভর্তি সম্পন্ন', note: 'নমুনা ডেটা', update: '' }
    ],
    applications: []
  };
}

function loadDB() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw);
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
  localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: u.id, role: u.role, name: u.name, username: u.username, studentId: u.studentId || '' }));
}
function logout() { localStorage.removeItem(SESSION_KEY); location.href = 'index.html'; }
// Guard runs before panel content renders.
// Hidden login paths: admin -> /adminj , teacher -> /shikkhokj
// (no admin/teacher login option on the home page).
function guard(role) {
  const s = session();
  if (!s || s.role !== role) {
    const paths = { admin: 'adminj/', teacher: 'shikkhokj/', student: 'login.html?role=student' };
    location.replace(paths[role] || 'login.html');
    return null;
  }
  return s;
}
