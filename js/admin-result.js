// Admin ফলাফল page (new simple layout, ordered 2026-12-28):
// students come from the admitted-student list; class is chosen from a
// dropdown; the exam and the subjects come from the syllabus; the
// table has only name / দাখেলা / ফলাফল যোগ করুন; tapping the button
// beside a name opens a popup to write that student's result and
// save it; results reach guardians only after পাবলিশ করুন.
//
// Drafts live in db.resultMgmt.simple (private, admin-only). Saving
// in the popup does NOT publish: publishing copies the saved results
// of the chosen class + exam onto each student record (st.result),
// which is what the guardian result page reads. Older result data
// (resultMgmt.original / manual) is left untouched.
let resultStudentId = null;
let resultClass = '';
let resultExam = '';
let resultPopupStudentId = null;

const rsBn = v => String(v).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const rsNum = v => {
  const n = parseFloat(String(v ?? '').replace(/[০-৯]/g,
    c => '০১২৩৪৫৬৭৮৯'.indexOf(c)));
  return Number.isFinite(n) ? n : null;
};

// Syllabus: exams and subjects per division. Stored in
// db.resultMgmt.simple.syllabus once saved, so later edits to the
// stored syllabus win over these defaults.
const RS_DEFAULT_SYLLABUS = {
  exams: ['প্রথম সাময়িক পরীক্ষা', 'দ্বিতীয় সাময়িক পরীক্ষা',
    'বার্ষিক পরীক্ষা', 'বেফাক কেন্দ্রীয় পরীক্ষা'],
  subjects: {
    'নূরানী বিভাগ': ['কুরআন', 'বাংলা', 'আরবী', 'গণিত', 'ইংরেজি', 'দীনিয়াত'],
    'হিফজ বিভাগ': ['হিফজ ও তিলাওয়াত', 'তাজবীদ', 'মাসায়েল'],
    'কিতাব বিভাগ': ['কুরআন', 'হাদীস', 'ফিকহ', 'আরবী ব্যাকরণ', 'বাংলা'],
    'দাওরায়ে হাদীস': ['বুখারী শরীফ', 'মুসলিম শরীফ', 'তিরমিযী শরীফ',
      'আবু দাউদ শরীফ', 'নাসায়ী শরীফ', 'ইবনে মাজাহ শরীফ']
  },
  fallbackSubjects: ['কুরআন', 'বাংলা', 'আরবী', 'গণিত', 'দীনিয়াত']
};

function rsData() {
  if (!db.resultMgmt || typeof db.resultMgmt !== 'object')
    db.resultMgmt = {};
  const simple = db.resultMgmt.simple;
  if (!simple || typeof simple !== 'object')
    db.resultMgmt.simple = { syllabus: null, entries: {} };
  if (!db.resultMgmt.simple.entries ||
      typeof db.resultMgmt.simple.entries !== 'object')
    db.resultMgmt.simple.entries = {};
  return db.resultMgmt.simple;
}
function rsSyllabus() {
  const saved = rsData().syllabus;
  if (saved && Array.isArray(saved.exams) && saved.exams.length &&
      saved.subjects && typeof saved.subjects === 'object')
    return saved;
  return RS_DEFAULT_SYLLABUS;
}
// Admitted students only (ভর্তি সম্পন্ন); a cancelled record never shows.
function rsStudents() {
  return (db.students || []).filter(st => st &&
    (!st.status || st.status === 'ভর্তি সম্পন্ন'));
}
// শ্রেণী = division + jamat, so the same jamat name in two divisions
// never mixes. Students without a jamat fall back to their division.
function rsClassOf(st) {
  return [st.className || '', st.jamat || st.className || ''].join('|');
}
function rsClassLabel(cls) {
  const [division, jamat] = String(cls || '').split('|');
  return jamat && division && jamat !== division
    ? jamat + ' · ' + division : (jamat || division || '');
}
function rsClasses() {
  const seen = [];
  for (const st of rsStudents()) {
    const cls = rsClassOf(st);
    if (cls !== '|' && !seen.some(x => x.value === cls))
      seen.push({ value: cls, division: st.className || '',
        jamat: st.jamat || st.className || '' });
  }
  return seen;
}
function rsSubjectsFor(cls) {
  const syllabus = rsSyllabus();
  const info = rsClasses().find(x => x.value === cls) || {};
  const list = syllabus.subjects[cls] || syllabus.subjects[info.jamat] ||
    syllabus.subjects[info.division] ||
    syllabus.fallbackSubjects || RS_DEFAULT_SYLLABUS.fallbackSubjects;
  return [...new Set((list || []).map(s => String(s).trim()).filter(Boolean))];
}
function rsKey(studentId) {
  return [resultClass, resultExam, studentId].join('|');
}
function rsEntry(studentId) {
  return rsData().entries[rsKey(studentId)] || null;
}
function rsClassStudents() {
  return rsStudents()
    .filter(st => rsClassOf(st) === resultClass)
    .sort((a, b) => String(a.dakhila || '').localeCompare(
      String(b.dakhila || ''), 'en', { numeric: true }));
}

