// Attendance (হাজিরা): teacher/admin marking, admin report,
// guardian view. Data: db.attendance = { "YYYY-MM-DD": { studentId:
// "present" | "absent" | "leave" } } in private server data.
// Teacher saves go through the jamiya_save_attendance RPC (see
// supabase-attendance.sql) because jamiya_save is admin-only;
// guardians only ever receive their own students' marks.
const ATT_LABEL = { present: 'উপস্থিত', absent: 'অনুপস্থিত', leave: 'ছুটি' };
const attBn = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
function attToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
}
function attData() {
  if (!db.attendance || typeof db.attendance !== 'object') db.attendance = {};
  return db.attendance;
}
function attStudents() {
  return (db.students || []).filter(st => st.status !== 'বাতিল');
}
function attDivisions() {
  const names = [];
  for (const st of attStudents())
    if (st.className && !names.includes(st.className)) names.push(st.className);
  return names;
}
function attJamats(division) {
  const names = [];
  for (const st of attStudents()) {
    if (division && st.className !== division) continue;
    if (st.jamat && !names.includes(st.jamat)) names.push(st.jamat);
  }
  return names;
}
// Counts for one student; month = "YYYY-MM" or '' for all time.
// Percentage excludes leave days: present / (present + absent).
function attStats(studentId, month) {
  const out = { present: 0, absent: 0, leave: 0, pct: null };
  for (const [date, marks] of Object.entries(attData())) {
    if (month && !date.startsWith(month)) continue;
    const v = marks && marks[studentId];
    if (v && out[v] !== undefined) out[v]++;
  }
  const base = out.present + out.absent;
  out.pct = base ? Math.round(out.present * 100 / base) : null;
  return out;
}
function attDayCounts(date) {
  const out = { present: 0, absent: 0, leave: 0 };
  for (const v of Object.values(attData()[date] || {}))
    if (out[v] !== undefined) out[v]++;
  return out;
}

