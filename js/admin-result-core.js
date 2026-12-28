// Admin result management (menu -> ফলাফল), v2.
// Each exam/year/section/jamat is its own result SET with its own
// subjects, marks, merge groups and grade scale; old sets stay as
// history. Editing happens on a draft copy (rmDraft) that is NOT part
// of db, so saving some other page can never silently save unsaved
// marks, and a reload restores the draft from sessionStorage.
// A result is complete only when every subject has a mark or is
// marked অনুপস্থিত (ABS); average is a percentage (mark/full), a fail
// or absence caps the division at the lowest grade, and merit ranks
// are always within the student's own বিভাগ+জামাত group.
// Print/backup/student page live in admin-result-print.js.
let resultStudentId = null;
let resultQuery = '';
let rmEditingSubjectId = null;
let rmMergeOpen = false;
let rmDirty = false;
let rmSaving = false;
let rmDraft = null;
let rmBaseRev = 0;
let rmSetupOpen = '';
const RM_DRAFT_KEY = 'jamiyaResultDraft';
const RM_DEFAULT_GRADES =
  '80=মুমতাজ, 70=জায়্যিদ জিদ্দান, 60=জায়্যিদ, 50=মকবুল, 0=রাসিব';
const rmClone = o => JSON.parse(JSON.stringify(o ?? null));
const rmNum = v => {
  const s = String(v ?? '').trim()
    .replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c));
  if (!s || s === 'ABS') return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
};
const rmFmt = n => bn(Number.isInteger(n) ? n : Number(n.toFixed(2)));
const rmBnVal = v => v === 'ABS' ? 'অনুপস্থিত'
  : (v === '' || v == null ? '' : bn(String(v)));
