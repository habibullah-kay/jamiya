// Student list as a filtered table (admin + teacher panels).
// Columns: দাখেলা | নাম | পিতার নাম | ফোন নাম্বার | মোর ইনফো.
// দাখেলা is the student's four-digit unique ID (see store.js), not
// the jamat. "মোর ইনফো" opens a popup with the student's full
// details, neatly grouped in sections. In the admin panel the
// filtered list (with chosen fields) and a single student's full
// details can be printed. The list print button sits below the
// table; it opens a popup to choose which information to print,
// and the popup's own print button opens the print dialog.
// Filter state survives admin re-renders.
let stFilter = { q: '', section: '', jamat: '' };
let stIsAdmin = false;
let stPopupId = null;

const stBn = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const stDigits = s => String(s || '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
const dakhilaOf = st => normalizeDakhilaValue(st && st.dakhila) || '—';

function studentSectionOrder() {
  const names = (db.sections || []).map(s => s.name).filter(Boolean);
  for (const st of db.students)
    if (st.className && !names.includes(st.className)) names.push(st.className);
  return names;
}
function studentJamats(section) {
  const list = [];
  for (const st of db.students) {
    if (section && st.className !== section) continue;
    if (st.jamat && !list.includes(st.jamat)) list.push(st.jamat);
  }
  return list.sort((a, b) => a.localeCompare(b, 'bn'));
}
function sortedStudents() {
  const order = studentSectionOrder();
  const rank = st => {
    const i = order.indexOf(st.className);
    return i < 0 ? order.length : i;
  };
  const jamatRank = new Map();
  for (const st of db.students) {
    const key = (st.className || '') + '|' + (st.jamat || '');
    if (!jamatRank.has(key)) jamatRank.set(key, jamatRank.size);
  }
  return [...db.students].sort((a, b) =>
    rank(a) - rank(b)
    || jamatRank.get((a.className || '') + '|' + (a.jamat || ''))
       - jamatRank.get((b.className || '') + '|' + (b.jamat || ''))
    || (Number(normalizeDakhilaValue(a.dakhila)) || 10000)
       - (Number(normalizeDakhilaValue(b.dakhila)) || 10000)
    || String(a.name || '').localeCompare(String(b.name || ''), 'bn', { numeric: true }));
}
function filteredStudents() {
  const q = stDigits(stFilter.q).trim().toLowerCase();
  return sortedStudents().filter(st => {
    if (stFilter.section && st.className !== stFilter.section) return false;
    if (stFilter.jamat && st.jamat !== stFilter.jamat) return false;
    if (!q) return true;
    return [st.dakhila, st.name, st.nameEn, st.father, st.mother, st.guardian,
      st.phone, st.fatherPhone, st.motherPhone, st.className,
      st.jamat, st.birthReg]
      .some(v => stDigits(v).toLowerCase().includes(q));
  });
}

function studentTableHTML(admin) {
  stIsAdmin = !!admin;
  const sections = studentSectionOrder();
  if (stFilter.section && !sections.includes(stFilter.section)) stFilter.section = '';
  const jamats = studentJamats(stFilter.section);
  if (stFilter.jamat && !jamats.includes(stFilter.jamat)) stFilter.jamat = '';
  const opt = (v, label, cur) =>
    `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
  return `<div class="st-tools">
      <input id="stSearch" type="search" placeholder="দাখেলা, নাম, পিতার নাম বা ফোন নম্বর খুঁজুন"
        value="${esc(stFilter.q)}" oninput="stSearchInput(this.value)">
      <div class="st-filter-row">
        <select id="stSection" aria-label="বিভাগ অনুযায়ী ফিল্টার" onchange="stSectionChange(this.value)">
          ${opt('', 'সব বিভাগ', stFilter.section)}
          ${sections.map(s => opt(s, s, stFilter.section)).join('')}
        </select>
        <select id="stJamat" aria-label="জামাত অনুযায়ী ফিল্টার" onchange="stJamatChange(this.value)">
          ${opt('', 'সব জামাত', stFilter.jamat)}
          ${jamats.map(j => opt(j, j, stFilter.jamat)).join('')}
        </select>
      </div>
      <div class="st-count-row">
        <span id="stCount"></span>
        <button class="btn small ghost" type="button" onclick="stClearFilter()">ফিল্টার মুছুন</button>
      </div>
    </div>
    <div id="stTableBox"></div>
    ${admin ? `<div class="st-print-row">
      <button class="btn st-print-btn" type="button" onclick="openPrintPopup()">প্রিন্ট করুন</button>
    </div>` : ''}`;
}

function stSearchInput(v) { stFilter.q = v; drawStudentRows(); }
function stJamatChange(v) { stFilter.jamat = v; drawStudentRows(); }
function stSectionChange(v) {
  stFilter.section = v;
  const jamats = studentJamats(v);
  if (stFilter.jamat && !jamats.includes(stFilter.jamat)) stFilter.jamat = '';
  const sel = document.getElementById('stJamat');
  if (sel) sel.innerHTML = `<option value="">সব জামাত</option>` + jamats.map(j =>
    `<option value="${esc(j)}" ${j === stFilter.jamat ? 'selected' : ''}>${esc(j)}</option>`).join('');
  drawStudentRows();
}
function stClearFilter() {
  stFilter = { q: '', section: '', jamat: '' };
  const q = document.getElementById('stSearch');
  const s = document.getElementById('stSection');
  if (q) q.value = '';
  if (s) s.value = '';
  stSectionChange('');
}

function drawStudentRows() {
  const box = document.getElementById('stTableBox');
  if (!box) return;
  const rows = filteredStudents();
  const count = document.getElementById('stCount');
  if (count) count.textContent =
    `মোট ${stBn(db.students.length)} জন · দেখাচ্ছে ${stBn(rows.length)} জন`;
  if (!rows.length) {
    box.innerHTML = '<div class="empty">এই ফিল্টারে কোনো ছাত্র নেই। ফিল্টার বদলে দেখুন।</div>';
    return;
  }
  let lastGroup = '';
  const body = rows.map(st => {
    const group = (st.className || 'বিভাগ নেই') + '|' + (st.jamat || '');
    let head = '';
    if (group !== lastGroup) {
      lastGroup = group;
      const n = rows.filter(x => (x.className || 'বিভাগ নেই') + '|' + (x.jamat || '') === group).length;
      head = `<tr class="st-group"><td colspan="5">${esc(st.className || 'বিভাগ নেই')}`
        + `${st.jamat ? ' · জামাত: ' + esc(st.jamat) : ''} — ${stBn(n)} জন</td></tr>`;
    }
    const phone = st.phone || st.fatherPhone || '';
    return head + `<tr>
      <td class="st-dakhila"><b class="st-dakhila-no">${esc(dakhilaOf(st))}</b>${st.jamat || st.className
        ? `<small>${esc([st.jamat, st.className].filter(Boolean).join(' · '))}</small>` : ''}</td>
      <td class="st-name">${esc(st.name || '—')}</td>
      <td>${esc(st.father || '—')}</td>
      <td class="st-phone">${phone
        ? `<a href="tel:${esc(stDigits(phone))}">${esc(phone)}</a>` : '—'}</td>
      <td class="st-info"><button class="st-info-btn" type="button"
        onclick="openStudentInfo('${idArg(st.id)}')">মোর ইনফো</button></td>
    </tr>`;
  }).join('');
  box.innerHTML = `<div class="st-wrap"><table class="st-table">
    <colgroup><col class="c-dakhila"><col class="c-name"><col class="c-father">
    <col class="c-phone"><col class="c-info"></colgroup>
    <thead><tr><th>দাখেলা</th><th>নাম</th><th>পিতার নাম</th><th>ফোন নাম্বার</th><th>মোর ইনফো</th></tr></thead>
    <tbody>${body}</tbody></table></div>`;
}

// ---- Full-details popup, neatly grouped (never scattered) ----
function stAddress(st, prefix) {
  const composed = st[prefix + 'Address'] || (prefix === 'present' ? st.address : '');
  if (composed) return composed;
  const parts = [['Village', 'গ্রাম'], ['Post', 'পোস্ট অফিস'], ['Thana', 'থানা/উপজেলা'],
    ['District', 'জেলা'], ['Division', 'বিভাগ']]
    .filter(([p]) => st[prefix + p])
    .map(([p, label]) => label + ': ' + st[prefix + p]);
  return parts.join(', ');
}
function stRow(label, value, phone) {
  const v = value === 0 ? '0' : String(value || '').trim();
  const shown = v
    ? (phone ? `<a href="tel:${esc(stDigits(v))}">${esc(v)}</a>` : esc(v))
    : '<span class="st-none">—</span>';
  return `<div class="st-detail-row"><dt>${label}</dt><dd>${shown}</dd></div>`;
}
function stSection(title, rows) {
  return `<section class="st-detail-sec"><h4>${title}</h4><dl>${rows.join('')}</dl></section>`;
}
function studentPopupHTML(st) {
  const g = db.users.find(u => u.role === 'guardian' && (u.studentIds || []).includes(st.id));
  const fee = Number(st.monthlyFee) > 0
    ? '৳' + Number(st.monthlyFee).toLocaleString('bn-BD', { maximumFractionDigits: 2 }) + ' / মাস' : '';
  const initial = esc(String(st.name || 'ছ').trim().charAt(0) || 'ছ');
  return `<div class="st-pop-head">
      ${st.photo ? `<img class="st-pop-photo" src="${esc(st.photo)}" alt="ছাত্রের ছবি">`
        : `<span class="st-pop-photo st-pop-initial">${initial}</span>`}
      <div class="st-pop-title">
        <h3>${esc(st.name || 'ছাত্র')}</h3>
        ${st.nameEn ? `<p>${esc(st.nameEn)}</p>` : ''}
        <p class="st-pop-tags"><span class="tag">${esc(st.status || 'ভর্তি সম্পন্ন')}</span>
        <span class="tag gold">দাখেলা (আইডি): ${esc(dakhilaOf(st))}</span></p>
      </div>
      <button class="st-pop-close" type="button" aria-label="বন্ধ করুন"
        onclick="closeStudentInfo()">✕</button>
    </div>
    <div class="st-pop-quick">
      <div><small>দাখেলা (আইডি)</small><b>${esc(dakhilaOf(st))}</b></div>
      <div><small>জামাত</small><b>${esc(st.jamat || '—')}</b></div>
      <div><small>বিভাগ</small><b>${esc(st.className || '—')}</b></div>
      <div><small>ধার্য বেতন</small><b>${esc(fee || '—')}</b></div>
      <div><small>ফোন</small><b>${st.phone
        ? `<a href="tel:${esc(stDigits(st.phone))}">${esc(st.phone)}</a>` : '—'}</b></div>
    </div>
    ${stSection('দাখেলা ও পড়াশোনা', [
      stRow('দাখেলা (চার সংখ্যার ইউনিক আইডি)', dakhilaOf(st)),
      stRow('বিভাগ', st.className),
      stRow('জামাত', st.jamat),
      stRow('অবস্থা', st.status),
      stRow('ধার্য বেতন', fee),
      stRow('ছাত্রের আপডেট', st.update)
    ])}
    ${stSection('ব্যক্তিগত তথ্য', [
      stRow('নাম (বাংলায়)', st.name),
      stRow('নাম (ইংরেজিতে)', st.nameEn),
      stRow('জন্মতারিখ', st.dob),
      stRow('জন্ম নিবন্ধন নম্বর', st.birthReg),
      stRow('রক্তের গ্রুপ', st.blood)
    ])}
    ${stSection('পিতা-মাতা ও অভিভাবক', [
      stRow('পিতার নাম', st.father),
      stRow('পিতার ফোন নাম্বার', st.fatherPhone, true),
      stRow('মাতার নাম', st.mother),
      stRow('মাতার ফোন নাম্বার', st.motherPhone, true),
      stRow('অভিভাবকের নাম', st.guardian),
      stRow('অভিভাবকের সম্পর্ক', st.relation),
      stRow('যোগাযোগের ফোন নাম্বার', st.phone, true),
      stRow('অভিভাবকের ইউজার আইডি', g ? g.username : 'যুক্ত নেই')
    ])}
    ${stSection('ঠিকানা', [
      stRow('বর্তমান ঠিকানা', stAddress(st, 'present')),
      stRow('স্থায়ী ঠিকানা', stAddress(st, 'permanent'))
    ])}
    ${stSection('পূর্ব শিক্ষা', [
      stRow('আগের মাদ্রাসা / প্রতিষ্ঠান', st.prev),
      stRow('আগের শ্রেণী', st.prevClass)
    ])}
    ${st.note ? stSection('নোট', [stRow('নোট', st.note)]) : ''}
    <div class="st-pop-actions">
      ${stIsAdmin ? `<button class="btn small" type="button"
          onclick="closeStudentInfo();openStudentFee('${idArg(st.id)}')">বেতন দেখুন</button>
        <button class="btn small ghost" type="button"
          onclick="closeStudentInfo();openStudentResult('${idArg(st.id)}')">ফলাফল</button>
        <button class="btn small ghost" type="button"
          onclick="printStudentProfile('${idArg(st.id)}')">প্রিন্ট করুন</button>
        <button class="btn small ghost" type="button"
          onclick="closeStudentInfo();startEditRecord('student','${idArg(st.id)}')">সব তথ্য এডিট</button>
        <button class="btn small ghost" type="button"
          onclick="closeStudentInfo();linkGuardian('${idArg(st.id)}')">অভিভাবক যুক্ত করুন</button>
        <button class="btn small danger" type="button"
          onclick="closeStudentInfo();delStudent('${idArg(st.id)}')">মুছুন</button>` : ''}
      <button class="btn small ghost" type="button" onclick="closeStudentInfo()">বন্ধ করুন</button>
    </div>`;
}
function ensureStudentPopup() {
  let pop = document.getElementById('studentPopup');
  if (pop) return pop;
  pop = document.createElement('div');
  pop.id = 'studentPopup';
  pop.className = 'st-pop-back hidden';
  pop.innerHTML = '<div class="st-pop" role="dialog" aria-modal="true" aria-label="ছাত্রের পুরো তথ্য"></div>';
  pop.addEventListener('click', e => { if (e.target === pop) closeStudentInfo(); });
  document.body.appendChild(pop);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && stPopupId) closeStudentInfo();
  });
  return pop;
}
function openStudentInfo(id) {
  const st = db.students.find(x => x.id === id);
  if (!st) return;
  stPopupId = id;
  const pop = ensureStudentPopup();
  pop.querySelector('.st-pop').innerHTML = studentPopupHTML(st);
  pop.classList.remove('hidden');
  document.body.classList.add('st-pop-open');
  pop.querySelector('.st-pop').scrollTop = 0;
}
function closeStudentInfo() {
  stPopupId = null;
  const pop = document.getElementById('studentPopup');
  if (pop) pop.classList.add('hidden');
  document.body.classList.remove('st-pop-open');
}

// ---- Print (admin panel only) ----
// The "প্রিন্ট করুন" button below the name list opens a popup where
// the admin ticks which information to include; the popup's own
// "প্রিন্ট করুন" button then opens the print dialog for the filtered
// students only. A single student's full details print from the
// "মোর ইনফো" popup. Exam results are handled separately and are
// intentionally not shown or printed from this student page.
const ST_PRINT_FIELDS = [
  ['dakhila', 'দাখেলা'], ['name', 'নাম'], ['nameEn', 'ইংরেজি নাম'],
  ['father', 'পিতার নাম'], ['mother', 'মাতার নাম'], ['phone', 'ফোন নাম্বার'],
  ['className', 'বিভাগ'], ['jamat', 'জামাত'], ['monthlyFee', 'ধার্য বেতন'],
  ['dob', 'জন্মতারিখ'], ['blood', 'রক্তের গ্রুপ'], ['guardian', 'অভিভাবক'],
  ['address', 'বর্তমান ঠিকানা'], ['status', 'অবস্থা']
];
let stPrintFields = new Set(['dakhila', 'name', 'father', 'phone', 'jamat']);

let stPrintPopOpen = false;
function ensurePrintPopup() {
  let pop = document.getElementById('studentPrintPopup');
  if (pop) return pop;
  pop = document.createElement('div');
  pop.id = 'studentPrintPopup';
  pop.className = 'st-pop-back hidden';
  pop.innerHTML = '<div class="st-pop" role="dialog" aria-modal="true"'
    + ' aria-label="প্রিন্টের তথ্য বাছাই করুন"></div>';
  pop.addEventListener('click', e => { if (e.target === pop) closePrintPopup(); });
  document.body.appendChild(pop);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && stPrintPopOpen) closePrintPopup();
  });
  return pop;
}
function openPrintPopup() {
  const rows = filteredStudents();
  if (!rows.length) { toast('এই ফিল্টারে কোনো ছাত্র নেই, প্রিন্ট হবে না'); return; }
  const pop = ensurePrintPopup();
  pop.querySelector('.st-pop').innerHTML = `<div class="st-pop-head">
      <div class="st-pop-title">
        <h3>প্রিন্টের তথ্য বাছাই করুন</h3>
        <p>ফিল্টার করা ${stBn(rows.length)} জন ছাত্র প্রিন্ট হবে</p>
      </div>
      <button class="st-pop-close" type="button" aria-label="বন্ধ করুন"
        onclick="closePrintPopup()">✕</button>
    </div>
    <div class="st-print-pop-body">
      <div class="st-print-fields">${ST_PRINT_FIELDS.map(([key, label]) =>
        `<label class="st-print-field"><input type="checkbox" value="${key}"
          ${stPrintFields.has(key) ? 'checked' : ''}
          onchange="stPrintFieldChange('${key}', this.checked)">${label}</label>`).join('')}
      </div>
    </div>
    <div class="st-pop-actions">
      <button class="btn" type="button" onclick="printStudentList()">প্রিন্ট করুন</button>
      <button class="btn ghost" type="button" onclick="closePrintPopup()">বন্ধ করুন</button>
    </div>`;
  stPrintPopOpen = true;
  pop.classList.remove('hidden');
  document.body.classList.add('st-pop-open');
  pop.querySelector('.st-pop').scrollTop = 0;
}
function closePrintPopup() {
  stPrintPopOpen = false;
  const pop = document.getElementById('studentPrintPopup');
  if (pop) pop.classList.add('hidden');
  if (!stPopupId) document.body.classList.remove('st-pop-open');
}
function stPrintFieldChange(key, on) {
  if (on) stPrintFields.add(key); else stPrintFields.delete(key);
}
function stPrintValue(st, key) {
  if (key === 'dakhila') return dakhilaOf(st);
  if (key === 'phone') return st.phone || st.fatherPhone || '';
  if (key === 'address') return st.presentAddress || st.address || '';
  if (key === 'monthlyFee') {
    const v = Number(st.monthlyFee);
    return v > 0 ? '৳' + v.toLocaleString('bn-BD', { maximumFractionDigits: 2 }) : '';
  }
  return st[key] || '';
}
function stPrintHeader(title, meta) {
  const s = db.settings || {};
  return `<div class="print-head">
      <h1>${esc(s.name || 'জামিয়া কুরআনিয়া ইমদাদিয়া')}</h1>
      <p>${esc(s.address || '')}${s.phone ? ' · দফতর: ' + esc(s.phone) : ''}</p>
      <h2>${esc(title)}</h2>
      <p class="print-meta">${esc(meta)}</p>
    </div>`;
}
function stPrintMeta(count) {
  const bits = [];
  if (stFilter.section) bits.push('বিভাগ: ' + stFilter.section);
  if (stFilter.jamat) bits.push('জামাত: ' + stFilter.jamat);
  if (stFilter.q.trim()) bits.push('খোঁজা: ' + stFilter.q.trim());
  if (!bits.length) bits.push('সব ছাত্র');
  const date = new Date().toLocaleDateString('bn-BD',
    { day: 'numeric', month: 'long', year: 'numeric' });
  return bits.join(' · ') + ' · মোট ' + stBn(count) + ' জন · তারিখ: ' + date;
}
function studentPrintListHTML(rows, fields) {
  let lastGroup = '';
  const body = rows.map((st, i) => {
    const group = (st.className || 'বিভাগ নেই') + '|' + (st.jamat || '');
    let head = '';
    if (group !== lastGroup) {
      lastGroup = group;
      const n = rows.filter(x =>
        (x.className || 'বিভাগ নেই') + '|' + (x.jamat || '') === group).length;
      head = `<tr class="print-group"><td colspan="${fields.length + 1}">`
        + `${esc(st.className || 'বিভাগ নেই')}${st.jamat ? ' · জামাত: ' + esc(st.jamat) : ''}`
        + ` — ${stBn(n)} জন</td></tr>`;
    }
    return head + `<tr><td class="print-serial">${stBn(i + 1)}</td>`
      + fields.map(([key]) =>
        `<td${key === 'dakhila' ? ' class="print-dakhila"' : ''}>${esc(stPrintValue(st, key) || '—')}</td>`).join('')
      + '</tr>';
  }).join('');
  return stPrintHeader('ছাত্র তালিকা', stPrintMeta(rows.length))
    + `<table class="print-table"><thead><tr><th>ক্রমিক</th>`
    + fields.map(([, label]) => `<th>${esc(label)}</th>`).join('')
    + `</tr></thead><tbody>${body}</tbody></table>`;
}
function studentProfilePrintHTML(st) {
  const fee = stPrintValue(st, 'monthlyFee');
  const initial = esc(String(st.name || 'ছ').trim().charAt(0) || 'ছ');
  return stPrintHeader('ছাত্রের তথ্য', 'দাখেলা (আইডি): ' + dakhilaOf(st)
      + ' · তারিখ: ' + new Date().toLocaleDateString('bn-BD',
        { day: 'numeric', month: 'long', year: 'numeric' }))
    + `<div class="print-profile-head">
        ${st.photo ? `<img class="print-profile-photo" src="${esc(st.photo)}" alt="ছাত্রের ছবি">`
          : `<span class="print-profile-photo print-profile-initial">${initial}</span>`}
        <div><h3>${esc(st.name || 'ছাত্র')}</h3>
        ${st.nameEn ? `<p>${esc(st.nameEn)}</p>` : ''}
        <p><b>দাখেলা (আইডি): ${esc(dakhilaOf(st))}</b>`
        + `${st.jamat ? ' · জামাত: ' + esc(st.jamat) : ''}`
        + `${st.className ? ' · ' + esc(st.className) : ''}</p></div>
      </div>`
    + stSection('দাখেলা ও পড়াশোনা', [
      stRow('দাখেলা (চার সংখ্যার ইউনিক আইডি)', dakhilaOf(st)),
      stRow('বিভাগ', st.className),
      stRow('জামাত', st.jamat),
      stRow('অবস্থা', st.status),
      stRow('ধার্য বেতন', fee ? fee + ' / মাস' : ''),
      stRow('ছাত্রের আপডেট', st.update)
    ])
    + stSection('ব্যক্তিগত তথ্য', [
      stRow('নাম (বাংলায়)', st.name),
      stRow('নাম (ইংরেজিতে)', st.nameEn),
      stRow('জন্মতারিখ', st.dob),
      stRow('জন্ম নিবন্ধন নম্বর', st.birthReg),
      stRow('রক্তের গ্রুপ', st.blood)
    ])
    + stSection('পিতা-মাতা ও অভিভাবক', [
      stRow('পিতার নাম', st.father),
      stRow('পিতার ফোন নাম্বার', st.fatherPhone),
      stRow('মাতার নাম', st.mother),
      stRow('মাতার ফোন নাম্বার', st.motherPhone),
      stRow('অভিভাবকের নাম', st.guardian),
      stRow('অভিভাবকের সম্পর্ক', st.relation),
      stRow('যোগাযোগের ফোন নাম্বার', st.phone)
    ])
    + stSection('ঠিকানা', [
      stRow('বর্তমান ঠিকানা', stAddress(st, 'present')),
      stRow('স্থায়ী ঠিকানা', stAddress(st, 'permanent'))
    ])
    + stSection('পূর্ব শিক্ষা', [
      stRow('আগের মাদ্রাসা / প্রতিষ্ঠান', st.prev),
      stRow('আগের শ্রেণী', st.prevClass)
    ])
    + (st.note ? stSection('নোট', [stRow('নোট', st.note)]) : '');
}
function runStudentPrint(html, landscape) {
  let area = document.getElementById('studentPrintArea');
  if (!area) {
    area = document.createElement('div');
    area.id = 'studentPrintArea';
    document.body.appendChild(area);
  }
  area.className = landscape ? 'print-landscape' : 'print-portrait';
  area.innerHTML = html;
  document.body.classList.add('printing-students');
  const done = () => document.body.classList.remove('printing-students');
  window.addEventListener('afterprint', done, { once: true });
  window.print();
  setTimeout(done, 60000); // safety net if afterprint never fires
}
function printStudentList() {
  const rows = filteredStudents();
  if (!rows.length) { toast('এই ফিল্টারে কোনো ছাত্র নেই, প্রিন্ট হবে না'); return; }
  const fields = ST_PRINT_FIELDS.filter(([key]) => stPrintFields.has(key));
  if (!fields.length) { toast('প্রিন্টের জন্য কমপক্ষে একটা তথ্য বাছাই করুন'); return; }
  closePrintPopup();
  runStudentPrint(studentPrintListHTML(rows, fields), fields.length > 5);
}
function printStudentProfile(id) {
  const st = db.students.find(x => x.id === id);
  if (!st) return;
  runStudentPrint(studentProfilePrintHTML(st), false);
}
