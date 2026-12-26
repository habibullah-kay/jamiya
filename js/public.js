const db = loadDB();
const s = db.settings;
document.title = s.name;
for (const [id, v] of [['mName', s.name], ['fName', s.name], ['mAddr', s.address], ['fAddr', s.address],
  ['mBadge', s.badge], ['mNotice', s.notice], ['heroCaption', s.heroCaption], ['fPhone', s.phone]]) {
  const el = document.getElementById(id);
  if (el) el.textContent = v;
}
document.getElementById('sections').innerHTML = db.sections.map(x =>
  `<div class="card"><b>${esc(x.name)}</b><ul>${x.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`).join('');
document.getElementById('fees').innerHTML = db.fees.map(f =>
  `<tr><td>${esc(f.label)}</td><td>${esc(f.amount)}</td></tr>`).join('') +
  `<tr><td><b>সর্বমোট</b></td><td>এডমিন থেকে</td></tr>`;
document.getElementById('notices').innerHTML = db.notices.length
  ? '<h3>নোটিশ</h3>' + db.notices.map(n =>
      `<div class="card"><b>${esc(n.title)}</b><p>${esc(n.body)}</p></div>`).join('')
  : '';

const dob = document.getElementById('dobCheck');
dob.addEventListener('change', () => {
  const out = document.getElementById('ageOut');
  if (!dob.value) { out.textContent = ''; return; }
  const born = new Date(dob.value), now = new Date();
  let years = now.getFullYear() - born.getFullYear();
  if (now < new Date(now.getFullYear(), born.getMonth(), born.getDate())) years--;
  out.textContent = years >= 0 ? `বর্তমান বয়স প্রায় ${years} বছর। কোন বিভাগে ভর্তি হবে দফতর থেকে নিশ্চিত করুন।` : 'জন্মতারিখ ঠিক করে দিন।';
});
