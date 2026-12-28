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

function drawAdminSyllabus() {
  const body = document.getElementById('syllabusBody');
  if (!body) return;
  if (!sylDraft) sylDraft = sylSeed();
  body.innerHTML = `
    <h3>সিলেবাস</h3>
    <p class="meta">বিভাগের অধীনে জামাত, জামাতের অধীনে বিষয়।
      ফলাফল পেজের পরীক্ষা ও বিষয় এখান থেকে আসবে।</p>
    <div class="form-card">
      <label for="sylExams">পরীক্ষা — প্রতি লাইনে একটি</label>
      <textarea id="sylExams" rows="4">${esc(sylDraft.exams.join('\n'))}</textarea>
    </div>
    ${sylDraft.divisions.map((div, di) => `
    <div class="form-card syl-div">
      <div class="syl-div-head">
        <div class="syl-grow">
          <label for="sylDiv${di}">বিভাগ</label>
          <input id="sylDiv${di}" data-syl-div="${di}"
            value="${esc(div.name)}" placeholder="বিভাগের নাম">
        </div>
        <button class="btn small ghost" type="button"
          onclick="sylDeleteDivision(${di})">বিভাগ মুছুন</button>
      </div>
      ${div.jamats.map((jamat, ji) => `
      <div class="syl-jamat">
        <div class="syl-div-head">
          <div class="syl-grow">
            <label for="sylJamat${di}-${ji}">জামাত</label>
            <input id="sylJamat${di}-${ji}" data-syl-jamat="${di}:${ji}"
              value="${esc(jamat.name)}" placeholder="জামাতের নাম">
          </div>
          <button class="btn small ghost" type="button"
            onclick="sylDeleteJamat(${di},${ji})">জামাত মুছুন</button>
        </div>
        <label for="sylSubjects${di}-${ji}">বিষয় — প্রতি লাইনে একটি</label>
        <textarea id="sylSubjects${di}-${ji}" rows="4"
          data-syl-subjects="${di}:${ji}">${esc((jamat.subjects || []).join('\n'))}</textarea>
      </div>`).join('')}
      <button class="btn small" type="button"
        onclick="sylAddJamat(${di})">+ জামাত যোগ করুন</button>
    </div>`).join('')}
    <div class="syl-actions">
      <button class="btn ghost" type="button"
        onclick="sylAddDivision()">+ বিভাগ যোগ করুন</button>
      <button class="btn syl-save" type="button"
        onclick="sylSave()">সিলেবাস সেভ করুন</button>
    </div>`;
}

// Read the boxes back into the draft so unsaved typing survives
// adding/removing a বিভাগ or জামাত.
function sylReadDraft() {
  if (!sylDraft) return;
  const examsEl = document.getElementById('sylExams');
  if (examsEl) sylDraft.exams = sylLines(examsEl.value);
  document.querySelectorAll('[data-syl-div]').forEach(el => {
    const div = sylDraft.divisions[Number(el.dataset.sylDiv)];
    if (div) div.name = el.value.trim();
  });
  document.querySelectorAll('[data-syl-jamat]').forEach(el => {
    const [di, ji] = el.dataset.sylJamat.split(':').map(Number);
    const jamat = sylDraft.divisions[di] &&
      sylDraft.divisions[di].jamats[ji];
    if (jamat) jamat.name = el.value.trim();
  });
  document.querySelectorAll('[data-syl-subjects]').forEach(el => {
    const [di, ji] = el.dataset.sylSubjects.split(':').map(Number);
    const jamat = sylDraft.divisions[di] &&
      sylDraft.divisions[di].jamats[ji];
    if (jamat) jamat.subjects = sylLines(el.value);
  });
}

function sylAddDivision() {
  sylReadDraft();
  sylDraft.divisions.push({ name: '',
    jamats: [{ name: '', subjects: [] }] });
  drawAdminSyllabus();
  const inputs = document.querySelectorAll('[data-syl-div]');
  if (inputs.length) inputs[inputs.length - 1].focus();
}
function sylAddJamat(di) {
  sylReadDraft();
  if (!sylDraft.divisions[di]) return;
  sylDraft.divisions[di].jamats.push({ name: '', subjects: [] });
  drawAdminSyllabus();
}
function sylDeleteDivision(di) {
  sylReadDraft();
  const div = sylDraft.divisions[di];
  if (!div) return;
  if (!confirm('“' + (div.name || 'নামহীন বিভাগ') +
      '” বিভাগ ও এর জামাত-বিষয় মুছে যাবে। মুছবেন?')) return;
  sylDraft.divisions.splice(di, 1);
  drawAdminSyllabus();
}
function sylDeleteJamat(di, ji) {
  sylReadDraft();
  const div = sylDraft.divisions[di];
  const jamat = div && div.jamats[ji];
  if (!jamat) return;
  if (!confirm('“' + (jamat.name || 'নামহীন জামাত') +
      '” জামাত ও এর বিষয় মুছে যাবে। মুছবেন?')) return;
  div.jamats.splice(ji, 1);
  drawAdminSyllabus();
}

async function sylSave() {
  sylReadDraft();
  const exams = sylLines(sylDraft.exams.join('\n'));
  if (!exams.length) { toast('কমপক্ষে একটি পরীক্ষা লিখুন'); return; }
  if (!sylDraft.divisions.length) {
    toast('কমপক্ষে একটি বিভাগ যোগ করুন'); return;
  }
  const divSeen = new Set();
  for (const div of sylDraft.divisions) {
    if (!div.name) { toast('বিভাগের নাম লিখুন'); return; }
    if (divSeen.has(div.name)) {
      toast('“' + div.name + '” বিভাগ দুইবার আছে'); return;
    }
    divSeen.add(div.name);
    if (!div.jamats.length) {
      toast('“' + div.name + '” বিভাগে জামাত যোগ করুন'); return;
    }
    const jamatSeen = new Set();
    for (const jamat of div.jamats) {
      if (!jamat.name) {
        toast('“' + div.name + '” বিভাগে জামাতের নাম লিখুন'); return;
      }
      if (jamatSeen.has(jamat.name)) {
        toast('“' + jamat.name + '” জামাত দুইবার আছে'); return;
      }
      jamatSeen.add(jamat.name);
      jamat.subjects = sylLines((jamat.subjects || []).join('\n'));
      if (!jamat.subjects.length) {
        toast('“' + jamat.name + '” জামাতের বিষয় লিখুন'); return;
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
