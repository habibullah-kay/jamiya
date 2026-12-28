// Admin ফলাফল page: the user's own result-management design, exactly
// as in his HTML sample (result-mgmt.html is that page, unchanged
// except a save bridge). This file only feeds it Jamiya data:
// students (name + দাখেলা) come from the Jamiya student list, and
// every save inside the page is stored on the server in
// db.resultMgmt.original, with a summary on each student record so
// the guardian result page shows it. Marks stay admin-only
// (resultMgmt is private data; see store.js / result-privacy SQL).
let resultStudentId = null;
let rmFrameReady = false;
let rmSaveTimer = null;
let rmLastSaved = '';

const rmClone = o => JSON.parse(JSON.stringify(o ?? null));
const rmBn = v => String(v).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);

// Old v2 shape (exam sets) -> the sample page's flat shape, once.
// Subjects/marks/merge/grades of the active set are carried over;
// hand-written results become the guardian summary.
function rmFromSets(raw) {
  const sets = Array.isArray(raw && raw.sets) ? raw.sets : [];
  const set = sets.find(s => s.id === raw.activeSetId) || sets[0];
  if (!set) return null;
  const byId = {};
  for (const st of db.students) {
    const row = (set.marks && set.marks[st.id]) || {};
    byId[st.dakhila] = {
      id: 100000 + (parseInt(st.dakhila, 10) || 0),
      name: st.name || '', dakhila: st.dakhila || '',
      marks: rmClone(row), editing: false, saved: true,
      meritRank: '', division: ''
    };
    const manual = set.manual && set.manual[st.id];
    if (manual && String(manual).trim()) {
      if (!st.result) st.result = String(manual).trim();
      (db.resultMgmt.manual = db.resultMgmt.manual || {})
        [st.dakhila] = String(manual).trim();
    }
  }
  return {
    subjects: rmClone(set.subjects || []),
    students: Object.values(byId),
    institutionName: raw.instName || '',
    institutionAddress: raw.instAddress || '',
    examName: set.examName || '',
    className: [set.jamat, set.section].filter(Boolean).join(' · '),
    gradeSetting: set.gradeSetting ||
      '80=মুমতাজ, 70=জায়্যিদ জিদ্দান, 60=জায়্যিদ, 50=মকবুল, 0=রাসিব',
    mergeGroups: rmClone(set.mergeGroups || []),
    maxMeritRank: set.maxMeritRank || 0,
    noteLeft: set.noteLeft || '', noteRight: set.noteRight || '',
    pageOrientation: set.orientation || 'portrait',
    showMode: 'all'
  };
}

// Seed for the sample page: saved result data, with the student rows
// synced to the Jamiya student list (new students appear, deleted
// students' rows go, names follow the student record).
function rmSeedData() {
  const raw = db.resultMgmt || {};
  let data = raw.original && Array.isArray(raw.original.students)
    ? rmClone(raw.original) : rmFromSets(raw);
  if (!data) data = { subjects: [], students: [], mergeGroups: [] };
  if (!Array.isArray(data.subjects)) data.subjects = [];
  if (!Array.isArray(data.mergeGroups)) data.mergeGroups = [];
  const rows = new Map();
  for (const r of data.students || [])
    if (r && r.dakhila) rows.set(String(r.dakhila), r);
  data.students = db.students.map(st => {
    const row = rows.get(String(st.dakhila)) || {
      id: 100000 + (parseInt(st.dakhila, 10) || 0),
      marks: {}, editing: false, saved: true, meritRank: '', division: ''
    };
    row.name = st.name || '';
    row.dakhila = st.dakhila || '';
    if (!row.marks || typeof row.marks !== 'object') row.marks = {};
    return row;
  });
  if (!data.institutionName)
    data.institutionName = (db.settings && db.settings.name) || '';
  if (!data.institutionAddress)
    data.institutionAddress = (db.settings && db.settings.address) || '';
  if (!data.gradeSetting)
    data.gradeSetting =
      '80=মুমতাজ, 70=জায়্যিদ জিদ্দান, 60=জায়্যিদ, 50=মকবুল, 0=রাসিব';
  return data;
}

