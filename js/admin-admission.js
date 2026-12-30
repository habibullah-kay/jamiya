// Admin admission tools: admission page on/off, application print
// (to hand to the student), account-opening link by email/SMS, and
// lost-token reissue. Loaded by admin.html before js/admin.js,
// whose render() calls admissionToggleHTML() at load; the
// guardian account itself is opened by the guardian with the
// 8-digit token (guardian-signup.html), never from a panel.

function admissionToggleHTML() {
  const open = db.settings.admissionOpen !== false;
  return `<div class="card">
    <div class="fee-line"><b>আবেদন পেজ: ${open ? 'চালু আছে' : 'বন্ধ আছে'}</b>
    <span class="${open ? 'tag' : 'tag off'}">${open ? 'চালু' : 'বন্ধ'}</span></div>
    <p class="meta">${open
      ? 'ওয়েবসাইট থেকে আবেদন করা যাচ্ছে। বন্ধ করলে আবেদন পেজে “আবেদন বন্ধ” দেখাবে, নতুন আবেদন আসবে না।'
      : 'ওয়েবসাইট থেকে আবেদন বন্ধ। চালু করলে আবার আবেদন করা যাবে।'}</p>
    <div class="row"><button class="btn small ${open ? 'danger' : ''}"
      onclick="toggleAdmission()">${open ? 'আবেদন বন্ধ করুন' : 'আবেদন চালু করুন'}</button></div>
  </div>`;
}
function toggleAdmission() {
  const open = db.settings.admissionOpen !== false;
  if (!confirm(open ? 'আবেদন পেজ বন্ধ করবেন?' : 'আবেদন পেজ চালু করবেন?')) return;
  db.settings.admissionOpen = !open;
  save();
  toast(open ? 'আবেদন বন্ধ হয়েছে ✔' : 'আবেদন চালু হয়েছে ✔');
}

// Email/SMS buttons: no mail/SMS provider is wired, so these open
// the admin's own mail / SMS app with the link already written.
// The token is never in this message (admin cannot read it back);
// the guardian got it when the application was submitted.
function sendSignupLinkButtons(a) {
  const link = guardianSignupUrl(a.phone || '', '');
  const text = `জামিয়া কুরআনিয়া ইমদাদিয়া: ${a.name || ''}-এর আবেদন অনুমোদনের পর `
    + `অভিভাবক অ্যাকাউন্ট খোলার লিংক: ${link} `
    + 'যোগাযোগের নম্বর, নিজের পাসওয়ার্ড আর আবেদনের পর পাওয়া ৮ সংখ্যার টোকেন দিয়ে অ্যাকাউন্ট খুলুন।';
  const mail = a.email
    ? 'mailto:' + encodeURIComponent(a.email)
      + '?subject=' + encodeURIComponent('অভিভাবক অ্যাকাউন্ট খোলার লিংক')
      + '&body=' + encodeURIComponent(text)
    : '';
  const sms = a.phone
    ? 'sms:' + normalizePhoneBD(a.phone) + '?&body=' + encodeURIComponent(text)
    : '';
  return `${mail ? `<a class="btn small ghost" href="${esc(mail)}">ইমেইলে লিংক</a>` : ''}
    ${sms ? `<a class="btn small ghost" href="${esc(sms)}">মেসেজে লিংক</a>` : ''}`;
}

// Lost token: a fresh 8-digit token replaces the old unused one at
// once. Shown once here so the admin can hand it to the guardian.
async function reissueToken(id) {
  const a = db.applications.find(x => x.id === id); if (!a) return;
  if (!confirm('নতুন টোকেন দিলে আগের টোকেন আর কাজ করবে না। নতুন টোকেন দেবেন?')) return;
  try {
    const res = await adminReissueToken(id);
    if (!res || res.error || !res.token) {
      toast(res && res.error === 'already_used'
        ? 'এই টোকেন দিয়ে অ্যাকাউন্ট খোলা হয়ে গেছে'
        : 'টোকেন দেওয়া যায়নি');
      return;
    }
    alert(`নতুন ৮ সংখ্যার টোকেন: ${res.token}\nছাত্র: ${a.name}\n`
      + `নম্বর: ${a.phone}\nঅ্যাকাউন্ট খোলার লিংক: ${guardianSignupUrl(a.phone, res.token)}\n`
      + 'অভিভাবককে জানিয়ে দিন। আগের টোকেন এখন বাতিল।');
  } catch (err) {
    console.warn('token reissue failed', err);
    toast(/PGRST202|Could not find the function/i.test(String(err && err.message || err))
      ? 'টোকেন ব্যবস্থা সার্ভারে চালু হয়নি (SQL চালাতে হবে)'
      : 'টোকেন দেওয়া যায়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন');
  }
}

