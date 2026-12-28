// Admin সিলেবাস page (ordered 2026-12-28): বিভাগ → বিভাগের অধীনে
// জামাত → জামাতের অধীনে বিষয়. The ফলাফল page no longer edits the
// syllabus; it reads the exam list and the subjects from here.
//
// Stored in db.resultMgmt.simple.syllabus (private, admin-only):
// { exams: [...], divisions: [{ name, jamats: [{ name, subjects }] }],
//   subjects: { "বিভাগ|জামাত": [...], ... }, fallbackSubjects }
// The flat `subjects` map is kept in sync on save so older saved
// data and the result page fallback keep working.
let sylDraft = null;
// Compact page (ordered 2026-12-28): বিভাগ ড্রপডাউন → জামাত
// ড্রপডাউন → ওই জামাতের বিষয়. Only the picked বিভাগ/জামাত shows,
// so the page stays short however many বিভাগ/জামাত there are.
let sylSelDiv = 0;
let sylSelJamat = 0;

const sylClone = v => JSON.parse(JSON.stringify(v));
const sylLines = v => [...new Set(String(v || '').split('\n')
  .map(s => s.trim()).filter(Boolean))];

// First open: build the বিভাগ → জামাত → বিষয় tree from what already
// exists — website divisions, admitted students' বিভাগ/জামাত, and
// any syllabus saved earlier from the ফলাফল page.
function sylSeed() {
  const syl = rsSyllabus();
  if (Array.isArray(syl.divisions) && syl.divisions.length)
    return { exams: [...(syl.exams || [])],
      divisions: sylClone(syl.divisions) };
  const subjects = syl.subjects || {};
  const students = rsStudents();
  const divNames = [];
  const addDiv = n => {
    n = String(n || '').trim();
    if (n && !divNames.includes(n)) divNames.push(n);
  };
  for (const s of db.sections || []) addDiv(s.name);
  for (const st of students) addDiv(st.className);
  for (const k of Object.keys(subjects))
    if (!k.includes('|')) addDiv(k);
  const divisions = divNames.map(name => {
    const jamatNames = [];
    const addJamat = n => {
      n = String(n || '').trim();
      if (n && !jamatNames.includes(n)) jamatNames.push(n);
    };
    for (const st of students)
      if ((st.className || '') === name) addJamat(st.jamat || st.className);
    for (const k of Object.keys(subjects)) {
      const [d, j] = k.split('|');
      if (d === name && j) addJamat(j);
    }
    if (!jamatNames.length) jamatNames.push(name);
    return { name, jamats: jamatNames.map(jamat => ({
      name: jamat,
      subjects: [...(subjects[name + '|' + jamat] || subjects[jamat] ||
        subjects[name] || syl.fallbackSubjects ||
        RS_DEFAULT_SYLLABUS.fallbackSubjects)]
    })) };
  });
  return { exams: [...(syl.exams || RS_DEFAULT_SYLLABUS.exams)],
    divisions };
}

function sylClampSel() {
  const divs = sylDraft ? sylDraft.divisions : [];
  sylSelDiv = Math.min(Math.max(sylSelDiv, 0), Math.max(divs.length - 1, 0));
  const jamats = divs[sylSelDiv] ? divs[sylSelDiv].jamats : [];
  sylSelJamat = Math.min(Math.max(sylSelJamat, 0),
    Math.max(jamats.length - 1, 0));
}

