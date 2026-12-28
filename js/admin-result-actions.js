// Result editing actions + server save. See admin-result-core.js.
function rmFieldInput(field, input) {
  rmSet()[field] = input.value.trim();
  rmMarkDirty();
  if (field === 'examName' || field === 'year') drawResultMgmt();
}
function rmInstInput(field, input) {
  rmData()[field] = input.value.trim();
  rmMarkDirty();
}
function rmToggleField(field, checked) {
  rmSet()[field] = !!checked;
  rmMarkDirty();
}
function rmSearchInput(v) {
  resultQuery = v;
  const group = rmGroupStudents();
  const visible = rmVisibleStudents(group);
  const tbody = document.getElementById('rmTbody');
  if (tbody) tbody.innerHTML = rmRowsHTML(visible, group, rmMerits(group));
  const count = document.getElementById('rmVisibleCount');
  if (count) count.textContent = bn(visible.length) + ' জন দেখাচ্ছে';
}
function rmClearSearch() { resultQuery = ''; drawResultMgmt(); }
function rmGroupChange(field, value) {
  const set = rmSet();
  if (set[field] === value) return;
  if (Object.keys(set.marks).length && !confirm(
      'বিভাগ/জামাত বদলালে এই সেটের ছাত্রের দল বদলে যাবে। '
      + 'আগে ব্যাকআপ নেওয়া ভালো। বদলাবেন?')) {
    drawResultMgmt(); return;
  }
  set[field] = value;
  if (field === 'section') set.jamat = '';
  resultQuery = '';
  rmMarkDirty();
  drawResultMgmt();
}
function rmSectionChange(v) { rmGroupChange('section', v); }
function rmJamatChange(v) { rmGroupChange('jamat', v); }
function rmOrientation(v) { rmSet().orientation = v; rmMarkDirty(); drawResultMgmt(); }
function rmSwitchSet(id) {
  const data = rmData();
  if (!data.sets.some(s => s.id === id)) return;
  data.activeSetId = id;
  resultQuery = '';
  rmEditingSubjectId = null;
  rmPersistDraft();
  drawResultMgmt();
}
function rmNewSetUI() {
  const data = rmData();
  const cur = rmSet();
  const copySubjects = cur.subjects.length
    && confirm('নতুন সেটে এই সেটের বিষয়/পূর্ণমান/গ্রেড কপি করবেন? নাম্বার কপি হবে না।');
  const set = rmNewSet({
    section: cur.section, jamat: cur.jamat,
    gradeSetting: cur.gradeSetting, maxMeritRank: cur.maxMeritRank,
    orientation: cur.orientation, noteLeft: cur.noteLeft,
    noteRight: cur.noteRight,
    subjects: copySubjects ? cur.subjects.map(s =>
      ({ ...s, id: uid('sub') })) : [],
    mergeGroups: []
  });
  data.sets.push(set);
  data.activeSetId = set.id;
  resultQuery = '';
  rmMarkDirty();
  drawResultMgmt();
  toast('নতুন পরীক্ষার সেট খোলা হয়েছে — পরীক্ষার নাম লিখুন');
}
function rmCopySetUI() {
  const data = rmData();
  const copy = rmSanitizeSet(rmClone(rmSet()));
  copy.id = uid('rs');
  copy.examName = (copy.examName || 'পরীক্ষা') + ' (কপি)';
  if (!confirm('নাম্বারসহ কপি করবেন? বাতিল চাপলে শুধু বিষয়/সেটিং কপি হবে।'))
    copy.marks = {};
  data.sets.push(copy);
  data.activeSetId = copy.id;
  rmMarkDirty();
  drawResultMgmt();
}
function rmDeleteSetUI() {
  const data = rmData();
  const set = rmSet();
  if (!confirm('"' + rmSetLabel(set) + '" সেটটি মুছে ফেলবেন? '
      + 'সেভ করলে এই সেট থেকে দেওয়া অভিভাবকের ফলাফলও মুছে যাবে।')) return;
  data.deletedSetIds.push(set.id);
  data.sets = data.sets.filter(s => s.id !== set.id);
  if (!data.sets.length) data.sets = [rmNewSet()];
  data.activeSetId = data.sets[0].id;
  resultQuery = '';
  rmMarkDirty();
  drawResultMgmt();
}
function rmMeritLimitInput(input) {
  const n = rmNum(input.value);
  if (n === null || n < 0 || !Number.isInteger(n)) {
    toast('মেধাক্রমের সংখ্যা ০ বা তার বেশি পূর্ণ সংখ্যা দিন');
    input.value = bn(rmSet().maxMeritRank);
    return;
  }
  rmSet().maxMeritRank = n;
  input.value = bn(n);
  rmMarkDirty();
  rmRefreshCells();
}
function rmParseMarkInput(raw, subject) {
  const text = String(raw ?? '').trim();
  if (!text) return { value: '' };
  if (/^(অ|অনু|অনুপস্থিত|abs|absent)$/i.test(text)) return { value: 'ABS' };
  const n = rmNum(text);
  if (n === null) return { error: 'নাম্বার ঠিকমতো লিখুন, অনুপস্থিত হলে “অনুপস্থিত” লিখুন' };
  if (n < 0) return { error: 'নাম্বার ০-এর কম হতে পারে না' };
  const full = subject ? rmNum(subject.full) : null;
  if (full !== null && full > 0 && n > full)
    return { error: 'নাম্বার পূর্ণমান (' + rmFmt(full) + ')-এর বেশি হতে পারে না' };
  return { value: String(n) };
}
function rmSetMark(studentId, subjectId, value) {
  const set = rmSet();
  if (!set.marks[studentId]) set.marks[studentId] = {};
  if (value === '') delete set.marks[studentId][subjectId];
  else set.marks[studentId][subjectId] = value;
  if (!Object.keys(set.marks[studentId]).length) delete set.marks[studentId];
}
function rmMarkInput(studentId, subjectId, input) {
  const subject = rmSet().subjects.find(s => s.id === subjectId);
  const parsed = rmParseMarkInput(input.value, subject);
  if (parsed.error) {
    toast(parsed.error);
    input.value = rmBnVal(rmMark({ id: studentId }, subjectId));
    input.focus(); input.select();
    return;
  }
  rmSetMark(studentId, subjectId, parsed.value);
  input.value = rmBnVal(parsed.value);
  rmMarkDirty();
  rmRefreshCells();
}
function rmMarkKey(event, input) {
  if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
  event.preventDefault();
  input.dispatchEvent(new Event('change'));
  const inputs = [...document.querySelectorAll('#rmTbody input[data-subject="'
    + input.dataset.subject + '"]')];
  const i = inputs.indexOf(input);
  const next = inputs[event.key === 'ArrowUp' ? i - 1 : i + 1];
  if (next) { next.focus(); next.select(); }
}
function rmPasteMarks(event) {
  const text = (event.clipboardData || window.clipboardData)
    ?.getData('text') || '';
  if (!/[\t\n]/.test(text)) return;
  const start = event.target.closest('input[data-student]');
  if (!start) return;
  event.preventDefault();
  const set = rmSet();
  const group = rmVisibleStudents(rmGroupStudents());
  const startRow = group.findIndex(st => st.id === start.dataset.student);
  const startCol = set.subjects.findIndex(s => s.id === start.dataset.subject);
  if (startRow < 0 || startCol < 0) return;
  let done = 0, bad = 0;
  text.replace(/\r/g, '').split('\n').forEach((line, r) => {
    if (!line.trim()) return;
    line.split('\t').forEach((cell, c) => {
      const st = group[startRow + r];
      const sub = set.subjects[startCol + c];
      if (!st || !sub) return;
      const parsed = rmParseMarkInput(cell, sub);
      if (parsed.error) { bad++; return; }
      rmSetMark(st.id, sub.id, parsed.value);
      done++;
    });
  });
  rmMarkDirty();
  drawResultMgmt();
  toast(bn(done) + 'টি নাম্বার বসেছে' + (bad ? ' · ' + bn(bad) + 'টি ভুল বাদ গেছে' : ''));
}
function rmSubjectNumInput(subjectId, field, input) {
  const set = rmSet();
  const subject = set.subjects.find(s => s.id === subjectId);
  if (!subject) return;
  const text = input.value.trim();
  const n = text === '' ? null : rmNum(text);
  if (text !== '' && (n === null || n < 0 || (field === 'full' && (n <= 0 || n > 1000)))) {
    toast(field === 'full' ? 'পূর্ণমান ১–১০০০-এর মধ্যে দিন'
      : 'পাস নাম্বার ০ বা তার বেশি দিন');
    input.value = rmBnVal(subject[field]);
    return;
  }
  if (field === 'pass' && n !== null && rmNum(subject.full) !== null
      && n > rmNum(subject.full)) {
    toast('পাস নাম্বার পূর্ণমানের বেশি হতে পারে না');
    input.value = rmBnVal(subject.pass);
    return;
  }
  subject[field] = text === '' ? '' : String(n);
  input.value = rmBnVal(subject[field]);
  if (field === 'full' && n !== null) {
    let clamped = 0;
    for (const row of Object.values(set.marks)) {
      const v = rmNum(row[subjectId]);
      if (v !== null && v > n) { row[subjectId] = String(n); clamped++; }
    }
    if (clamped) toast(bn(clamped) + 'টি নাম্বার নতুন পূর্ণমানে নামিয়ে দেওয়া হয়েছে');
    const totalEl = document.getElementById('rmFullTotal');
    if (totalEl) totalEl.textContent = rmFmt(rmFullTotal());
  }
  rmMarkDirty();
  rmRefreshCells();
}
function rmAddSubject() {
  const set = rmSet();
  const nameEl = document.getElementById('rmSubjectName');
  const fullEl = document.getElementById('rmSubjectFull');
  const passEl = document.getElementById('rmSubjectPass');
  const name = nameEl ? nameEl.value.trim() : '';
  const full = rmNum(fullEl ? fullEl.value : '');
  const passText = passEl ? passEl.value.trim() : '';
  const pass = passText === '' ? null : rmNum(passText);
  if (!name) { toast('আগে বিষয়ের নাম লিখুন'); if (nameEl) nameEl.focus(); return; }
  if (set.subjects.some(s => s.id !== rmEditingSubjectId
      && s.name.trim().toLowerCase() === name.toLowerCase())) {
    toast('একই নামে বিষয় আগেই আছে'); return;
  }
  if (full === null || full <= 0 || full > 1000) {
    toast('পূর্ণমান ১–১০০০-এর মধ্যে দিন'); if (fullEl) fullEl.focus(); return;
  }
  if (passText !== '' && (pass === null || pass < 0 || pass > full)) {
    toast('পাস নাম্বার পূর্ণমানের মধ্যে দিন'); if (passEl) passEl.focus(); return;
  }
  if (rmEditingSubjectId) {
    const subject = set.subjects.find(s => s.id === rmEditingSubjectId);
    if (subject) {
      subject.name = name; subject.full = String(full);
      subject.pass = pass === null ? '' : String(pass);
      let clamped = 0;
      for (const row of Object.values(set.marks)) {
        const v = rmNum(row[subject.id]);
        if (v !== null && v > full) { row[subject.id] = String(full); clamped++; }
      }
      if (clamped) toast(bn(clamped) + 'টি নাম্বার নতুন পূর্ণমানে নামিয়ে দেওয়া হয়েছে');
    }
    rmEditingSubjectId = null;
    toast('বিষয় এডিট হয়েছে ✔');
  } else {
    set.subjects.push({ id: uid('sub'), name, full: String(full),
      pass: pass === null ? '' : String(pass) });
    toast('নতুন বিষয় কলাম যোগ হয়েছে ✔');
  }
  rmMarkDirty();
  drawResultMgmt();
}
function rmEditSubject(id) {
  rmEditingSubjectId = id;
  rmSetupOpen = 'subjects';
  drawResultMgmt();
  const input = document.getElementById('rmSubjectName');
  if (input) { input.focus(); input.select(); }
}
function rmCancelSubjectEdit() { rmEditingSubjectId = null; drawResultMgmt(); }
function rmMoveSubject(id, dir) {
  const set = rmSet();
  const i = set.subjects.findIndex(s => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= set.subjects.length) return;
  [set.subjects[i], set.subjects[j]] = [set.subjects[j], set.subjects[i]];
  rmMarkDirty();
  drawResultMgmt();
}
function rmDeleteSubject(id) {
  const set = rmSet();
  const subject = set.subjects.find(s => s.id === id);
  if (!subject) return;
  if (!confirm('"' + subject.name + '" বিষয়টি মুছবেন? সব ছাত্রের এই বিষয়ের নাম্বারও মুছে যাবে। সেভ করলে অভিভাবকের ফলাফলও নতুন হিসেবে বদলাবে।')) return;
  set.subjects = set.subjects.filter(s => s.id !== id);
  for (const sid of Object.keys(set.marks)) {
    if (set.marks[sid]) delete set.marks[sid][id];
    if (set.marks[sid] && !Object.keys(set.marks[sid]).length)
      delete set.marks[sid];
  }
  set.mergeGroups.forEach(g => { g.ids = (g.ids || []).filter(x => x !== id); });
  if (rmEditingSubjectId === id) rmEditingSubjectId = null;
  rmMarkDirty();
  drawResultMgmt();
  toast('বিষয়টি মুছে গেছে ✔');
}
function rmGradeInput() {
  const rows = [...document.querySelectorAll('#rmGradeRows .rm-grow')];
  const list = [];
  for (const r of rows) {
    const t = rmNum(r.querySelector('.rm-g-t').value);
    const n = r.querySelector('.rm-g-n').value.replace(/[,\n=]/g, ' ').trim();
    if (t === null || !n) continue;
    if (t < 0 || t > 100) { toast('গ্রেডের সীমা ০–১০০-এর মধ্যে দিন'); }
    else if (list.some(x => x.t === t)) toast('গ্রেডে একই সীমা দুইবার দেওয়া যাবে না');
    else list.push({ t, n });
  }
  rmSet().gradeSetting = list.map(r => r.t + '=' + r.n).join(', ');
  rmMarkDirty();
  drawResultMgmt();
}
function rmAddGrade() {
  const set = rmSet();
  const used = new Set(rmGradeRules().map(r => r.t));
  let t = 0;
  while (used.has(t) && t < 100) t += 10;
  set.gradeSetting = (set.gradeSetting ? set.gradeSetting + ', ' : '')
    + t + '=নতুন গ্রেড';
  rmSetupOpen = 'grade';
  rmMarkDirty();
  drawResultMgmt();
}
function rmDeleteGrade(index) {
  const rules = rmGradeRules();
  rules.splice(index, 1);
  rmSet().gradeSetting = rules.map(r => r.t + '=' + r.n).join(', ');
  rmSetupOpen = 'grade';
  rmMarkDirty();
  drawResultMgmt();
}
function rmAddMergeGroup() {
  rmSet().mergeGroups.push({ id: uid('mg'), ids: [], method: 'avg' });
  rmSetupOpen = 'merge';
  rmMarkDirty();
  drawResultMgmt();
}
function rmRemoveMergeGroup(id) {
  const set = rmSet();
  set.mergeGroups = set.mergeGroups.filter(g => g.id !== id);
  rmMarkDirty();
  drawResultMgmt();
}
function rmToggleMergeSubject(groupId, subjectId) {
  const group = rmSet().mergeGroups.find(g => g.id === groupId);
  if (!group) return;
  group.ids = group.ids || [];
  group.ids = group.ids.includes(subjectId)
    ? group.ids.filter(x => x !== subjectId)
    : [...group.ids, subjectId];
  rmSetupOpen = 'merge';
  rmMarkDirty();
  drawResultMgmt();
}
function rmMergeMethod(groupId, method) {
  const group = rmSet().mergeGroups.find(g => g.id === groupId);
  if (!group) return;
  group.method = method;
  rmSetupOpen = 'merge';
  rmMarkDirty();
  drawResultMgmt();
}
function rmSummaryFor(st, merits) {
  const set = rmSet();
  const avg = rmAverage(st);
  const parts = [];
  const title = [set.examName.trim(), set.year].filter(Boolean).join(' ');
  if (title) parts.push(title);
  parts.push('মোট ' + rmFmt(rmTotal(st)) + '/' + rmFmt(rmFullTotal()));
  if (avg !== null) parts.push('গড় ' + bn(avg.toFixed(2)) + '%');
  if (rmDivision(st)) parts.push('বিভাগ: ' + rmDivision(st));
  if (merits.has(st.id)) parts.push('মেধাক্রম: ' + bn(merits.get(st.id)));
  if (rmAbsent(st)) parts.push('অনুপস্থিত বিষয় আছে');
  return parts.join(' — ');
}
async function rmSave() {
  if (rmSaving) return;
  const errors = rmValidate();
  if (errors.length) { toast(errors[0]); return; }
  const data = rmData();
  const set = rmSet();
  rmSaving = true;
  const prevDb = rmClone(db);
  const bar = document.getElementById('rmSaveBar');
  if (bar) bar.innerHTML = rmSaveBarHTML();
  try {
    // Another admin may have saved meanwhile: warn before overwriting.
    const s = session();
    if (serverEnabled() && s && s.token) {
      const state = await rpc('jamiya_state', { p_token: s.token });
      const serverRev = state && state.resultMgmt
        ? Number(state.resultMgmt.rev) || 0 : 0;
      if (serverRev !== rmBaseRev && !confirm(
          'অন্য এডমিন এর মধ্যে রেজাল্ট সেভ করেছেন। আপনার খসড়া দিয়ে '
          + 'সেটা বদলে দেবেন? বাতিল চাপলে পেজ রিলোড করে নতুনটা দেখুন।')) {
        rmSaving = false;
        if (bar) bar.innerHTML = rmSaveBarHTML();
        return;
      }
    }
    const liveIds = new Set(db.students.map(st => st.id));
    for (const each of data.sets) {
      for (const sid of Object.keys(each.marks))
        if (!liveIds.has(sid)) delete each.marks[sid];
      for (const sid of Object.keys(each.manual))
        if (!liveIds.has(sid)) delete each.manual[sid];
    }
    const group = rmGroupStudents();
    const groupIds = new Set(group.map(st => st.id));
    const merits = rmMerits(group);
    for (const st of db.students) {
      if (data.deletedSetIds.includes(st.resultSetId)) {
        st.result = ''; st.resultSetId = ''; st.resultSource = '';
      }
      if (!groupIds.has(st.id)) {
        if (st.resultSetId === set.id) {
          st.result = ''; st.resultSetId = ''; st.resultSource = '';
        }
        continue;
      }
      const manual = (set.manual[st.id] || '').trim();
      if (manual) {
        st.result = manual;
        st.resultSetId = set.id; st.resultSource = 'manual';
      } else if (rmStatus(st) === 'complete') {
        st.result = rmSummaryFor(st, merits);
        st.resultSetId = set.id; st.resultSource = 'marks';
      } else if (st.resultSetId === set.id) {
        st.result = ''; st.resultSetId = ''; st.resultSource = '';
      }
    }
    if (data.instName) db.settings.name = data.instName;
    if (data.instAddress) db.settings.address = data.instAddress;
    set.updatedAt = new Date().toISOString();
    set.updatedBy = me ? (me.name || me.username || '') : '';
    set.audit = [...(set.audit || []),
      { at: set.updatedAt, by: set.updatedBy }].slice(-50);
    data.rev = rmBaseRev + 1;
    data.deletedSetIds = [];
    db.resultMgmt = rmClone(data);
    const result = saveDB(db);
    if (result) await result;
    rmBaseRev = data.rev;
    rmDirty = false;
    try { sessionStorage.removeItem(RM_DRAFT_KEY); }
    catch (e) { console.warn('result draft clear failed', e); }
    rmSaving = false;
    db = loadDB();
    render();
    drawAdminResult();
    toast('রেজাল্ট সার্ভারে সেভ হয়েছে ✔');
  } catch (e) {
    console.warn('result save failed', e);
    db = prevDb; cacheDB(db);
    rmSaving = false;
    const bar2 = document.getElementById('rmSaveBar');
    if (bar2) bar2.innerHTML = rmSaveBarHTML();
    toast('সেভ হয়নি — ইন্টারনেট দেখে আবার “সেভ করুন” চাপুন');
  }
}
