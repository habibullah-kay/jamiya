// Admin সিলেবাস page (redesigned 2026-12-29 at the owner's dictation):
// two-column tables (নাম | এডিট) for বিভাগ, শ্রেণী (জামাত), বিষয় and
// পরীক্ষা. Separate add buttons — বিভাগ যোগ করুন / শ্রেণী যোগ করুন /
// বিষয় যোগ করুন / পরীক্ষা যোগ করুন — open a popup with an empty input
// (শ্রেণীতে আগে বিভাগ বাছাই, বিষয়ে বিভাগ ও শ্রেণী বাছাই) and
// সেভ / বাতিল. এডিট opens a popup with সেভ / ডিলিট. No more writing
// one item per line in a single box. Every popup save goes straight
// to the server; the ফলাফল page reads exams and subjects from here.
//
// Stored in db.resultMgmt.simple.syllabus (private, admin-only):
// { exams: [...], divisions: [{ name, jamats: [{ name, subjects }] }],
//   subjects: { "বিভাগ|জামাত": [...], ... }, fallbackSubjects }
// The flat `subjects` map is kept in sync on save so older saved
// data and the result page fallback keep working.
let sylDraft = null;
let sylPop = null; // { mode:'add'|'edit', kind, di, ji, si, ei }
let sylSubDiv = 0; // বিষয় table filter: picked বিভাগ/শ্রেণী
let sylSubJamat = 0;

const sylClone = v => JSON.parse(JSON.stringify(v));
const sylKindLabel = { division: 'বিভাগ', jamat: 'শ্রেণী',
  subject: 'বিষয়', exam: 'পরীক্ষা' };
const sylKindOf = { division: 'বিভাগের', jamat: 'শ্রেণীর',
  subject: 'বিষয়ের', exam: 'পরীক্ষার' };

// First open: build the বিভাগ → শ্রেণী → বিষয় tree from what already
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

function sylClampFilter() {
  const divs = sylDraft ? sylDraft.divisions : [];
  sylSubDiv = Math.min(Math.max(sylSubDiv, 0),
    Math.max(divs.length - 1, 0));
  const jamats = divs[sylSubDiv] ? divs[sylSubDiv].jamats : [];
  sylSubJamat = Math.min(Math.max(sylSubJamat, 0),
    Math.max(jamats.length - 1, 0));
}