function drawAdminSyllabus() {
  const body = document.getElementById('syllabusBody');
  if (!body) return;
  if (!sylDraft) sylDraft = sylSeed();
  sylClampSel();
  const div = sylDraft.divisions[sylSelDiv];
  const jamat = div ? div.jamats[sylSelJamat] : null;
  const opt = (name, i, sel, kind) =>
    `<option value="${i}"${i === sel ? ' selected' : ''}>` +
    `${esc(name || 'নামহীন ' + kind)}</option>`;
  body.innerHTML = `
    <h3>সিলেবাস</h3>
    <p class="meta">বিভাগ ও জামাত বাছাই করুন, ওই জামাতের বিষয়
      দেখাবে। ফলাফল পেজের পরীক্ষা ও বিষয় এখান থেকে আসবে।</p>
    <div class="form-card">
      <label for="sylExams">পরীক্ষা — প্রতি লাইনে একটি</label>
      <textarea id="sylExams" rows="3">${esc(sylDraft.exams.join('\n'))}</textarea>
      <label for="sylDivSelect">বিভাগ</label>
      <select id="sylDivSelect" onchange="sylPickDivision(this.value)">
        ${sylDraft.divisions.map((d, i) =>
          opt(d.name, i, sylSelDiv, 'বিভাগ')).join('')}
      </select>
      ${div ? `
      <label for="sylDivName">বিভাগের নাম</label>
      <input id="sylDivName" value="${esc(div.name)}"
        placeholder="বিভাগের নাম">
      <div class="syl-btns">
        <button class="btn small ghost" type="button"
          onclick="sylAddDivision()">+ নতুন বিভাগ</button>
        <button class="btn small ghost" type="button"
          onclick="sylDeleteDivision()">বিভাগ মুছুন</button>
      </div>
      <label for="sylJamatSelect">জামাত</label>
      <select id="sylJamatSelect" onchange="sylPickJamat(this.value)">
        ${div.jamats.map((j, i) =>
          opt(j.name, i, sylSelJamat, 'জামাত')).join('')}
      </select>
      ${jamat ? `
      <label for="sylJamatName">জামাতের নাম</label>
      <input id="sylJamatName" value="${esc(jamat.name)}"
        placeholder="জামাতের নাম">
      <div class="syl-btns">
        <button class="btn small ghost" type="button"
          onclick="sylAddJamat()">+ নতুন জামাত</button>
        <button class="btn small ghost" type="button"
          onclick="sylDeleteJamat()">জামাত মুছুন</button>
      </div>
      <label for="sylSubjects">বিষয় — প্রতি লাইনে একটি</label>
      <textarea id="sylSubjects" rows="5">${esc((jamat.subjects || []).join('\n'))}</textarea>
      ` : `
      <p class="meta">এই বিভাগে জামাত নেই।</p>
      <div class="syl-btns">
        <button class="btn small ghost" type="button"
          onclick="sylAddJamat()">+ নতুন জামাত</button>
      </div>`}
      ` : `
      <p class="meta">বিভাগ নেই।</p>
      <div class="syl-btns">
        <button class="btn small ghost" type="button"
          onclick="sylAddDivision()">+ নতুন বিভাগ</button>
      </div>`}
      <button class="btn syl-save" type="button"
        onclick="sylSave()">সিলেবাস সেভ করুন</button>
    </div>`;
}

// Read the boxes back into the draft so unsaved typing survives
// picking another বিভাগ/জামাত or adding/removing one. Only the
// picked বিভাগ/জামাত is on screen, so only it is read.
function sylReadDraft() {
  if (!sylDraft) return;
  const examsEl = document.getElementById('sylExams');
  if (examsEl) sylDraft.exams = sylLines(examsEl.value);
  const div = sylDraft.divisions[sylSelDiv];
  if (!div) return;
  const divEl = document.getElementById('sylDivName');
  if (divEl) div.name = divEl.value.trim();
  const jamat = div.jamats[sylSelJamat];
  if (!jamat) return;
  const jamatEl = document.getElementById('sylJamatName');
  if (jamatEl) jamat.name = jamatEl.value.trim();
  const subjectsEl = document.getElementById('sylSubjects');
  if (subjectsEl) jamat.subjects = sylLines(subjectsEl.value);
}

function sylPickDivision(value) {
  sylReadDraft();
  sylSelDiv = Number(value) || 0;
  sylSelJamat = 0;
  drawAdminSyllabus();
}
function sylPickJamat(value) {
  sylReadDraft();
  sylSelJamat = Number(value) || 0;
  drawAdminSyllabus();
}
function sylAddDivision() {
  sylReadDraft();
  sylDraft.divisions.push({ name: '',
    jamats: [{ name: '', subjects: [] }] });
  sylSelDiv = sylDraft.divisions.length - 1;
  sylSelJamat = 0;
  drawAdminSyllabus();
  const el = document.getElementById('sylDivName');
  if (el) el.focus();
}
function sylAddJamat() {
  sylReadDraft();
  const div = sylDraft.divisions[sylSelDiv];
  if (!div) return;
  div.jamats.push({ name: '', subjects: [] });
  sylSelJamat = div.jamats.length - 1;
  drawAdminSyllabus();
  const el = document.getElementById('sylJamatName');
  if (el) el.focus();
}
function sylDeleteDivision() {
  sylReadDraft();
  const div = sylDraft.divisions[sylSelDiv];
  if (!div) return;
  if (!confirm('“' + (div.name || 'নামহীন বিভাগ') +
      '” বিভাগ ও এর জামাত-বিষয় মুছে যাবে। মুছবেন?')) return;
  sylDraft.divisions.splice(sylSelDiv, 1);
  sylSelJamat = 0;
  drawAdminSyllabus();
}
function sylDeleteJamat() {
  sylReadDraft();
  const div = sylDraft.divisions[sylSelDiv];
  const jamat = div && div.jamats[sylSelJamat];
  if (!jamat) return;
  if (!confirm('“' + (jamat.name || 'নামহীন জামাত') +
      '” জামাত ও এর বিষয় মুছে যাবে। মুছবেন?')) return;
  div.jamats.splice(sylSelJamat, 1);
  drawAdminSyllabus();
}

