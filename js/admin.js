let db = loadDB();
const me = session();
// Students saved before দাখেলা existed were auto-assigned their
// four-digit unique ID on load; save once so it is stored on the server.
if (me && me.role === 'admin'
    && localStorage.getItem(DAKHILA_PENDING_KEY)) {
  const r = saveDB(db);
  if (r) r.then(() => localStorage.removeItem(DAKHILA_PENDING_KEY))
    .catch(e => console.warn('dakhila save failed', e));
  else localStorage.removeItem(DAKHILA_PENDING_KEY);
}
document.getElementById('who').textContent = me ? me.name : '';

const tabs = document.getElementById('tabs');
function openTab(name) {
  if (name !== 'result' && typeof rmDirty !== 'undefined' && rmDirty
      && !confirm('রেজাল্টে অসেভ করা পরিবর্তন আছে। অন্য পেজে গেলে খসড়া এই ট্যাবে থাকবে, কিন্তু সার্ভারে যাবে না। যাবেন?'))
    return;
  tabs.querySelectorAll('button[data-tab]').forEach(x => x.classList.toggle('on', x.dataset.tab === name));
  for (const t of ['dash', 'apps', 'students', 'fee', 'result', 'syllabus', 'attendance', 'txn', 'accounts', 'content'])
    document.getElementById('tab-' + t).classList.toggle('hidden', t !== name);
  if (name === 'txn' && txnRows === null && !txnLoading) loadTransactions();
  if (name === 'fee' && typeof loadAdminFees === 'function'
      && feeRows === null && !feeLoading) loadAdminFees();
  if (name === 'result' && typeof drawAdminResult === 'function') drawAdminResult();
  if (name === 'syllabus' && typeof drawAdminSyllabus === 'function') drawAdminSyllabus();
  if (name === 'attendance' && typeof drawAdminAttendance === 'function') drawAdminAttendance();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
const menuBtn = document.getElementById('menuBtn');
function setMenu(open) {
  tabs.classList.toggle('hidden', !open);
  menuBtn.setAttribute('aria-expanded', String(open));
}
menuBtn.addEventListener('click', e => {
  e.stopPropagation();
  setMenu(tabs.classList.contains('hidden'));
});
tabs.addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]');
  if (b) openTab(b.dataset.tab);
  setMenu(false);
});
document.addEventListener('click', e => {
  if (!tabs.contains(e.target)) setMenu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') setMenu(false);
});
const bn = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const IC = {
  apps: '<svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h6M9 17h6"/></svg>',
  students: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M16.5 15.2c2.4.3 4.2 1.8 4.9 4.8"/></svg>',
  teacher: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg>',
  admin: '<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4.5"/><path d="M11.2 11.8 21 2M16 7l3 3M13.5 9.5l2.5 2.5"/></svg>'
};
const stat = (icon, n, label, tab) =>
  `<button class="stat" onclick="openTab('${tab}')"><span class="ic">${icon}</span><b>${bn(n)}</b><span>${label}</span></button>`;
const taka = n => { const v = Number(n); return Number.isFinite(v) && v > 0 ? '৳' + v.toLocaleString('bn-BD', { maximumFractionDigits: 2 }) : ''; };
const tagClass = st => st === 'নতুন আবেদন' ? 'tag warn' : st === 'বাতিল' ? 'tag off' : 'tag';

function save() { const r = saveDB(db); if (r) r.catch(e => console.warn('admin save failed', e)); db = loadDB(); render(); }
// Gallery photos: tap the photo box to add, tap a photo to change it.
// Every photo is auto-shrunk under 0.5 MB; "রিসাইজ করুন" opens the
// zoom/drag editor. Replacing or deleting a photo also deletes the old
// file from the server bucket.
let stagedPhotos = []; // { id, dataUrl, file, state } not yet saved
let stagedCaption = '';
let galleryTarget = null; // { type: 'staged' | 'existing', id }
function editPhotoCap(id) {
  const p = (db.photos || []).find(x => x.id === id); if (!p) return;
  const cap = prompt('ছবির নিচের লেখা', p.caption || ''); if (cap === null) return;
  p.caption = cap.trim(); save(); toast('সেভ হয়েছে ✔');
}
async function deleteOldGalleryPhoto(oldSrc) {
  if (!oldSrc) return;
  const stillUsed = (db.photos || []).some(x => x.src === oldSrc)
    || [...db.students, ...db.applications].some(x => x.photo === oldSrc);
  if (!stillUsed) await deletePhotoFromServer(oldSrc);
}
async function delPhoto(id) {
  const p = (db.photos || []).find(x => x.id === id); if (!p) return;
  if (!confirm('ছবিটি মুছে ফেলবেন? সার্ভার থেকেও ডিলিট হবে।')) return;
  const oldSrc = p.src;
  db.photos = (db.photos || []).filter(x => x.id !== id);
  await saveDB(db); db = loadDB(); render();
  await deleteOldGalleryPhoto(oldSrc);
  toast('ছবি মুছে গেছে ✔');
}
function pickGalleryOne(type, id) {
  galleryTarget = { type, id };
  const input = document.getElementById('galleryOneInput');
  if (input) input.click();
}
function removeStaged(id) {
  stagedPhotos = stagedPhotos.filter(x => x.id !== id);
  render();
}
async function resizeStaged(id) {
  const item = stagedPhotos.find(x => x.id === id); if (!item) return;
  try {
    const out = await openPhotoEditor(item.file || item.dataUrl,
      { passport: false, state: item.state });
    if (!out) return;
    item.dataUrl = out.dataUrl; item.state = out.state; render();
    toast('রিসাইজ হয়েছে ✔ ' + photoSizeText(item.dataUrl) + ' (০.৫ MB-র ছোট)');
  } catch (err) {
    console.warn('gallery resize failed', err);
    toast('এই ছবি রিসাইজ করা যায়নি');
  }
}
async function replaceGalleryPhoto(id, dataUrl) {
  const p = (db.photos || []).find(x => x.id === id); if (!p) return;
  const oldSrc = p.src;
  p.src = await uploadPhoto(dataUrl, 'gallery');
  await saveDB(db); db = loadDB(); render();
  if (p.src !== oldSrc) await deleteOldGalleryPhoto(oldSrc);
  toast('ছবি বদলে গেছে ✔ পুরনো ছবি সার্ভার থেকে ডিলিট হয়েছে');
}
async function resizeGalleryPhoto(id) {
  const p = (db.photos || []).find(x => x.id === id); if (!p) return;
  try {
    const out = await openPhotoEditor(p.src, { passport: false });
    if (!out) return;
    await replaceGalleryPhoto(id, out.dataUrl);
  } catch (err) {
    console.warn('gallery resize failed', err);
    toast('এই ছবি রিসাইজ করা যায়নি');
  }
}