// ---- Marking (teacher panel + admin হাজিরা tab) ----
let attDate = attToday();
let attDivision = '';
let attJamat = '';
let attDraft = null; // { studentId: status } for attDate, unsaved edits
let attSaving = false;
function attLoadDraft() {
  attDraft = { ...(attData()[attDate] || {}) };
}
function attMarkList() {
  return attStudents().filter(st =>
    (!attDivision || st.className === attDivision)
    && (!attJamat || st.jamat === attJamat))
    .sort((a, b) => String(a.dakhila || '').localeCompare(String(b.dakhila || ''))
      || String(a.name || '').localeCompare(String(b.name || ''), 'bn'));
}
function attMarkHTML() {
  if (!attDraft) attLoadDraft();
  const divisions = attDivisions();
  const jamats = attJamats(attDivision);
  const rows = attMarkList();
  const counts = { present: 0, absent: 0, leave: 0 };
  for (const st of rows) if (counts[attDraft[st.id]] !== undefined) counts[attDraft[st.id]]++;
  const opt = (v, label, cur) =>
    `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
  return `<div class="att-tools">
      <label>তারিখ<input type="date" id="attDate" value="${attDate}" max="${attToday()}" onchange="attDateChange(this.value)"></label>
      <label>বিভাগ<select onchange="attDivisionChange(this.value)">
        ${opt('', 'সব বিভাগ', attDivision)}${divisions.map(d => opt(d, d, attDivision)).join('')}
      </select></label>
      <label>জামাত<select onchange="attJamatChange(this.value)">
        ${opt('', 'সব জামাত', attJamat)}${jamats.map(j => opt(j, j, attJamat)).join('')}
      </select></label>
    </div>
    <div class="att-summary">
      <span class="att-chip present">উপস্থিত ${attBn(counts.present)}</span>
      <span class="att-chip absent">অনুপস্থিত ${attBn(counts.absent)}</span>
      <span class="att-chip leave">ছুটি ${attBn(counts.leave)}</span>
      <span class="att-chip">মোট ${attBn(rows.length)} জন</span>
    </div>
    ${rows.length ? `<div class="att-rows">${rows.map(st => `
      <div class="att-row">
        <div class="att-name"><b>${esc(st.name)}</b>
          <small>${esc([st.dakhila ? 'দাখেলা ' + st.dakhila : '', st.jamat, st.className].filter(Boolean).join(' · '))}</small></div>
        <div class="att-btns">${['present', 'absent', 'leave'].map(v =>
          `<button type="button" class="att-btn ${v}${attDraft[st.id] === v ? ' on' : ''}"
            onclick="attSet('${esc(st.id)}','${v}')">${ATT_LABEL[v]}</button>`).join('')}
        </div>
      </div>`).join('')}</div>`
    : '<div class="empty">এই শ্রেণীতে ছাত্র নেই।</div>'}
    <div class="att-actions">
      <button type="button" class="btn small ghost" onclick="attAllPresent()">সবাই উপস্থিত</button>
      <button type="button" class="btn" id="attSaveBtn" onclick="attSave()" ${attSaving ? 'disabled' : ''}>হাজিরা সেভ করুন</button>
    </div>`;
}
function attRedraw() {
  const el = document.getElementById('attMark');
  if (el) el.innerHTML = attMarkHTML();
  const rep = document.getElementById('attReport');
  if (rep) rep.innerHTML = attReportHTML();
}
function attDateChange(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
  attDate = v; attLoadDraft(); attRedraw();
}
function attDivisionChange(v) { attDivision = v; attJamat = ''; attRedraw(); }
function attJamatChange(v) { attJamat = v; attRedraw(); }
function attSet(id, v) {
  if (!attDraft) attLoadDraft();
  attDraft[id] = attDraft[id] === v ? '' : v;
  if (!attDraft[id]) delete attDraft[id];
  attRedraw();
}
function attAllPresent() {
  if (!attDraft) attLoadDraft();
  for (const st of attMarkList()) attDraft[st.id] = 'present';
  attRedraw();
}
async function attSave() {
  if (attSaving) return;
  const marks = {};
  for (const st of attMarkList())
    marks[st.id] = attDraft[st.id] || '';
  if (!Object.keys(marks).length) { toast('এই শ্রেণীতে ছাত্র নেই'); return; }
  attSaving = true; attRedraw();
  try {
    const s = session();
    if (serverEnabled() && s && s.token) {
      const res = await rpc('jamiya_save_attendance',
        { p_token: s.token, p_date: attDate, p_marks: marks });
      if (res && res.error) throw new Error(res.error);
    }
    const day = { ...(attData()[attDate] || {}) };
    for (const [id, v] of Object.entries(marks)) {
      if (v) day[id] = v; else delete day[id];
    }
    if (Object.keys(day).length) attData()[attDate] = day;
    else delete attData()[attDate];
    attLoadDraft();
    cacheDB(db);
    toast('হাজিরা সেভ হয়েছে ✔');
  } catch (e) {
    console.warn('attendance save failed', e);
    toast(/jamiya_save_attendance|PGRST202|Could not find/i.test(String(e.message || e))
      ? 'সার্ভারে হাজিরা এখনো চালু হয়নি — এডমিনকে জানান'
      : 'হাজিরা সেভ হয়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন');
  } finally {
    attSaving = false; attRedraw();
  }
}

// ---- Admin report: day summary + month percentage per student ----
let attMonth = attToday().slice(0, 7);
function attMonthChange(v) {
  if (/^\d{4}-\d{2}$/.test(v)) { attMonth = v; attRedraw(); }
}
function attReportHTML() {
  const day = attDayCounts(attDate);
  const rows = attStudents()
    .filter(st => (!attDivision || st.className === attDivision)
      && (!attJamat || st.jamat === attJamat))
    .map(st => ({ st, s: attStats(st.id, attMonth) }))
    .sort((a, b) => String(a.st.dakhila || '').localeCompare(String(b.st.dakhila || '')));
  return `<h3>হাজিরা রিপোর্ট</h3>
    <div class="att-tools">
      <label>দিনের হিসাব<input type="date" value="${attDate}" max="${attToday()}" onchange="attDateChange(this.value)"></label>
      <label>মাসের হিসাব<input type="month" value="${attMonth}" onchange="attMonthChange(this.value)"></label>
    </div>
    <div class="att-summary">
      <span class="att-chip present">আজ/ওই দিন উপস্থিত ${attBn(day.present)}</span>
      <span class="att-chip absent">অনুপস্থিত ${attBn(day.absent)}</span>
      <span class="att-chip leave">ছুটি ${attBn(day.leave)}</span>
    </div>
    ${rows.length ? `<div class="att-table-wrap"><table class="att-table">
      <thead><tr><th>নাম</th><th>উপস্থিত</th><th>অনুপস্থিত</th><th>ছুটি</th><th>শতকরা</th></tr></thead>
      <tbody>${rows.map(({ st, s }) => `<tr>
        <td><b>${esc(st.name)}</b><small>${esc([st.dakhila ? 'দাখেলা ' + st.dakhila : '', st.jamat, st.className].filter(Boolean).join(' · '))}</small></td>
        <td>${attBn(s.present)}</td><td>${attBn(s.absent)}</td><td>${attBn(s.leave)}</td>
        <td><b>${s.pct === null ? '—' : attBn(s.pct) + '%'}</b></td></tr>`).join('')}
      </tbody></table></div>
      <p class="note" style="text-align:left">শতকরা = উপস্থিত ÷ (উপস্থিত + অনুপস্থিত), ছুটি বাদে।</p>`
    : '<div class="empty">ছাত্র নেই।</div>'}`;
}
function drawAdminAttendance() {
  const el = document.getElementById('tab-attendance');
  if (!el) return;
  el.innerHTML = `<h3>হাজিরা</h3><div id="attMark">${attMarkHTML()}</div>
    <div id="attReport">${attReportHTML()}</div>`;
}
function drawTeacherAttendance() {
  const el = document.getElementById('attMark');
  if (el) el.innerHTML = attMarkHTML();
}
