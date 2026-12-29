const db = loadDB();
const s = db.settings;
const c = db.content;
document.title = s.name;
for (const [id, v] of [['mName', s.name], ['fName', s.name], ['fName2', s.name],
  ['iName', s.name], ['iAddr', s.address],
  ['mAddr', s.address], ['fAddr', s.address], ['mBadge', s.badge], ['fPhone', s.phone],
  ['cWelcome', c.welcome], ['cIntro', c.intro], ['cAdmKicker', c.admKicker], ['cAdmTitle', c.admTitle],
  ['cAdmText', c.admText], ['cProfileIntro', c.profileIntro], ['cBreak', c.breakText],
  ['cMeet', c.meet], ['cMeetNote', c.meetNote], ['cFood', c.food],
  ['cFinance', c.finance], ['cDisciplineNote', c.disciplineNote],
  ['cSuccessTitle', c.successTitle], ['cSuccessText', c.successText]]) {
  const el = document.getElementById(id);
  if (el) el.textContent = v;
}
// Admission on/off (admin toggle): closed shows on the home card too.
if (s.admissionOpen === false) {
  const badge = document.getElementById('mBadge');
  if (badge) badge.textContent = 'আবেদন বন্ধ';
  const admBtn = document.getElementById('admBtn');
  if (admBtn) admBtn.textContent = 'আবেদন বন্ধ আছে';
}
const fPhone = document.getElementById('fPhone');
if (fPhone && s.phone) {
  const digits = String(s.phone).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/\D/g, '');
  if (digits) fPhone.href = 'tel:+880' + digits.replace(/^0/, '');
}
document.getElementById('cProfilePoints').innerHTML =
  (c.profilePoints || []).map(x => {
    const i = String(x).indexOf(':');
    return i > 0
      ? `<li><span><b>${esc(String(x).slice(0, i + 1))}</b>${esc(String(x).slice(i + 1))}</span></li>`
      : `<li><span>${esc(x)}</span></li>`;
  }).join('');
document.getElementById('cDiscipline').innerHTML =
  c.discipline.map(x => `<li>${esc(x)}</li>`).join('');
document.getElementById('cSuccess').innerHTML =
  (c.success || []).map(x => `<li>${esc(x)}</li>`).join('');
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

