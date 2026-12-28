// Admin fee page (menu -> বেতন): every student listed; clicking a
// name opens that student's own fee page showing which months are
// paid (online TrxID-verified + manual together) and a form to save
// a manual fee from there. Admin panel only — the server functions
// (supabase-admin-student-fees.sql) check the admin session.
let feeRows = null;       // null = not loaded yet
let feeLoading = false;
let feeStudentId = null;  // open student's fee page, or null = list
let feeQuery = '';
let feeSection = '';

const feeMethodLabel = m => ({
  cash: 'নগদ (দফতরে)', bkash: 'বিকাশ', nagad: 'নগদ',
  bank: 'ব্যাংক', rocket: 'রকেট', upay: 'উপায়'
}[String(m || '').toLowerCase()] || m || '—');
const feeMonthNames = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
function feeMonthLabel(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  return m ? feeMonthNames[Number(m[2]) - 1] + ' '
    + bn(Number(m[1]).toLocaleString('en-US', { useGrouping: false }))
    : esc(month || '');
}
const feeCurrentMonth = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
};
const feePaymentsFor = id => (feeRows || []).filter(r => r.student_id === id);
function feePaidMonths(id) {
  return [...new Set(feePaymentsFor(id).map(r => r.month).filter(Boolean))]
    .sort().reverse();
}
const feeTotalFor = id =>
  feePaymentsFor(id).reduce((a, r) => a + (Number(r.amount) || 0), 0);

async function loadAdminFees(manual) {
  if (feeLoading) return;
  feeLoading = true;
  const body = document.getElementById('feeBody');
  if (feeRows === null && body)
    body.innerHTML = '<div class="empty">বেতনের তথ্য আনা হচ্ছে…</div>';
  try {
    const rows = await adminFeePayments();
    if (rows === null) throw new Error('not admin');
    feeRows = rows;
    drawAdminFee();
    if (manual) toast('বেতনের তথ্য হালনাগাদ হয়েছে ✔');
  } catch (e) {
    console.warn('admin fee load failed', e);
    if (body) body.innerHTML = '<div class="empty">বেতনের তথ্য আনা যায়নি।'
      + ' ইন্টারনেট দেখে আবার চেষ্টা করুন। সার্ভারে বেতন পেজের সেটআপ'
      + ' (supabase-admin-student-fees.sql) চালানো না থাকলেও এমন হবে।</div>'
      + '<p class="row"><button class="btn small" type="button"'
      + ' onclick="loadAdminFees(true)">আবার আনুন</button></p>';
  } finally { feeLoading = false; }
}

// Called by admin render() too, so student edits show up here.
function drawAdminFee() {
  const body = document.getElementById('feeBody');
  if (!body || feeRows === null) return;
  if (feeStudentId && db.students.some(s => s.id === feeStudentId))
    drawStudentFeePage();
  else { feeStudentId = null; drawFeeListShell(); }
}

