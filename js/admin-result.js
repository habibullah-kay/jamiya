// Admin result management (menu -> ফলাফল): design from the user's
// own "রেজাল্ট ম্যানেজমেন্ট" module — subjects, grade scale, merit
// limit, subject merge, marks table, full/pass rows, print.
// Rows are real students (বিভাগ/জামাত filter); data lives on the
// server in db.resultMgmt (private, admin only). Saving writes a
// summary into st.result for the guardian result page. Name click
// opens that student's own result page.
let resultStudentId = null; // open student's result page, or null = table
let resultQuery = '';
let rmEditingSubjectId = null;
let rmMergeOpen = false;
let rmDirty = false;
const RM_DEFAULT_GRADES =
  '80=মুমতাজ, 70=জায়্যিদ জিদ্দান, 60=জায়্যিদ, 50=মকবুল, 0=রাসিব';
function rmData() {
  if (!db.resultMgmt || typeof db.resultMgmt !== 'object') db.resultMgmt = {};
  const rm = db.resultMgmt;
  if (!Array.isArray(rm.subjects)) rm.subjects = [];
  if (!Array.isArray(rm.mergeGroups)) rm.mergeGroups = [];
  if (!rm.marks || typeof rm.marks !== 'object') rm.marks = {};
  if (typeof rm.examName !== 'string') rm.examName = '';
  if (typeof rm.section !== 'string') rm.section = '';
  if (typeof rm.jamat !== 'string') rm.jamat = '';
  if (typeof rm.gradeSetting !== 'string' || !rm.gradeSetting.trim())
    rm.gradeSetting = RM_DEFAULT_GRADES;
  if (!Number.isFinite(Number(rm.maxMeritRank))) rm.maxMeritRank = 10;
  if (typeof rm.noteLeft !== 'string') rm.noteLeft = '';
  if (typeof rm.noteRight !== 'string') rm.noteRight = '';
  if (rm.orientation !== 'landscape') rm.orientation = 'portrait';
  return rm;
}
const rmNum = v => {
  const n = parseFloat(String(v ?? '').replace(/[০-৯]/g,
    c => '০১২৩৪৫৬৭৮৯'.indexOf(c)));
  return Number.isFinite(n) ? n : null;
};
const rmFmt = n => bn(Number.isInteger(n) ? n : Number(n.toFixed(2)));
function rmMark(st, subjectId) {
  const rm = rmData();
  const m = rm.marks[st.id];
  return m && m[subjectId] !== undefined ? String(m[subjectId]) : '';
}
function rmHasMarks(st) {
  return rmData().subjects.some(s => rmMark(st, s.id).trim() !== '');
}
function rmTotal(st) {
  return rmData().subjects.reduce((sum, s) => {
    const v = rmNum(rmMark(st, s.id));
    return sum + (v === null ? 0 : v);
  }, 0);
}
function rmValidMergeGroups() {
  const rm = rmData();
  const live = new Set(rm.subjects.map(s => s.id));
  const used = new Set();
  const out = [];
  for (const g of rm.mergeGroups) {
    const ids = (g.ids || []).filter(id => live.has(id) && !used.has(id));
    if (ids.length >= 2) {
      ids.forEach(id => used.add(id));
      out.push({ ids, method: g.method === 'sum' ? 'sum' : 'avg' });
    }
  }
  return out;
}
// Average like the module: merged subjects count as one (their
// average, or their sum when the group method is "sum").
function rmAverage(st) {
  const rm = rmData();
  if (!rm.subjects.length) return null;
  const groups = rmValidMergeGroups();
  if (!groups.length) return rmTotal(st) / rm.subjects.length;
  const inGroup = new Set();
  let sum = 0, count = 0;
  for (const g of groups) {
    let t = 0;
    for (const id of g.ids) { inGroup.add(id); t += rmNum(rmMark(st, id)) || 0; }
    sum += g.method === 'sum' ? t : t / g.ids.length;
    count++;
  }
  for (const s of rm.subjects) {
    if (inGroup.has(s.id)) continue;
    sum += rmNum(rmMark(st, s.id)) || 0;
    count++;
  }
  return count ? sum / count : null;
}
function rmGradeRules() {
  return rmData().gradeSetting.split(/[,\n]/).map(item => {
    const parts = item.split('=');
    if (parts.length < 2) return null;
    const t = rmNum(parts[0]);
    const name = parts.slice(1).join('=').trim();
    return t === null || !name ? null : { t, name };
  }).filter(Boolean).sort((a, b) => b.t - a.t);
}
function rmDivision(st) {
  if (!rmHasMarks(st)) return '';
  const avg = rmAverage(st);
  if (avg === null) return '';
  const rule = rmGradeRules().find(r => avg >= r.t);
  return rule ? rule.name : '';
}
function rmFailed(st) {
  return rmData().subjects.some(s => {
    const pass = rmNum(s.pass), mark = rmNum(rmMark(st, s.id));
    return pass !== null && mark !== null && mark < pass;
  });
}
// Merit ranks within the chosen বিভাগ/জামাত group; equal totals
// share a rank; only the first maxMeritRank ranks are shown.
function rmMerits(list) {
  const rm = rmData();
  const ranked = list.filter(st => rm.subjects.length && rmHasMarks(st))
    .map(st => ({ st, total: rmTotal(st) }))
    .sort((a, b) => b.total - a.total);
  const map = new Map();
  let prev = null, rank = 0;
  ranked.forEach((item, i) => {
    if (i === 0 || item.total !== prev) { rank = i + 1; prev = item.total; }
    if (Number(rm.maxMeritRank) > 0 && rank <= Number(rm.maxMeritRank))
      map.set(item.st.id, rank);
  });
  return map;
}
function rmGroupStudents() {
  const rm = rmData();
  return sortedStudents().filter(st =>
    (!rm.section || st.className === rm.section)
    && (!rm.jamat || st.jamat === rm.jamat));
}
function rmVisibleStudents(group) {
  const q = resultQuery.trim().toLowerCase()
    .replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c));
  if (!q) return group;
  return group.filter(st => [st.dakhila, st.name, st.nameEn, st.jamat]
    .some(v => String(v || '').toLowerCase()
      .replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c)).includes(q)));
}
function drawAdminResult() {
  const body = document.getElementById('resultBody');
  if (!body) return;
  if (resultStudentId && db.students.some(s => s.id === resultStudentId))
    drawStudentResultPage();
  else { resultStudentId = null; drawResultMgmt(); }
}
function rmGradeBarHTML() {
  const rules = rmGradeRules();
  const n = rules.length;
  if (!n) return '<p class="meta">গ্রেড স্কেল খালি — নিচে গ্রেড যোগ করুন।</p>';
  let html = '<div class="rm-gbar" role="img" aria-label="গ্রেড স্কেল">';
  for (let k = n - 1; k >= 0; k--) {
    const r = rules[k];
    const pct = n > 1 ? Math.round(100 * (1 - k / (n - 1))) : 100;
    html += `<div class="rm-gstep" title="${esc(r.name)}: গড় ${esc(rmFmt(r.t))} বা তার বেশি">
      <span class="rm-gtop">${esc(rmFmt(r.t))}+</span>
      <div class="rm-gblock" style="height:${44 + (n - 1 - k) * 26}px;
        background:color-mix(in srgb,#c79a3b ${pct}%,#0f5c4d);
        ${k < n / 2 ? 'color:#1b1405' : ''}">${esc(r.name)}</div></div>`;
  }
  return html + '</div>';
}
function rmGradeRowsHTML() {
  const rules = rmGradeRules();
  return rules.map((r, i) => `<div class="rm-grow">
      <span>গড় ≥</span>
      <input class="rm-g-t" type="number" min="0" max="100" inputmode="decimal"
        value="${esc(r.t)}" aria-label="নূন্যতম গড়" oninput="rmGradeInput()">
      <span>→</span>
      <input class="rm-g-n" type="text" value="${esc(r.name)}"
        placeholder="বিভাগের নাম" aria-label="বিভাগের নাম" oninput="rmGradeInput()">
      <button type="button" class="btn small danger" aria-label="গ্রেড মুছুন"
        onclick="rmDeleteGrade(${i})">মুছুন</button>
    </div>`).join('');
}
function rmMergeHTML() {
  const rm = rmData();
  const valid = rmValidMergeGroups().length;
  const groups = rm.mergeGroups.map(g => {
    const usedByOthers = new Set();
    rm.mergeGroups.forEach(o => {
      if (o.id !== g.id) (o.ids || []).forEach(id => usedByOthers.add(id));
    });
    const chips = rm.subjects.map(s => {
      const on = (g.ids || []).includes(s.id);
      const taken = !on && usedByOthers.has(s.id);
      return `<button type="button" class="rm-mchip${on ? ' on' : ''}"
        ${taken ? 'disabled title="অন্য গ্রুপে আছে"' : ''}
        onclick="rmToggleMergeSubject('${idArg(g.id)}','${idArg(s.id)}')">${esc(s.name)}</button>`;
    }).join('');
    return `<div class="rm-mgroup">
      <div class="rm-mchips">${chips || '<span class="meta">আগে বিষয় যোগ করুন</span>'}</div>
      <div class="rm-seg" role="group" aria-label="মার্জের হিসাব">
        <button type="button" class="${g.method !== 'sum' ? 'on' : ''}"
          onclick="rmMergeMethod('${idArg(g.id)}','avg')">গড় ধরে</button>
        <button type="button" class="${g.method === 'sum' ? 'on' : ''}"
          onclick="rmMergeMethod('${idArg(g.id)}','sum')">যোগ করে</button>
      </div>
      <button type="button" class="btn small danger"
        onclick="rmRemoveMergeGroup('${idArg(g.id)}')">গ্রুপ মুছুন</button>
    </div>`;
  }).join('');
  return `<div class="rm-merge">
    <button type="button" class="rm-mp-head" aria-expanded="${rmMergeOpen}"
      onclick="rmToggleMergePanel()">
      <span class="rm-mp-ic"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5"/></svg></span>
      <span class="rm-mp-ttl"><b>গড়ের জন্য বিষয় মার্জ</b>
      <small>${valid ? bn(valid) + 'টি গ্রুপে গড় হচ্ছে' : 'সব বিষয় আলাদা ধরে গড় হচ্ছে'}</small></span>
      <span class="rm-mp-badge">${bn(valid)}</span>
      <span class="rm-mp-chev">${rmMergeOpen ? '▴' : '▾'}</span>
    </button>
    ${rmMergeOpen ? `<div class="rm-mp-body">
      <p class="meta">মার্জ করা বিষয়গুলো শুধু <b>গড় নাম্বার</b> হিসাবের সময় এক বিষয় ধরা হবে। টেবিল ও প্রিন্টের কলাম আগের মতোই থাকবে।</p>
      ${groups}
      <button type="button" class="btn small ghost" onclick="rmAddMergeGroup()">+ নতুন মার্জ গ্রুপ</button>
    </div>` : ''}
  </div>`;
}
function rmRowsHTML(visible, merits) {
  const rm = rmData();
  if (!visible.length)
    return '<tr><td colspan="8" class="rm-none">এই বিভাগ/জামাতে ছাত্র নেই।</td></tr>';
  return visible.map((st, i) => {
    const cells = rm.subjects.map(s => {
      const pass = rmNum(s.pass), mark = rmNum(rmMark(st, s.id));
      const fail = pass !== null && mark !== null && mark < pass;
      return `<td class="${fail ? 'rm-fail' : ''}" data-cell="mark-${idArg(st.id)}-${idArg(s.id)}">
        <input type="number" min="0" inputmode="decimal" placeholder="নাম্বার"
          value="${esc(rmMark(st, s.id))}" aria-label="${esc(st.name || '')} — ${esc(s.name)}"
          oninput="rmMarkInput('${idArg(st.id)}','${idArg(s.id)}',this)"></td>`;
    }).join('');
    const avg = rmAverage(st);
    return `<tr>
      <td class="rm-roll">${bn(i + 1)}</td>
      <td class="rm-dakhila">${esc(dakhilaOf(st))}</td>
      <td class="rm-name"><button type="button" class="rm-name-btn"
        onclick="openStudentResult('${idArg(st.id)}')">${esc(st.name || 'ছাত্র')}</button>
        ${st.jamat || st.className ? `<small>${esc([st.jamat, st.className].filter(Boolean).join(' · '))}</small>` : ''}</td>
      ${cells}
      <td class="rm-calc" data-cell="total-${idArg(st.id)}">${rm.subjects.length && rmHasMarks(st) ? esc(rmFmt(rmTotal(st))) : ''}</td>
      <td class="rm-calc" data-cell="avg-${idArg(st.id)}">${avg !== null && rmHasMarks(st) ? esc(bn(avg.toFixed(2))) : ''}</td>
      <td class="rm-calc" data-cell="merit-${idArg(st.id)}">${merits.has(st.id) ? esc(bn(merits.get(st.id))) : ''}</td>
      <td class="rm-calc${rmFailed(st) ? ' rm-fail' : ''}" data-cell="div-${idArg(st.id)}">${esc(rmDivision(st))}</td>
    </tr>`;
  }).join('');
}
function drawResultMgmt() {
  const body = document.getElementById('resultBody');
  if (!body) return;
  const rm = rmData();
  const sections = feeSections();
  if (rm.section && !sections.includes(rm.section)) rm.section = '';
  const jamats = studentJamats(rm.section);
  if (rm.jamat && !jamats.includes(rm.jamat)) rm.jamat = '';
  const group = rmGroupStudents();
  const visible = rmVisibleStudents(group);
  const merits = rmMerits(group);
  const given = group.filter(rmHasMarks).length;
  const editing = rm.subjects.find(s => s.id === rmEditingSubjectId);
  const opt = (v, label, cur) =>
    `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
  const headSubjects = rm.subjects.map(s => `<th>
      <div class="rm-subject-head"><b>${esc(s.name)}</b>
      <span class="rm-subject-btns">
        <button type="button" class="rm-mini gray" onclick="rmEditSubject('${idArg(s.id)}')">এডিট</button>
        <button type="button" class="rm-mini danger" onclick="rmDeleteSubject('${idArg(s.id)}')">বাতিল</button>
      </span></div></th>`).join('');
  const rows = rmRowsHTML(visible, merits);
  const fullTotal = rm.subjects.reduce((a, s) => a + (rmNum(s.full) || 0), 0);
  const fullRow = rm.subjects.length ? `<tr class="rm-full-row">
      <td></td><td></td><td class="rm-row-label">পূর্ণমান</td>
      ${rm.subjects.map(s => `<td><input type="number" min="0" inputmode="decimal"
        placeholder="পূর্ণমান" value="${esc(s.full ?? '')}" aria-label="${esc(s.name)} পূর্ণমান"
        oninput="rmSubjectNumInput('${idArg(s.id)}','full',this)"></td>`).join('')}
      <td class="rm-calc" id="rmFullTotal">${esc(rmFmt(fullTotal))}</td>
      <td class="rm-calc" id="rmFullAvg"></td><td></td><td></td></tr>
    <tr class="rm-pass-row">
      <td></td><td></td><td class="rm-row-label">পাস নাম্বার</td>
      ${rm.subjects.map(s => `<td><input type="number" min="0" inputmode="decimal"
        placeholder="পাস নাম্বার" value="${esc(s.pass ?? '')}" aria-label="${esc(s.name)} পাস নাম্বার"
        oninput="rmSubjectNumInput('${idArg(s.id)}','pass',this)"></td>`).join('')}
      <td></td><td></td><td></td><td></td></tr>` : '';
  body.innerHTML = `
    <div class="stats txn-stats">
      <div class="stat"><b>${bn(group.length)}</b><span>ছাত্র (এই দল)</span></div>
      <div class="stat"><b>${bn(given)}</b><span>নাম্বার দেওয়া হয়েছে</span></div>
      <div class="stat"><b>${bn(group.length - given)}</b><span>নাম্বার বাকি</span></div>
      <div class="stat"><b>${bn(rm.subjects.length)}</b><span>বিষয়</span></div>
    </div>
    <div class="card rm-card">
      <h4 class="rm-card-title">প্রতিষ্ঠানের তথ্য</h4>
      <p class="rm-inst"><b>${esc(db.settings.name || '')}</b><br>${esc(db.settings.address || '')}</p>
      <div class="form-grid">
        <div><label>পরীক্ষার নাম</label>
          <input id="rmExamName" type="text" placeholder="সাময়িক পরীক্ষা"
            value="${esc(rm.examName)}" oninput="rmFieldInput('examName',this)"></div>
        <div><label>বিভাগ</label>
          <select onchange="rmSectionChange(this.value)">
            ${opt('', 'সব বিভাগ', rm.section)}
            ${sections.map(s => opt(s, s, rm.section)).join('')}
          </select></div>
        <div><label>জামাত / শ্রেণী</label>
          <select onchange="rmJamatChange(this.value)">
            ${opt('', 'সব জামাত', rm.jamat)}
            ${jamats.map(j => opt(j, j, rm.jamat)).join('')}
          </select></div>
        <div><label>ছাত্র খুঁজুন</label>
          <input type="search" placeholder="দাখেলা বা নাম খুঁজুন"
            value="${esc(resultQuery)}" oninput="rmSearchInput(this.value)"></div>
      </div>
    </div>
    <div class="card rm-card rm-setup">
      <div class="rm-setup-row">
        <div class="rm-setup-block">
          <label class="rm-setup-label" for="rmSubjectName">নতুন বিষয়</label>
          <div class="rm-combo">
            <input id="rmSubjectName" type="text" placeholder="বিষয়ের নাম লিখুন"
              value="${esc(editing ? editing.name : '')}"
              onkeydown="if(event.key==='Enter'){event.preventDefault();rmAddSubject()}">
            <button type="button" class="btn small" onclick="rmAddSubject()">${editing ? 'বিষয় এডিট করুন' : 'বিষয় যোগ করুন'}</button>
            ${editing ? '<button type="button" class="btn small ghost" onclick="rmCancelSubjectEdit()">বাতিল</button>' : ''}
          </div>
        </div>
        <div class="rm-setup-block narrow">
          <label class="rm-setup-label" for="rmMaxMerit">মেধাক্রম দেখানো হবে</label>
          <div class="rm-combo rm-rank"><span>প্রথম</span>
            <input id="rmMaxMerit" type="number" min="0" step="1" inputmode="numeric"
              placeholder="১০" value="${esc(rm.maxMeritRank || '')}"
              oninput="rmMeritLimitInput(this)"><span>জন পর্যন্ত</span></div>
        </div>
      </div>
      ${rmMergeHTML()}
      <div class="rm-grade-panel">
        <div class="rm-setup-label">গ্রেড স্কেল (গড় নাম্বার অনুযায়ী)</div>
        <div id="rmGradeBar">${rmGradeBarHTML()}</div>
        <div id="rmGradeRows" class="rm-grows">${rmGradeRowsHTML()}</div>
        <button type="button" class="btn small ghost" onclick="rmAddGrade()">+ গ্রেড যোগ করুন</button>
      </div>
    </div>
    ${rm.subjects.length ? '' : '<div class="empty">আগে উপরে বিষয় যোগ করুন — তারপর ছাত্রদের নাম্বার বসানো যাবে।</div>'}
    <div class="rm-table-wrap">
      <table class="rm-table" style="min-width:${560 + rm.subjects.length * 118}px">
        <thead><tr>
          <th>রোল</th><th>দাখেলা</th><th>নাম</th>${headSubjects}
          <th>মোট</th><th>গড়</th><th>মেধাক্রম</th><th>প্রাপ্ত বিভাগ</th>
        </tr></thead>
        <tbody id="rmTbody">${rows}</tbody>
        <tfoot>${fullRow}</tfoot>
      </table>
    </div>
    <p class="meta rm-hint">নামে চাপ দিলে ওই ছাত্রের আলাদা ফলাফল পেজ খুলবে। পাস নাম্বারের কম পেলে ঘর লাল হবে।</p>
    <div class="rm-toolbar">
      <div class="rm-tb-group"><span class="rm-tb-cap">পেজের দিক</span>
        <div class="rm-seg" role="group" aria-label="পেজের দিক">
          <button type="button" class="${rm.orientation !== 'landscape' ? 'on' : ''}"
            onclick="rmOrientation('portrait')">পোর্ট্রেট</button>
          <button type="button" class="${rm.orientation === 'landscape' ? 'on' : ''}"
            onclick="rmOrientation('landscape')">ল্যান্ডস্কেপ</button>
        </div>
        ${rm.subjects.length > 4 && rm.orientation !== 'landscape'
          ? '<small class="rm-warn">৪টির বেশি বিষয় — প্রিন্টে ল্যান্ডস্কেপ ভালো হবে।</small>' : ''}
      </div>
      <div class="rm-tb-actions">
        <button type="button" class="btn rm-print-btn" onclick="rmPrint()">প্রিন্ট করুন</button>
        <button type="button" class="btn" onclick="rmSave()">সেভ করুন${rmDirty ? ' •' : ''}</button>
      </div>
    </div>
    <div class="form-grid rm-notes">
      <div><label>নিচের বাম দিকের লেখা</label>
        <input type="text" placeholder="বাম দিকের লেখা" value="${esc(rm.noteLeft)}"
          oninput="rmFieldInput('noteLeft',this)"></div>
      <div><label>নিচের ডান দিকের লেখা</label>
        <input type="text" placeholder="ডান দিকের লেখা" value="${esc(rm.noteRight)}"
          oninput="rmFieldInput('noteRight',this)"></div>
    </div>
    <p class="meta rm-hint">“সেভ করুন” চাপ দিলে নাম্বার সার্ভারে সেভ হবে এবং অভিভাবক প্যানেলের ফলাফল পেজে প্রতিটি ছাত্রের সারাংশ (মোট, গড়, বিভাগ, মেধাক্রম) দেখাবে।</p>`;
  rmRefreshFullAvg();
}
function rmRefreshFullAvg() {
  const el = document.getElementById('rmFullAvg');
  if (!el) return;
  const rm = rmData();
  if (!rm.subjects.length) { el.textContent = ''; return; }
  const fake = { id: '__full__' };
  const keep = rm.marks[fake.id];
  rm.marks[fake.id] = {};
  rm.subjects.forEach(s => { rm.marks[fake.id][s.id] = s.full ?? ''; });
  const avg = rmAverage(fake);
  if (keep === undefined) delete rm.marks[fake.id];
  else rm.marks[fake.id] = keep;
  el.textContent = avg === null ? '' : bn(avg.toFixed(2));
}
// Live cell refresh without a full redraw, so typing keeps focus.
function rmRefreshCells() {
  const group = rmGroupStudents();
  const merits = rmMerits(group);
  for (const st of group) {
    const set = (kind, text) => {
      const el = document.querySelector(`[data-cell="${kind}-${idArg(st.id)}"]`);
      if (el) el.textContent = text;
    };
    const avg = rmAverage(st);
    set('total', rmData().subjects.length && rmHasMarks(st) ? rmFmt(rmTotal(st)) : '');
    set('avg', avg !== null && rmHasMarks(st) ? bn(avg.toFixed(2)) : '');
    set('merit', merits.has(st.id) ? bn(merits.get(st.id)) : '');
    set('div', rmDivision(st));
    const divEl = document.querySelector(`[data-cell="div-${idArg(st.id)}"]`);
    if (divEl) divEl.classList.toggle('rm-fail', rmFailed(st));
    for (const s of rmData().subjects) {
      const td = document.querySelector(
        `[data-cell="mark-${idArg(st.id)}-${idArg(s.id)}"]`);
      if (!td) continue;
      const pass = rmNum(s.pass), mark = rmNum(rmMark(st, s.id));
      td.classList.toggle('rm-fail',
        pass !== null && mark !== null && mark < pass);
    }
  }
  rmRefreshFullAvg();
}
function rmFieldInput(field, input) { rmData()[field] = input.value; rmDirty = true; }
function rmSearchInput(v) {
  resultQuery = v;
  const tbody = document.getElementById('rmTbody');
  if (!tbody) { drawResultMgmt(); return; }
  const group = rmGroupStudents();
  tbody.innerHTML = rmRowsHTML(rmVisibleStudents(group), rmMerits(group));
}
function rmSectionChange(v) {
  const rm = rmData(); rm.section = v; rm.jamat = ''; rmDirty = true; drawResultMgmt();
}
function rmJamatChange(v) { rmData().jamat = v; rmDirty = true; drawResultMgmt(); }
function rmOrientation(v) { rmData().orientation = v; rmDirty = true; drawResultMgmt(); }
function rmMeritLimitInput(input) {
  rmData().maxMeritRank = parseInt(input.value, 10) || 0; rmDirty = true; rmRefreshCells();
}
function rmMarkInput(studentId, subjectId, input) {
  const rm = rmData();
  const subject = rm.subjects.find(s => s.id === subjectId);
  let v = input.value;
  const n = rmNum(v);
  if (v !== '' && n !== null) {
    const full = subject ? rmNum(subject.full) : null;
    if (n < 0) { v = '0'; toast('নাম্বার ০-এর কম হতে পারে না'); }
    else if (full !== null && full > 0 && n > full) {
      v = String(full);
      toast('নাম্বার পূর্ণমান (' + rmFmt(full) + ')-এর বেশি হতে পারে না');
    }
    if (v !== input.value) input.value = v;
  }
  if (!rm.marks[studentId]) rm.marks[studentId] = {};
  rm.marks[studentId][subjectId] = v;
  rmDirty = true;
  rmRefreshCells();
}
function rmSubjectNumInput(subjectId, field, input) {
  const subject = rmData().subjects.find(s => s.id === subjectId);
  if (!subject) return;
  subject[field] = input.value;
  rmDirty = true;
  const totalEl = document.getElementById('rmFullTotal');
  if (totalEl) totalEl.textContent = rmFmt(
    rmData().subjects.reduce((a, s) => a + (rmNum(s.full) || 0), 0));
  rmRefreshCells();
}
function rmAddSubject() {
  const rm = rmData();
  const input = document.getElementById('rmSubjectName');
  const name = input ? input.value.trim() : '';
  if (!name) { toast('আগে বিষয়ের নাম লিখুন'); if (input) input.focus(); return; }
  if (rmEditingSubjectId) {
    const subject = rm.subjects.find(s => s.id === rmEditingSubjectId);
    if (subject) subject.name = name;
    rmEditingSubjectId = null;
    toast('বিষয়ের নাম পরিবর্তন হয়েছে ✔');
  } else {
    rm.subjects.push({ id: uid('sub'), name, full: '', pass: '' });
    toast('নতুন বিষয় কলাম যোগ হয়েছে ✔');
  }
  rmDirty = true;
  drawResultMgmt();
}
function rmEditSubject(id) {
  rmEditingSubjectId = id;
  drawResultMgmt();
  const input = document.getElementById('rmSubjectName');
  if (input) { input.focus(); input.select(); }
}
function rmCancelSubjectEdit() { rmEditingSubjectId = null; drawResultMgmt(); }
function rmDeleteSubject(id) {
  const rm = rmData();
  const subject = rm.subjects.find(s => s.id === id);
  if (!subject) return;
  if (!confirm('"' + subject.name + '" বিষয়টি বাতিল করবেন? সব ছাত্রের এই বিষয়ের নাম্বারও মুছে যাবে।')) return;
  rm.subjects = rm.subjects.filter(s => s.id !== id);
  for (const sid of Object.keys(rm.marks))
    if (rm.marks[sid]) delete rm.marks[sid][id];
  rm.mergeGroups.forEach(g => { g.ids = (g.ids || []).filter(x => x !== id); });
  if (rmEditingSubjectId === id) rmEditingSubjectId = null;
  rmDirty = true;
  drawResultMgmt();
  toast('বিষয়টি বাতিল করা হয়েছে ✔');
}
function rmGradeInput() {
  const rows = [...document.querySelectorAll('#rmGradeRows .rm-grow')];
  const list = rows.map(r => ({
    t: rmNum(r.querySelector('.rm-g-t').value),
    n: r.querySelector('.rm-g-n').value.replace(/[,\n]/g, ' ').trim()
  })).filter(r => r.t !== null && r.n);
  rmData().gradeSetting = list.map(r => r.t + '=' + r.n).join(', ')
    || RM_DEFAULT_GRADES;
  rmDirty = true;
  const bar = document.getElementById('rmGradeBar');
  if (bar) bar.innerHTML = rmGradeBarHTML();
  rmRefreshCells();
}
function rmAddGrade() {
  const rm = rmData();
  rm.gradeSetting = (rm.gradeSetting ? rm.gradeSetting + ', ' : '') + '0=নতুন গ্রেড';
  rmDirty = true; drawResultMgmt();
}
function rmDeleteGrade(index) {
  const rm = rmData();
  const rules = rmGradeRules();
  rules.splice(index, 1);
  rm.gradeSetting = rules.map(r => r.t + '=' + r.n).join(', ')
    || RM_DEFAULT_GRADES;
  rmDirty = true;
  drawResultMgmt();
}
function rmToggleMergePanel() { rmMergeOpen = !rmMergeOpen; drawResultMgmt(); }
function rmAddMergeGroup() {
  rmData().mergeGroups.push({ id: uid('mg'), ids: [], method: 'avg' });
  rmMergeOpen = true; rmDirty = true; drawResultMgmt();
}
function rmRemoveMergeGroup(id) {
  const rm = rmData(); rm.mergeGroups = rm.mergeGroups.filter(g => g.id !== id);
  rmDirty = true; drawResultMgmt();
}
function rmToggleMergeSubject(groupId, subjectId) {
  const group = rmData().mergeGroups.find(g => g.id === groupId);
  if (!group) return;
  group.ids = group.ids || [];
  group.ids = group.ids.includes(subjectId)
    ? group.ids.filter(x => x !== subjectId)
    : [...group.ids, subjectId];
  rmDirty = true;
  drawResultMgmt();
}
function rmMergeMethod(groupId, method) {
  const group = rmData().mergeGroups.find(g => g.id === groupId);
  if (!group) return;
  group.method = method; rmDirty = true; drawResultMgmt();
}
// Save to the server and write each group student's guardian summary.
function rmSave() {
  const rm = rmData();
  const group = rmGroupStudents();
  const merits = rmMerits(group);
  for (const st of group) {
    if (!rm.subjects.length || !rmHasMarks(st)) continue;
    const avg = rmAverage(st);
    const parts = [];
    if (rm.examName.trim()) parts.push(rm.examName.trim());
    parts.push('মোট ' + rmFmt(rmTotal(st)));
    if (avg !== null) parts.push('গড় ' + bn(avg.toFixed(2)));
    if (rmDivision(st)) parts.push('বিভাগ: ' + rmDivision(st));
    if (merits.has(st.id)) parts.push('মেধাক্রম: ' + bn(merits.get(st.id)));
    st.result = parts.join(' — ');
  }
  rmDirty = false;
  save();
  toast('রেজাল্ট সেভ হয়েছে ✔');
}
function rmPrint() {
  const rm = rmData();
  const group = rmGroupStudents();
  const merits = rmMerits(group);
  let area = document.getElementById('resultPrintArea');
  if (!area) {
    area = document.createElement('div');
    area.id = 'resultPrintArea';
    document.body.appendChild(area);
  }
  area.className = rm.orientation === 'landscape' ? 'print-landscape' : '';
  const classLabel = [rm.jamat, rm.section].filter(Boolean).join(' · ');
  const head = rm.subjects.map(s => `<th>${esc(s.name)}</th>`).join('');
  const rows = group.map((st, i) => {
    const avg = rmAverage(st);
    return `<tr><td class="rm-p-c">${bn(i + 1)}</td>
      <td class="rm-p-c">${esc(dakhilaOf(st))}</td>
      <td>${esc(st.name || '')}</td>
      ${rm.subjects.map(s => {
        const pass = rmNum(s.pass), mark = rmNum(rmMark(st, s.id));
        const fail = pass !== null && mark !== null && mark < pass;
        return `<td class="rm-p-c${fail ? ' rm-p-fail' : ''}">${esc(rmMark(st, s.id) === '' ? '' : rmFmt(rmNum(rmMark(st, s.id)) ?? 0))}</td>`;
      }).join('')}
      <td class="rm-p-c"><b>${rm.subjects.length && rmHasMarks(st) ? esc(rmFmt(rmTotal(st))) : ''}</b></td>
      <td class="rm-p-c">${avg !== null && rmHasMarks(st) ? esc(bn(avg.toFixed(2))) : ''}</td>
      <td class="rm-p-c">${merits.has(st.id) ? esc(bn(merits.get(st.id))) : ''}</td>
      <td class="rm-p-c${rmFailed(st) ? ' rm-p-fail' : ''}">${esc(rmDivision(st))}</td></tr>`;
  }).join('');
  const fullTotal = rm.subjects.reduce((a, s) => a + (rmNum(s.full) || 0), 0);
  area.innerHTML = `
    <div class="rm-p-head">
      <h1>${esc(db.settings.name || '')}</h1>
      <p>${esc(db.settings.address || '')}</p>
      ${rm.examName.trim() ? `<h2>${esc(rm.examName.trim())}</h2>` : ''}
      ${classLabel ? `<p class="rm-p-meta">${esc(classLabel)}</p>` : ''}
    </div>
    <table class="rm-p-table">
      <thead><tr><th>রোল</th><th>দাখেলা</th><th>নাম</th>${head}
        <th>মোট</th><th>গড়</th><th>মেধাক্রম</th><th>প্রাপ্ত বিভাগ</th></tr></thead>
      <tbody>${rows}
        ${rm.subjects.length ? `<tr class="rm-p-full"><td></td><td></td><td><b>পূর্ণমান</b></td>
          ${rm.subjects.map(s => `<td class="rm-p-c">${esc(s.full === '' || s.full == null ? '' : rmFmt(rmNum(s.full) ?? 0))}</td>`).join('')}
          <td class="rm-p-c"><b>${esc(rmFmt(fullTotal))}</b></td><td></td><td></td><td></td></tr>` : ''}
      </tbody>
    </table>
    <div class="rm-p-notes"><span>${esc(rm.noteLeft)}</span><span>${esc(rm.noteRight)}</span></div>
    <p class="rm-p-powered">© Powered by Habib IT Service</p>`;
  document.body.classList.add('printing-result');
  const done = () => document.body.classList.remove('printing-result');
  window.addEventListener('afterprint', done, { once: true });
  setTimeout(done, 60000);
  window.print();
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
  const rm = rmData();
  const res = String(st.result || '').trim();
  const marksRows = rm.subjects
    .filter(s => rmMark(st, s.id).trim() !== '')
    .map(s => `<div class="fee-line"><span>${esc(s.name)}</span>
      <span class="amt">${esc(rmFmt(rmNum(rmMark(st, s.id)) ?? 0))}${s.full ? ' / ' + esc(rmFmt(rmNum(s.full) ?? 0)) : ''}</span></div>`)
    .join('');
  body.innerHTML = `
    <p class="row"><button class="btn small ghost" type="button"
      onclick="closeStudentResult()">← রেজাল্ট ম্যানেজমেন্টে ফিরুন</button></p>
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
    ${marksRows ? `<h3>বিষয়ভিত্তিক নাম্বার${rm.examName.trim() ? ' — ' + esc(rm.examName.trim()) : ''}</h3>
      <div class="card">${marksRows}
      <div class="fee-line"><span><b>মোট</b></span><span class="amt">${esc(rmFmt(rmTotal(st)))}</span></div></div>` : ''}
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
