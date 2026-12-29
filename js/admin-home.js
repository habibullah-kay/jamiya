// Admin home (ড্যাশবোর্ড) — mockup v2 chosen by the user 2026-12-30:
// green greeting card, এক নজরে 4 counts, আজকের হাজিরা bar,
// দ্রুত কাজ 9 buttons, সাম্প্রতিক আবেদন list. Real data only.
// Loaded before admin.js; render() in admin.js calls adminHomeHTML().
const HOME_IC = {
  apps: '<svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h6M9 17h6"/></svg>',
  students: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M16.5 15.2c2.4.3 4.2 1.8 4.9 4.8"/></svg>',
  fee: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 6v12M15.5 9.2c-.7-1-2-1.5-3.5-1.5-2 0-3.2 1-3.2 2.4 0 3.4 6.9 1.7 6.9 4.6 0 1.5-1.4 2.5-3.7 2.5-1.6 0-3-.6-3.8-1.7"/></svg>',
  result: '<svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 16l2 2 4-4"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
  attendance: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 16l2 2 4-4"/></svg>',
  txn: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="13" rx="2.5"/><path d="M2.5 10h19M6 15h4"/></svg>',
  accounts: '<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4.5"/><path d="M11.2 11.8 21 2M16 7l3 3M13.5 9.5l2.5 2.5"/></svg>',
  content: '<svg viewBox="0 0 24 24"><path d="M4 20h4L20 8l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>'
};
const homeBn = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);

function homeStat(icon, gold, n, label, tab) {
  return `<button class="home-stat" type="button" onclick="openTab('${tab}')">
    <span class="home-ic${gold ? ' gold' : ''}">${icon}</span>
    <span class="home-stat-tx"><b>${homeBn(n)}</b><span>${label}</span></span></button>`;
}
function homeQuick(icon, label, tab, badge) {
  return `<button class="home-q" type="button" onclick="openTab('${tab}')">
    ${badge ? `<span class="home-badge">${homeBn(badge)}</span>` : ''}
    <span class="home-q-ic">${icon}</span><span class="home-q-label">${label}</span></button>`;
}
function homeSection(title, linkLabel, tab) {
  return `<div class="home-sec"><h3>${title}</h3>${linkLabel
    ? `<button class="home-sec-link" type="button" onclick="openTab('${tab}')">${linkLabel} ›</button>` : ''}</div>`;
}
// Today's attendance counts from db.attendance (Asia/Dhaka date,
// same key attendance.js writes). Percentage excludes leave days.
function homeAttendanceToday() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  const marks = (db.attendance && db.attendance[today]) || {};
  const out = { present: 0, absent: 0, leave: 0 };
  for (const v of Object.values(marks)) if (out[v] !== undefined) out[v]++;
  const base = out.present + out.absent;
  out.pct = base ? Math.round(out.present * 100 / base) : null;
  return out;
}
function homeRecentApps() {
  if (!db.applications.length)
    return '<div class="empty">কোনো আবেদন নেই। ভর্তি ফরম থেকে আবেদন এলে এখানে দেখাবে।</div>';
  // Server prepends new applications, so the first ones are newest.
  const rows = db.applications.slice(0, 3).map(a => {
    const tag = a.status === 'নতুন আবেদন' ? 'home-tag warn'
      : a.status === 'বাতিল' ? 'home-tag off' : 'home-tag ok';
    const av = a.photo
      ? `<img class="home-av" src="${esc(a.photo)}" alt="">`
      : `<span class="home-av">${esc(String(a.name || '?').trim().charAt(0) || '?')}</span>`;
    return `<button class="home-app" type="button" onclick="openTab('apps')">${av}
      <span class="home-app-tx"><b>${esc(a.name)}</b>
      <span>${esc(a.className || '')}${a.guardian ? ' · অভিভাবক ' + esc(a.guardian) : ''}</span></span>
      <span class="${tag}">${esc(a.status)}</span></button>`;
  }).join('');
  return `<div class="home-card home-apps">${rows}</div>`;
}
function adminHomeHTML(newApps) {
  const att = homeAttendanceToday();
  const teachers = db.users.filter(u => u.role === 'teacher').length;
  const admins = db.users.filter(u => u.role === 'admin').length;
  return `
  <section class="home-hero">
    <h2>আসসালামু আলাইকুম</h2>
    <p>${newApps.length ? homeBn(newApps.length) + 'টি নতুন ভর্তি আবেদন অপেক্ষা করছে।'
      : 'নতুন কোনো ভর্তি আবেদন নেই।'}</p>
    <div class="home-hero-row">
      <button class="home-btn" type="button" onclick="openTab('apps')">ভর্তি আবেদন দেখুন</button>
      <a class="home-btn ghost" href="index.html">ওয়েবসাইট দেখুন</a>
    </div>
  </section>
  ${homeSection('এক নজরে')}
  <section class="home-stats">
    ${homeStat(HOME_IC.students, false, db.students.length, 'মোট ছাত্র', 'students')}
    ${homeStat(HOME_IC.apps, true, newApps.length, 'নতুন আবেদন', 'apps')}
    ${homeStat(HOME_IC.book, false, teachers, 'শিক্ষক অ্যাকাউন্ট', 'accounts')}
    ${homeStat(HOME_IC.shield, true, admins, 'এডমিন অ্যাকাউন্ট', 'accounts')}
  </section>
  ${homeSection('আজকের হাজিরা', 'হাজিরা দেখুন', 'attendance')}
  <section class="home-card">
    <div class="home-att-top"><b>${att.pct === null ? '—' : homeBn(att.pct)}%</b><span>উপস্থিতির হার</span></div>
    <div class="home-bar"><i style="width:${att.pct || 0}%"></i></div>
    ${att.pct === null && !att.leave
      ? '<p class="home-att-none">আজকের হাজিরা এখনো দেওয়া হয়নি।</p>' : ''}
    <div class="home-att-nums">
      <div><b>${homeBn(att.present)}</b><span><i class="home-dot"></i>উপস্থিত</span></div>
      <div><b>${homeBn(att.absent)}</b><span><i class="home-dot red"></i>অনুপস্থিত</span></div>
      <div><b>${homeBn(att.leave)}</b><span><i class="home-dot gold"></i>ছুটি</span></div>
    </div>
  </section>
  ${homeSection('দ্রুত কাজ')}
  <section class="home-quick">
    ${homeQuick(HOME_IC.apps, 'ভর্তি আবেদন', 'apps', newApps.length)}
    ${homeQuick(HOME_IC.students, 'ছাত্র', 'students')}
    ${homeQuick(HOME_IC.fee, 'বেতন', 'fee')}
    ${homeQuick(HOME_IC.result, 'ফলাফল', 'result')}
    ${homeQuick(HOME_IC.book, 'সিলেবাস', 'syllabus')}
    ${homeQuick(HOME_IC.attendance, 'হাজিরা', 'attendance')}
    ${homeQuick(HOME_IC.txn, 'লেনদেন', 'txn')}
    ${homeQuick(HOME_IC.accounts, 'অ্যাকাউন্ট', 'accounts')}
    ${homeQuick(HOME_IC.content, 'ওয়েবসাইট তথ্য', 'content')}
  </section>
  ${homeSection('সাম্প্রতিক আবেদন', 'সব দেখুন', 'apps')}
  ${homeRecentApps()}`;
}
