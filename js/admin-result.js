// Result table + setup UI. Data/calc: admin-result-core.js;
// actions/save: admin-result-actions.js; print: admin-result-print.js.
function rmSaveBarHTML() {
  const errors = rmSet().subjects.length ? [] : ['বিষয় নেই'];
  return `<span class="rm-dirty">${rmDirty
      ? 'অসেভ করা পরিবর্তন আছে — সেভ না করলে সার্ভারে যাবে না'
      : 'সব সেভ করা আছে ✔'}</span>
    <span class="rm-save-actions">
      <button type="button" class="btn ghost small" onclick="rmPreview()">লাইভ প্রিভিউ</button>
      <button type="button" class="btn small rm-print-btn" onclick="rmPrint()"
        ${errors.length ? 'disabled' : ''}>প্রিন্ট করুন</button>
      <button type="button" class="btn small" onclick="rmSave()"
        ${rmSaving || errors.length ? 'disabled' : ''}>${rmSaving
          ? 'সেভ হচ্ছে…' : 'সেভ করুন' + (rmDirty ? ' •' : '')}</button>
    </span>`;
}
function rmGradeBarHTML() {
  const rules = rmGradeRules();
  if (!rules.length)
    return '<p class="meta">গ্রেড স্কেল খালি — বিভাগ দেখাবে না। নিচে গ্রেড যোগ করুন।</p>';
  let html = '<div class="rm-gbar" role="img" aria-label="গ্রেড স্কেল">';
  for (let k = rules.length - 1; k >= 0; k--) {
    const r = rules[k];
    const h = 34 + Math.max(0, Math.min(100, r.t)) * 0.9;
    const pct = Math.round(20 + Math.max(0, Math.min(100, r.t)) * 0.8);
    html += `<div class="rm-gstep" title="${esc(r.name)}: গড় ${esc(rmFmt(r.t))}% বা তার বেশি">
      <span class="rm-gtop">${esc(rmFmt(r.t))}%+</span>
      <div class="rm-gblock" style="height:${h}px;
        background:color-mix(in srgb,#c79a3b ${pct}%,#0f5c4d);
        ${r.t < 60 ? 'color:#1b1405' : ''}">${esc(r.name)}</div></div>`;
  }
  return html + '</div>';
}
function rmGradeRowsHTML() {
  return rmGradeRules().map((r, i) => `<div class="rm-grow">
      <span>গড় ≥</span>
      <input class="rm-g-t" type="text" inputmode="decimal" value="${esc(bn(r.t))}"
        aria-label="নূন্যতম গড় শতকরা" onchange="rmGradeInput()">
      <span>% →</span>
      <input class="rm-g-n" type="text" value="${esc(r.name)}"
        placeholder="বিভাগের নাম" aria-label="বিভাগের নাম" onchange="rmGradeInput()">
      <button type="button" class="btn small ghost" aria-label="গ্রেড মুছুন"
        onclick="rmDeleteGrade(${i})">মুছুন</button>
    </div>`).join('');
}
function rmMergeHTML() {
  const set = rmSet();
  const valid = rmValidMergeGroups().length;
  const groups = set.mergeGroups.map(g => {
    const usedByOthers = new Set();
    set.mergeGroups.forEach(o => {
      if (o.id !== g.id) (o.ids || []).forEach(id => usedByOthers.add(id));
    });
    const chips = set.subjects.map(s => {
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
      <button type="button" class="btn small ghost"
        onclick="rmRemoveMergeGroup('${idArg(g.id)}')">গ্রুপ মুছুন</button>
    </div>`;
  }).join('');
  return `<p class="meta">মার্জ করা বিষয়গুলো শুধু <b>গড় শতকরা</b> হিসাবের সময় এক বিষয় ধরা হবে (${bn(valid)}টি গ্রুপ চালু)। টেবিল ও প্রিন্টের কলাম আগের মতোই থাকবে।</p>
    ${groups}
    <button type="button" class="btn small ghost" onclick="rmAddMergeGroup()">+ নতুন মার্জ গ্রুপ</button>`;
}
function rmStatusLabel(st) {
  const status = rmStatus(st);
  if (status === 'complete')
    return rmAbsent(st) ? 'অনুপস্থিত আছে' : 'সম্পূর্ণ ✔';
  if (status === 'partial')
    return 'আংশিক ' + bn(rmEntered(st)) + '/' + bn(rmSet().subjects.length);
  return 'নাম্বার বাকি';
}
function rmRowsHTML(visible, group, merits) {
  const set = rmSet();
  const rollOf = new Map(group.map((st, i) => [st.id, i + 1]));
  if (!visible.length)
    return `<tr><td colspan="${6 + set.subjects.length}" class="rm-none">কোনো ছাত্র মিললো না। খোঁজা/ফিল্টার বদলান।</td></tr>`;
  return visible.map(st => {
    const cells = set.subjects.map(s => {
      const v = rmMark(st, s.id);
      const pass = rmNum(s.pass), mark = rmNum(v);
      const fail = v === 'ABS'
        || (pass !== null && mark !== null && mark < pass);
      return `<td class="${fail ? 'rm-fail' : ''}" data-cell="mark-${idArg(st.id)}-${idArg(s.id)}">
        <input type="text" inputmode="decimal" placeholder="নাম্বার"
          value="${esc(rmBnVal(v))}" data-student="${idArg(st.id)}"
          data-subject="${idArg(s.id)}"
          aria-label="${esc(st.name || '')} — ${esc(s.name)}"
          onchange="rmMarkInput('${idArg(st.id)}','${idArg(s.id)}',this)"
          onkeydown="rmMarkKey(event,this)"></td>`;
    }).join('');
    const avg = rmAverage(st);
    const total = rmTotal(st);
    return `<tr>
      <td class="rm-roll rm-stick rm-stick-roll">${bn(rollOf.get(st.id))}</td>
      <td class="rm-name rm-stick rm-stick-name"><button type="button" class="rm-name-btn"
        onclick="openStudentResult('${idArg(st.id)}')">${esc(st.name || 'ছাত্র')}</button>
        <small>দাখেলা ${esc(bn(dakhilaOf(st)))}${st.jamat || st.className
          ? ' · ' + esc([st.jamat, st.className].filter(Boolean).join(' · ')) : ''}</small>
        <small data-cell="status-${idArg(st.id)}">${esc(rmStatusLabel(st))}</small></td>
      ${cells}
      <td class="rm-calc" data-cell="total-${idArg(st.id)}">${total === null ? '' : esc(rmFmt(total))}</td>
      <td class="rm-calc" data-cell="avg-${idArg(st.id)}">${avg === null ? '' : esc(bn(avg.toFixed(2)) + '%')}</td>
      <td class="rm-calc" data-cell="merit-${idArg(st.id)}">${merits.has(st.id) ? esc(bn(merits.get(st.id))) : ''}</td>
      <td class="rm-calc${rmFailed(st) && rmStatus(st) === 'complete' ? ' rm-fail' : ''}" data-cell="div-${idArg(st.id)}">${esc(rmDivision(st))}</td>
    </tr>`;
  }).join('');
}
function rmSetupHTML() {
  const set = rmSet();
  const data = rmData();
  const editing = set.subjects.find(s => s.id === rmEditingSubjectId);
  const open = name => rmSetupOpen === name ? ' open' : '';
  const subjectRows = set.subjects.map((s, i) => `<div class="rm-sub-row">
      <b>${esc(s.name)}</b>
      <span class="meta">পূর্ণমান ${esc(rmBnVal(s.full) || '—')} · পাস ${esc(rmBnVal(s.pass) || '—')}</span>
      <span class="rm-sub-actions">
        <button type="button" class="rm-mini gray" ${i === 0 ? 'disabled' : ''}
          onclick="rmMoveSubject('${idArg(s.id)}',-1)" aria-label="বাঁয়ে সরান">←</button>
        <button type="button" class="rm-mini gray" ${i === set.subjects.length - 1 ? 'disabled' : ''}
          onclick="rmMoveSubject('${idArg(s.id)}',1)" aria-label="ডানে সরান">→</button>
        <button type="button" class="rm-mini gray" onclick="rmEditSubject('${idArg(s.id)}')">এডিট</button>
        <button type="button" class="rm-mini danger" onclick="rmDeleteSubject('${idArg(s.id)}')">মুছুন</button>
      </span></div>`).join('');
  return `
  <details class="card rm-card rm-details" ${open('subjects')}
    ontoggle="rmSetupOpen=this.open?'subjects':''">
    <summary>বিষয়, পূর্ণমান ও পাস নাম্বার (${bn(set.subjects.length)}টি)</summary>
    <div class="rm-details-body">
      ${subjectRows || '<p class="meta">এখনো বিষয় নেই।</p>'}
      <div class="form-grid">
        <div><label>বিষয়ের নাম</label>
          <input id="rmSubjectName" type="text" placeholder="বিষয়ের নাম লিখুন"
            value="${esc(editing ? editing.name : '')}"></div>
        <div><label>পূর্ণমান</label>
          <input id="rmSubjectFull" type="text" inputmode="decimal" placeholder="১০০"
            value="${esc(editing ? rmBnVal(editing.full) : '১০০')}"></div>
        <div><label>পাস নাম্বার</label>
          <input id="rmSubjectPass" type="text" inputmode="decimal" placeholder="৩৩"
            value="${esc(editing ? rmBnVal(editing.pass) : '')}"></div>
        <div class="rm-form-btn"><button type="button" class="btn small"
          onclick="rmAddSubject()">${editing ? 'বিষয় এডিট করুন' : 'বিষয় যোগ করুন'}</button>
          ${editing ? '<button type="button" class="btn small ghost" onclick="rmCancelSubjectEdit()">বাতিল</button>' : ''}</div>
      </div>
      <div class="rm-setup-block narrow">
        <label class="rm-setup-label" for="rmMaxMerit">মেধাক্রম দেখানো হবে (০ = দেখাবে না)</label>
        <div class="rm-combo rm-rank"><span>প্রথম</span>
          <input id="rmMaxMerit" type="text" inputmode="numeric"
            value="${esc(bn(set.maxMeritRank))}"
            onchange="rmMeritLimitInput(this)"><span>জন পর্যন্ত</span></div>
      </div>
    </div>
  </details>
  <details class="card rm-card rm-details" ${open('merge')}
    ontoggle="rmSetupOpen=this.open?'merge':''">
    <summary>গড়ের জন্য বিষয় মার্জ</summary>
    <div class="rm-details-body">${rmMergeHTML()}</div>
  </details>
  <details class="card rm-card rm-details" ${open('grade')}
    ontoggle="rmSetupOpen=this.open?'grade':''">
    <summary>গ্রেড স্কেল (গড় শতকরা অনুযায়ী)</summary>
    <div class="rm-details-body">
      <div id="rmGradeBar">${rmGradeBarHTML()}</div>
      <div id="rmGradeRows" class="rm-grows">${rmGradeRowsHTML()}</div>
      <button type="button" class="btn small ghost" onclick="rmAddGrade()">+ গ্রেড যোগ করুন</button>
    </div>
  </details>
  <details class="card rm-card rm-details" ${open('print')}
    ontoggle="rmSetupOpen=this.open?'print':''">
    <summary>প্রতিষ্ঠান, প্রিন্ট ও ব্যাকআপ</summary>
    <div class="rm-details-body">
      <div class="form-grid">
        <div><label>প্রতিষ্ঠানের নাম (প্রিন্টে)</label>
          <input type="text" value="${esc(data.instName || db.settings.name || '')}"
            onchange="rmInstInput('instName',this)"></div>
        <div><label>ঠিকানা (প্রিন্টে)</label>
          <input type="text" value="${esc(data.instAddress || db.settings.address || '')}"
            onchange="rmInstInput('instAddress',this)"></div>
        <div><label>নিচের বাম দিকের লেখা</label>
          <input type="text" placeholder="বাম দিকের লেখা" value="${esc(set.noteLeft)}"
            onchange="rmFieldInput('noteLeft',this)"></div>
        <div><label>নিচের ডান দিকের লেখা</label>
          <input type="text" placeholder="ডান দিকের লেখা" value="${esc(set.noteRight)}"
            onchange="rmFieldInput('noteRight',this)"></div>
      </div>
      <label class="edit-check"><input type="checkbox" ${set.showInst ? 'checked' : ''}
        onchange="rmToggleField('showInst',this.checked)"> প্রিন্টে প্রতিষ্ঠানের নাম/ঠিকানা ছাপা হবে</label>
      <label class="edit-check"><input type="checkbox" ${set.showNotes ? 'checked' : ''}
        onchange="rmToggleField('showNotes',this.checked)"> প্রিন্টে নিচের বাম/ডান লেখা ছাপা হবে</label>
      <label class="edit-check"><input type="checkbox" ${set.includeIncomplete ? 'checked' : ''}
        onchange="rmToggleField('includeIncomplete',this.checked)"> প্রিন্টে অসম্পূর্ণ/নাম্বার-না-দেওয়া ছাত্রও থাকবে</label>
      <div class="rm-toolbar">
        <div class="rm-tb-group"><span class="rm-tb-cap">পেজের দিক</span>
          <div class="rm-seg" role="group" aria-label="পেজের দিক">
            <button type="button" class="${set.orientation !== 'landscape' ? 'on' : ''}"
              onclick="rmOrientation('portrait')">পোর্ট্রেট</button>
            <button type="button" class="${set.orientation === 'landscape' ? 'on' : ''}"
              onclick="rmOrientation('landscape')">ল্যান্ডস্কেপ</button>
          </div>
          ${set.subjects.length > 4 && set.orientation !== 'landscape'
            ? '<small class="rm-warn">৪টির বেশি বিষয় — প্রিন্টে ল্যান্ডস্কেপ ভালো হবে।</small>' : ''}
        </div>
        <div class="rm-tb-actions">
          <button type="button" class="btn ghost" onclick="rmExportBackup()">ব্যাকআপ নিন</button>
          <label class="btn ghost rm-import">ব্যাকআপ ফেরত আনুন
            <input type="file" accept="application/json,.json" hidden
              onchange="rmImportBackup(this)"></label>
        </div>
      </div>
      ${set.updatedAt ? `<p class="meta">শেষ সেভ: ${esc(bn(new Date(set.updatedAt)
        .toLocaleString('bn-BD')))}${set.updatedBy ? ' · ' + esc(set.updatedBy) : ''}</p>` : ''}
    </div>
  </details>`;
}
function drawResultMgmt() {
  const body = document.getElementById('resultBody');
  if (!body) return;
  const data = rmData();
  const set = rmSet();
  const sections = feeSections();
  const jamats = studentJamats(set.section);
  const group = rmGroupStudents();
  const visible = rmVisibleStudents(group);
  const merits = rmMerits(group);
  const complete = group.filter(st => rmStatus(st) === 'complete').length;
  const partial = group.filter(st => rmStatus(st) === 'partial').length;
  const opt = (v, label, cur) =>
    `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
  const headSubjects = set.subjects.map((s, i) => `<th>
      <div class="rm-subject-head"><b>${esc(s.name)}</b>
      <small>পূর্ণ ${esc(rmBnVal(s.full) || '—')}</small>
      <span class="rm-subject-btns">
        <button type="button" class="rm-mini gray" ${i === 0 ? 'disabled' : ''}
          onclick="rmMoveSubject('${idArg(s.id)}',-1)" aria-label="বাঁয়ে সরান">←</button>
        <button type="button" class="rm-mini gray" ${i === set.subjects.length - 1 ? 'disabled' : ''}
          onclick="rmMoveSubject('${idArg(s.id)}',1)" aria-label="ডানে সরান">→</button>
        <button type="button" class="rm-mini gray" onclick="rmEditSubject('${idArg(s.id)}')">এডিট</button>
      </span></div></th>`).join('');
  const fullRow = set.subjects.length ? `<tr class="rm-full-row">
      <td class="rm-stick rm-stick-roll"></td>
      <td class="rm-row-label rm-stick rm-stick-name">পূর্ণমান</td>
      ${set.subjects.map(s => `<td><input type="text" inputmode="decimal"
        placeholder="পূর্ণমান" value="${esc(rmBnVal(s.full))}" aria-label="${esc(s.name)} পূর্ণমান"
        onchange="rmSubjectNumInput('${idArg(s.id)}','full',this)"></td>`).join('')}
      <td class="rm-calc" id="rmFullTotal">${esc(rmFmt(rmFullTotal()))}</td>
      <td class="rm-calc">১০০%</td><td></td><td></td></tr>
    <tr class="rm-pass-row">
      <td class="rm-stick rm-stick-roll"></td>
      <td class="rm-row-label rm-stick rm-stick-name">পাস নাম্বার</td>
      ${set.subjects.map(s => `<td><input type="text" inputmode="decimal"
        placeholder="পাস" value="${esc(rmBnVal(s.pass))}" aria-label="${esc(s.name)} পাস নাম্বার"
        onchange="rmSubjectNumInput('${idArg(s.id)}','pass',this)"></td>`).join('')}
      <td></td><td></td><td></td><td></td></tr>` : '';
  body.innerHTML = `
    <div class="stats txn-stats">
      <div class="stat"><b>${bn(group.length)}</b><span>ছাত্র (এই দল)</span></div>
      <div class="stat"><b>${bn(complete)}</b><span>সম্পূর্ণ ফলাফল</span></div>
      <div class="stat"><b>${bn(partial)}</b><span>আংশিক নাম্বার</span></div>
      <div class="stat"><b>${bn(group.length - complete - partial)}</b><span>নাম্বার বাকি</span></div>
    </div>
    <div class="card rm-card">
      <h4 class="rm-card-title">পরীক্ষার সেট</h4>
      <div class="form-grid">
        <div class="full"><label>সেট বাছাই করুন (আগের পরীক্ষা ইতিহাস হিসেবে থাকে)</label>
          <select onchange="rmSwitchSet(this.value)">
            ${data.sets.map(s => opt(s.id, rmSetLabel(s), set.id)).join('')}
          </select></div>
        <div><label>পরীক্ষার নাম</label>
          <input type="text" placeholder="সাময়িক পরীক্ষা" value="${esc(set.examName)}"
            onchange="rmFieldInput('examName',this)"></div>
        <div><label>শিক্ষাবর্ষ / সাল</label>
          <input type="text" placeholder="২০২৬" value="${esc(set.year)}"
            onchange="rmFieldInput('year',this)"></div>
        <div><label>বিভাগ</label>
          <select onchange="rmSectionChange(this.value)">
            ${opt('', 'সব বিভাগ', set.section)}
            ${sections.map(s => opt(s, s, set.section)).join('')}
          </select></div>
        <div><label>জামাত / শ্রেণী</label>
          <select onchange="rmJamatChange(this.value)">
            ${opt('', 'সব জামাত', set.jamat)}
            ${jamats.map(j => opt(j, j, set.jamat)).join('')}
          </select></div>
        <div><label>ছাত্র খুঁজুন</label>
          <div class="rm-search"><input type="search" id="rmSearch"
            placeholder="দাখেলা, নাম, পিতা, ফোন, বিভাগ…"
            value="${esc(resultQuery)}" oninput="rmSearchInput(this.value)">
            ${resultQuery ? '<button type="button" class="btn small ghost" onclick="rmClearSearch()">মুছুন</button>' : ''}</div>
          <small class="meta" id="rmVisibleCount">${bn(visible.length)} জন দেখাচ্ছে</small></div>
      </div>
      <p class="row rm-set-actions">
        <button type="button" class="btn small ghost" onclick="rmNewSetUI()">+ নতুন পরীক্ষার সেট</button>
        <button type="button" class="btn small ghost" onclick="rmCopySetUI()">এই সেট কপি করুন</button>
        <button type="button" class="btn small ghost" onclick="rmDeleteSetUI()">এই সেট মুছুন</button>
      </p>
    </div>
    <div class="rm-savebar" id="rmSaveBar">${rmSaveBarHTML()}</div>
    ${set.subjects.length ? '' : '<div class="empty">আগে নিচে “বিষয়, পূর্ণমান ও পাস নাম্বার” থেকে বিষয় যোগ করুন — তারপর নাম্বার বসানো যাবে।</div>'}
    ${set.subjects.length && !rmSetupReady()
      ? '<p class="note demo-note">কোনো বিষয়ের পূর্ণমান দেওয়া নেই — পূর্ণমান না দিলে গড়/বিভাগ হিসাব হবে না।</p>' : ''}
    <div class="rm-table-wrap" ${set.subjects.length ? '' : 'hidden'}>
      <table class="rm-table" style="min-width:${520 + set.subjects.length * 112}px">
        <thead><tr>
          <th class="rm-stick rm-stick-roll">রোল</th>
          <th class="rm-stick rm-stick-name">নাম</th>${headSubjects}
          <th>মোট</th><th>গড়</th><th>মেধাক্রম</th><th>প্রাপ্ত বিভাগ</th>
        </tr></thead>
        <tbody id="rmTbody" onpaste="rmPasteMarks(event)">${rmRowsHTML(visible, group, merits)}</tbody>
        <tfoot>${fullRow}</tfoot>
      </table>
    </div>
    <p class="meta rm-hint">নাম্বারের ঘরে বাংলা/ইংরেজি সংখ্যা দুটোই চলবে; অনুপস্থিত হলে “অনুপস্থিত” লিখুন। Enter চাপলে নিচের ছাত্রে যাবে, Excel থেকে অনেক নাম্বার একসাথে পেস্ট করা যাবে। সব বিষয়ের নাম্বার দিলেই মোট/গড়/মেধাক্রম/বিভাগ হবে; এক বিষয়ে ফেল/অনুপস্থিত হলে বিভাগ সর্বনিম্ন গ্রেড হবে। নামে চাপ দিলে ওই ছাত্রের আলাদা ফলাফল পেজ খুলবে।</p>
    ${rmSetupHTML()}`;
}
let rmRefreshTimer = null;
function rmRefreshCells() {
  clearTimeout(rmRefreshTimer);
  rmRefreshTimer = setTimeout(() => {
    const group = rmGroupStudents();
    const merits = rmMerits(group);
    for (const st of group) {
      const setCell = (kind, text) => {
        const el = document.querySelector(`[data-cell="${kind}-${idArg(st.id)}"]`);
        if (el) el.textContent = text;
      };
      const avg = rmAverage(st), total = rmTotal(st);
      setCell('total', total === null ? '' : rmFmt(total));
      setCell('avg', avg === null ? '' : bn(avg.toFixed(2)) + '%');
      setCell('merit', merits.has(st.id) ? bn(merits.get(st.id)) : '');
      setCell('div', rmDivision(st));
      setCell('status', rmStatusLabel(st));
      const divEl = document.querySelector(`[data-cell="div-${idArg(st.id)}"]`);
      if (divEl) divEl.classList.toggle('rm-fail',
        rmFailed(st) && rmStatus(st) === 'complete');
      for (const s of rmSet().subjects) {
        const td = document.querySelector(
          `[data-cell="mark-${idArg(st.id)}-${idArg(s.id)}"]`);
        if (!td) continue;
        const v = rmMark(st, s.id);
        const pass = rmNum(s.pass), mark = rmNum(v);
        td.classList.toggle('rm-fail', v === 'ABS'
          || (pass !== null && mark !== null && mark < pass));
      }
    }
  }, 60);
}