async function sylSave() {
  sylReadDraft();
  const exams = sylLines(sylDraft.exams.join('\n'));
  if (!exams.length) { toast('কমপক্ষে একটি পরীক্ষা লিখুন'); return; }
  if (!sylDraft.divisions.length) {
    toast('কমপক্ষে একটি বিভাগ যোগ করুন'); return;
  }
  // On a problem, jump the dropdowns to that বিভাগ/জামাত so the
  // admin sees exactly what to fix (only one shows at a time now).
  const sylFail = (di, ji, msg) => {
    sylSelDiv = di; sylSelJamat = ji;
    drawAdminSyllabus();
    toast(msg);
  };
  const divSeen = new Set();
  for (let di = 0; di < sylDraft.divisions.length; di++) {
    const div = sylDraft.divisions[di];
    if (!div.name) { sylFail(di, 0, 'বিভাগের নাম লিখুন'); return; }
    if (divSeen.has(div.name)) {
      sylFail(di, 0, '“' + div.name + '” বিভাগ দুইবার আছে'); return;
    }
    divSeen.add(div.name);
    if (!div.jamats.length) {
      sylFail(di, 0, '“' + div.name + '” বিভাগে জামাত যোগ করুন');
      return;
    }
    const jamatSeen = new Set();
    for (let ji = 0; ji < div.jamats.length; ji++) {
      const jamat = div.jamats[ji];
      if (!jamat.name) {
        sylFail(di, ji,
          '“' + div.name + '” বিভাগে জামাতের নাম লিখুন');
        return;
      }
      if (jamatSeen.has(jamat.name)) {
        sylFail(di, ji, '“' + jamat.name + '” জামাত দুইবার আছে');
        return;
      }
      jamatSeen.add(jamat.name);
      jamat.subjects = sylLines((jamat.subjects || []).join('\n'));
      if (!jamat.subjects.length) {
        sylFail(di, ji, '“' + jamat.name + '” জামাতের বিষয় লিখুন');
        return;
      }
    }
  }
  // Flat map kept in sync for the result page fallback.
  const subjects = {};
  const jamatOwners = {};
  for (const div of sylDraft.divisions)
    for (const jamat of div.jamats)
      jamatOwners[jamat.name] = (jamatOwners[jamat.name] || 0) + 1;
  for (const div of sylDraft.divisions) {
    for (const jamat of div.jamats) {
      subjects[div.name + '|' + jamat.name] = [...jamat.subjects];
      if (jamatOwners[jamat.name] === 1)
        subjects[jamat.name] = [...jamat.subjects];
    }
    const own = div.jamats.find(j => j.name === div.name) || div.jamats[0];
    subjects[div.name] = [...own.subjects];
  }
  const data = rsData();
  const before = JSON.stringify(data.syllabus || null);
  const current = rsSyllabus();
  data.syllabus = { exams, divisions: sylClone(sylDraft.divisions),
    subjects,
    fallbackSubjects: current.fallbackSubjects ||
      RS_DEFAULT_SYLLABUS.fallbackSubjects };
  try {
    const r = saveDB(db);
    if (r) await r;
  } catch (e) {
    console.warn('syllabus save failed', e);
    data.syllabus = JSON.parse(before);
    toast('সিলেবাস সেভ হয়নি, আবার চেষ্টা করুন');
    return;
  }
  sylDraft = { exams: [...exams],
    divisions: sylClone(sylDraft.divisions) };
  drawAdminSyllabus();
  if (typeof drawAdminResult === 'function') drawAdminResult();
  toast('সিলেবাস সেভ হয়েছে ✔');
}