// Guardian summary with the corrected calculation (design unchanged):
// only complete results publish (every subject has a mark); average is
// a percentage against each subject's full marks (merge group counts
// as one unit, never above 100); a failed subject (below pass mark)
// gives the lowest division and no merit rank; equal totals share a
// rank, capped by "মেধাক্রম দেখানো হবে প্রথম কতজন".
function rmSummaries(data) {
  const subjects = data.subjects || [];
  const fullOf = s => {
    const v = parseFloat(s && s.full);
    return Number.isFinite(v) && v > 0 ? v : 100;
  };
  const mark = (row, s) => {
    const v = parseFloat(row.marks && row.marks[s.id]);
    return Number.isFinite(v) ? Math.min(Math.max(v, 0), fullOf(s)) : 0;
  };
  const complete = row => subjects.length > 0 && subjects.every(s => {
    const v = row.marks && row.marks[s.id];
    return v !== undefined && v !== null && String(v).trim() !== '' &&
      Number.isFinite(parseFloat(v));
  });
  const failed = row => subjects.some(s => {
    const pass = parseFloat(s.pass);
    return Number.isFinite(pass) && pass > 0 && mark(row, s) < pass;
  });
  const live = new Set(subjects.map(s => s.id));
  const used = new Set(), groups = [];
  for (const g of data.mergeGroups || []) {
    const ids = (g.ids || []).filter(id => live.has(id) && !used.has(id));
    if (ids.length >= 2) {
      ids.forEach(id => used.add(id));
      groups.push({ ids, method: g.method === 'sum' ? 'sum' : 'avg' });
    }
  }
  const total = row => subjects.reduce((a, s) => a + mark(row, s), 0);
  const average = row => {
    if (!subjects.length) return '';
    const inGroup = new Set();
    let sum = 0, count = 0;
    for (const g of groups) {
      let marks = 0, fulls = 0, percents = 0;
      g.ids.forEach(id => {
        inGroup.add(id);
        const sub = subjects.find(x => x.id === id);
        marks += mark(row, sub); fulls += fullOf(sub);
        percents += mark(row, sub) / fullOf(sub) * 100;
      });
      sum += g.method === 'sum' ? marks / fulls * 100
        : percents / g.ids.length;
      count++;
    }
    for (const s of subjects)
      if (!inGroup.has(s.id)) {
        sum += mark(row, s) / fullOf(s) * 100; count++;
      }
    return count ? (sum / count).toFixed(2) : '';
  };
  const rules = String(data.gradeSetting || '').split(/[,\n]/)
    .map(item => {
      const p = item.split('=');
      if (p.length < 2) return null;
      const threshold = parseFloat(p[0].trim());
      const division = p.slice(1).join('=').trim();
      return Number.isFinite(threshold) && division
        ? { threshold: Math.min(100, Math.max(0, threshold)), division }
        : null;
    }).filter(Boolean).sort((a, b) => b.threshold - a.threshold)
    .filter((r, i, a) => i === 0 || r.threshold !== a[i - 1].threshold);
  const ranked = (data.students || [])
    .filter(row => complete(row) && !failed(row))
    .map(row => ({ row, total: total(row) }))
    .sort((a, b) => b.total - a.total);
  const ranks = new Map();
  let prev = null, rank = 0;
  ranked.forEach((item, i) => {
    if (i === 0 || item.total !== prev) { rank = i + 1; prev = item.total; }
    const cap = parseInt(data.maxMeritRank, 10) || 0;
    ranks.set(String(item.row.dakhila),
      cap > 0 && rank <= cap ? rank : 0);
  });
  const out = {};
  for (const row of data.students || []) {
    if (!complete(row)) continue;
    const avg = average(row);
    const rounded = Math.round(parseFloat(avg) * 100) / 100;
    const rule = failed(row)
      ? rules[rules.length - 1]
      : rules.find(r => rounded >= r.threshold);
    const parts = [];
    if (data.examName) parts.push(data.examName);
    parts.push('মোট ' + rmBn(total(row)));
    parts.push('গড় ' + rmBn(avg));
    if (rule) parts.push(rule.division);
    const r = ranks.get(String(row.dakhila));
    if (r) parts.push('মেধাক্রম ' + rmBn(r));
    out[String(row.dakhila)] = parts.join(' — ');
  }
  return out;
}

function rmApplySave(data) {
  if (!data || !Array.isArray(data.students) ||
      !Array.isArray(data.subjects)) return;
  const key = JSON.stringify(data);
  if (key === rmLastSaved) return;
  rmLastSaved = key;
  const summaries = rmSummaries(data);
  // Hand-written results (from before) survive: marks summary wins,
  // otherwise the hand-written text stays for the guardian.
  const manual = (db.resultMgmt && db.resultMgmt.manual) || {};
  for (const st of db.students) {
    const text = summaries[String(st.dakhila)] ||
      manual[String(st.dakhila)];
    if (text) st.result = text;
    else if (st.result && db.resultMgmt && db.resultMgmt.original)
      delete st.result;
  }
  db.resultMgmt = { original: data, manual };
  const r = saveDB(db);
  if (r) r.catch(e => console.warn('result save failed', e));
}

window.addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || !e.data.jamiyaResult)
    return;
  const data = e.data.jamiyaResult;
  clearTimeout(rmSaveTimer);
  rmSaveTimer = setTimeout(() => rmApplySave(data), 700);
});

function drawAdminResult() {
  const body = document.getElementById('resultBody');
  if (!body) return;
  if (body.querySelector('iframe')) return; // keep the page as-is
  try {
    localStorage.setItem('resultManagerData',
      JSON.stringify(rmSeedData()));
  } catch (e) { console.warn('result seed failed', e); }
  rmLastSaved = '';
  body.innerHTML =
    '<iframe id="rmFrame" title="রেজাল্ট ম্যানেজমেন্ট" ' +
    'src="result-mgmt.html?v=20261228-security-result" ' +
    'style="display:block;width:100%;height:calc(100dvh - 150px);' +
    'min-height:560px;border:0;border-radius:14px"></iframe>';
  const frame = document.getElementById('rmFrame');
  frame.addEventListener('load', () => {
    rmFrameReady = true;
    if (resultStudentId) rmFindStudent(resultStudentId);
  });
}

function rmFindStudent(id) {
  const st = db.students.find(s => s.id === id);
  const frame = document.getElementById('rmFrame');
  if (!st || !frame || !rmFrameReady) return;
  frame.contentWindow.postMessage(
    { jamiyaFind: String(st.dakhila || '') }, location.origin);
}

// Student More-info -> ফলাফল: open the page at that student's row.
function openStudentResult(id) {
  if (!db.students.some(s => s.id === id)) return;
  resultStudentId = id;
  openTab('result');
  setTimeout(() => rmFindStudent(id), 350);
}
