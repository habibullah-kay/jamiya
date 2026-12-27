const db = loadDB();
const s = db.settings;
const c = db.content;
document.title = s.name;
for (const [id, v] of [['mName', s.name], ['fName', s.name], ['fName2', s.name],
  ['iName', s.name], ['iAddr', s.address],
  ['mAddr', s.address], ['fAddr', s.address], ['mBadge', s.badge], ['fPhone', s.phone],
  ['cWelcome', c.welcome], ['cIntro', c.intro], ['cAdmKicker', c.admKicker], ['cAdmTitle', c.admTitle],
  ['cAdmText', c.admText], ['cItems', c.items], ['cBreak', c.breakText],
  ['cMeet', c.meet], ['cMeetNote', c.meetNote], ['cFood', c.food],
  ['cFinance', c.finance], ['cDisciplineNote', c.disciplineNote],
  ['cSuccessTitle', c.successTitle], ['cSuccessText', c.successText]]) {
  const el = document.getElementById(id);
  if (el) el.textContent = v;
}
document.getElementById('cConditions').innerHTML =
  c.conditions.map(x => `<li>${esc(x)}</li>`).join('');
document.getElementById('cDiscipline').innerHTML =
  c.discipline.map(x => `<li>${esc(x)}</li>`).join('');
document.getElementById('cSuccess').innerHTML =
  (c.success || []).map(x => `<li>${esc(x)}</li>`).join('');
document.getElementById('sections').innerHTML = db.sections.map(x =>
  `<div class="card"><b>${esc(x.name)}</b><ul>${x.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`).join('');
document.getElementById('fees').innerHTML = db.fees.map(f =>
  `<tr><td>${esc(f.label)}</td><td>${esc(f.amount)}</td></tr>`).join('') +
  `<tr><td><b>সর্বমোট</b></td><td>এডমিন থেকে</td></tr>`;
document.getElementById('notices').innerHTML = db.notices.length
  ? db.notices.map(n =>
      `<div class="panel-card"><h3>${esc(n.title)}</h3><p>${esc(n.body)}</p></div>`).join('')
  : '';

// Academic-year month grid (example notes; admin edits content above).
const MONTHS = [
  ['শাওয়াল', 'বিরতি এডমিন থেকে'], ['যিলকদ', ''], ['যিলহজ', 'বিরতি এডমিন থেকে'],
  ['মুহাররম', ''], ['সফর', ''], ['রবিউল আউয়াল', 'বিরতি এডমিন থেকে'],
  ['রবিউস সানী', ''], ['জুমাদাল উলা', ''], ['জুমাদাল উখরা', 'বিরতি এডমিন থেকে'],
  ['রজব', 'দাখেলার আবেদন'], ['শাবান', 'বার্ষিক বিরতি'], ['রামাযান', 'বিরতি']
];
document.getElementById('months').innerHTML = MONTHS.map(([m, n]) =>
  `<div class="month${m === 'রজব' ? ' hot' : ''}"><b>${m}</b><span>${n}</span></div>`).join('');
document.getElementById('yearTabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  document.querySelectorAll('#yearTabs button').forEach(x => x.classList.toggle('on', x === b));
});

// Photo gallery: photos added from the admin panel (demo: this browser).
const seenSrc = new Set();
const photos = (db.photos || []).filter(p => {
  if (!p || !/^(data:image\/|https?:\/\/)/.test(p.src || '') || seenSrc.has(p.src)) return false;
  seenSrc.add(p.src); return true;
});
if (photos.length) {
  document.getElementById('photosSec').classList.remove('hidden');
  document.getElementById('photoGrid').innerHTML = photos.map((p, i) =>
    `<figure class="photo" data-i="${i}"><img src="${esc(p.src)}" alt="${esc(p.caption || 'মাদ্রাসার ছবি')}" loading="lazy">` +
    (p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : '') + '</figure>').join('');
  const lb = document.getElementById('lightbox');
  document.getElementById('photoGrid').addEventListener('click', e => {
    const f = e.target.closest('.photo'); if (!f) return;
    const p = photos[Number(f.dataset.i)];
    document.getElementById('lightImg').src = p.src;
    document.getElementById('lightCap').textContent = p.caption || '';
    lb.classList.remove('hidden');
  });
  lb.addEventListener('click', () => lb.classList.add('hidden'));
}

// Age check: day / month / year selects + হাফেজ / গায়রে হাফেজ pills.
const BN = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const daySel = document.getElementById('dobDay');
const monthSel = document.getElementById('dobMonth');
const yearSel = document.getElementById('dobYear');
daySel.innerHTML = '<option value="">দিন</option>' +
  Array.from({ length: 31 }, (_, i) => `<option>${BN(i + 1)}</option>`).join('');
monthSel.innerHTML = '<option value="">মাস</option>' +
  ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর']
    .map((m, i) => `<option value="${i}">${m}</option>`).join('');
const thisYear = new Date().getFullYear();
yearSel.innerHTML = '<option value="">বছর</option>' +
  Array.from({ length: 25 }, (_, i) => `<option>${BN(thisYear - i)}</option>`).join('');
let status = 'হাফেজ';
function showAge() {
  const out = document.getElementById('ageOut');
  const d = daySel.selectedIndex, m = monthSel.value, y = yearSel.selectedIndex;
  if (!d || m === '' || !y) { out.textContent = ''; return; }
  const born = new Date(thisYear - y + 1, Number(m), d), now = new Date();
  let years = now.getFullYear() - born.getFullYear();
  if (now < new Date(now.getFullYear(), born.getMonth(), born.getDate())) years--;
  out.textContent = years >= 0
    ? `বর্তমান বয়স প্রায় ${BN(years)} বছর (${status})। কোন বিভাগে ভর্তি হবে দফতর থেকে নিশ্চিত করুন।`
    : 'জন্মতারিখ ঠিক করে দিন।';
}
for (const el of [daySel, monthSel, yearSel]) el.addEventListener('change', showAge);
document.getElementById('statusPills').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  document.querySelectorAll('#statusPills button').forEach(x => x.classList.toggle('on', x === b));
  status = b.textContent.trim();
  showAge();
});

// Top-right corner menu: toggle dropdown, close on link/outside/Escape.
const menuBtn = document.getElementById('menuBtn');
const topMenu = document.getElementById('topMenu');
if (menuBtn && topMenu) {
  const setMenu = open => {
    topMenu.classList.toggle('hidden', !open);
    menuBtn.setAttribute('aria-expanded', String(open));
  };
  menuBtn.addEventListener('click', e => {
    e.stopPropagation();
    setMenu(topMenu.classList.contains('hidden'));
  });
  topMenu.addEventListener('click', () => setMenu(false));
  document.addEventListener('click', e => {
    if (!topMenu.contains(e.target)) setMenu(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') setMenu(false);
  });
}

// Dashboard at the top of the body: live counts from the same site data.
const BN_NUM = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
for (const [id, v] of [['dashBadge', s.badge], ['dashPhone', s.phone],
  ['dashSections', BN_NUM((db.sections || []).length) + 'টি'],
  ['dashNotices', BN_NUM((db.notices || []).length) + 'টি']]) {
  const el = document.getElementById(id);
  if (el && v) el.textContent = v;
}