function feeSections() {
  const names = (db.sections || []).map(s => s.name).filter(Boolean);
  for (const st of db.students)
    if (st.className && !names.includes(st.className)) names.push(st.className);
  return names;
}
function drawFeeListShell() {
  const body = document.getElementById('feeBody');
  if (!body) return;
  const sections = feeSections();
  if (feeSection && !sections.includes(feeSection)) feeSection = '';
  const paidStudents = new Set((feeRows || []).map(r => r.student_id));
  const total = (feeRows || []).reduce((a, r) => a + (Number(r.amount) || 0), 0);
  const thisMonth = (feeRows || []).filter(r => r.month === feeCurrentMonth())
    .reduce((a, r) => a + (Number(r.amount) || 0), 0);
  body.innerHTML = `
    <div class="stats txn-stats">
      <div class="stat"><b>${bn(db.students.length)}</b><span>মোট ছাত্র</span></div>
      <div class="stat"><b>${bn(db.students.filter(s => paidStudents.has(s.id)).length)}</b><span>বেতন দিয়েছে</span></div>
      <div class="stat"><b>${taka(thisMonth) || '৳০'}</b><span>এই মাসে আদায়</span></div>
      <div class="stat"><b>${taka(total) || '৳০'}</b><span>মোট আদায়</span></div>
    </div>
    <div class="form-card txn-tools">
      <input id="feeSearch" type="search" placeholder="দাখেলা, নাম বা জামাত খুঁজুন"
        value="${esc(feeQuery)}" oninput="feeSearchInput(this.value)">
      <select id="feeSection" aria-label="বিভাগ অনুযায়ী ফিল্টার"
        onchange="feeSectionChange(this.value)">
        <option value="" ${feeSection ? '' : 'selected'}>সব বিভাগ</option>
        ${sections.map(s => `<option value="${esc(s)}" ${s === feeSection ? 'selected' : ''}>${esc(s)}</option>`).join('')}
      </select>
      <button class="btn small ghost" type="button" onclick="loadAdminFees(true)">আবার আনুন</button>
    </div>
    <p class="meta fee-hint">ছাত্রের নামে চাপ দিলে ওই ছাত্রের বেতন পেজ খুলবে — কোন কোন মাসের বেতন দেওয়া আছে দেখা যাবে, সেখান থেকেই ম্যানুয়াল বেতন সেভ করা যাবে।</p>
    <div id="feeListBox"></div>`;
  drawFeeList();
}
function feeSearchInput(v) { feeQuery = v; drawFeeList(); }
function feeSectionChange(v) { feeSection = v; drawFeeList(); }
function drawFeeList() {
  const box = document.getElementById('feeListBox');
  if (!box) return;
  const q = feeQuery.trim().toLowerCase()
    .replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c));
  const rows = sortedStudents().filter(st => {
    if (feeSection && st.className !== feeSection) return false;
    if (!q) return true;
    return [st.dakhila, st.name, st.nameEn, st.jamat, st.className, st.father]
      .some(v => String(v || '').toLowerCase()
        .replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c)).includes(q));
  });
  box.innerHTML = rows.length ? rows.map(st => {
    const months = feePaidMonths(st.id);
    const due = Number(st.monthlyFee) > 0 ? taka(st.monthlyFee) + ' / মাস' : '';
    return `<button class="card fee-student" type="button"
        onclick="openStudentFee('${idArg(st.id)}')">
      <span class="fee-student-main">
        <b>${esc(st.name || 'ছাত্র')}</b>
        <small>দাখেলা: ${esc(dakhilaOf(st))}${st.jamat || st.className
          ? ' · ' + esc([st.jamat, st.className].filter(Boolean).join(' · ')) : ''}${due ? ' · ধার্য বেতন: ' + esc(due) : ''}</small>
      </span>
      <span class="fee-student-side">
        <span class="${months.length ? 'tag' : 'tag warn'}">${months.length
          ? bn(months.length) + ' মাস পরিশোধিত' : 'বেতন দেওয়া হয়নি'}</span>
        ${months.length ? `<small>মোট ${esc(taka(feeTotalFor(st.id)))} · শেষ: ${esc(feeMonthLabel(months[0]))}</small>` : ''}
      </span>
    </button>`;
  }).join('')
    : '<div class="empty">খোঁজা লেখার সাথে মিলে এমন ছাত্র নেই।</div>';
}

