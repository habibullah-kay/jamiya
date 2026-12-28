// Admin result page (menu -> ফলাফল): every student listed; clicking
// a name opens that student's result page to view and save the exam
// result. Admin panel only. The result stays stored on the student
// record in Supabase (st.result) — the guardian result page reads it
// from there; nothing is removed from the server.
let resultStudentId = null; // open student's result page, or null = list
let resultQuery = '';
let resultSection = '';

function drawAdminResult() {
  const body = document.getElementById('resultBody');
  if (!body) return;
  if (resultStudentId && db.students.some(s => s.id === resultStudentId))
    drawStudentResultPage();
  else { resultStudentId = null; drawResultListShell(); }
}
function drawResultListShell() {
  const body = document.getElementById('resultBody');
  if (!body) return;
  const sections = feeSections();
  if (resultSection && !sections.includes(resultSection)) resultSection = '';
  const given = db.students.filter(s => String(s.result || '').trim()).length;
  body.innerHTML = `
    <div class="stats txn-stats">
      <div class="stat"><b>${bn(db.students.length)}</b><span>মোট ছাত্র</span></div>
      <div class="stat"><b>${bn(given)}</b><span>ফলাফল দেওয়া হয়েছে</span></div>
      <div class="stat"><b>${bn(db.students.length - given)}</b><span>ফলাফল বাকি</span></div>
      <div class="stat"><b>${bn(sections.length)}</b><span>বিভাগ</span></div>
    </div>
    <div class="form-card txn-tools">
      <input id="resultSearch" type="search" placeholder="দাখেলা, নাম বা জামাত খুঁজুন"
        value="${esc(resultQuery)}" oninput="resultSearchInput(this.value)">
      <select id="resultSection" aria-label="বিভাগ অনুযায়ী ফিল্টার"
        onchange="resultSectionChange(this.value)">
        <option value="" ${resultSection ? '' : 'selected'}>সব বিভাগ</option>
        ${sections.map(s => `<option value="${esc(s)}" ${s === resultSection ? 'selected' : ''}>${esc(s)}</option>`).join('')}
      </select>
    </div>
    <p class="meta fee-hint">ছাত্রের নামে চাপ দিলে ওই ছাত্রের ফলাফল পেজ খুলবে — ফলাফল দেখা ও সেভ করা যাবে। সেভ করা ফলাফল অভিভাবক প্যানেলের ফলাফল পেজে দেখাবে।</p>
    <div id="resultListBox"></div>`;
  drawResultList();
}
function resultSearchInput(v) { resultQuery = v; drawResultList(); }
function resultSectionChange(v) { resultSection = v; drawResultList(); }
function drawResultList() {
  const box = document.getElementById('resultListBox');
  if (!box) return;
  const q = resultQuery.trim().toLowerCase()
    .replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c));
  const rows = sortedStudents().filter(st => {
    if (resultSection && st.className !== resultSection) return false;
    if (!q) return true;
    return [st.dakhila, st.name, st.nameEn, st.jamat, st.className, st.father]
      .some(v => String(v || '').toLowerCase()
        .replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c)).includes(q));
  });
  box.innerHTML = rows.length ? rows.map(st => {
    const res = String(st.result || '').trim();
    const preview = res.length > 90 ? res.slice(0, 90) + '…' : res;
    return `<button class="card fee-student" type="button"
        onclick="openStudentResult('${idArg(st.id)}')">
      <span class="fee-student-main">
        <b>${esc(st.name || 'ছাত্র')}</b>
        <small>দাখেলা: ${esc(dakhilaOf(st))}${st.jamat || st.className
          ? ' · ' + esc([st.jamat, st.className].filter(Boolean).join(' · ')) : ''}</small>
        ${res ? `<small>${esc(preview)}</small>` : ''}
      </span>
      <span class="fee-student-side">
        <span class="${res ? 'tag' : 'tag warn'}">${res ? 'ফলাফল দেওয়া হয়েছে' : 'ফলাফল বাকি'}</span>
      </span>
    </button>`;
  }).join('')
    : '<div class="empty">খোঁজা লেখার সাথে মিলে এমন ছাত্র নেই।</div>';
}

function openStudentResult(id) {
  if (!db.students.some(s => s.id === id)) return;
  resultStudentId = id;
  openTab('result');
  drawStudentResultPage();
}
function closeStudentResult() {
  resultStudentId = null;
  drawResultListShell();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function drawStudentResultPage() {
  const body = document.getElementById('resultBody');
  const st = db.students.find(s => s.id === resultStudentId);
  if (!body || !st) return;
  const res = String(st.result || '').trim();
  body.innerHTML = `
    <p class="row"><button class="btn small ghost" type="button"
      onclick="closeStudentResult()">← ফলাফল তালিকায় ফিরুন</button></p>
    <div class="card fee-head">
      ${st.photo ? `<img class="fee-photo" src="${esc(st.photo)}" alt="ছাত্রের ছবি">` : ''}
      <div>
        <h3 class="fee-name">${esc(st.name || 'ছাত্র')}</h3>
        <p class="meta">দাখেলা (আইডি): <b>${esc(dakhilaOf(st))}</b>
          ${st.jamat ? ' · জামাত: ' + esc(st.jamat) : ''}
          ${st.className ? ' · বিভাগ: ' + esc(st.className) : ''}</p>
        <p class="meta">${st.guardian ? 'অভিভাবক: ' + esc(st.guardian) : ''}${st.phone ? ' · ফোন: ' + esc(st.phone) : ''}</p>
      </div>
    </div>
    <h3>পরীক্ষার ফলাফল</h3>
    ${res ? `<div class="card"><p class="result-text">${esc(res)}</p></div>`
      : '<div class="empty">ফলাফল এখনো দেওয়া হয়নি।</div>'}
    <h3>ফলাফল সেভ করুন</h3>
    <form class="form-card" onsubmit="return saveStudentResult(event)">
      <label>ফলাফল</label>
      <textarea id="studentResultText" rows="5"
        placeholder="যেমন: বার্ষিক পরীক্ষা — মোট ৪৮০, বিভাগ: মুমতায, মেধা তালিকায় ৩য়">${esc(res)}</textarea>
      <p class="row">
        <button class="btn" type="submit">ফলাফল সেভ করুন</button>
        ${res ? `<button class="btn danger" type="button"
          onclick="clearStudentResult()">ফলাফল মুছুন</button>` : ''}
      </p>
      <p class="meta">সেভ করলেই অভিভাবক প্যানেলের ফলাফল পেজে এই ফলাফল দেখাবে।</p>
    </form>`;
}
function saveStudentResult(e) {
  e.preventDefault();
  const st = db.students.find(s => s.id === resultStudentId);
  if (!st) return false;
  st.result = document.getElementById('studentResultText').value.trim();
  save();
  drawStudentResultPage();
  toast(st.result ? 'ফলাফল সেভ হয়েছে ✔' : 'ফলাফল খালি করা হয়েছে ✔');
  return false;
}
function clearStudentResult() {
  const st = db.students.find(s => s.id === resultStudentId);
  if (!st || !confirm('এই ছাত্রের ফলাফল মুছে ফেলবেন?')) return;
  st.result = '';
  save();
  drawStudentResultPage();
  toast('ফলাফল মুছে গেছে ✔');
}
