// Shared guardian-panel code: session data, header, menu, notifications.
// Each menu option is its own HTML page; this file is loaded by all of them.
let db = loadDB();
const me = session();
if (db.settings?.name) document.getElementById('gMadrasaName').textContent = db.settings.name;
if (db.settings?.address) document.getElementById('gMadrasaAddr').textContent = db.settings.address;
function myUser() { return db.users.find(u => u.id === me.userId); }
function row(label, value) {
  return value ? `<dt>${label}</dt><dd>${esc(value)}</dd>` : '';
}
function myStudents() {
  const u = myUser();
  const ids = (u && Array.isArray(u.studentIds)) ? u.studentIds : [];
  return db.students.filter(st => ids.includes(st.id));
}
function noticeKey(n) { return String(n.id || ((n.title || '') + '|' + (n.body || ''))); }
function seenNoticeKeys() {
  try {
    const raw = localStorage.getItem('jamiyaGuardianSeenNotices:' + (me?.userId || 'guardian'));
    const keys = raw ? JSON.parse(raw) : [];
    return Array.isArray(keys) ? keys.map(String) : [];
  } catch (err) { console.warn('seen notices load failed', err); return []; }
}
// Absent alerts: own students marked absent in the last 7 days.
function absentAlerts() {
  const out = [];
  const cutoff = new Date(Date.now() - 7 * 864e5)
    .toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  const att = (db.attendance && typeof db.attendance === 'object') ? db.attendance : {};
  for (const st of myStudents())
    for (const [date, marks] of Object.entries(att))
      if (date >= cutoff && marks && marks[st.id] === 'absent')
        out.push({ key: 'att:' + st.id + ':' + date, name: st.name, date });
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
function renderNotifications() {
  const notices = Array.isArray(db.notices) ? db.notices : [];
  const seen = new Set(seenNoticeKeys());
  const alerts = absentAlerts();
  const unreadAlerts = alerts.filter(a => !seen.has(a.key));
  const unread = notices.filter(n => !seen.has(noticeKey(n)));
  const unreadTotal = unread.length + unreadAlerts.length;
  const badge = document.getElementById('gNotifyBadge');
  badge.textContent = unreadTotal > 9 ? '৯+' : String(unreadTotal).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
  badge.classList.toggle('hidden', !unreadTotal);
  document.getElementById('gNotifyBtn').setAttribute('aria-label',
    unreadTotal ? `নোটিফিকেশন, ${unreadTotal}টি নতুন` : 'নোটিফিকেশন');
  document.getElementById('gNotifyCount').textContent = notices.length
    ? `${String(notices.length).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d])}টি নোটিশ` : '';
  const alertHTML = alerts.slice(0, 4).map(a =>
    `<a class="g-notify-item" href="guardian-attendance.html">
        <span><b>${esc(a.name)} অনুপস্থিত</b>${seen.has(a.key) ? '' : '<em>নতুন</em>'}</span>
        <small>${esc(a.date)} তারিখে অনুপস্থিত ছিল</small></a>`).join('');
  document.getElementById('gNotifyList').innerHTML = (alerts.length || notices.length)
    ? alertHTML + notices.slice(0, 8).map(n => `<a class="g-notify-item" href="guardian-notice.html">
        <span><b>${esc(n.title || 'নোটিশ')}</b>${seen.has(noticeKey(n)) ? '' : '<em>নতুন</em>'}</span>
        <small>${esc(n.body || '')}</small></a>`).join('')
    : '<p class="g-notify-empty">নতুন নোটিফিকেশন নেই।</p>';
}
function markNoticesSeen() {
  try {
    localStorage.setItem('jamiyaGuardianSeenNotices:' + (me?.userId || 'guardian'),
      JSON.stringify([...(db.notices || []).map(noticeKey), ...absentAlerts().map(a => a.key)]));
  } catch (err) { console.warn('seen notices save failed', err); }
  document.getElementById('gNotifyBadge').classList.add('hidden');
  document.getElementById('gNotifyBtn').setAttribute('aria-label', 'নোটিফিকেশন');
}
const gMenuBtn = document.getElementById('gMenuBtn');
const gMenu = document.getElementById('gMenu');
const gNotifyBtn = document.getElementById('gNotifyBtn');
const gNotify = document.getElementById('gNotify');
function closeGMenu() { gMenu.classList.add('hidden'); gMenuBtn.setAttribute('aria-expanded', 'false'); }
function closeGNotify() { gNotify.classList.add('hidden'); gNotifyBtn.setAttribute('aria-expanded', 'false'); }
gNotifyBtn.addEventListener('click', e => {
  e.stopPropagation();
  const open = gNotify.classList.toggle('hidden') === false;
  gNotifyBtn.setAttribute('aria-expanded', String(open));
  if (open) { closeGMenu(); markNoticesSeen(); }
});
gNotify.addEventListener('click', e => { if (e.target.closest('a')) closeGNotify(); });
gMenuBtn.addEventListener('click', e => {
  e.stopPropagation();
  const open = gMenu.classList.toggle('hidden') === false;
  gMenuBtn.setAttribute('aria-expanded', String(open));
  if (open) closeGNotify();
});
gMenu.addEventListener('click', e => { if (e.target.closest('a,button')) closeGMenu(); });
document.addEventListener('click', e => {
  if (!e.target.closest('.g-head')) { closeGMenu(); closeGNotify(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeGMenu(); closeGNotify(); }
});
// Fee, result, notices and password live only behind their menu buttons:
renderNotifications();