function openStudentFee(id) {
  if (!db.students.some(s => s.id === id)) return;
  feeStudentId = id;
  if (feeRows === null) { openTab('fee'); return; }
  openTab('fee');
  drawStudentFeePage();
}
function closeStudentFee() {
  feeStudentId = null;
  drawFeeListShell();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function drawStudentFeePage() {
  const body = document.getElementById('feeBody');
  const st = db.students.find(s => s.id === feeStudentId);
  if (!body || !st) return;
  const pays = feePaymentsFor(st.id);
  const months = feePaidMonths(st.id);
  const due = Number(st.monthlyFee) > 0 ? Number(st.monthlyFee) : 0;
  body.innerHTML = `
    <p class="row"><button class="btn small ghost" type="button"
      onclick="closeStudentFee()">← বেতন তালিকায় ফিরুন</button></p>
    <div class="card fee-head">
      ${st.photo ? `<img class="fee-photo" src="${esc(st.photo)}" alt="ছাত্রের ছবি">` : ''}
      <div>
        <h3 class="fee-name">${esc(st.name || 'ছাত্র')}</h3>
        <p class="meta">দাখেলা (আইডি): <b>${esc(dakhilaOf(st))}</b>
          ${st.jamat ? ' · জামাত: ' + esc(st.jamat) : ''}
          ${st.className ? ' · বিভাগ: ' + esc(st.className) : ''}</p>
        <p class="meta">${st.guardian ? 'অভিভাবক: ' + esc(st.guardian) : ''}${st.phone ? ' · ফোন: ' + esc(st.phone) : ''}${due ? ' · ধার্য বেতন: ' + esc(taka(due)) + ' / মাস' : ''}</p>
      </div>
    </div>
    <div class="stats txn-stats">
      <div class="stat"><b>${bn(months.length)}</b><span>মাসের বেতন দেওয়া</span></div>
      <div class="stat"><b>${taka(feeTotalFor(st.id)) || '৳০'}</b><span>মোট পরিশোধ</span></div>
      <div class="stat"><b>${months.length ? esc(feeMonthLabel(months[0])) : '—'}</b><span>শেষ পরিশোধিত মাস</span></div>
      <div class="stat"><b>${due ? esc(taka(due)) : '—'}</b><span>ধার্য বেতন / মাস</span></div>
    </div>
    <h3>পরিশোধিত মাস</h3>
    ${months.length ? `<div class="fee-months">${months.map(m => {
        const sum = pays.filter(r => r.month === m)
          .reduce((a, r) => a + (Number(r.amount) || 0), 0);
        return `<span class="fee-month-chip">${esc(feeMonthLabel(m))} ✔<small>${esc(taka(sum))}</small></span>`;
      }).join('')}</div>`
      : '<div class="empty">এখনো কোনো মাসের বেতন দেওয়া হয়নি।</div>'}
    <h3>ম্যানুয়াল বেতন সেভ করুন</h3>
    <form class="form-card" id="manualFeeForm" onsubmit="return saveManualFee(event)">
      <div class="form-grid">
        <div><label>বেতনের মাস</label>
          <input id="manualFeeMonth" type="month" required value="${feeCurrentMonth()}"></div>
        <div><label>পরিমাণ (টাকা)</label>
          <input id="manualFeeAmount" type="number" inputmode="decimal" min="1"
            step="0.01" required value="${due || ''}" placeholder="যেমন: 1500"></div>
        <div><label>মাধ্যম</label>
          <select id="manualFeeMethod">
            <option value="cash">নগদ (দফতরে)</option>
            <option value="bkash">বিকাশ</option>
            <option value="nagad">নগদ</option>
            <option value="bank">ব্যাংক</option>
          </select></div>
        <div><label>নোট (ঐচ্ছিক)</label>
          <input id="manualFeeNote" type="text" maxlength="500"
            placeholder="যেমন: দফতরে নগদ দিয়েছেন"></div>
      </div>
      <p class="row"><button class="btn" id="manualFeeBtn" type="submit">ম্যানুয়াল বেতন সেভ করুন</button></p>
      <p class="meta" id="manualFeeStatus"></p>
    </form>
    <h3>বেতনের ইতিহাস</h3>
    ${pays.length ? pays.map(r => `<div class="card">
        <div class="fee-line"><b>${esc(feeMonthLabel(r.month))} · ${esc(taka(r.amount))}</b>
        <span class="${r.source === 'manual' ? 'tag warn' : 'tag'}">${r.source === 'manual' ? 'ম্যানুয়াল' : 'অনলাইন যাচাই'}</span></div>
        <p class="meta">মাধ্যম: ${esc(feeMethodLabel(r.method))} · রশিদ: ${esc(r.receipt_no || '')}${r.source !== 'manual' && r.trx_id ? ' · TrxID: ' + esc(r.trx_id) : ''}</p>
        <p class="meta">তারিখ: ${esc(txnDate(r.paid_at))}${r.recorded_by ? ' · সেভ করেছেন: ' + esc(r.recorded_by) : ''}${r.note ? ' · নোট: ' + esc(r.note) : ''}</p>
        ${r.source === 'manual' ? `<p class="row"><button class="btn small danger" type="button"
          onclick="deleteManualFee(${Number(r.id)})">এই ম্যানুয়াল বেতন মুছুন</button></p>` : ''}
      </div>`).join('')
      : '<div class="empty">বেতনের কোনো রেকর্ড নেই।</div>'}`;
}

async function saveManualFee(e) {
  e.preventDefault();
  const st = db.students.find(s => s.id === feeStudentId);
  if (!st) return false;
  const month = document.getElementById('manualFeeMonth').value;
  const amount = Number(document.getElementById('manualFeeAmount').value);
  const method = document.getElementById('manualFeeMethod').value;
  const note = document.getElementById('manualFeeNote').value.trim();
  const status = document.getElementById('manualFeeStatus');
  const btn = document.getElementById('manualFeeBtn');
  if (!/^\d{4}-\d{2}$/.test(month) || !(amount > 0)) {
    status.textContent = 'মাস ও পরিমাণ ঠিকমতো দিন।';
    return false;
  }
  if (feePaidMonths(st.id).includes(month)
      && !confirm(feeMonthLabel(month) + ' মাসের বেতন আগেই দেওয়া আছে।'
        + ' তবু আরেকটি ম্যানুয়াল বেতন সেভ করবেন?')) return false;
  btn.disabled = true;
  btn.textContent = 'সেভ হচ্ছে…';
  status.textContent = '';
  try {
    const res = await adminManualFee({
      studentId: st.id, month, amount, method, note
    });
    if (!res || !res.ok) {
      status.textContent = res && res.reason === 'login_required'
        ? 'লগইন শেষ হয়ে গেছে। আবার লগইন করে চেষ্টা করুন।'
        : 'সেভ হয়নি। তথ্য দেখে আবার চেষ্টা করুন।';
      return false;
    }
    toast('ম্যানুয়াল বেতন সেভ হয়েছে ✔ রশিদ: '
      + ((res.receipt && res.receipt.receipt_no) || ''));
    feeRows = null;
    await loadAdminFees();
  } catch (err) {
    console.warn('manual fee save failed', err);
    status.textContent = 'সার্ভারে সেভ করা যায়নি। ইন্টারনেট দেখুন; সার্ভারে'
      + ' বেতন পেজের সেটআপ (supabase-admin-student-fees.sql) চালানো'
      + ' না থাকলেও এমন হবে।';
  } finally {
    const b = document.getElementById('manualFeeBtn');
    if (b) { b.disabled = false; b.textContent = 'ম্যানুয়াল বেতন সেভ করুন'; }
  }
  return false;
}
async function deleteManualFee(id) {
  if (!confirm('এই ম্যানুয়াল বেতনের রেকর্ড মুছে ফেলবেন?')) return;
  try {
    const res = await adminDeleteManualFee(id);
    if (!res || !res.ok) { toast('মুছা যায়নি'); return; }
    toast('ম্যানুয়াল বেতন মুছে গেছে ✔');
    feeRows = null;
    await loadAdminFees();
  } catch (err) {
    console.warn('manual fee delete failed', err);
    toast('সার্ভারে মুছা যায়নি — ইন্টারনেট দেখুন');
  }
}
