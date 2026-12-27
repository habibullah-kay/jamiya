// Shared photo input helpers.
// Every picked photo is re-encoded as JPEG under 0.5 MB automatically.
// Student photos are cropped to passport ratio (35:45); the resize
// editor lets the user zoom (slider) and drag inside that frame.
const PHOTO_MAX_BYTES = 480 * 1024; // safely under 0.5 MB either way
const PASSPORT_RATIO = 35 / 45;

function photoDataBytes(dataUrl) {
  const b64 = String(dataUrl || '').split(',')[1] || '';
  return Math.floor(b64.length * 3 / 4);
}
function photoSizeText(dataUrl) {
  const kb = photoDataBytes(dataUrl) / 1024;
  return kb >= 1024 ? (kb / 1024).toFixed(2) + ' MB' : Math.round(kb) + ' KB';
}
// Encode a canvas as JPEG, lowering quality then size until < 0.5 MB.
function canvasUnderLimit(canvas) {
  let cv = canvas;
  for (let round = 0; round < 8; round++) {
    for (const q of [0.9, 0.82, 0.74, 0.66, 0.58, 0.5, 0.42]) {
      const out = cv.toDataURL('image/jpeg', q);
      if (photoDataBytes(out) <= PHOTO_MAX_BYTES) return out;
    }
    const next = document.createElement('canvas');
    next.width = Math.max(80, Math.round(cv.width * 0.82));
    next.height = Math.max(80, Math.round(cv.height * 0.82));
    const ctx = next.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, next.width, next.height);
    ctx.drawImage(cv, 0, 0, next.width, next.height);
    cv = next;
  }
  return cv.toDataURL('image/jpeg', 0.4);
}
function loadPhotoImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:/.test(src)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      if (!img.crossOrigin) { reject(new Error('image load failed')); return; }
      const retry = new Image(); // preview-only fallback (may taint canvas)
      retry.onload = () => resolve(retry);
      retry.onerror = () => reject(new Error('image load failed'));
      retry.src = src;
    };
    img.src = src;
  });
}
async function loadPhotoFile(file) {
  const url = URL.createObjectURL(file);
  try { return await loadPhotoImage(url); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 4000); }
}
// Draw img into a frame of ratio w/h. zoom>=1 crops tighter; cx/cy are
// the crop centre as 0..1 of the image. Returns a canvas.
function drawPhotoFrame(img, ratio, outW, zoom, cx, cy) {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  let cropW = iw, cropH = iw / ratio;
  if (cropH > ih) { cropH = ih; cropW = ih * ratio; }
  cropW /= zoom; cropH /= zoom;
  const x = Math.min(Math.max(cx * iw - cropW / 2, 0), iw - cropW);
  const y = Math.min(Math.max(cy * ih - cropH / 2, 0), ih - cropH);
  const cv = document.createElement('canvas');
  cv.width = Math.max(80, Math.round(Math.min(outW, cropW)));
  cv.height = Math.max(80, Math.round(cv.width / ratio));
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, x, y, cropW, cropH, 0, 0, cv.width, cv.height);
  return cv;
}
// Auto-process a picked file: passport crop for students, original
// ratio (max 1280px) for gallery. Always under 0.5 MB.
async function processPhotoFile(file, passport) {
  const img = await loadPhotoFile(file);
  if (passport)
    return canvasUnderLimit(drawPhotoFrame(img, PASSPORT_RATIO, 700, 1, 0.5, 0.5));
  const ratio = img.naturalWidth / img.naturalHeight;
  return canvasUnderLimit(drawPhotoFrame(img, ratio, 1280, 1, 0.5, 0.5));
}
async function processPhotoSrc(src, passport) {
  const img = await loadPhotoImage(src);
  if (passport)
    return canvasUnderLimit(drawPhotoFrame(img, PASSPORT_RATIO, 700, 1, 0.5, 0.5));
  const ratio = img.naturalWidth / img.naturalHeight;
  return canvasUnderLimit(drawPhotoFrame(img, ratio, 1280, 1, 0.5, 0.5));
}

