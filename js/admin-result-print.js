// Result print, live preview, backup and one student's result page.
// Uses the draft + calculations from admin-result.js.
function rmPrintHTML() {
  const data = rmData();
  const set = rmSet();
  const group = rmGroupStudents();
  const visible = rmVisibleStudents(group)
    .filter(st => set.includeIncomplete || rmStatus(st) === 'complete');
  const merits = rmMerits(group);
  const rollOf = new Map(group.map((st, i) => [st.id, i + 1]));
  const classLabel = [set.jamat || 'সব জামাত', set.section || 'সব বিভাগ']
    .join(' · ');
  const title = [set.examName.trim(), set.year].filter(Boolean).join(' ');
  const date = bn(new Date().toLocaleDateString('bn-BD',
    { day: 'numeric', month: 'long', year: 'numeric' }));
  const head = set.subjects.map(s => `<th>${esc(s.name)}</th>`).join('');
  const subgroups = [];
  for (const st of visible) {
    const key = (st.className || '') + '|' + (st.jamat || '');
    let bucket = subgroups.find(x => x.key === key);
    if (!bucket) {
      bucket = { key, label: [st.jamat, st.className].filter(Boolean)
        .join(' · '), rows: [] };
      subgroups.push(bucket);
    }
    bucket.rows.push(st);
  }
  const cols = 6 + set.subjects.length;
  const rowHTML = st => {
    const avg = rmAverage(st), total = rmTotal(st);
    return `<tr><td class="rm-p-c">${bn(rollOf.get(st.id))}</td>
      <td class="rm-p-c">${esc(bn(dakhilaOf(st)))}</td>
      <td>${esc(st.name || '')}</td>
      ${set.subjects.map(s => {
        const v = rmMark(st, s.id);
        const pass = rmNum(s.pass), mark = rmNum(v);
        const fail = v === 'ABS'
          || (pass !== null && mark !== null && mark < pass);
        return `<td class="rm-p-c${fail ? ' rm-p-fail' : ''}">${esc(rmBnVal(v))}</td>`;
      }).join('')}
      <td class="rm-p-c"><b>${total === null ? '' : esc(rmFmt(total))}</b></td>
      <td class="rm-p-c">${avg === null ? '' : esc(bn(avg.toFixed(2)) + '%')}</td>
      <td class="rm-p-c">${merits.has(st.id) ? esc(bn(merits.get(st.id))) : ''}</td>
      <td class="rm-p-c${rmFailed(st) && rmStatus(st) === 'complete' ? ' rm-p-fail' : ''}">${esc(rmDivision(st))}</td></tr>`;
  };
  const bodyRows = subgroups.map(bucket => `
    ${subgroups.length > 1 && bucket.label
      ? `<tr class="rm-p-group"><td colspan="${cols}">${esc(bucket.label)}</td></tr>` : ''}
    ${bucket.rows.map(rowHTML).join('')}`).join('');
  const fontSize = set.subjects.length > 8 ? 10.5
    : set.subjects.length > 5 ? 11.5 : 12.5;
  return `<div class="rm-p-sheet" style="font-size:${fontSize}px">
    <div class="rm-p-head">
      ${set.showInst ? `<h1>${esc(data.instName || db.settings.name || '')}</h1>
      <p>${esc(data.instAddress || db.settings.address || '')}</p>` : ''}
      ${title ? `<h2>${esc(title)}</h2>` : ''}
      <p class="rm-p-meta">${esc(classLabel)} · তারিখ: ${esc(date)}</p>
    </div>
    <table class="rm-p-table">
      <thead><tr><th>রোল</th><th>দাখেলা</th><th>নাম</th>${head}
        <th>মোট</th><th>গড়</th><th>মেধাক্রম</th><th>প্রাপ্ত বিভাগ</th></tr></thead>
      <tbody>${bodyRows || `<tr><td colspan="${cols}" class="rm-p-c">ছাপার মতো সম্পূর্ণ ফলাফল নেই।</td></tr>`}
        <tr class="rm-p-full"><td></td><td></td><td><b>পূর্ণমান</b></td>
          ${set.subjects.map(s => `<td class="rm-p-c">${esc(rmBnVal(s.full))}</td>`).join('')}
          <td class="rm-p-c"><b>${esc(rmFmt(rmFullTotal()))}</b></td>
          <td class="rm-p-c">১০০%</td><td></td><td></td></tr>
        <tr class="rm-p-full"><td></td><td></td><td><b>পাস নাম্বার</b></td>
          ${set.subjects.map(s => `<td class="rm-p-c">${esc(rmBnVal(s.pass))}</td>`).join('')}
          <td></td><td></td><td></td><td></td></tr>
      </tbody>
    </table>
    ${set.showNotes ? `<div class="rm-p-notes"><span>${esc(set.noteLeft)}</span><span>${esc(set.noteRight)}</span></div>` : ''}
    <p class="rm-p-powered">© Powered by Habib IT Service</p>
  </div>`;
}
function rmPrintArea() {
  let area = document.getElementById('resultPrintArea');
  if (!area) {
    area = document.createElement('div');
    area.id = 'resultPrintArea';
    document.body.appendChild(area);
  }
  return area;
}
function rmPreview() {
  if (!rmSet().subjects.length) { toast('আগে বিষয় যোগ করুন'); return; }
  let modal = document.getElementById('rmPreviewModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'rmPreviewModal';
    modal.className = 'rm-preview-modal';
    document.body.appendChild(modal);
  }
  modal.innerHTML = `<div class="rm-preview-box">
      <div class="rm-preview-head"><b>লাইভ প্রিভিউ — প্রিন্টে এমন দেখাবে</b>
        <span>
          <button type="button" class="btn small rm-print-btn" onclick="rmPrint()">প্রিন্ট করুন</button>
          <button type="button" class="btn small ghost" onclick="rmClosePreview()">বন্ধ করুন</button>
        </span></div>
      <div class="rm-preview-body">${rmPrintHTML()}</div>
    </div>`;
  modal.classList.add('open');
}
function rmClosePreview() {
  const modal = document.getElementById('rmPreviewModal');
  if (modal) modal.classList.remove('open');
}
function rmPrint() {
  const set = rmSet();
  if (!set.subjects.length) { toast('আগে বিষয় যোগ করুন'); return; }
  const errors = rmValidate();
  if (errors.length && !confirm('কিছু তথ্য অসম্পূর্ণ: ' + errors[0]
      + '। তবু প্রিন্ট করবেন?')) return;
  if (rmDirty && !confirm('অসেভ করা পরিবর্তন আছে। প্রিন্টে খসড়ার নাম্বার '
      + 'আসবে, কিন্তু অভিভাবকের ফলাফল সেভ না করা পর্যন্ত বদলাবে না। '
      + 'প্রিন্ট করবেন?')) return;
  rmClosePreview();
  const area = rmPrintArea();
  area.className = set.orientation === 'landscape' ? 'print-landscape' : '';
  area.innerHTML = rmPrintHTML();
  document.body.classList.add('printing-result');
  const done = () => document.body.classList.remove('printing-result');
  window.addEventListener('afterprint', done, { once: true });
  setTimeout(done, 60000);
  window.print();
}
function rmExportBackup() {
  const blob = new Blob([JSON.stringify(rmData(), null, 2)],
    { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'jamiya-result-backup-'
    + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('ব্যাকআপ ফাইল ডাউনলোড হয়েছে ✔');
}
async function rmImportBackup(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const restored = rmNormalizeData(parsed);
    if (!confirm('ব্যাকআপের ' + bn(restored.sets.length)
        + 'টি সেট দিয়ে বর্তমান খসড়া বদলে দেবেন? সেভ না করা পর্যন্ত '
        + 'সার্ভারের ডেটা বদলাবে না।')) return;
    rmDraft = restored;
    rmMarkDirty();
    drawResultMgmt();
    toast('ব্যাকআপ ফিরে এসেছে — যাচাই করে সেভ করুন');
  } catch (e) {
    console.warn('result backup import failed', e);
    toast('ব্যাকআপ ফাইলটি পড়া যায়নি');
  }
}
/* ---- One student's own result page (name click) ---- */
function openStudentResult(id) {
  if (!db.students.some(s => s.id === id)) return;
  resultStudentId = id;
  openTab('result');
  drawStudentResultPage();
}
function closeStudentResult() {
  resultStudentId = null;
  drawResultMgmt();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function drawStudentResultPage() {
  const body = document.getElementById('resultBody');
  const st = db.students.find(s => s.id === resultStudentId);
  if (!body || !st) return;
  const set = rmSet();
  const manual = (set.manual[st.id] || '').trim();
  const generated = rmStatus(st) === 'complete'
    ? rmSummaryFor(st, rmMerits(rmGroupStudents())) : '';
  const shown = manual || generated || String(st.result || '').trim();
  const marksRows = set.subjects
    .filter(s => rmMark(st, s.id) !== '')
    .map(s => `<div class="fee-line"><span>${esc(s.name)}</span>
      <span class="amt">${esc(rmBnVal(rmMark(st, s.id)))}${s.full
        ? ' / ' + esc(rmBnVal(s.full)) : ''}</span></div>`)
    .join('');
  body.innerHTML = `
    <p class="row"><button class="btn small ghost" type="button"
      onclick="closeStudentResult()">← রেজাল্ট ম্যানেজমেন্টে ফিরুন</button></p>
    <div class="rm-savebar" id="rmSaveBar">${rmSaveBarHTML()}</div>
    <div class="card fee-head">
      ${st.photo ? `<img class="fee-photo" src="${esc(st.photo)}" alt="ছাত্রের ছবি">` : ''}
      <div>
        <h3 class="fee-name">${esc(st.name || 'ছাত্র')}</h3>
        <p class="meta">দাখেলা (আইডি): <b>${esc(bn(dakhilaOf(st)))}</b>
          ${st.jamat ? ' · জামাত: ' + esc(st.jamat) : ''}
          ${st.className ? ' · বিভাগ: ' + esc(st.className) : ''}</p>
        <p class="meta">${st.guardian ? 'অভিভাবক: ' + esc(st.guardian) : ''}${st.phone ? ' · ফোন: ' + esc(bn(st.phone)) : ''}</p>
        <p class="meta">সেট: ${esc(rmSetLabel(set))} · অবস্থা: ${esc(rmStatusLabel(st))}</p>
      </div>
    </div>
    <h3>অভিভাবক যা দেখবেন</h3>
    ${shown ? `<div class="card"><p class="result-text">${esc(shown)}</p>
      <p class="meta">${manual ? 'হাতে লেখা ফলাফল (নাম্বারের হিসাবের উপরে থাকবে)'
        : generated ? 'নাম্বার থেকে নিজে তৈরি' : 'আগের সেভ করা ফলাফল'}</p></div>`
      : '<div class="empty">ফলাফল এখনো দেওয়া হয়নি। সব বিষয়ের নাম্বার দিলে নিজে তৈরি হবে।</div>'}
    ${marksRows ? `<h3>বিষয়ভিত্তিক নাম্বার</h3>
      <div class="card">${marksRows}
      ${rmTotal(st) !== null ? `<div class="fee-line"><span><b>মোট</b></span>
        <span class="amt">${esc(rmFmt(rmTotal(st)))} / ${esc(rmFmt(rmFullTotal()))}</span></div>` : ''}
      </div>` : ''}
    <h3>হাতে লেখা ফলাফল (ঐচ্ছিক)</h3>
    <form class="form-card" onsubmit="return saveStudentResult(event)">
      <label>ফলাফল</label>
      <textarea id="studentResultText" rows="5"
        placeholder="খালি রাখলে নাম্বার থেকে তৈরি ফলাফল দেখাবে">${esc(manual)}</textarea>
      <p class="row">
        <button class="btn" type="submit">সেভ করুন</button>
        ${manual ? `<button class="btn ghost" type="button"
          onclick="clearStudentResult()">হাতে লেখা মুছুন</button>` : ''}
        ${marksRows || manual ? `<button class="btn danger" type="button"
          onclick="clearStudentMarks()">নাম্বারসহ সব মুছুন</button>` : ''}
      </p>
      <p class="meta">সেভ করলে এই সেটের সব পরিবর্তন সার্ভারে যাবে এবং অভিভাবক প্যানেলে ফলাফল দেখাবে। হাতে লেখা মুছলে নাম্বার থেকে তৈরি ফলাফল ফিরে আসবে।</p>
    </form>`;
}
function saveStudentResult(e) {
  e.preventDefault();
  const st = db.students.find(s => s.id === resultStudentId);
  if (!st) return false;
  const text = document.getElementById('studentResultText').value.trim();
  if (text) rmSet().manual[st.id] = text;
  else delete rmSet().manual[st.id];
  rmMarkDirty();
  rmSave().then(() => {
    if (!rmDirty) drawStudentResultPage();
  });
  return false;
}
function clearStudentResult() {
  const st = db.students.find(s => s.id === resultStudentId);
  if (!st || !confirm('হাতে লেখা ফলাফল মুছবেন? নাম্বার থেকে তৈরি ফলাফল দেখাবে।')) return;
  delete rmSet().manual[st.id];
  rmMarkDirty();
  rmSave().then(() => { if (!rmDirty) drawStudentResultPage(); });
}
function clearStudentMarks() {
  const st = db.students.find(s => s.id === resultStudentId);
  if (!st || !confirm('এই সেটে এই ছাত্রের সব নাম্বার ও হাতে লেখা ফলাফল মুছবেন?')) return;
  delete rmSet().marks[st.id];
  delete rmSet().manual[st.id];
  rmMarkDirty();
  rmSave().then(() => { if (!rmDirty) drawStudentResultPage(); });
}