// ---- Transaction list (SMS-recorded payments, from the server) ----
let txnRows = null;      // null = not loaded yet
let txnLoading = false;
const providerName = p => ({ bkash: 'বিকাশ', nagad: 'নগদ', rocket: 'রকেট', upay: 'উপায়', bank: 'ব্যাংক' }[String(p || '').toLowerCase()] || p || '—');
const txnDate = v => {
  if (!v) return '';
  const d = new Date(v);
  return isNaN(d) ? '' : d.toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' });
};
async function loadTransactions(manual) {
  if (txnLoading) return;
  txnLoading = true;
  const body = document.getElementById('txnBody');
  if (txnRows === null) body.innerHTML = '<div class="empty">লেনদেন আনা হচ্ছে…</div>';
  try {
    const rows = await adminTransactions();
    if (rows === null) throw new Error('not admin');
    txnRows = rows;
    const unused = rows.filter(r => r.status !== 'used').length;
    const badge = document.getElementById('txnCount');
    badge.textContent = bn(unused);
    badge.classList.toggle('hidden', !unused);
    drawTransactions();
    if (manual) toast('লেনদেন হালনাগাদ হয়েছে ✔');
  } catch (e) {
    console.warn('transactions load failed', e);
    body.innerHTML = '<div class="empty">লেনদেন আনা যায়নি। ইন্টারনেট দেখে “আবার আনুন” চাপুন।'
      + ' সার্ভারে লেনদেনের সেটআপ (supabase-transactions-list.sql) চালানো না থাকলেও এমন হবে।</div>';
  } finally { txnLoading = false; }
}
function drawTransactions() {
  const body = document.getElementById('txnBody');
  if (!body || txnRows === null) return;
  const q = (document.getElementById('txnSearch').value || '').trim().toLowerCase();
  const rows = q ? txnRows.filter(r => [r.trx_id, r.sender, r.student_name,
    r.guardian_name, r.receipt_no, providerName(r.provider)]
    .some(v => String(v || '').toLowerCase().includes(q))) : txnRows;
  const sum = list => list.reduce((a, r) => a + (Number(r.amount) || 0), 0);
  const unused = txnRows.filter(r => r.status !== 'used');
  const used = txnRows.filter(r => r.status === 'used');
  const summary = `<div class="stats txn-stats">
      <div class="stat"><b>${bn(txnRows.length)}</b><span>মোট লেনদেন</span></div>
      <div class="stat"><b>${bn(unused.length)}</b><span>যাচাই বাকি</span></div>
      <div class="stat"><b>${bn(used.length)}</b><span>বেতনে যাচাই হয়েছে</span></div>
      <div class="stat"><b>${taka(sum(txnRows)) || '৳০'}</b><span>মোট টাকা এসেছে</span></div>
    </div>`;
  body.innerHTML = summary + (rows.length ? rows.map(r => `<div class="card">
      <div class="fee-line"><b>${esc(providerName(r.provider))} · ${taka(r.amount) || 'টাকা —'}</b>
      <span class="${r.status === 'used' ? 'tag' : 'tag warn'}">${r.status === 'used' ? 'বেতনে যাচাই হয়েছে' : 'যাচাই বাকি'}</span></div>
      <p class="meta">TrxID: <b>${esc(r.trx_id)}</b>${r.sender ? ' · পাঠিয়েছেন: ' + esc(r.sender) : ''}</p>
      ${txnDate(r.received_at || r.created_at) ? `<p class="meta">সময়: ${esc(txnDate(r.received_at || r.created_at))}</p>` : ''}
      ${r.receipt_no ? `<p class="meta">রশিদ: ${esc(r.receipt_no)} · ছাত্র: ${esc(r.student_name || '')}${r.class_name ? ' (' + esc(r.class_name) + ')' : ''}${r.month ? ' · মাস: ' + esc(r.month) : ''}${r.guardian_name ? ' · অভিভাবক: ' + esc(r.guardian_name) : ''}</p>` : ''}
    </div>`).join('')
    : `<div class="empty">${q ? 'খোঁজা লেখার সাথে মিলে এমন লেনদেন নেই।' : 'এখনো কোনো লেনদেন আসেনি। বিকাশ/নগদে টাকা এলে SMS Forwarder থেকে এখানে দেখাবে।'}</div>`);
}

