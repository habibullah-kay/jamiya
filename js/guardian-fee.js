// Guardian fee page: verify TrxID, receipt, previous receipts.
const feeMethodNames = { bkash: 'বিকাশ', nagad: 'নগদ', bank: 'ব্যাংক',
  cash: 'নগদ (দফতরে)', rocket: 'রকেট', upay: 'উপায়' };
let feeReceipts = [];
function feeMoney(amount) {
  const n = Number(amount);
  return Number.isFinite(n) ? '৳' + n.toLocaleString('bn-BD', { maximumFractionDigits: 2 }) : esc(amount);
}
function feeMonthLabel(month) {
  const names = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
    'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  return m ? `${names[Number(m[2]) - 1]} ${Number(m[1]).toLocaleString('bn-BD', { useGrouping: false })}` : esc(month);
}
function feeDate(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? esc(value || '')
    : d.toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' });
}
function showReceipt(r) {
  if (!r) return;
  document.getElementById('receipt').innerHTML = `
    <div class="card receipt-card" id="receiptCard">
      <div class="receipt-head">
        <b>${esc(db.settings?.name || 'জামিয়া কুরআনিয়া ইমদাদিয়া')}</b>
        <span class="tag">পরিশোধিত ✔</span>
      </div>
      <p class="receipt-title">বেতন পরিশোধের রশিদ</p>
      <dl class="detail">
        ${row('রশিদ নম্বর', r.receipt_no)}
        ${row('ছাত্র', r.student_name)}
        ${row('বিভাগ', r.class_name)}
        ${row('অভিভাবক', r.guardian_name)}
        ${row('বেতনের মাস', feeMonthLabel(r.month))}
        ${row('পরিমাণ', feeMoney(r.amount))}
        ${row('মাধ্যম', feeMethodNames[r.method] || r.method)}
        ${r.sender ? row('পাঠিয়েছেন', r.sender) : ''}
        ${r.source === 'manual' ? row('ধরন', 'ম্যানুয়াল (দফতর থেকে সেভ)') : row('TrxID', r.trx_id)}
        ${r.note ? row('নোট', r.note) : ''}
        ${row('তারিখ', feeDate(r.paid_at))}
      </dl>
      <p class="row receipt-actions">
        <button class="btn small" type="button" onclick="window.print()">রশিদ প্রিন্ট / PDF সেভ</button>
      </p>
    </div>`;
  document.getElementById('receiptWrap').classList.remove('hidden');
  document.getElementById('receiptWrap').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function renderFeeHistory() {
  const box = document.getElementById('feeHistory');
  box.innerHTML = feeReceipts.length ? feeReceipts.map((r, i) => `
    <div class="card fee-history-card">
      <div><b>${esc(r.student_name)}</b> · ${feeMonthLabel(r.month)}<br>
      <span>${feeMoney(r.amount)} · ${esc(feeMethodNames[r.method] || r.method)}${r.source === 'manual' ? ' · ম্যানুয়াল' : ' · TrxID ' + esc(r.trx_id)}</span></div>
      <button class="btn small ghost" type="button" data-receipt="${i}">রশিদ দেখুন</button>
    </div>`).join('') : '<p>এখনো কোনো বেতনের রশিদ নেই।</p>';
  box.querySelectorAll('[data-receipt]').forEach(btn =>
    btn.addEventListener('click', () => showReceipt(feeReceipts[Number(btn.dataset.receipt)])));
}
async function loadFeeHistory() {
  try {
    feeReceipts = await myFeePayments();
    renderFeeHistory();
  } catch (err) {
    console.warn('fee history failed', err);
    document.getElementById('feeHistory').innerHTML =
      '<p>রশিদের তালিকা এখন লোড হয়নি। পেজ রিফ্রেশ করে আবার দেখুন।</p>';
  }
}
function feeFailText(reason) {
  const texts = {
    not_found: 'এই TrxID এখনো সার্ভারে মিলেনি। টাকা পাঠানোর পর SMS পৌঁছাতে কিছুক্ষণ লাগতে পারে — একটু পরে আবার যাচাই করুন। TrxID ঠিক লিখেছেন কিনা দেখুন।',
    used: 'এই TrxID আগেই ব্যবহার হয়েছে। একই TrxID দিয়ে আবার বেতন দেওয়া যাবে না।',
    amount_mismatch: 'টাকার পরিমাণ মিলেনি। যত টাকা পাঠিয়েছেন, ঠিক তত টাকাই লিখুন।',
    method_mismatch: 'মাধ্যম মিলেনি। যে মাধ্যমে টাকা পাঠিয়েছেন, সেটাই বেছে নিন।',
    sender_mismatch: 'পাঠানো নম্বর / অ্যাকাউন্ট মিলেনি। যে নম্বর থেকে টাকা পাঠিয়েছেন, সেটাই লিখুন।',
    student_not_yours: 'এই ছাত্র আপনার আইডির সাথে যুক্ত নয়। দফতরে যোগাযোগ করুন।',
    invalid: 'তথ্য ঠিকমতো দেওয়া হয়নি। সব ঘর আবার দেখে চেষ্টা করুন।',
    login_required: 'লগইন শেষ হয়ে গেছে। আবার লগইন করে চেষ্টা করুন।',
    amount_less_than_due: 'ধার্য বেতনের কম টাকায় মাস পরিশোধ হবে না। পুরো ধার্য বেতন পাঠান।',
    fee_not_set: 'এই ছাত্রের ধার্য বেতন এখনো বসানো হয়নি। দফতরে যোগাযোগ করুন।',
    month_already_paid: 'এই মাসের বেতন আগেই পরিশোধ হয়েছে।',
    rate_limited: 'অনেকবার যাচাই করা হয়েছে — এক ঘণ্টা পরে আবার চেষ্টা করুন।'
  };
  return texts[reason] || 'যাচাই হয়নি। তথ্য দেখে আবার চেষ্টা করুন।';
}
function syncFeeDue() {
  const st = myStudents().find(x => x.id === document.getElementById('feeStudent').value);
  const due = st && Number(st.monthlyFee) > 0 ? Number(st.monthlyFee) : 0;
  document.getElementById('feeDue').textContent = due
    ? `ধার্য বেতন: ${feeMoney(due)} / মাস${st.jamat ? ' · জামাত: ' + st.jamat : ''}` : '';
  if (due) document.getElementById('feeAmount').value = due;
}
document.getElementById('feeStudent').addEventListener('change', syncFeeDue);
const feeMethod = document.getElementById('feeMethod');
function syncFeeSenderLabel() {
  const labels = {
    bkash: 'যে বিকাশ নম্বর থেকে পাঠিয়েছেন',
    nagad: 'যে নগদ নম্বর থেকে পাঠিয়েছেন',
    bank: 'যে ব্যাংক অ্যাকাউন্ট থেকে পাঠিয়েছেন'
  };
  document.getElementById('feeSenderLabel').textContent = labels[feeMethod.value];
  document.getElementById('feeSender').placeholder =
    feeMethod.value === 'bank' ? 'ব্যাংক অ্যাকাউন্ট নম্বর' : '01XXXXXXXXX';
}
feeMethod.addEventListener('change', syncFeeSenderLabel);
syncFeeSenderLabel();
const feeNow = new Date();
document.getElementById('feeMonth').value =
  `${feeNow.getFullYear()}-${String(feeNow.getMonth() + 1).padStart(2, '0')}`;
document.getElementById('feeForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const btn = document.getElementById('feeSubmit');
  const status = document.getElementById('feeStatus');
  const payment = {
    studentId: String(f.get('studentId') || ''),
    month: String(f.get('month') || ''),
    amount: Number(f.get('amount')),
    method: String(f.get('method') || ''),
    sender: String(f.get('sender') || '').trim(),
    trxId: String(f.get('trxId') || '').trim()
  };
  const senderDigits = payment.sender.replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/\D/g, '');
  const senderOk = payment.method === 'bank'
    ? senderDigits.length >= 6
    : /^01[3-9]\d{8}$/.test(senderDigits.slice(-11)) && senderDigits.length >= 11;
  if (!payment.studentId || !payment.month || !(payment.amount > 0) ||
      !payment.sender || !payment.trxId || !senderOk) {
    status.classList.remove('ok');
    status.textContent = feeFailText('invalid');
    return;
  }
  const dueStudent = myStudents().find(x => x.id === payment.studentId);
  const due = dueStudent && Number(dueStudent.monthlyFee) > 0
    ? Number(dueStudent.monthlyFee) : 0;
  if (due && payment.amount < due) {
    status.textContent = feeFailText('amount_less_than_due') +
      ' ধার্য বেতন ' + feeMoney(due) + '।';
    return;
  }
  btn.disabled = true;
  btn.textContent = 'যাচাই হচ্ছে…';
  status.textContent = '';
  status.classList.remove('ok');
  try {
    const result = await verifyFeePayment(payment);
    if (result && result.ok && result.receipt) {
      status.classList.add('ok');
      status.textContent = 'বেতন যাচাই হয়েছে ✔ রশিদ তৈরি হয়েছে।';
      showReceipt(result.receipt);
      await loadFeeHistory();
      e.target.querySelector('[name="trxId"]').value = '';
    } else {
      status.textContent = feeFailText(result && result.reason);
    }
  } catch (err) {
    console.warn('fee verify failed', err);
    status.textContent = 'সার্ভারে যাচাই করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।';
  } finally {
    btn.disabled = !myStudents().length;
    btn.textContent = 'যাচাই করে রশিদ নিন';
  }
});

// Fee page init: student options, office phone help, receipt history.
(function initFeePage() {
  const mine = myStudents();
  const feeStudent = document.getElementById('feeStudent');
  feeStudent.innerHTML = mine.length
    ? mine.map(st => `<option value="${esc(st.id)}">${esc(st.name)}${st.jamat || st.className ? ' — ' + esc(st.jamat || st.className) : ''}</option>`).join('')
    : '<option value="">কোনো ছাত্র যুক্ত নেই</option>';
  document.getElementById('feeSubmit').disabled = !mine.length;
  syncFeeDue();
  const officePhone = db.settings && db.settings.phone ? String(db.settings.phone).trim() : '';
  document.getElementById('feeHelp').textContent = officePhone
    ? `বেতন পাঠানোর নম্বর / ব্যাংক অ্যাকাউন্ট জানতে দফতরে কল করুন: ${officePhone}`
    : 'বেতন পাঠানোর নম্বর / ব্যাংক অ্যাকাউন্ট দফতর থেকে জেনে নিন।';
  loadFeeHistory();
})();