function drawAdminResult() {
  const body = document.getElementById('resultBody');
  if (!body) return;
  const classes = rsClasses();
  if (!classes.some(x => x.value === resultClass))
    resultClass = classes.length ? classes[0].value : '';
  const exams = rsSyllabus().exams;
  if (!exams.includes(resultExam)) resultExam = exams[0] || '';
  const subjects = rsSubjectsFor(resultClass);
  const rows = rsClassStudents();
  const saved = rows.filter(st => rsEntry(st.id));
  const published = saved.filter(st => rsEntry(st.id).publishedAt);
  const opt = (v, label, cur) =>
    `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
  body.innerHTML = `
    <h3>ফলাফল</h3>
    <div class="form-card rs-tools">
      <div class="form-grid">
        <div><label>শ্রেণী</label>
          <select id="rsClass" onchange="rsClassChange(this.value)">
            ${classes.length ? classes.map(x => opt(x.value,
              rsClassLabel(x.value), resultClass)).join('')
              : '<option value="">শ্রেণী নেই</option>'}
          </select></div>
        <div><label>পরীক্ষা (সিলেবাস থেকে)</label>
          <select id="rsExam" onchange="rsExamChange(this.value)">
            ${exams.map(e => opt(e, e, resultExam)).join('')}
          </select></div>
      </div>
      <p class="rs-subjects"><b>বিষয় (সিলেবাস থেকে):</b>
        ${subjects.length ? subjects.map(s =>
          `<span class="tag">${esc(s)}</span>`).join(' ')
          : 'বিষয় নেই'}</p>
      <details class="rs-syllabus-edit">
        <summary>সিলেবাস বদলান (পরীক্ষা ও এই শ্রেণীর বিষয়)</summary>
        <div class="form-grid">
          <div><label for="rsExamsEdit">পরীক্ষা — প্রতি লাইনে একটি</label>
            <textarea id="rsExamsEdit" rows="4">${esc(exams.join('\n'))}</textarea></div>
          <div><label for="rsSubjectsEdit">বিষয় — প্রতি লাইনে একটি</label>
            <textarea id="rsSubjectsEdit" rows="4">${esc(subjects.join('\n'))}</textarea></div>
        </div>
        <button class="btn small" type="button"
          onclick="rsSaveSyllabus()">সিলেবাস সেভ করুন</button>
      </details>
      <div class="rs-publish-row">
        <span class="meta">${rsBn(rows.length)} জন ছাত্র ·
          ${rsBn(saved.length)} জনের ফলাফল সেভ ·
          ${rsBn(published.length)} জন পাবলিশ</span>
        <button class="btn rs-publish" type="button"
          ${saved.length ? '' : 'disabled'}
          onclick="rsPublish()">পাবলিশ করুন</button>
      </div>
    </div>
    ${rows.length ? `<div class="rs-table-wrap"><table class="rs-table">
      <thead><tr><th>ছাত্রের নাম</th><th>দাখেলা</th>
        <th>ফলাফল যোগ করুন</th></tr></thead>
      <tbody>${rows.map(st => {
        const entry = rsEntry(st.id);
        return `<tr>
          <td class="rs-name"><b>${esc(st.name || '')}</b>
            ${entry ? `<small>${entry.publishedAt
              ? 'পাবলিশ হয়েছে' : 'সেভ আছে, পাবলিশ হয়নি'}</small>` : ''}</td>
          <td class="rs-dakhila">${esc(st.dakhila || '—')}</td>
          <td><button class="btn small ${entry ? 'ghost' : ''}" type="button"
            onclick="rsOpenPopup('${idArg(st.id)}')">
            ${entry ? 'ফলাফল এডিট করুন' : 'ফলাফল যোগ করুন'}</button></td>
        </tr>`;
      }).join('')}</tbody></table></div>`
      : '<div class="empty">এই শ্রেণীতে ভর্তি হওয়া ছাত্র নেই।</div>'}
    <div id="rsPopup"></div>`;
  if (resultPopupStudentId) rsRenderPopup();
}

function rsClassChange(v) { resultClass = v; drawAdminResult(); }
function rsExamChange(v) { resultExam = v; drawAdminResult(); }

// The syllabus itself is admin data on the server: exam list plus
// subjects for the chosen class. Defaults only seed the first use.
async function rsSaveSyllabus() {
  const lines = id => ((document.getElementById(id) || {}).value || '')
    .split('\n').map(v => v.trim()).filter(Boolean);
  const exams = [...new Set(lines('rsExamsEdit'))];
  const subjects = [...new Set(lines('rsSubjectsEdit'))];
  if (!exams.length) { toast('কমপক্ষে একটি পরীক্ষা লিখুন'); return; }
  if (!subjects.length) { toast('কমপক্ষে একটি বিষয় লিখুন'); return; }
  const data = rsData();
  const before = JSON.stringify(data.syllabus || null);
  const current = rsSyllabus();
  data.syllabus = { exams,
    subjects: { ...(current.subjects || {}), [resultClass]: subjects },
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
  if (!exams.includes(resultExam)) resultExam = exams[0];
  drawAdminResult();
  toast('সিলেবাস সেভ হয়েছে ✔');
}

// Popup: write this student's result (subject marks from the
// syllabus + optional written result), then সেভ করুন.
function rsOpenPopup(id) {
  if (!rsStudents().some(st => st.id === id)) return;
  resultPopupStudentId = id;
  rsRenderPopup();
  const first = document.querySelector('#rsPopup input, #rsPopup textarea');
  if (first) first.focus();
}
function rsClosePopup() {
  resultPopupStudentId = null;
  const box = document.getElementById('rsPopup');
  if (box) box.innerHTML = '';
  document.body.classList.remove('rs-pop-open');
}
function rsRenderPopup() {
  const box = document.getElementById('rsPopup');
  const st = rsStudents().find(s => s.id === resultPopupStudentId);
  if (!box || !st) return;
  const entry = rsEntry(st.id) || { marks: {}, text: '' };
  const subjects = rsSubjectsFor(resultClass);
  document.body.classList.add('rs-pop-open');
  box.innerHTML = `
  <div class="rs-pop-back" onclick="if(event.target===this)rsClosePopup()">
    <div class="rs-pop" role="dialog" aria-modal="true"
      aria-label="ফলাফল যোগ করুন">
      <div class="rs-pop-head">
        <div><h3>${esc(st.name || '')}</h3>
          <p>দাখেলা: ${esc(st.dakhila || '—')} · ${esc(rsClassLabel(resultClass))}
            · ${esc(resultExam)}</p></div>
        <button class="rs-pop-close" type="button" aria-label="বন্ধ করুন"
          onclick="rsClosePopup()">✕</button>
      </div>
      <div class="rs-pop-body">
        ${subjects.map((s, i) => `
          <div class="rs-mark-row">
            <label for="rsMark${i}">${esc(s)}</label>
            <input id="rsMark${i}" data-subject="${esc(s)}"
              inputmode="decimal" placeholder="নম্বর"
              value="${esc(entry.marks && entry.marks[s] != null
                ? entry.marks[s] : '')}">
          </div>`).join('')}
        <label for="rsText">ফলাফল লিখুন (ঐচ্ছিক)</label>
        <textarea id="rsText" rows="3"
          placeholder="যেমন: মুমতাজ, মেধাক্রম ১">${esc(entry.text || '')}</textarea>
        <p class="meta">সেভ করলে ফলাফল জমা থাকবে।
          পাবলিশ করুন চাপলেই অভিভাবক দেখতে পাবে।</p>
      </div>
      <div class="rs-pop-actions">
        <button class="btn ghost" type="button"
          onclick="rsClosePopup()">বন্ধ করুন</button>
        <button class="btn" type="button"
          onclick="rsSavePopup()">সেভ করুন</button>
      </div>
    </div>
  </div>`;
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && resultPopupStudentId) rsClosePopup();
});

function rsSummary(entry) {
  const parts = [entry.exam];
  const marks = Object.entries(entry.marks || {})
    .filter(([, v]) => rsNum(v) !== null);
  if (marks.length) {
    const total = marks.reduce((a, [, v]) => a + rsNum(v), 0);
    parts.push(marks.map(([s, v]) => s + ' ' + rsBn(v)).join(', '));
    parts.push('মোট ' + rsBn(total) +
      ' · গড় ' + rsBn((total / marks.length).toFixed(2)));
  }
  if (entry.text) parts.push(entry.text);
  return parts.filter(Boolean).join(' — ');
}

async function rsSavePopup() {
  const st = rsStudents().find(s => s.id === resultPopupStudentId);
  if (!st) return;
  const marks = {};
  let badMark = '';
  document.querySelectorAll('#rsPopup [data-subject]').forEach(input => {
    const v = input.value.trim();
    if (v === '') return;
    const n = rsNum(v);
    if (n === null || n < 0 || String(n) !==
        v.replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c)))
      badMark = input.dataset.subject;
    else marks[input.dataset.subject] = String(n);
  });
  if (badMark) { toast(badMark + ' — ঠিক নম্বর লিখুন'); return; }
  const text = (document.getElementById('rsText') || {}).value || '';
  if (!Object.keys(marks).length && !text.trim()) {
    toast('নম্বর বা ফলাফল লিখুন');
    return;
  }
  const key = rsKey(st.id);
  const old = rsData().entries[key] || {};
  const before = JSON.stringify(rsData().entries[key] || null);
  rsData().entries[key] = {
    studentId: st.id, className: resultClass, exam: resultExam,
    marks, text: text.trim(), savedAt: new Date().toISOString(),
    publishedAt: old.publishedAt || ''
  };
  // A changed result must be published again to reach guardians.
  if (old.publishedAt &&
      rsSummary(old) !== rsSummary(rsData().entries[key]))
    rsData().entries[key].publishedAt = '';
  try {
    const r = saveDB(db);
    if (r) await r;
  } catch (e) {
    console.warn('result save failed', e);
    if (before === 'null') delete rsData().entries[key];
    else rsData().entries[key] = JSON.parse(before);
    toast('সেভ হয়নি, আবার চেষ্টা করুন');
    return;
  }
  rsClosePopup();
  drawAdminResult();
  toast('ফলাফল সেভ হয়েছে ✔');
}

// Publish: saved results of this class + exam go onto the student
// records, so guardians see them on their ফলাফল page.
async function rsPublish() {
  const rows = rsClassStudents().filter(st => rsEntry(st.id));
  if (!rows.length) { toast('আগে ফলাফল সেভ করুন'); return; }
  const missing = rsClassStudents().length - rows.length;
  if (!confirm(rsClassLabel(resultClass) + ' · ' + resultExam + '\n' +
      rsBn(rows.length) + ' জনের ফলাফল পাবলিশ হবে' +
      (missing > 0 ? ' (' + rsBn(missing) + ' জনের ফলাফল এখনো সেভ হয়নি)' : '') +
      '। পাবলিশ করবেন?')) return;
  const now = new Date().toISOString();
  const before = rows.map(st => ({ st, result: st.result,
    publishedAt: rsEntry(st.id).publishedAt || '' }));
  for (const st of rows) {
    const entry = rsEntry(st.id);
    st.result = rsSummary(entry);
    entry.publishedAt = now;
  }
  try {
    const r = saveDB(db);
    if (r) await r;
  } catch (e) {
    console.warn('result publish failed', e);
    for (const b of before) {
      b.st.result = b.result;
      rsEntry(b.st.id).publishedAt = b.publishedAt;
    }
    toast('পাবলিশ হয়নি, আবার চেষ্টা করুন');
    return;
  }
  drawAdminResult();
  toast('ফলাফল পাবলিশ হয়েছে ✔');
}

// Student More-info -> ফলাফল: open this page at that student's class.
function openStudentResult(id) {
  const st = rsStudents().find(s => s.id === id);
  if (!st) return;
  resultStudentId = id;
  resultClass = rsClassOf(st);
  openTab('result');
  drawAdminResult();
  resultStudentId = null;
}