function ensurePhotoStyles() {
  if (document.getElementById('photoInputStyles')) return;
  const st = document.createElement('style');
  st.id = 'photoInputStyles';
  st.textContent = `
.photo-tap{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;
  width:128px;aspect-ratio:35/45;border:2px dashed #9fc7ae;border-radius:14px;background:#eef6f0;color:#14532d;
  cursor:pointer;overflow:hidden;text-align:center;padding:8px;box-sizing:border-box;-webkit-tap-highlight-color:transparent}
.photo-tap.wide{width:100%;aspect-ratio:16/9}
.photo-tap img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.photo-tap .photo-plus{font-size:34px;line-height:1;font-weight:700}
.photo-tap .photo-tap-text{font-size:14px;font-weight:700;line-height:1.35}
.photo-tap .photo-change{position:absolute;left:0;right:0;bottom:0;background:rgba(20,83,45,.78);color:#fff;
  font-size:12.5px;font-weight:700;padding:4px 2px}
.photo-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.photo-editor-back{position:fixed;inset:0;background:rgba(10,30,18,.72);z-index:9999;display:flex;
  align-items:center;justify-content:center;padding:16px;box-sizing:border-box}
.photo-editor{background:#fff;border-radius:18px;padding:16px;width:min(94vw,380px);max-height:94vh;overflow:auto;
  box-sizing:border-box;color:#111}
.photo-editor h3{margin:0 0 4px;color:#14532d;font-size:19px}
.photo-editor p{margin:0 0 12px;color:#444;font-size:13.5px;line-height:1.45}
.photo-frame{position:relative;margin:0 auto;background:#dfeee4;border:2px solid #1b6b45;border-radius:10px;
  overflow:hidden;touch-action:none;cursor:grab}
.photo-frame img{position:absolute;max-width:none;user-select:none;-webkit-user-drag:none;pointer-events:none}
.photo-zoom{display:flex;align-items:center;gap:10px;margin:14px 0 4px;font-weight:700;color:#14532d}
.photo-zoom input{flex:1;accent-color:#1b6b45;height:36px}
.photo-editor .row{display:flex;gap:10px;margin-top:12px}
.photo-editor .row .btn{flex:1}`;
  document.head.appendChild(st);
}
// Resize editor: drag to move, slider to zoom, frame locked to ratio
// (passport for students). source = File or image URL/data URL.
// Resolves { dataUrl, state } or null when cancelled.
async function openPhotoEditor(source, opts = {}) {
  ensurePhotoStyles();
  const img = source instanceof File ? await loadPhotoFile(source)
    : await loadPhotoImage(source);
  const passport = opts.passport !== false;
  const ratio = passport ? PASSPORT_RATIO : img.naturalWidth / img.naturalHeight;
  const outW = passport ? 700 : 1280;
  let zoom = Math.min(3, Math.max(1, (opts.state && opts.state.zoom) || 1));
  let cx = (opts.state && opts.state.cx) || 0.5;
  let cy = (opts.state && opts.state.cy) || 0.5;

  return new Promise(resolve => {
    const back = document.createElement('div');
    back.className = 'photo-editor-back';
    const frameW = Math.min(300, window.innerWidth - 90);
    const frameH = Math.round(frameW / ratio);
    back.innerHTML = `<div class="photo-editor" role="dialog" aria-label="রিসাইজ করুন">
      <h3>রিসাইজ করুন</h3>
      <p>${passport ? 'পাসপোর্ট সাইজের ফ্রেমে ছবি আটকে থাকবে। ' : ''}ছবি টেনে সরান, নিচের স্লাইডারে বড়-ছোট করুন। সেভের সময় ছবি নিজে থেকে ০.৫ MB-র ছোট হবে।</p>
      <div class="photo-frame" style="width:${frameW}px;height:${frameH}px"><img alt="ছবি"></div>
      <label class="photo-zoom"><span>ছোট</span>
        <input type="range" min="100" max="300" step="1" value="${Math.round(zoom * 100)}" aria-label="বড় ছোট করুন">
        <span>বড়</span></label>
      <div class="row">
        <button class="btn ghost" type="button" data-act="cancel">বাতিল</button>
        <button class="btn" type="button" data-act="ok">ঠিক আছে</button>
      </div></div>`;
    document.body.appendChild(back);
    const frame = back.querySelector('.photo-frame');
    const pic = frame.querySelector('img');
    pic.src = img.src;
    const slider = back.querySelector('input[type=range]');

    function layout() {
      // Cover the frame at zoom=1, then scale up; centre on cx/cy.
      const cover = Math.max(frameW / img.naturalWidth, frameH / img.naturalHeight);
      const w = img.naturalWidth * cover * zoom;
      const h = img.naturalHeight * cover * zoom;
      let left = frameW / 2 - cx * w;
      let top = frameH / 2 - cy * h;
      left = Math.min(0, Math.max(frameW - w, left));
      top = Math.min(0, Math.max(frameH - h, top));
      cx = (frameW / 2 - left) / w;
      cy = (frameH / 2 - top) / h;
      pic.style.width = w + 'px'; pic.style.height = h + 'px';
      pic.style.left = left + 'px'; pic.style.top = top + 'px';
    }
    layout();
    slider.addEventListener('input', () => { zoom = Number(slider.value) / 100; layout(); });
    let drag = null;
    frame.addEventListener('pointerdown', e => {
      drag = { x: e.clientX, y: e.clientY, cx, cy };
      frame.setPointerCapture(e.pointerId);
    });
    frame.addEventListener('pointermove', e => {
      if (!drag) return;
      const cover = Math.max(frameW / img.naturalWidth, frameH / img.naturalHeight);
      cx = drag.cx - (e.clientX - drag.x) / (img.naturalWidth * cover * zoom);
      cy = drag.cy - (e.clientY - drag.y) / (img.naturalHeight * cover * zoom);
      layout();
    });
    frame.addEventListener('pointerup', () => { drag = null; });
    frame.addEventListener('pointercancel', () => { drag = null; });
    function close(value) { back.remove(); resolve(value); }
    back.addEventListener('click', e => { if (e.target === back) close(null); });
    back.querySelector('[data-act=cancel]').addEventListener('click', () => close(null));
    back.querySelector('[data-act=ok]').addEventListener('click', () => {
      try {
        const dataUrl = canvasUnderLimit(drawPhotoFrame(img, ratio, outW, zoom, cx, cy));
        close({ dataUrl, state: { zoom, cx, cy } });
      } catch (err) {
        console.warn('photo resize failed', err);
        if (typeof toast === 'function') toast('এই ছবি রিসাইজ করা যায়নি');
        close(null);
      }
    });
  });
}
ensurePhotoStyles();