// One two-column table: নাম | এডিট. `rows` = [{ name, meta, edit }].
function sylTable(title, rows, emptyText) {
  return `<div class="syl-sec"><h4>${esc(title)}</h4>
    ${rows.length ? `<div class="syl-table-wrap"><table class="syl-table">
      <thead><tr><th>নাম</th><th>এডিট</th></tr></thead>
      <tbody>${rows.map(r => `<tr>
        <td><b>${esc(r.name)}</b>${r.meta
          ? `<small>${esc(r.meta)}</small>` : ''}</td>
        <td><button class="btn small ghost" type="button"
          onclick="${r.edit}">এডিট</button></td>
      </tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${esc(emptyText)}</div>`}
  </div>`;
}

function drawAdminSyllabus() {
  const body = document.getElementById('syllabusBody');
  if (!body) return;
  if (!sylDraft) sylDraft = sylSeed();
  sylClampFilter();
  const divs = sylDraft.divisions;
  const subDiv = divs[sylSubDiv];
  const subJamat = subDiv ? subDiv.jamats[sylSubJamat] : null;
  const opt = (name, i, sel) =>
    `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(name)}</option>`;
  const addBtn = kind =>
    `<button class="btn syl-add" type="button"
      onclick="sylOpenAdd('${kind}')">${sylKindLabel[kind]} যোগ করুন</button>`;
  body.innerHTML = `
    <h3>সিলেবাস</h3>
    <p class="meta">বিভাগ, শ্রেণী, বিষয় ও পরীক্ষা এখান থেকে যোগ ও
      এডিট করুন। ফলাফল পেজের পরীক্ষা ও বিষয় এখান থেকে আসবে।</p>
    <div class="syl-add-grid">
      ${addBtn('division')}${addBtn('jamat')}
      ${addBtn('subject')}${addBtn('exam')}
    </div>
    ${sylTable('বিভাগ', divs.map((d, di) => ({
      name: d.name,
      meta: rsBn(d.jamats.length) + 'টি শ্রেণী',
      edit: `sylOpenEdit('division',${di})`
    })), 'বিভাগ নেই। উপরে “বিভাগ যোগ করুন” চাপুন।')}
    ${sylTable('শ্রেণী', divs.flatMap((d, di) =>
      d.jamats.map((j, ji) => ({
        name: j.name,
        meta: d.name + ' · ' + rsBn((j.subjects || []).length) + 'টি বিষয়',
        edit: `sylOpenEdit('jamat',${di},${ji})`
      }))), 'শ্রেণী নেই। উপরে “শ্রেণী যোগ করুন” চাপুন।')}
    <div class="syl-sec"><h4>বিষয়</h4>
      ${divs.length ? `<div class="syl-filter">
        <div><label for="sylSubDivSel">বিভাগ</label>
          <select id="sylSubDivSel" onchange="sylPickSubDiv(this.value)">
            ${divs.map((d, i) => opt(d.name, i, sylSubDiv)).join('')}
          </select></div>
        <div><label for="sylSubJamatSel">শ্রেণী</label>
          <select id="sylSubJamatSel"
            onchange="sylPickSubJamat(this.value)">
            ${subDiv.jamats.length
              ? subDiv.jamats.map((j, i) => opt(j.name, i, sylSubJamat)).join('')
              : '<option value="0">শ্রেণী নেই</option>'}
          </select></div>
      </div>` : ''}
      ${subJamat ? sylTable('', (subJamat.subjects || []).map((s, si) => ({
        name: s, meta: '',
        edit: `sylOpenEdit('subject',${sylSubDiv},${sylSubJamat},${si})`
      })), 'এই শ্রেণীতে বিষয় নেই। উপরে “বিষয় যোগ করুন” চাপুন।')
        .replace('<h4></h4>', '')
        : '<div class="empty">বিষয় দেখতে আগে বিভাগ ও শ্রেণী যোগ করুন।</div>'}
    </div>
    ${sylTable('পরীক্ষা', sylDraft.exams.map((e, ei) => ({
      name: e, meta: '', edit: `sylOpenEdit('exam',0,0,0,${ei})`
    })), 'পরীক্ষা নেই। উপরে “পরীক্ষা যোগ করুন” চাপুন।')}
    <div id="sylPopup"></div>`;
  if (sylPop) sylRenderPopup();
}

function sylPickSubDiv(v) {
  sylSubDiv = Number(v) || 0;
  sylSubJamat = 0;
  drawAdminSyllabus();
}
function sylPickSubJamat(v) {
  sylSubJamat = Number(v) || 0;
  drawAdminSyllabus();
}

// ---- Popup: যোগ (সেভ/বাতিল) and এডিট (সেভ/ডিলিট) ----
function sylOpenAdd(kind) {
  if (!sylDraft) sylDraft = sylSeed();
  if ((kind === 'jamat' || kind === 'subject') &&
      !sylDraft.divisions.length) {
    toast('আগে বিভাগ যোগ করুন'); return;
  }
  if (kind === 'subject' &&
      !sylDraft.divisions.some(d => d.jamats.length)) {
    toast('আগে শ্রেণী যোগ করুন'); return;
  }
  sylPop = { mode: 'add', kind,
    di: kind === 'subject' ? sylSubDiv : 0,
    ji: kind === 'subject' ? sylSubJamat : 0, si: 0, ei: 0 };
  sylRenderPopup();
  sylFocusPopup();
}
function sylOpenEdit(kind, di, ji, si, ei) {
  // odi/oji remember where the row sits now; the popup pickers may
  // move di/ji to a different বিভাগ/শ্রেণী before saving.
  sylPop = { mode: 'edit', kind, di: di || 0, ji: ji || 0,
    odi: di || 0, oji: ji || 0, si: si || 0, ei: ei || 0 };
  sylRenderPopup();
  sylFocusPopup();
}
function sylFocusPopup() {
  const el = document.getElementById('sylPopName');
  if (el) el.focus();
}
function sylClosePopup() {
  sylPop = null;
  const box = document.getElementById('sylPopup');
  if (box) box.innerHTML = '';
  document.body.classList.remove('rs-pop-open');
}
function sylPopCurrentName() {
  const p = sylPop, divs = sylDraft.divisions;
  if (!p || p.mode !== 'edit') return '';
  if (p.kind === 'division') return (divs[p.di] || {}).name || '';
  if (p.kind === 'jamat')
    return ((divs[sylPopOrigDi()] || {}).jamats || [])
      [sylPopOrigJi()]?.name || '';
  if (p.kind === 'subject')
    return ((divs[sylPopOrigDi()] || {}).jamats || [])
      [sylPopOrigJi()]?.subjects?.[p.si] || '';
  return sylDraft.exams[p.ei] || '';
}
// বিভাগ বাছাই (শ্রেণী/বিষয়ে) আর শ্রেণী বাছাই (বিষয়ে) পপআপের ভিতরে।
function sylPopPickers() {
  const p = sylPop, divs = sylDraft.divisions;
  if (p.kind !== 'jamat' && p.kind !== 'subject') return '';
  const div = divs[p.di] || { jamats: [] };
  const opt = (name, i, sel) =>
    `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(name)}</option>`;
  let html = `<label for="sylPopDiv">বিভাগ বাছাই করুন</label>
    <select id="sylPopDiv" onchange="sylPopPickDiv(this.value)">
      ${divs.map((d, i) => opt(d.name, i, p.di)).join('')}
    </select>`;
  if (p.kind === 'subject') html += `
    <label for="sylPopJamat">শ্রেণী বাছাই করুন</label>
    <select id="sylPopJamat" onchange="sylPopPickJamat(this.value)">
      ${div.jamats.length
        ? div.jamats.map((j, i) => opt(j.name, i, p.ji)).join('')
        : '<option value="0">এই বিভাগে শ্রেণী নেই</option>'}
    </select>`;
  return html;
}
function sylPopPickDiv(v) {
  const nameEl = document.getElementById('sylPopName');
  const typed = nameEl ? nameEl.value : '';
  sylPop.di = Number(v) || 0;
  sylPop.ji = 0;
  sylRenderPopup(typed);
  sylFocusPopup();
}
function sylPopPickJamat(v) {
  sylPop.ji = Number(v) || 0;
}
function sylRenderPopup(typedName) {
  const box = document.getElementById('sylPopup');
  if (!box || !sylPop) return;
  const p = sylPop;
  const label = sylKindLabel[p.kind];
  const title = (p.mode === 'add' ? label + ' যোগ করুন'
    : label + ' এডিট করুন');
  const name = typedName != null ? typedName : sylPopCurrentName();
  document.body.classList.add('rs-pop-open');
  box.innerHTML = `
  <div class="rs-pop-back" onclick="if(event.target===this)sylClosePopup()">
    <div class="rs-pop" role="dialog" aria-modal="true"
      aria-label="${esc(title)}">
      <div class="rs-pop-head">
        <div><h3>${esc(title)}</h3></div>
        <button class="rs-pop-close" type="button" aria-label="বন্ধ করুন"
          onclick="sylClosePopup()">✕</button>
      </div>
      <div class="rs-pop-body syl-pop-body">
        ${sylPopPickers()}
        <label for="sylPopName">${esc(sylKindOf[p.kind])} নাম</label>
        <input id="sylPopName" value="${esc(name)}"
          placeholder="নাম লিখুন"
          onkeydown="if(event.key==='Enter')sylPopSave()">
      </div>
      <div class="rs-pop-actions">
        ${p.mode === 'add'
          ? `<button class="btn ghost" type="button"
              onclick="sylClosePopup()">বাতিল</button>`
          : `<button class="btn ghost syl-del" type="button"
              onclick="sylPopDelete()">ডিলিট</button>`}
        <button class="btn" type="button"
          onclick="sylPopSave()">সেভ করুন</button>
      </div>
    </div>
  </div>`;
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && sylPop) sylClosePopup();
});

// ---- Save / delete: validate, then persist the whole syllabus ----
async function sylPersist(next, msg) {
  const data = rsData();
  const beforeSyl = JSON.stringify(data.syllabus || null);
  const beforeDraft = sylDraft;
  // Flat map kept in sync for the result page fallback.
  const subjects = {};
  const jamatOwners = {};
  for (const div of next.divisions)
    for (const jamat of div.jamats)
      jamatOwners[jamat.name] = (jamatOwners[jamat.name] || 0) + 1;
  for (const div of next.divisions) {
    for (const jamat of div.jamats) {
      subjects[div.name + '|' + jamat.name] = [...(jamat.subjects || [])];
      if (jamatOwners[jamat.name] === 1)
        subjects[jamat.name] = [...(jamat.subjects || [])];
    }
    if (div.jamats.length) {
      const own = div.jamats.find(j => j.name === div.name) ||
        div.jamats[0];
      subjects[div.name] = [...(own.subjects || [])];
    }
  }
  const current = rsSyllabus();
  data.syllabus = { exams: [...next.exams],
    divisions: sylClone(next.divisions), subjects,
    fallbackSubjects: current.fallbackSubjects ||
      RS_DEFAULT_SYLLABUS.fallbackSubjects };
  sylDraft = next;
  try {
    const r = saveDB(db);
    if (r) await r;
  } catch (e) {
    console.warn('syllabus save failed', e);
    data.syllabus = JSON.parse(beforeSyl);
    sylDraft = beforeDraft;
    drawAdminSyllabus();
    toast('সেভ হয়নি, আবার চেষ্টা করুন');
    return false;
  }
  sylPop = null;
  drawAdminSyllabus();
  if (typeof drawAdminResult === 'function') drawAdminResult();
  toast(msg);
  return true;
}

async function sylPopSave() {
  const p = sylPop;
  if (!p) return;
  const nameEl = document.getElementById('sylPopName');
  const name = nameEl ? nameEl.value.trim() : '';
  const label = sylKindLabel[p.kind];
  if (!name) { toast(sylKindOf[p.kind] + ' নাম লিখুন'); sylFocusPopup(); return; }
  const next = sylClone(sylDraft);
  const divs = next.divisions;
  if (p.kind === 'division') {
    if (divs.some((d, i) => d.name === name &&
        !(p.mode === 'edit' && i === p.di))) {
      toast('“' + name + '” বিভাগ আগেই আছে'); return;
    }
    if (p.mode === 'add') divs.push({ name, jamats: [] });
    else divs[p.di].name = name;
  } else if (p.kind === 'jamat') {
    const target = divs[p.di];
    if (!target) { toast('বিভাগ বাছাই করুন'); return; }
    const sameDiv = p.mode === 'edit' && p.di === sylPopOrigDi();
    if (target.jamats.some((j, i) => j.name === name &&
        !(sameDiv && i === sylPopOrigJi()))) {
      toast('“' + name + '” শ্রেণী এই বিভাগে আগেই আছে'); return;
    }
    if (p.mode === 'add') target.jamats.push({ name, subjects: [] });
    else if (sameDiv) target.jamats[sylPopOrigJi()].name = name;
    else {
      const [moved] = divs[sylPopOrigDi()].jamats
        .splice(sylPopOrigJi(), 1);
      moved.name = name;
      target.jamats.push(moved);
    }
  } else if (p.kind === 'subject') {
    const targetDiv = divs[p.di];
    const target = targetDiv && targetDiv.jamats[p.ji];
    if (!target) { toast('বিভাগ ও শ্রেণী বাছাই করুন'); return; }
    const samePlace = p.mode === 'edit' &&
      p.di === sylPopOrigDi() && p.ji === sylPopOrigJi();
    if ((target.subjects || []).some((s, i) => s === name &&
        !(samePlace && i === p.si))) {
      toast('“' + name + '” বিষয় এই শ্রেণীতে আগেই আছে'); return;
    }
    if (p.mode === 'add') {
      target.subjects = [...(target.subjects || []), name];
      sylSubDiv = p.di; sylSubJamat = p.ji;
    } else if (samePlace) {
      target.subjects[p.si] = name;
      sylSubDiv = p.di; sylSubJamat = p.ji;
    } else {
      divs[sylPopOrigDi()].jamats[sylPopOrigJi()]
        .subjects.splice(p.si, 1);
      target.subjects = [...(target.subjects || []), name];
      sylSubDiv = p.di; sylSubJamat = p.ji;
    }
  } else { // exam
    if (next.exams.some((e, i) => e === name &&
        !(p.mode === 'edit' && i === p.ei))) {
      toast('“' + name + '” পরীক্ষা আগেই আছে'); return;
    }
    if (p.mode === 'add') next.exams.push(name);
    else next.exams[p.ei] = name;
  }
  await sylPersist(next, label + ' সেভ হয়েছে ✔');
}
// Where the edited row originally sits (popup pickers may have moved
// p.di/p.ji to the target). Stored when the popup opens.
function sylPopOrigDi() { return sylPop.odi != null ? sylPop.odi : sylPop.di; }
function sylPopOrigJi() { return sylPop.oji != null ? sylPop.oji : sylPop.ji; }

async function sylPopDelete() {
  const p = sylPop;
  if (!p || p.mode !== 'edit') return;
  const label = sylKindLabel[p.kind];
  const name = sylPopCurrentName();
  if (p.kind === 'exam' && sylDraft.exams.length <= 1) {
    toast('কমপক্ষে একটি পরীক্ষা থাকতে হবে'); return;
  }
  const extra = p.kind === 'division'
    ? ' এর সব শ্রেণী ও বিষয়ও মুছে যাবে।'
    : p.kind === 'jamat' ? ' এর সব বিষয়ও মুছে যাবে।' : '';
  if (!confirm('“' + name + '” ' + label + ' মুছে যাবে।' + extra +
      ' মুছবেন?')) return;
  const next = sylClone(sylDraft);
  if (p.kind === 'division') next.divisions.splice(p.di, 1);
  else if (p.kind === 'jamat')
    next.divisions[sylPopOrigDi()].jamats.splice(sylPopOrigJi(), 1);
  else if (p.kind === 'subject')
    next.divisions[sylPopOrigDi()].jamats[sylPopOrigJi()]
      .subjects.splice(p.si, 1);
  else next.exams.splice(p.ei, 1);
  await sylPersist(next, label + ' মুছে গেছে ✔');
}