function render() {
  const newApps = db.applications.filter(a => a.status === 'নতুন আবেদন');
  const badge = document.getElementById('appsCount');
  badge.textContent = bn(newApps.length);
  badge.classList.toggle('hidden', !newApps.length);
  document.getElementById('tab-dash').innerHTML = `
    <div class="dash-hero">
      <h2>আসসালামু আলাইকুম, ${esc(me ? me.name : '')}</h2>
      <p>${newApps.length ? bn(newApps.length) + 'টি নতুন ভর্তি আবেদন অপেক্ষা করছে।' : 'নতুন কোনো ভর্তি আবেদন নেই।'}</p>
      <div class="row">
        <button class="btn small" onclick="openTab('apps')">ভর্তি আবেদন দেখুন</button>
        <button class="btn small ghost" onclick="openTab('content')">ওয়েবসাইট তথ্য বদলান</button>
      </div>
    </div>
    <div class="stats">
      ${stat(IC.apps, newApps.length, 'নতুন আবেদন', 'apps')}
      ${stat(IC.students, db.students.length, 'ছাত্র', 'students')}
      ${stat(IC.teacher, db.users.filter(u => u.role === 'teacher').length, 'শিক্ষক অ্যাকাউন্ট', 'accounts')}
      ${stat(IC.admin, db.users.filter(u => u.role === 'admin').length, 'এডমিন অ্যাকাউন্ট', 'accounts')}
    </div>
    <h3>সাম্প্রতিক আবেদন</h3>` + (db.applications.length
      ? db.applications.slice(0, 5).map(a => `<div class="card"><b>${esc(a.name)}</b>
          <span class="${tagClass(a.status)}">${esc(a.status)}</span>
          <p class="meta">${esc(a.className)} · অভিভাবক: ${esc(a.guardian)} · ${esc(a.phone)}</p></div>`).join('')
      : '<div class="empty">কোনো আবেদন নেই। ভর্তি ফরম থেকে আবেদন এলে এখানে দেখাবে।</div>');

  document.getElementById('tab-apps').innerHTML = '<h3>ভর্তি আবেদন</h3>'
    + admissionToggleHTML() + (db.applications.length
    ? db.applications.map(a => `<div class="card">${a.photo ? `<img class="app-photo" src="${esc(a.photo)}" alt="ছাত্রের ছবি">` : ''}<b>${esc(a.name)}</b>
        <span class="${tagClass(a.status)}">${esc(a.status)}</span>
        <p class="meta">${esc(a.className)} · অভিভাবক: ${esc(a.guardian)} · ${esc(a.phone)}</p>
        ${a.email ? `<p class="meta">ইমেইল: ${esc(a.email)}</p>` : ''}
        ${a.nameEn ? `<p class="meta">ইংরেজি নাম: ${esc(a.nameEn)}</p>` : ''}
        ${a.father || a.mother ? `<p class="meta">বাবা: ${esc(a.father || '')}${a.fatherPhone ? ' (' + esc(a.fatherPhone) + ')' : ''} · মা: ${esc(a.mother || '')}${a.motherPhone ? ' (' + esc(a.motherPhone) + ')' : ''}</p>` : ''}
        ${a.relation ? `<p class="meta">অভিভাবকের সম্পর্ক: ${esc(a.relation)}</p>` : ''}
        ${a.dob || a.birthReg ? `<p class="meta">জন্মতারিখ: ${esc(a.dob || '')}${a.birthReg ? ' · জন্ম নিবন্ধন: ' + esc(a.birthReg) : ''}${a.blood ? ' · রক্তের গ্রুপ: ' + esc(a.blood) : ''}</p>` : ''}
        ${a.presentAddress || a.address ? `<p class="meta">বর্তমান ঠিকানা: ${esc(a.presentAddress || a.address)}</p>` : ''}
        ${a.permanentAddress ? `<p class="meta">স্থায়ী ঠিকানা: ${esc(a.permanentAddress)}</p>` : ''}
        ${a.prev || a.prevClass ? `<p class="meta">আগে: ${esc(a.prev || '')}${a.prevClass ? ' · ' + esc(a.prevClass) : ''}</p>` : ''}
        ${a.jamat || a.monthlyFee ? `<p class="meta">জামাত: ${esc(a.jamat || '')}${a.monthlyFee ? ' · ধার্য বেতন: ' + taka(a.monthlyFee) + ' / মাস' : ''}</p>` : ''}
        <div class="row"><button class="btn small ghost" onclick="printApplication('${idArg(a.id)}')">আবেদন প্রিন্ট করুন</button>
        <button class="btn small ghost" onclick="startEditRecord('application','${idArg(a.id)}')">সব তথ্য এডিট</button>
        ${sendSignupLinkButtons(a)}
        <button class="btn small ghost" onclick="reissueToken('${idArg(a.id)}')">নতুন টোকেন দিন</button></div>
        ${isEditing('application', a.id) ? editRecordForm('application', a) : ''}
        ${a.status === 'নতুন আবেদন' ? `<div class="form-grid">
          <div><label>জামাতের নাম</label><input id="jamat-${idArg(a.id)}" value="${esc(a.jamat || '')}" placeholder="জামাতের নাম লিখুন"></div>
          <div><label>ধার্য বেতন (টাকা / মাস)</label><input id="fee-${idArg(a.id)}" type="number" inputmode="decimal" min="1" step="0.01" value="${esc(a.monthlyFee || '')}" placeholder="যেমন: 1500"></div>
          </div>
          <div class="row">
          <button class="btn small" onclick="approve('${idArg(a.id)}')">ভর্তি নিশ্চিত করুন</button>
          <button class="btn small danger" onclick="rejectApp('${idArg(a.id)}')">বাতিল</button></div>` : ''}
      </div>`).join('')
    : '<div class="empty">কোনো আবেদন নেই। ভর্তি ফরম থেকে আবেদন এলে এখানে দেখাবে।</div>');

  document.getElementById('tab-students').innerHTML = '<h3>ছাত্র তালিকা</h3>' + (db.students.length
    ? studentTableHTML(true)
      + (editingRecord && editingRecord.kind === 'student'
          && db.students.some(x => x.id === editingRecord.id)
          ? `<div class="card" style="margin-top:14px">${editRecordForm('student',
              db.students.find(x => x.id === editingRecord.id))}</div>` : '')
    : '<div class="empty">ছাত্র নেই।</div>');
  drawStudentRows();

  document.getElementById('tab-accounts').innerHTML = `
    <h3>নতুন অ্যাকাউন্ট খুলুন</h3>
    <form id="accForm" class="form-card"><div class="form-grid">
      <div><label>নাম</label><input name="name" required></div>
      <div><label>ইউজার আইডি</label><input name="username" required></div>
      <div><label>পাসওয়ার্ড (১০+ অক্ষর, অক্ষর ও সংখ্যা)</label><input name="password" type="password" required minlength="10" autocomplete="new-password"></div>
      <div><label>ধরন</label><select name="role">
        <option value="teacher">শিক্ষক</option><option value="admin">এডমিন</option></select></div>
      </div>
      <p class="meta">অভিভাবকের অ্যাকাউন্ট এখান থেকে বা অভিভাবক প্যানেল থেকে খোলা যাবে না — আবেদন অনুমোদনের পর অভিভাবক নিজে নম্বর, পাসওয়ার্ড ও ৮ সংখ্যার টোকেন দিয়ে খুলবেন।</p>
      <p class="row"><button class="btn small">অ্যাকাউন্ট খুলুন</button></p>
    </form>
    <h3>সব অ্যাকাউন্ট</h3>` + db.users.map(u => `<div class="card">
      <b>${esc(u.name)}</b> <span class="tag">${{admin:'এডমিন',teacher:'শিক্ষক',guardian:'অভিভাবক'}[u.role] || esc(u.role)}</span>
      <p class="meta">ইউজার আইডি: ${esc(u.username)}${u.phone ? ' · ' + esc(u.phone) : ''}</p>
      ${u.role === 'guardian' ? `<p class="meta">যুক্ত ছাত্র: ${esc(db.students.filter(s => (u.studentIds || []).includes(s.id)).map(s => s.name).join(', ') || 'নেই')}</p>` : ''}
      <div class="row"><button class="btn small ghost" onclick="resetPass('${idArg(u.id)}')">পাসওয়ার্ড বদলান</button>
      ${u.id !== me.userId ? `<button class="btn small danger" onclick="delUser('${idArg(u.id)}')">মুছুন</button>` : ''}</div></div>`).join('') + `
    <h3>SMS secret (ভুয়া পেমেন্ট বন্ধ)</h3>
    <div class="form-card">
      <p class="meta" id="smsSecretState">অবস্থা দেখা হচ্ছে…</p>
      <p class="meta">এখানে secret বসিয়ে একই secret SMS Forwarder অ্যাপে (v1.2.0+) বসান। secret ছাড়া কেউ ভুয়া TrxID ঢোকাতে পারবে না। secret কারো সাথে শেয়ার করবেন না।</p>
      <div class="form-grid">
        <div><label>নতুন secret (কমপক্ষে ১৬ অক্ষর)</label>
          <input id="smsSecretInput" type="text" autocomplete="off" placeholder="নিচের বাটনে নিজে থেকে বানানো যাবে"></div>
      </div>
      <p class="row">
        <button class="btn small ghost" type="button" onclick="genSmsSecret()">secret বানান</button>
        <button class="btn small" type="button" onclick="saveSmsSecret()">secret সেভ করুন</button>
      </p>
      <p class="meta" id="smsSecretMsg"></p>
    </div>`;
  refreshSmsSecretState();
  document.getElementById('accForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const username = String(f.get('username')).trim();
    if (db.users.some(u => u.username === username)) { toast('এই ইউজার আইডি আগেই আছে'); return; }
    const weak = strongPasswordError(String(f.get('password')), username);
    if (weak) { toast(weak); return; }
    db.users.push({ id: uid('u'), username, password: String(f.get('password')),
      role: String(f.get('role')), name: String(f.get('name')).trim(), phone: '', studentIds: [] });
    save(); toast('অ্যাকাউন্ট খোলা হয়েছে ✔');
  });

  const s = db.settings;
  document.getElementById('tab-content').innerHTML = `
    <h3>ছবি যোগ করুন</h3>
    <form id="photoForm" class="form-card">
      <input id="galleryInput" type="file" accept="image/*" multiple hidden>
      <input id="galleryOneInput" type="file" accept="image/*" hidden>
      <div id="galleryTap" class="photo-tap wide" role="button" tabindex="0"
        aria-label="ছবিতে ট্যাপ করে ছবি যোগ করুন">
        <span class="photo-plus">+</span>
        <span class="photo-tap-text">ছবিতে ট্যাপ করে ছবি যোগ করুন (একসাথে অনেকগুলোও হবে)</span>
      </div>
      ${stagedPhotos.length ? `<div class="photo-admin-grid" style="margin-top:12px">${stagedPhotos.map(x => `
        <figure class="photo-admin">
          <img src="${x.dataUrl}" alt="নতুন ছবি" title="ট্যাপ করে ছবি পরিবর্তন করুন"
            onclick="pickGalleryOne('staged','${idArg(x.id)}')" style="cursor:pointer">
          <figcaption>${photoSizeText(x.dataUrl)} · ০.৫ MB-র ছোট ✔</figcaption>
          <div class="row">
            <button class="btn small ghost" type="button" onclick="resizeStaged('${idArg(x.id)}')">রিসাইজ করুন</button>
            <button class="btn small danger" type="button" onclick="removeStaged('${idArg(x.id)}')">বাদ দিন</button>
          </div></figure>`).join('')}</div>` : ''}
      <label>ছবির নিচের লেখা (ইচ্ছা হলে)</label>
      <input name="caption" id="galleryCaption" value="${esc(stagedCaption)}" placeholder="যেমন: মাদ্রাসা প্রাঙ্গণ">
      <p class="row"><button class="btn small">ছবি যোগ করুন</button></p>
      <p class="meta">ছবিতে ট্যাপ করলেই যোগ/পরিবর্তন হবে। প্রতিটি ছবি নিজে থেকে ০.৫ MB-র ছোট হয়ে Supabase Storage বাকেটে (jamiya-photos) সেভ হয়, হোম পেজে “মাদ্রাসার ছবি” অংশে দেখাবে। ছবি বদলালে পুরনো ছবি সার্ভার থেকে অটো ডিলিট হবে।</p>
    </form>
    <form id="photoUrlForm" class="form-card">
      <label>অথবা ছবির লিংক (URL)</label>
      <input name="url" type="url" placeholder="https://…" required>
      <label>ছবির নিচের লেখা (ইচ্ছা হলে)</label>
      <input name="caption">
      <p class="row"><button class="btn small">লিংক থেকে ছবি যোগ</button></p>
    </form>
    ${db.photos && db.photos.length ? `<div class="photo-admin-grid">${db.photos.map(p => `
      <figure class="photo-admin">
        <img src="${esc(p.src)}" alt="${esc(p.caption || '')}" title="ট্যাপ করে ছবি পরিবর্তন করুন"
          onclick="pickGalleryOne('existing','${idArg(p.id)}')" style="cursor:pointer">
        <figcaption>${esc(p.caption || '')}</figcaption>
        <div class="row">
          <button class="btn small ghost" onclick="resizeGalleryPhoto('${idArg(p.id)}')">রিসাইজ করুন</button>
          <button class="btn small ghost" onclick="editPhotoCap('${idArg(p.id)}')">লেখা বদলান</button>
          <button class="btn small danger" onclick="delPhoto('${idArg(p.id)}')">মুছুন</button>
        </div></figure>`).join('')}</div>`
      : '<div class="empty">এখনো কোনো ছবি যোগ করা হয়নি।</div>'}
    <h3>মাদ্রাসার তথ্য</h3>
    <form id="setForm" class="form-card">
      <label>নাম</label><input name="name" value="${esc(s.name)}">
      <label>ঠিকানা</label><input name="address" value="${esc(s.address)}">
      <label>ফোন</label><input name="phone" value="${esc(s.phone)}">
      <label>ব্যাজ লেখা</label><input name="badge" value="${esc(s.badge)}">
      <label>ভর্তি নোটিশ</label><textarea name="notice">${esc(s.notice)}</textarea>
      <p class="row"><button class="btn small">সেভ করুন</button></p>
    </form>
    <h3>হোম পেজের লেখা (উদাহরণ সাজ)</h3>
    <form id="contentForm" class="form-card">
      <label>স্বাগতম লেখা</label><input name="welcome" value="${esc(db.content.welcome)}">
      <label>ইন্ট্রো লেখা</label><textarea name="intro">${esc(db.content.intro || '')}</textarea>
      <label>ভর্তি কার্ড — ছোট লেখা</label><input name="admKicker" value="${esc(db.content.admKicker)}">
      <label>ভর্তি কার্ড — শিরোনাম</label><input name="admTitle" value="${esc(db.content.admTitle)}">
      <label>ভর্তি কার্ড — বিবরণ</label><input name="admText" value="${esc(db.content.admText)}">
      <label>জামিয়া পরিচিতি — বিবরণ</label>
      <textarea name="profileIntro">${esc(db.content.profileIntro || '')}</textarea>
      <label>জামিয়া পরিচিতি — পয়েন্ট (প্রতি লাইনে একটি)</label>
      <textarea name="profilePoints">${esc((db.content.profilePoints || []).join('\n'))}</textarea>
      <label>বিরতি সংক্রান্ত</label><textarea name="breakText">${esc(db.content.breakText)}</textarea>
      <label>সাক্ষাতের সময়</label><input name="meet" value="${esc(db.content.meet)}">
      <label>যোগাযোগের নোট</label><textarea name="meetNote">${esc(db.content.meetNote)}</textarea>
      <label>দস্তরখান ও পোশাক</label><textarea name="food">${esc(db.content.food)}</textarea>
      <label>আর্থিক মুয়ামালা</label><textarea name="finance">${esc(db.content.finance)}</textarea>
      <label>গুরুতর শৃঙ্খলা লঙ্ঘন (প্রতি লাইনে একটি)</label>
      <textarea name="discipline">${esc(db.content.discipline.join('\n'))}</textarea>
      <label>শৃঙ্খলার নোট</label><input name="disciplineNote" value="${esc(db.content.disciplineNote)}">
      <label>বিগত বছরের সফলতা — শিরোনাম</label><input name="successTitle" value="${esc(db.content.successTitle || '')}">
      <label>বিগত বছরের সফলতা — ছোট লেখা</label><textarea name="successText">${esc(db.content.successText || '')}</textarea>
      <label>সফলতার তালিকা (প্রতি লাইনে একটি, যেমন: বছর — সফলতা)</label>
      <textarea name="success">${esc((db.content.success || []).join('\n'))}</textarea>
      <p class="row"><button class="btn small">হোম পেজ সেভ করুন</button></p>
    </form>
    <h3>বিভাগসমূহ</h3>
    ${db.sections.map(x => `<div class="card"><b>${esc(x.name)}</b>
      <p>${x.points.map(esc).join(' · ')}</p>
      <div class="row"><button class="btn small ghost" onclick="editSection('${idArg(x.id)}')">এডিট</button>
      <button class="btn small danger" onclick="delSection('${idArg(x.id)}')">মুছুন</button></div></div>`).join('')}
    <div class="row"><button class="btn small" onclick="addSection()">নতুন বিভাগ যোগ</button></div>
    <h3>ভর্তির ব্যয়</h3>
    ${db.fees.map(f => `<div class="card"><div class="fee-line"><b>${esc(f.label)}</b><span class="amt">${esc(f.amount)}</span></div>
      <div class="row"><button class="btn small ghost" onclick="editFee('${idArg(f.id)}')">এডিট</button>
      <button class="btn small danger" onclick="delFee('${idArg(f.id)}')">মুছুন</button></div></div>`).join('')}
    <div class="row"><button class="btn small" onclick="addFee()">নতুন ব্যয় যোগ</button></div>
    <h3>নোটিশ</h3>
    ${db.notices.map(n => `<div class="card"><b>${esc(n.title)}</b><p>${esc(n.body)}</p>
      <div class="row"><button class="btn small danger" onclick="delNotice('${idArg(n.id)}')">মুছুন</button></div></div>`).join('')}
    <form id="noticeForm" class="form-card"><label>নোটিশের শিরোনাম</label><input name="title" required>
      <label>বিবরণ</label><textarea name="body" required></textarea>
      <p class="row"><button class="btn small">নোটিশ যোগ</button></p></form>`;
  const galleryTap = document.getElementById('galleryTap');
  const galleryInput = document.getElementById('galleryInput');
  const galleryOneInput = document.getElementById('galleryOneInput');
  galleryTap.addEventListener('click', () => galleryInput.click());
  galleryTap.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); galleryInput.click(); }
  });
  document.getElementById('galleryCaption').addEventListener('input', e => {
    stagedCaption = e.target.value;
  });
  galleryInput.addEventListener('change', async () => {
    const files = [...galleryInput.files].filter(x => x.type.startsWith('image/'));
    galleryInput.value = '';
    if (!files.length) return;
    try {
      for (const file of files)
        stagedPhotos.push({ id: uid('st'), dataUrl: await processPhotoFile(file, false),
          file, state: null });
      render();
      toast(bn(files.length) + 'টি ছবি তৈরি ✔ প্রতিটি ০.৫ MB-র ছোট। “ছবি যোগ করুন” চাপুন।');
    } catch (err) {
      console.warn('gallery photo process failed', err);
      toast('ছবিটা পড়া যায়নি, অন্য ছবি দিন');
    }
  });
  galleryOneInput.addEventListener('change', async () => {
    const file = galleryOneInput.files && galleryOneInput.files[0];
    galleryOneInput.value = '';
    if (!file || !galleryTarget) return;
    if (!file.type.startsWith('image/')) { toast('শুধু ছবি দেওয়া যাবে'); return; }
    const target = galleryTarget; galleryTarget = null;
    try {
      const dataUrl = await processPhotoFile(file, false);
      if (target.type === 'staged') {
        const item = stagedPhotos.find(x => x.id === target.id);
        if (item) { item.dataUrl = dataUrl; item.file = file; item.state = null; }
        render();
        toast('ছবি বদলে গেছে ✔ ' + photoSizeText(dataUrl) + ' (০.৫ MB-র ছোট)');
      } else {
        await replaceGalleryPhoto(target.id, dataUrl);
      }
    } catch (err) {
      console.warn('gallery photo change failed', err);
      toast('ছবিটা পড়া যায়নি, অন্য ছবি দিন');
    }
  });
  document.getElementById('photoForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (!stagedPhotos.length) { toast('আগে ছবিতে ট্যাপ করে ছবি যোগ করুন'); return; }
    const caption = stagedCaption.trim();
    const btn = e.target.querySelector('button');
    if (btn.disabled) return;
    btn.disabled = true; btn.textContent = 'যোগ হচ্ছে…';
    try {
      const have = new Set((db.photos || []).map(p => p.src));
      const added = [];
      for (const item of stagedPhotos) {
        if (have.has(item.dataUrl)) continue;
        const src = await uploadPhoto(item.dataUrl, 'gallery');
        have.add(item.dataUrl); have.add(src);
        added.push({ id: uid('ph'), src, caption });
      }
      if (!added.length) { render(); toast('এই ছবি আগেই যোগ করা আছে'); return; }
      db.photos = (db.photos || []).concat(added);
      stagedPhotos = []; stagedCaption = '';
      await saveDB(db); db = loadDB(); render();
      toast(bn(added.length) + 'টি ছবি যোগ হয়েছে ✔ হোম পেজে দেখাবে');
    } catch (err) {
      console.warn('photo add failed', err);
      db = loadDB(); render();
      toast('ছবি সেভ হয়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন।');
    }
  });
  document.getElementById('photoUrlForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const url = String(f.get('url') || '').trim();
    if (!/^https?:\/\//.test(url)) { toast('ঠিক ছবির লিংক দিন'); return; }
    if ((db.photos || []).some(p => p.src === url)) { toast('এই ছবি আগেই যোগ করা আছে'); return; }
    db.photos = (db.photos || []).concat([{ id: uid('ph'), src: url,
      caption: String(f.get('caption') || '').trim() }]);
    save(); toast('ছবি যোগ হয়েছে ✔ হোম পেজে দেখাবে');
  });
  document.getElementById('setForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.target);
    for (const k of ['name', 'address', 'phone', 'badge', 'notice'])
      db.settings[k] = String(f.get(k) || '').trim();
    save(); toast('সেভ হয়েছে ✔');
  });
  document.getElementById('contentForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.target);
    for (const k of ['welcome', 'intro', 'admKicker', 'admTitle', 'admText', 'breakText',
      'meet', 'meetNote', 'food', 'finance', 'disciplineNote', 'successTitle', 'successText', 'profileIntro'])
      db.content[k] = String(f.get(k) || '').trim();
    for (const k of ['profilePoints', 'discipline', 'success'])
      db.content[k] = String(f.get(k) || '').split('\n').map(v => v.trim()).filter(Boolean);
    save(); toast('হোম পেজ সেভ হয়েছে ✔');
  });
  document.getElementById('noticeForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.target);
    db.notices.unshift({ id: uid('n'), title: String(f.get('title')).trim(), body: String(f.get('body')).trim() });
    save(); toast('নোটিশ যোগ হয়েছে ✔');
  });
  // Fee page list follows student edits; an open student fee page is
  // left alone so its manual-fee form is not reset mid-typing.
  if (typeof drawAdminFee === 'function' && feeRows !== null && !feeStudentId)
    drawAdminFee();
  if (typeof drawAdminResult === 'function' && !resultStudentId)
    drawAdminResult();
  initEditForm();
}

