// Admin edit for every admission-form field.
// The same form edits an application or an admitted student. When the
// two records are linked, an update is applied to both so the admin,
// teacher and guardian panels never show different form information.
let editingRecord = null; // { kind: 'application' | 'student', id }
let editPhotoData = '';   // new/resized photo (data URL) waiting to save
let editPhotoFile = null; // original picked file, for re-resize
let editPhotoState = null;
let editPhotoRemoved = false;

const FORM_FIELDS = [
  'name', 'nameEn', 'dob', 'birthReg', 'blood', 'className',
  'father', 'fatherPhone', 'mother', 'motherPhone', 'guardian',
  'relation', 'phone', 'email',
  'presentVillage', 'presentDivision', 'presentDistrict', 'presentThana', 'presentPost',
  'permanentVillage', 'permanentDivision', 'permanentDistrict', 'permanentThana', 'permanentPost',
  'prev', 'prevClass'
];
const ADDRESS_PARTS = ['Village', 'Division', 'District', 'Thana', 'Post'];

function recordList(kind) {
  return kind === 'application' ? db.applications : db.students;
}
function recordByKind(kind, id) {
  return recordList(kind).find(x => x.id === id) || null;
}
function isEditing(kind, id) {
  return !!editingRecord && editingRecord.kind === kind && editingRecord.id === id;
}
function startEditRecord(kind, id) {
  editingRecord = { kind, id };
  editPhotoData = ''; editPhotoFile = null; editPhotoState = null; editPhotoRemoved = false;
  render();
  const form = document.getElementById('editRecordForm');
  if (form) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function cancelEditRecord() {
  editingRecord = null;
  editPhotoData = ''; editPhotoFile = null; editPhotoState = null; editPhotoRemoved = false;
  render();
}
// Older approved applications have no explicit student link. Infer it
// only when exactly one record matches the submitted identity fields.
function linkedRecord(kind, record) {
  if (!record) return null;
  if (kind === 'application') {
    return db.students.find(s => s.id === record.studentId || s.applicationId === record.id)
      || uniqueMatch(db.students, record);
  }
  return db.applications.find(a => a.id === record.applicationId || a.studentId === record.id)
    || uniqueMatch(db.applications, record);
}
function uniqueMatch(list, record) {
  const found = list.filter(x => x.name === record.name && x.phone === record.phone
    && (!record.dob || !x.dob || x.dob === record.dob)
    && (!record.className || !x.className || x.className === record.className));
  return found.length === 1 ? found[0] : null;
}
function editField(label, name, value, attrs = '', type = 'text') {
  return `<div><label>${label}</label><input name="${name}" type="${type}" value="${esc(value || '')}" ${attrs}></div>`;
}
function editSelect(label, name, value, options, attrs = '') {
  const vals = [...new Set([value || '', ...options])];
  return `<div><label>${label}</label><select name="${name}" ${attrs}>${vals.map(v =>
    `<option value="${esc(v)}" ${v === (value || '') ? 'selected' : ''}>${esc(v || 'জানা নেই')}</option>`).join('')}</select></div>`;
}
function addressEditFields(prefix, title, r) {
  const field = part => prefix + part;
  const select = (label, part, required) => `<div><label>${label}${required ? ' *' : ''}</label>
    <select name="${field(part)}" id="edit-${field(part)}" data-current="${esc(r[field(part)] || '')}" ${required ? 'required' : ''}></select></div>`;
  return `<h4 class="edit-sec">${title}</h4><div class="form-grid">
    ${editField('গ্রাম *', field('Village'), r[field('Village')], `id="edit-${field('Village')}" required`)}
    ${select('বিভাগ', 'Division', true)}
    ${select('জেলা', 'District', true)}
    ${select('থানা / উপজেলা', 'Thana', true)}
    ${select('পোস্ট অফিস', 'Post', false)}
  </div>`;
}
function editRecordForm(kind, record) {
  const linked = linkedRecord(kind, record);
  const r = { ...record };
  if (linked) for (const key of [...FORM_FIELDS, 'photo', 'dakhila', 'jamat', 'monthlyFee'])
    if (!r[key] && linked[key]) r[key] = linked[key];
  const classes = db.sections.map(s => s.name);
  const same = ADDRESS_PARTS.every(p => (r['present' + p] || '') === (r['permanent' + p] || ''))
    && !!r.presentVillage;
  return `<form id="editRecordForm" class="edit-record" data-kind="${kind}" data-id="${esc(r.id)}">
    <h4 class="edit-sec">ফরমের সব তথ্য আপডেট করুন</h4>
    <p class="meta">ছবি, নাম, জন্মতারিখ, বাবা-মা, অভিভাবক, দুই ঠিকানা ও আগের পড়াশোনা—সব বদলানো যাবে। সেভ করলে সার্ভারে আপডেট হবে।</p>
    <div class="edit-photo">
      <div>
        <label>ছাত্রের ছবি</label>
        <input id="editPhotoInput" type="file" accept="image/*" hidden>
        <div id="editPhotoTap" class="photo-tap" role="button" tabindex="0"
          aria-label="ছবিতে ট্যাপ করে ছবি যোগ বা পরিবর্তন করুন"></div>
        <div class="photo-actions" id="editPhotoActions">
          <button class="btn small ghost" id="editPhotoResize" type="button">রিসাইজ করুন</button>
          <button class="btn small danger" id="editPhotoRemove" type="button">ছবি বাদ দিন</button>
        </div>
        <p class="meta" id="editPhotoHint">ছবিতে ট্যাপ করলেই নতুন ছবি বসবে, পুরনো ছবি সার্ভার থেকে অটো ডিলিট হবে। পাসপোর্ট সাইজে নিজে থেকে ০.৫ MB-র ছোট হবে।</p>
      </div>
    </div>
    <h4 class="edit-sec">ছাত্রের তথ্য</h4>
    <div class="form-grid">
      ${editField('ছাত্রের নাম (বাংলায়) *', 'name', r.name, 'required')}
      ${editField('ছাত্রের নাম (ইংরেজিতে)', 'nameEn', r.nameEn)}
      ${editField('জন্মতারিখ *', 'dob', r.dob, 'required', 'date')}
      ${editField('জন্ম নিবন্ধন নম্বর', 'birthReg', r.birthReg, 'inputmode="numeric"')}
      ${editSelect('রক্তের গ্রুপ', 'blood', r.blood, ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'])}
      ${editSelect('কোন শ্রেণী / বিভাগে ভর্তি হতে চায় *', 'className', r.className, classes, 'required')}
    </div>
    <h4 class="edit-sec">বাবা-মা ও অভিভাবক</h4>
    <div class="form-grid">
      ${editField('বাবার নাম *', 'father', r.father, 'required')}
      ${editField('বাবার মোবাইল নম্বর', 'fatherPhone', r.fatherPhone, 'inputmode="tel"')}
      ${editField('মায়ের নাম *', 'mother', r.mother, 'required')}
      ${editField('মায়ের মোবাইল নম্বর', 'motherPhone', r.motherPhone, 'inputmode="tel"')}
      ${editField('অভিভাবকের নাম (বাবা-মা ছাড়া অন্য কেউ হলে)', 'guardian', r.guardian)}
      ${editField('ছাত্রের সঙ্গে অভিভাবকের সম্পর্ক', 'relation', r.relation)}
      ${editField('যোগাযোগের মোবাইল নম্বর *', 'phone', r.phone, 'required inputmode="tel"')}
      ${editField('অভিভাবকের ইমেইল', 'email', r.email, 'autocomplete="email"', 'email')}
    </div>
    ${addressEditFields('present', 'বর্তমান ঠিকানা', r)}
    <label class="edit-check"><input id="editSameAddress" type="checkbox" ${same ? 'checked' : ''}> বর্তমান ও স্থায়ী ঠিকানা একই</label>
    ${addressEditFields('permanent', 'স্থায়ী ঠিকানা', r)}
    <h4 class="edit-sec">আগের পড়াশোনা</h4>
    <div class="form-grid">
      ${editField('আগে কোন মাদ্রাসা / প্রতিষ্ঠানে পড়েছে', 'prev', r.prev)}
      ${editField('আগে কোন শ্রেণীতে পড়েছে', 'prevClass', r.prevClass)}
    </div>
    <h4 class="edit-sec">দাখেলা, জামাত ও বেতন</h4>
    <div class="form-grid">
      ${kind === 'student' ? editField('দাখেলা (চার সংখ্যার ইউনিক আইডি) *', 'dakhila', r.dakhila, 'required inputmode="numeric" maxlength="4"') : ''}
      ${editField('জামাতের নাম', 'jamat', r.jamat)}
      ${editField('ধার্য বেতন (টাকা / মাস)', 'monthlyFee', r.monthlyFee, 'inputmode="decimal" min="0" step="0.01"', 'number')}
      ${kind === 'student' ? editField('ছাত্রের অবস্থা', 'status', r.status) : ''}
      ${kind === 'student' ? editField('ছাত্রের আপডেট', 'update', r.update) : ''}
      ${kind === 'student' ? `<div class="full"><label>নোট</label><textarea name="note">${esc(r.note || '')}</textarea></div>` : ''}
    </div>
    ${kind === 'application' ? `<p class="meta">অভিভাবকের অঙ্গীকার: ${r.pledge ? 'মেনে নেওয়া হয়েছে ✔' : 'রেকর্ড নেই'}</p>` : ''}
    <div class="row">
      <button class="btn small" type="submit">সব তথ্য সেভ করুন</button>
      <button class="btn small ghost" type="button" onclick="cancelEditRecord()">বাতিল</button>
    </div>
  </form>`;
}
function editEl(prefix, part) {
  return document.getElementById('edit-' + prefix + part);
}
function setEditOptions(select, placeholder, items, current) {
  const rows = items.slice();
  if (current && !rows.some(x => x[0] === current)) rows.unshift([current, current, '']);
  select.innerHTML = `<option value="">${placeholder}</option>` + rows.map(([value, label, id]) =>
    `<option value="${esc(value)}" data-id="${esc(id || '')}">${esc(label)}</option>`).join('');
  select.value = current || '';
}
function selectedEditId(select) {
  const o = select.options[select.selectedIndex];
  return o ? o.dataset.id || '' : '';
}
function fillEditDistricts(prefix, current) {
  const divId = selectedEditId(editEl(prefix, 'Division'));
  setEditOptions(editEl(prefix, 'District'), divId ? 'জেলা বেছে নিন' : 'আগে বিভাগ বেছে নিন',
    divId ? BD_DISTRICTS.filter(d => d[1] === divId).map(d => [d[2], d[2], d[0]]) : [], current);
}
function fillEditThanas(prefix, current) {
  const distId = selectedEditId(editEl(prefix, 'District'));
  setEditOptions(editEl(prefix, 'Thana'), distId ? 'থানা / উপজেলা বেছে নিন' : 'আগে জেলা বেছে নিন',
    distId ? BD_UPAZILAS.filter(u => u[0] === distId).map(u => [u[1], u[1], '']) : [], current);
}
function fillEditPosts(prefix, current) {
  const distId = selectedEditId(editEl(prefix, 'District'));
  setEditOptions(editEl(prefix, 'Post'), distId ? 'পোস্ট অফিস বেছে নিন' : 'আগে জেলা বেছে নিন',
    distId ? BD_POSTS.filter(x => x[0] === distId).map(x => [`${x[2]} - ${x[3]}`, `${x[2]} - ${x[3]}`, '']) : [], current);
}
function fillEditAddress(prefix) {
  const current = part => editEl(prefix, part).dataset.current || '';
  setEditOptions(editEl(prefix, 'Division'), 'বিভাগ বেছে নিন',
    BD_DIVISIONS.map(d => [d[1], d[1], d[0]]), current('Division'));
  fillEditDistricts(prefix, current('District'));
  fillEditThanas(prefix, current('Thana'));
  fillEditPosts(prefix, current('Post'));
}
function syncEditAddress() {
  const same = document.getElementById('editSameAddress');
  if (!same) return;
  if (same.checked) {
    editEl('permanent', 'Village').value = editEl('present', 'Village').value;
    editEl('permanent', 'Division').value = editEl('present', 'Division').value;
    fillEditDistricts('permanent', editEl('present', 'District').value);
    fillEditThanas('permanent', editEl('present', 'Thana').value);
    fillEditPosts('permanent', editEl('present', 'Post').value);
  }
  for (const part of ADDRESS_PARTS) editEl('permanent', part).disabled = same.checked;
}
function composeEditAddress(values, prefix) {
  const labels = { Village: 'গ্রাম', Post: 'পোস্ট অফিস', Thana: 'থানা/উপজেলা', District: 'জেলা', Division: 'বিভাগ' };
  return ['Village', 'Post', 'Thana', 'District', 'Division']
    .filter(part => values[prefix + part])
    .map(part => labels[part] + ': ' + values[prefix + part]).join(', ');
}
function syncGuardianAccount(student, values) {
  if (!student) return;
  const guardians = db.users.filter(u => u.role === 'guardian'
    && (u.studentIds || []).includes(student.id));
  if (guardians.length !== 1) return;
  const g = guardians[0];
  const others = db.students.filter(s => s.id !== student.id
    && (g.studentIds || []).includes(s.id)
    && (s.guardian !== values.guardian || s.phone !== values.phone));
  if (!others.length) { g.name = values.guardian; g.phone = values.phone; }
}
async function saveEditRecord(form) {
  const kind = form.dataset.kind;
  const record = recordByKind(kind, form.dataset.id);
  if (!record) return;
  const f = new FormData(form);
  const values = {};
  for (const key of FORM_FIELDS) values[key] = String(f.get(key) || '').trim();
  const same = document.getElementById('editSameAddress');
  if (same && same.checked)
    for (const part of ADDRESS_PARTS) values['permanent' + part] = values['present' + part];
  if (!values.guardian) values.guardian = values.father;
  values.presentAddress = composeEditAddress(values, 'present');
  values.permanentAddress = composeEditAddress(values, 'permanent');
  values.address = values.presentAddress;
  if (kind === 'student') {
    const dakhila = normalizeDakhilaValue(f.get('dakhila'));
    if (!dakhila) { toast('দাখেলা চার সংখ্যার হতে হবে (যেমন: 0001)'); return; }
    if (db.students.some(x => x.id !== record.id
        && normalizeDakhilaValue(x.dakhila) === dakhila)) {
      toast('এই দাখেলা অন্য ছাত্রের আছে — আলাদা নম্বর দিন'); return;
    }
    values.dakhila = dakhila;
  }
  values.jamat = String(f.get('jamat') || '').trim();
  const fee = Number(f.get('monthlyFee'));
  values.monthlyFee = fee > 0 ? fee : '';

  const oldPhoto = record.photo || '';
  if (editPhotoData) {
    try { values.photo = await uploadPhoto(editPhotoData, 'students'); }
    catch (err) { console.warn('student photo update failed', err); toast('ছবিটা সেভ হয়নি, আবার চেষ্টা করুন'); return; }
    if (!values.photo) { toast('ছবিটা সেভ হয়নি, আবার চেষ্টা করুন'); return; }
  } else if (editPhotoRemoved) {
    values.photo = '';
  } else {
    values.photo = oldPhoto;
  }

  const linked = linkedRecord(kind, record);
  const student = kind === 'student' ? record : linked;
  const application = kind === 'application' ? record : linked;
  Object.assign(record, values);
  if (linked) Object.assign(linked, values);
  if (student && application) {
    student.applicationId = application.id;
    application.studentId = student.id;
    if (student.dakhila) application.dakhila = student.dakhila;
  }
  if (kind === 'student') {
    record.status = String(f.get('status') || '').trim() || record.status;
    record.update = String(f.get('update') || '').trim();
    // Exam result is managed separately; preserve any stored value here.
    record.note = String(f.get('note') || '').trim();
  }
  syncGuardianAccount(student, values);
  editingRecord = null;
  editPhotoData = ''; editPhotoFile = null; editPhotoState = null; editPhotoRemoved = false;
  await saveDB(db); db = loadDB(); render();
  // New profile photo saved: delete the old one from the server bucket,
  // unless another record still points at the same file.
  if (oldPhoto && values.photo !== oldPhoto) {
    const stillUsed = [...db.students, ...db.applications]
      .some(x => x.photo === oldPhoto)
      || (db.photos || []).some(x => x.src === oldPhoto);
    if (!stillUsed) await deletePhotoFromServer(oldPhoto);
  }
  toast('ফরমের সব তথ্য আপডেট হয়েছে ✔');
}
function initEditForm() {
  const form = document.getElementById('editRecordForm');
  if (!form) return;
  for (const prefix of ['present', 'permanent']) {
    fillEditAddress(prefix);
    editEl(prefix, 'Division').addEventListener('change', () => {
      fillEditDistricts(prefix, ''); fillEditThanas(prefix, ''); fillEditPosts(prefix, '');
      syncEditAddress();
    });
    editEl(prefix, 'District').addEventListener('change', () => {
      fillEditThanas(prefix, ''); fillEditPosts(prefix, ''); syncEditAddress();
    });
    editEl(prefix, 'Thana').addEventListener('change', syncEditAddress);
    editEl(prefix, 'Post').addEventListener('change', syncEditAddress);
    editEl(prefix, 'Village').addEventListener('input', syncEditAddress);
  }
  document.getElementById('editSameAddress').addEventListener('change', syncEditAddress);
  syncEditAddress();
  const record = recordByKind(form.dataset.kind, form.dataset.id);
  const linked = linkedRecord(form.dataset.kind, record);
  const currentPhoto = () => editPhotoRemoved ? ''
    : (editPhotoData || (record && record.photo) || (linked && linked.photo) || '');
  const tap = document.getElementById('editPhotoTap');
  const actions = document.getElementById('editPhotoActions');
  const hint = document.getElementById('editPhotoHint');
  function drawEditPhoto() {
    const src = currentPhoto();
    tap.innerHTML = src
      ? `<img src="${esc(src)}" alt="ছাত্রের ছবি"><span class="photo-change">ট্যাপ করে ছবি পরিবর্তন করুন</span>`
      : '<span class="photo-plus">+</span><span class="photo-tap-text">ছবিতে ট্যাপ করে<br>ছবি যোগ করুন</span>';
    actions.classList.toggle('hidden', !src);
  }
  const photoInput = document.getElementById('editPhotoInput');
  tap.addEventListener('click', () => photoInput.click());
  tap.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); photoInput.click(); }
  });
  photoInput.addEventListener('change', async () => {
    const file = photoInput.files && photoInput.files[0];
    photoInput.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('শুধু ছবি দেওয়া যাবে'); return; }
    hint.textContent = 'ছবি তৈরি হচ্ছে…';
    try {
      editPhotoData = await processPhotoFile(file, true);
      editPhotoFile = file; editPhotoState = null; editPhotoRemoved = false;
      drawEditPhoto();
      hint.textContent = 'নতুন ছবি বসেছে ✔ পাসপোর্ট সাইজ, ' + photoSizeText(editPhotoData)
        + ' (০.৫ MB-র ছোট)। সেভ করলে পুরনো ছবি সার্ভার থেকে অটো ডিলিট হবে।';
    } catch (err) {
      console.warn('student photo process failed', err);
      toast('ছবিটা পড়া যায়নি, অন্য ছবি দিন');
    }
  });
  document.getElementById('editPhotoResize').addEventListener('click', async () => {
    const src = currentPhoto();
    if (!src) return;
    try {
      const out = await openPhotoEditor(editPhotoFile || src,
        { passport: true, state: editPhotoState });
      if (!out) return;
      editPhotoData = out.dataUrl; editPhotoState = out.state; editPhotoRemoved = false;
      drawEditPhoto();
      hint.textContent = 'রিসাইজ হয়েছে ✔ ছবির সাইজ ' + photoSizeText(editPhotoData)
        + ' (০.৫ MB-র ছোট)। সেভ করলে পুরনো ছবি সার্ভার থেকে অটো ডিলিট হবে।';
    } catch (err) {
      console.warn('student photo resize failed', err);
      toast('এই ছবি রিসাইজ করা যায়নি');
    }
  });
  document.getElementById('editPhotoRemove').addEventListener('click', () => {
    editPhotoData = ''; editPhotoFile = null; editPhotoState = null; editPhotoRemoved = true;
    drawEditPhoto();
    hint.textContent = 'ছবি বাদ দেওয়া হয়েছে। সেভ করলে পুরনো ছবি সার্ভার থেকে অটো ডিলিট হবে।';
  });
  drawEditPhoto();
  form.addEventListener('submit', e => {
    e.preventDefault();
    saveEditRecord(form);
  });
}