// Print one admission application to hand to the student/guardian.
function printApplication(id) {
  const a = db.applications.find(x => x.id === id); if (!a) return;
  const s = db.settings || {};
  const row = (label, value) => value
    ? `<tr><td class="k">${esc(label)}</td><td>${esc(value)}</td></tr>` : '';
  const date = a.createdAt
    ? new Date(a.createdAt).toLocaleDateString('bn-BD', { dateStyle: 'long' })
    : '';
  const html = `<!doctype html><html lang="bn"><head><meta charset="utf-8">
<title>ভর্তি আবেদন — ${esc(a.name || '')}</title>
<style>
body{font-family:'Tiro Bangla',serif;color:#111;margin:24px;line-height:1.5}
h1{text-align:center;color:#14532d;font-size:26px;margin:0}
.sub{text-align:center;margin:2px 0 14px}
h2{text-align:center;font-size:19px;border:1.5px solid #14532d;border-radius:10px;padding:6px;margin:12px 0}
table{width:100%;border-collapse:collapse}
td{border-bottom:1px solid #d9e6dd;padding:6px 8px;vertical-align:top}
td.k{width:38%;font-weight:700;color:#14532d}
.head{display:flex;gap:16px;align-items:flex-start}
.head table{flex:1}
.photo{width:120px;height:150px;object-fit:cover;border:1.5px solid #14532d;border-radius:8px}
.sign{display:flex;justify-content:space-between;margin-top:56px}
.sign span{border-top:1.5px solid #111;padding-top:6px;min-width:180px;text-align:center}
.note{margin-top:18px;border:1px dashed #14532d;border-radius:10px;padding:10px 12px}
@media print{body{margin:10mm}}
</style></head><body>
<h1>${esc(s.name || 'জামিয়া কুরআনিয়া ইমদাদিয়া')}</h1>
<p class="sub">${esc(s.address || '')}${s.phone ? ' · দফতর: ' + esc(s.phone) : ''}</p>
<h2>ভর্তি আবেদনপত্র</h2>
<div class="head">
<table>
${row('ছাত্রের নাম', a.name)}
${row('ইংরেজি নাম', a.nameEn)}
${row('শ্রেণী / বিভাগ', a.className)}
${row('জামাত', a.jamat)}
${row('দাখেলা (আইডি)', a.dakhila)}
${row('আবেদনের অবস্থা', a.status)}
${row('আবেদনের তারিখ', date)}
</table>
${a.photo ? `<img class="photo" src="${esc(a.photo)}" alt="ছাত্রের ছবি">` : ''}
</div>
<table>
${row('জন্মতারিখ', a.dob)}
${row('জন্ম নিবন্ধন নম্বর', a.birthReg)}
${row('রক্তের গ্রুপ', a.blood)}
${row('বাবার নাম', (a.father || '') + (a.fatherPhone ? ' (' + a.fatherPhone + ')' : ''))}
${row('মায়ের নাম', (a.mother || '') + (a.motherPhone ? ' (' + a.motherPhone + ')' : ''))}
${row('অভিভাবক', (a.guardian || '') + (a.relation ? ' (' + a.relation + ')' : ''))}
${row('যোগাযোগের মোবাইল', a.phone)}
${row('অভিভাবকের ইমেইল', a.email)}
${row('বর্তমান ঠিকানা', a.presentAddress || a.address)}
${row('স্থায়ী ঠিকানা', a.permanentAddress)}
${row('আগের প্রতিষ্ঠান', (a.prev || '') + (a.prevClass ? ' · ' + a.prevClass : ''))}
${row('ধার্য বেতন', a.monthlyFee ? a.monthlyFee + ' টাকা / মাস' : '')}
</table>
<div class="note">অভিভাবক অ্যাকাউন্ট: আবেদনের পর পাওয়া ৮ সংখ্যার টোকেন যত্নে রাখুন।
আবেদন অনুমোদনের পর অ্যাকাউন্ট খোলার লিংকে গিয়ে যোগাযোগের নম্বর,
নিজের পাসওয়ার্ড ও টোকেন দিয়ে অ্যাকাউন্ট খুলুন। টোকেন হারালে দফতর থেকে নতুন টোকেন নিন।</div>
<div class="sign"><span>অভিভাবকের স্বাক্ষর</span><span>এডমিনের স্বাক্ষর</span></div>
<script>window.onload = () => setTimeout(() => window.print(), 350);<\/script>
</body></html>`;
  const w = window.open('', '_blank');
  if (!w) { toast('প্রিন্টের জানালা খোলা যায়নি — পপআপ অনুমতি দিন'); return; }
  w.document.write(html);
  w.document.close();
}