function rmNewSet(partial) {
  return Object.assign({
    id: uid('rs'), examName: '', year: '', section: '', jamat: '',
    subjects: [], mergeGroups: [], marks: {}, manual: {},
    gradeSetting: RM_DEFAULT_GRADES, maxMeritRank: 10,
    noteLeft: '', noteRight: '', orientation: 'portrait',
    showInst: true, showNotes: true, includeIncomplete: false,
    audit: [], updatedAt: '', updatedBy: ''
  }, partial || {});
}
function rmSanitizeSet(raw) {
  const s = rmNewSet();
  if (!raw || typeof raw !== 'object') return s;
  for (const k of ['id', 'examName', 'year', 'section', 'jamat',
    'noteLeft', 'noteRight', 'updatedAt', 'updatedBy'])
    if (typeof raw[k] === 'string') s[k] = raw[k];
  if (typeof raw.gradeSetting === 'string') s.gradeSetting = raw.gradeSetting;
  if (raw.orientation === 'landscape') s.orientation = 'landscape';
  s.showInst = raw.showInst !== false;
  s.showNotes = raw.showNotes !== false;
  s.includeIncomplete = !!raw.includeIncomplete;
  const merit = parseInt(raw.maxMeritRank, 10);
  s.maxMeritRank = Number.isFinite(merit) && merit >= 0 ? merit : 10;
  const seen = new Set();
  s.subjects = (Array.isArray(raw.subjects) ? raw.subjects : [])
    .filter(x => x && typeof x.name === 'string' && x.name.trim())
    .map(x => {
      let id = idArg(x.id) || uid('sub');
      while (seen.has(id)) id = uid('sub');
      seen.add(id);
      return { id, name: x.name.trim(),
        full: x.full == null ? '' : String(x.full),
        pass: x.pass == null ? '' : String(x.pass) };
    });
  s.mergeGroups = (Array.isArray(raw.mergeGroups) ? raw.mergeGroups : [])
    .map(g => ({ id: idArg(g && g.id) || uid('mg'),
      ids: [...new Set((g && Array.isArray(g.ids) ? g.ids : [])
        .map(idArg).filter(id => seen.has(id)))],
      method: g && g.method === 'sum' ? 'sum' : 'avg' }));
  s.marks = {};
  if (raw.marks && typeof raw.marks === 'object')
    for (const [sid, row] of Object.entries(raw.marks)) {
      if (!row || typeof row !== 'object') continue;
      const clean = {};
      for (const sub of s.subjects) {
        const v = row[sub.id];
        if (v === 'ABS') clean[sub.id] = 'ABS';
        else if (v !== undefined && v !== '' && rmNum(v) !== null)
          clean[sub.id] = String(rmNum(v));
      }
      if (Object.keys(clean).length) s.marks[sid] = clean;
    }
  s.manual = {};
  if (raw.manual && typeof raw.manual === 'object')
    for (const [sid, text] of Object.entries(raw.manual))
      if (typeof text === 'string' && text.trim()) s.manual[sid] = text;
  s.audit = Array.isArray(raw.audit) ? raw.audit.slice(-50) : [];
  return s;
}
// Old flat shape (one set for everyone) becomes the first set.
function rmNormalizeData(raw) {
  const data = { version: 2, rev: 0, activeSetId: '', sets: [],
    deletedSetIds: [], instName: '', instAddress: '' };
  if (!raw || typeof raw !== 'object') {
    data.sets = [rmNewSet()];
  } else if (Array.isArray(raw.sets)) {
    data.rev = Number(raw.rev) || 0;
    data.sets = raw.sets.map(rmSanitizeSet);
    if (!data.sets.length) data.sets = [rmNewSet()];
    data.activeSetId = raw.activeSetId || '';
    data.deletedSetIds = Array.isArray(raw.deletedSetIds)
      ? raw.deletedSetIds.filter(x => typeof x === 'string') : [];
    data.instName = typeof raw.instName === 'string' ? raw.instName : '';
    data.instAddress = typeof raw.instAddress === 'string'
      ? raw.instAddress : '';
  } else {
    data.sets = [rmSanitizeSet(raw)];
  }
  if (!data.sets.some(s => s.id === data.activeSetId))
    data.activeSetId = data.sets[0].id;
  return data;
}
function rmEnsureDraft() {
  if (rmDraft) return rmDraft;
  const saved = rmNormalizeData(db.resultMgmt);
  rmBaseRev = saved.rev;
  rmDraft = saved;
  try {
    const raw = sessionStorage.getItem(RM_DRAFT_KEY);
    if (raw) {
      const held = JSON.parse(raw);
      if (held && held.baseRev === saved.rev && held.draft) {
        rmDraft = rmNormalizeData(held.draft);
        rmDirty = !!held.dirty;
        if (rmDirty) setTimeout(() =>
          toast('আগের অসেভ করা রেজাল্টের খসড়া ফিরে এসেছে — সেভ করুন'), 400);
      } else sessionStorage.removeItem(RM_DRAFT_KEY);
    }
  } catch (e) { console.warn('result draft restore failed', e); }
  return rmDraft;
}
function rmData() { return rmEnsureDraft(); }
function rmSet() {
  const d = rmData();
  return d.sets.find(s => s.id === d.activeSetId) || d.sets[0];
}
function rmPersistDraft() {
  try {
    sessionStorage.setItem(RM_DRAFT_KEY,
      JSON.stringify({ baseRev: rmBaseRev, dirty: rmDirty, draft: rmDraft }));
  } catch (e) { console.warn('result draft keep failed', e); }
}
function rmMarkDirty() {
  rmDirty = true;
  rmPersistDraft();
  const bar = document.getElementById('rmSaveBar');
  if (bar) bar.innerHTML = rmSaveBarHTML();
}
window.addEventListener('beforeunload', e => {
  if (rmDirty) { e.preventDefault(); e.returnValue = ''; }
});
function rmSetLabel(s) {
  return [s.examName || 'নামহীন পরীক্ষা', s.year,
    [s.jamat, s.section].filter(Boolean).join(' · ') || 'সব বিভাগ/জামাত']
    .filter(Boolean).join(' — ');
}
function rmMark(st, subjectId) {
  const row = rmSet().marks[st.id];
  return row && row[subjectId] !== undefined ? String(row[subjectId]) : '';
}
function rmEntered(st) {
  return rmSet().subjects.filter(s => rmMark(st, s.id) !== '').length;
}
function rmStatus(st) {
  const total = rmSet().subjects.length;
  if (!total) return 'none';
  const entered = rmEntered(st);
  if (!entered) return 'none';
  return entered === total ? 'complete' : 'partial';
}
function rmHasMarks(st) { return rmEntered(st) > 0; }
function rmTotal(st) {
  if (rmStatus(st) !== 'complete') return null;
  return rmSet().subjects.reduce(
    (sum, s) => sum + (rmNum(rmMark(st, s.id)) || 0), 0);
}
function rmFullTotal() {
  return rmSet().subjects.reduce((a, s) => a + (rmNum(s.full) || 0), 0);
}
function rmSetupReady() {
  const subs = rmSet().subjects;
  return subs.length > 0 && subs.every(s => (rmNum(s.full) || 0) > 0);
}
function rmValidMergeGroups() {
  const set = rmSet();
  const live = new Set(set.subjects.map(s => s.id));
  const used = new Set();
  const out = [];
  for (const g of set.mergeGroups) {
    const ids = (g.ids || []).filter(id => live.has(id) && !used.has(id));
    if (ids.length >= 2) {
      ids.forEach(id => used.add(id));
      out.push({ ids, method: g.method === 'sum' ? 'sum' : 'avg' });
    }
  }
  return out;
}
// Average is a percentage: each subject counts mark/full x 100, so a
// 50-mark and a 100-mark subject weigh fairly. Merged subjects count
// as one unit (average of percents, or summed marks / summed full).
function rmAverage(st) {
  const set = rmSet();
  if (rmStatus(st) !== 'complete' || !rmSetupReady()) return null;
  const byId = new Map(set.subjects.map(s => [s.id, s]));
  const pct = id => (rmNum(rmMark(st, id)) || 0) / rmNum(byId.get(id).full) * 100;
  const groups = rmValidMergeGroups();
  const inGroup = new Set();
  let sum = 0, count = 0;
  for (const g of groups) {
    g.ids.forEach(id => inGroup.add(id));
    if (g.method === 'sum') {
      const got = g.ids.reduce((a, id) => a + (rmNum(rmMark(st, id)) || 0), 0);
      const full = g.ids.reduce((a, id) => a + rmNum(byId.get(id).full), 0);
      sum += got / full * 100;
    } else sum += g.ids.reduce((a, id) => a + pct(id), 0) / g.ids.length;
    count++;
  }
  for (const s of set.subjects) {
    if (inGroup.has(s.id)) continue;
    sum += pct(s.id); count++;
  }
  return count ? sum / count : null;
}
function rmGradeRules() {
  return rmSet().gradeSetting.split(/[,\n]/).map(item => {
    const parts = item.split('=');
    if (parts.length < 2) return null;
    const t = rmNum(parts[0]);
    const name = parts.slice(1).join('=').trim();
    return t === null || !name ? null : { t, name };
  }).filter(Boolean).sort((a, b) => b.t - a.t);
}
function rmFailed(st) {
  return rmSet().subjects.some(s => {
    const v = rmMark(st, s.id);
    if (v === 'ABS') return true;
    const pass = rmNum(s.pass), mark = rmNum(v);
    return pass !== null && mark !== null && mark < pass;
  });
}
function rmAbsent(st) {
  return rmSet().subjects.some(s => rmMark(st, s.id) === 'ABS');
}
function rmDivision(st) {
  if (rmStatus(st) !== 'complete') return '';
  const rules = rmGradeRules();
  if (rmFailed(st))
    return rules.length ? rules[rules.length - 1].name : 'রাসিব';
  const avg = rmAverage(st);
  if (avg === null || !rules.length) return '';
  const shown = Number(avg.toFixed(2)); // division matches shown average
  const rule = rules.find(r => shown >= r.t);
  return rule ? rule.name : '';
}
// Merit is always inside the student's own বিভাগ+জামাত group, even
// when the table shows everyone; equal percent+total share a rank.
function rmMerits(list) {
  const set = rmSet();
  const map = new Map();
  if (!set.subjects.length || !(Number(set.maxMeritRank) > 0)) return map;
  const groups = new Map();
  for (const st of list) {
    if (rmStatus(st) !== 'complete' || rmFailed(st)) continue;
    const key = (st.className || '') + '|' + (st.jamat || '');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ st, total: rmTotal(st) || 0,
      avg: rmAverage(st) });
  }
  for (const rows of groups.values()) {
    rows.sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1) || b.total - a.total);
    let prevKey = null, rank = 0;
    rows.forEach((item, i) => {
      const key = (item.avg === null ? 'x' : item.avg.toFixed(4))
        + '|' + item.total;
      if (key !== prevKey) { rank = i + 1; prevKey = key; }
      if (rank <= Number(set.maxMeritRank)) map.set(item.st.id, rank);
    });
  }
  return map;
}
function rmGroupStudents() {
  const set = rmSet();
  return sortedStudents().filter(st =>
    (!set.section || st.className === set.section)
    && (!set.jamat || st.jamat === set.jamat));
}
function rmVisibleStudents(group) {
  const q = resultQuery.trim().toLowerCase()
    .replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c));
  if (!q) return group;
  return group.filter(st => [st.dakhila, st.name, st.nameEn, st.father,
    st.mother, st.guardian, st.phone, st.fatherPhone, st.className,
    st.jamat].some(v => String(v || '').toLowerCase()
      .replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c)).includes(q)));
}
function rmValidate() {
  const set = rmSet();
  const errors = [];
  if (!set.examName.trim()) errors.push('পরীক্ষার নাম লিখুন');
  if (!set.subjects.length) errors.push('আগে বিষয় যোগ করুন');
  const names = new Set();
  for (const s of set.subjects) {
    const key = s.name.trim().toLowerCase();
    if (names.has(key)) errors.push('একই নামে দুই বিষয়: ' + s.name);
    names.add(key);
    const full = rmNum(s.full), pass = rmNum(s.pass);
    if (full === null || full <= 0 || full > 1000)
      errors.push(s.name + ': পূর্ণমান ১–১০০০-এর মধ্যে দিন');
    if (s.pass !== '' && (pass === null || pass < 0
        || (full !== null && pass > full)))
      errors.push(s.name + ': পাস নাম্বার পূর্ণমানের বেশি/ভুল');
  }
  const thresholds = new Set();
  for (const r of rmGradeRules()) {
    if (r.t < 0 || r.t > 100) errors.push('গ্রেডের সীমা ০–১০০: ' + r.name);
    if (thresholds.has(r.t)) errors.push('গ্রেডে একই সীমা দুইবার: ' + rmFmt(r.t));
    thresholds.add(r.t);
  }
  for (const [sid, row] of Object.entries(set.marks))
    for (const s of set.subjects) {
      const v = row[s.id];
      if (v === undefined || v === 'ABS') continue;
      const n = rmNum(v), full = rmNum(s.full);
      if (n === null || n < 0 || (full !== null && n > full)) {
        const st = db.students.find(x => x.id === sid);
        errors.push((st ? st.name : sid) + ' — ' + s.name + ': নাম্বার ভুল');
      }
    }
  return [...new Set(errors)].slice(0, 6);
}
function drawAdminResult() {
  const body = document.getElementById('resultBody');
  if (!body) return;
  rmEnsureDraft();
  if (resultStudentId && db.students.some(s => s.id === resultStudentId))
    drawStudentResultPage();
  else { resultStudentId = null; drawResultMgmt(); }
}