function approve(id) {
  const a = db.applications.find(x => x.id === id); if (!a) return;
  if (a.status !== 'নতুন আবেদন') { toast('এই আবেদন আগেই নিষ্পত্তি হয়েছে'); return; }
  const jamatEl = document.getElementById('jamat-' + idArg(id));
  const feeEl = document.getElementById('fee-' + idArg(id));
  const jamat = jamatEl ? jamatEl.value.trim() : '';
  const monthlyFee = feeEl ? Number(feeEl.value) : 0;
  if (!jamat) { toast('জামাতের নাম লিখুন'); if (jamatEl) jamatEl.focus(); return; }
  if (!(monthlyFee > 0)) { toast('ধার্য বেতন লিখুন'); if (feeEl) feeEl.focus(); return; }
  const dakhila = nextDakhila(db.students);
  if (!dakhila) { toast('দাখেলা শেষ — চার সংখ্যায় সর্বোচ্চ ৯৯৯৯ জন ছাত্র হয়'); return; }
  const st = { id: uid('st'), dakhila, applicationId: a.id, name: a.name, nameEn: a.nameEn || '', className: a.className,
    guardian: a.guardian, relation: a.relation || '', father: a.father || '',
    fatherPhone: a.fatherPhone || '', mother: a.mother || '', motherPhone: a.motherPhone || '',
    phone: a.phone, email: a.email || '', address: a.presentAddress || a.address || '',
    presentAddress: a.presentAddress || a.address || '', permanentAddress: a.permanentAddress || '',
    presentVillage: a.presentVillage || '', presentPost: a.presentPost || '',
    presentThana: a.presentThana || '', presentDistrict: a.presentDistrict || '',
    presentDivision: a.presentDivision || '', permanentVillage: a.permanentVillage || '',
    permanentPost: a.permanentPost || '', permanentThana: a.permanentThana || '',
    permanentDistrict: a.permanentDistrict || '', permanentDivision: a.permanentDivision || '',
    dob: a.dob, birthReg: a.birthReg || '', blood: a.blood || '', photo: a.photo || '',
    prev: a.prev || '', prevClass: a.prevClass || '',
    jamat, monthlyFee, status: 'ভর্তি সম্পন্ন', note: '', update: '' };
  db.students.unshift(st);
  // No guardian ID is created here or from any panel. The guardian
  // opens the account with mobile number + own password + the
  // 8-digit token from application time, now that this approval
  // (status + studentId) is saved. Same mobile = same account: a
  // second student's token links into the existing account.
  const g = db.users.find(u => u.role === 'guardian' && a.phone
    && normalizePhoneBD(u.phone || u.username) === normalizePhoneBD(a.phone));
  const gNote = g
    ? 'এই নম্বরে আগের অ্যাকাউন্ট আছে — আগের পাসওয়ার্ড আর এই আবেদনের টোকেন দিলে ছাত্র একই অ্যাকাউন্টে যোগ হবে।'
    : 'অভিভাবক এখন টোকেন দিয়ে অ্যাকাউন্ট খুলতে পারবেন।';
  a.status = 'ভর্তি সম্পন্ন'; a.studentId = st.id; a.dakhila = dakhila; a.jamat = jamat; a.monthlyFee = monthlyFee;
  save();
  alert(`ভর্তি সম্পন্ন ✔\nদাখেলা (আইডি): ${dakhila}\nজামাত: ${jamat}\nধার্য বেতন: ${taka(monthlyFee)} / মাস\n${gNote}\nঅ্যাকাউন্ট খোলার লিংক: ${guardianSignupUrl(a.phone, '')}\n“ইমেইলে লিংক / মেসেজে লিংক” বাটনে লিংক পাঠিয়ে দিন। আবেদন প্রিন্ট করে ছাত্রকে দিন।`);
}
function rejectApp(id) {
  const a = db.applications.find(x => x.id === id);
  if (a) { a.status = 'বাতিল'; save(); }
}
function editStudent(id) { startEditRecord('student', id); }
async function delStudent(id) {
  const st = db.students.find(x => x.id === id);
  if (!confirm('ছাত্র মুছে ফেলবেন?')) return;
  const oldPhoto = st ? st.photo : '';
  db.students = db.students.filter(x => x.id !== id);
  for (const u of db.users)
    if (Array.isArray(u.studentIds)) u.studentIds = u.studentIds.filter(x => x !== id);
  save();
  if (oldPhoto && ![...db.students, ...db.applications].some(x => x.photo === oldPhoto)
      && !(db.photos || []).some(x => x.src === oldPhoto))
    await deletePhotoFromServer(oldPhoto);
}
function linkGuardian(studentId) {
  const username = prompt('অভিভাবকের ইউজার আইডি (মোবাইল নম্বর) লিখুন — অ্যাকাউন্ট টোকেন দিয়ে খোলা থাকতে হবে');
  if (!username) return;
  const g = db.users.find(u => u.username === username.trim() && u.role === 'guardian');
  if (!g) { toast('এই আইডিতে অভিভাবক অ্যাকাউন্ট পাওয়া যায়নি'); return; }
  g.studentIds = [...new Set([...(g.studentIds || []), studentId])];
  save(); toast('অভিভাবক যুক্ত হয়েছে ✔');
}
async function refreshSmsSecretState() {
  const el = document.getElementById('smsSecretState');
  if (!el) return;
  try {
    const set = await smsSecretSet();
    el.textContent = set
      ? 'SMS secret বসানো আছে ✔ অ্যাপে একই secret থাকলেই SMS আসবে।'
      : 'SMS secret এখনো বসানো হয়নি — বসানো পর্যন্ত SMS রেকর্ড বন্ধ থাকবে।';
  } catch (e) {
    console.warn('sms secret state failed', e);
    el.textContent = 'অবস্থা জানা যায়নি (নিরাপত্তা SQL চালানো না থাকলে এমন হবে)।';
  }
}
function genSmsSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const secret = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  document.getElementById('smsSecretInput').value = secret;
  document.getElementById('smsSecretMsg').textContent =
    'এই secret কপি করে SMS Forwarder অ্যাপে বসান, তারপর এখানে সেভ করুন।';
}
async function saveSmsSecret() {
  const input = document.getElementById('smsSecretInput');
  const secret = input.value.trim();
  if (secret.length < 16) { toast('secret কমপক্ষে ১৬ অক্ষরের দিন'); return; }
  if (!confirm('secret সেভ করলে অ্যাপে একই secret না থাকলে SMS আসবে না। সেভ করবেন?')) return;
  try {
    await setSmsSecret(secret);
    toast('SMS secret সেভ হয়েছে ✔');
    document.getElementById('smsSecretMsg').textContent =
      'সেভ হয়েছে। এখন SMS Forwarder অ্যাপে একই secret বসিয়ে টেস্ট পাঠান।';
    refreshSmsSecretState();
  } catch (e) {
    console.warn('sms secret save failed', e);
    toast('secret সেভ হয়নি — নিরাপত্তা SQL চালানো হয়েছে কিনা দেখুন');
  }
}
function resetPass(id) {
  const u = db.users.find(x => x.id === id); if (!u) return;
  const p = prompt('নতুন পাসওয়ার্ড (১০+ অক্ষর, অক্ষর ও সংখ্যা)', ''); if (!p) return;
  const weak = strongPasswordError(p, u.username);
  if (weak) { toast(weak); return; }
  u.password = p; save(); toast('পাসওয়ার্ড বদলেছে ✔');
}
function delUser(id) {
  if (!confirm('অ্যাকাউন্ট মুছে ফেলবেন?')) return;
  db.users = db.users.filter(u => u.id !== id); save();
}
function addSection() {
  const name = prompt('বিভাগের নাম'); if (!name) return;
  db.sections.push({ id: uid('s'), name: name.trim(), points: [] }); save();
}
function editSection(id) {
  const x = db.sections.find(v => v.id === id); if (!x) return;
  const name = prompt('বিভাগের নাম', x.name); if (name === null) return;
  const points = prompt('শর্তসমূহ (প্রতি লাইনে একটি)', x.points.join('\n')); if (points === null) return;
  x.name = name.trim();
  x.points = points.split('\n').map(v => v.trim()).filter(Boolean);
  save(); toast('সেভ হয়েছে ✔');
}
function delSection(id) { db.sections = db.sections.filter(x => x.id !== id); save(); }
function addFee() {
  const label = prompt('ব্যয়ের বিবরণ'); if (!label) return;
  const amount = prompt('পরিমাণ', ''); if (amount === null) return;
  db.fees.push({ id: uid('f'), label: label.trim(), amount: amount.trim() }); save();
}
function editFee(id) {
  const f = db.fees.find(v => v.id === id); if (!f) return;
  const amount = prompt(f.label + ' — পরিমাণ', f.amount); if (amount === null) return;
  f.amount = amount.trim(); save(); toast('সেভ হয়েছে ✔');
}
function delFee(id) { db.fees = db.fees.filter(x => x.id !== id); save(); }
function delNotice(id) { db.notices = db.notices.filter(x => x.id !== id); save(); }

render();
