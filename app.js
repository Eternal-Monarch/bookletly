'use strict';
/* =========================================================
   Bookletly — PDF → booklet. Everything runs in the browser.
   Sections: helpers · local DB · auth · theme · maker · history · profile
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};
const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const initials = n => (n || '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2900); }
const tick = () => new Promise(r => setTimeout(r, 0));

/* ---------- ripple, cursor glow, idle pause ---------- */
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('.rp'); if (!b || b.disabled) return;
  const k = b.getBoundingClientRect(), d = Math.max(k.width, k.height) * 2, r = document.createElement('span');
  r.className = 'ripple'; r.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - k.left - d / 2}px;top:${e.clientY - k.top - d / 2}px`;
  b.appendChild(r); setTimeout(() => r.remove(), 700);
});
let glowRaf = 0;
document.addEventListener('pointermove', e => {
  const c = e.target.closest && e.target.closest('.spot'); if (!c || glowRaf) return;
  glowRaf = requestAnimationFrame(() => { glowRaf = 0; const r = c.getBoundingClientRect(); c.style.setProperty('--mx', e.clientX - r.left + 'px'); c.style.setProperty('--my', e.clientY - r.top + 'px'); });
}, { passive: true });
document.addEventListener('visibilitychange', () => document.body.classList.toggle('idle', document.hidden));

/* =========================================================
   LOCAL DATABASE (IndexedDB) — users + per-user history
   ========================================================= */
const DB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('bookletly', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('users', { keyPath: 'email' });
      d.createObjectStore('history', { keyPath: 'id' }).createIndex('uid', 'uid');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (st, mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(st, mode), q = fn(t.objectStore(st));
      t.oncomplete = () => res(q && q.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
  };
  return {
    get: (s, k) => tx(s, 'readonly', o => o.get(k)),
    put: (s, v) => tx(s, 'readwrite', o => o.put(v)),
    del: (s, k) => tx(s, 'readwrite', o => o.delete(k)),
    byUser: uid => tx('history', 'readonly', o => o.index('uid').getAll(uid))
  };
})();

/* ---------- password hashing (PBKDF2 via Web Crypto) ---------- */
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function hashPw(pw, salt) {
  if (!(window.crypto && crypto.subtle)) { let h = 5381; for (const c of pw + b64(salt)) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return 'x' + h; }
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, k, 256));
}

/* =========================================================
   THEME + MODE (saved per device, and per user once signed in)
   ========================================================= */
const THEMES = [['violet', 'Violet'], ['ocean', 'Ocean'], ['sunset', 'Sunset'], ['forest', 'Forest'], ['rose', 'Rose'], ['mono', 'Mono']];
let user = null;
const pref = Object.assign({ theme: root.dataset.theme, mode: root.dataset.mode }, store.get('bk_pref', {}));
function applyPref(animate) {
  if (animate) { root.classList.add('tt'); clearTimeout(applyPref.t); applyPref.t = setTimeout(() => root.classList.remove('tt'), 700); $('#bg').animate([{ opacity: .25 }, { opacity: 1 }], { duration: 900, easing: 'ease-out' }); }
  root.dataset.theme = pref.theme; root.dataset.mode = pref.mode;
  store.set('bk_pref', pref);
  $$('#swGrid button').forEach(b => b.classList.toggle('on', b.dataset.theme === pref.theme));
  const m = $('meta[name=theme-color]'); if (m) m.content = pref.mode === 'dark' ? '#0b0a16' : '#f5f4fc';
}
function setPref(p) {
  Object.assign(pref, p); applyPref(true);
  if (user) { user.prefs = { theme: pref.theme, mode: pref.mode }; clearTimeout(setPref.t); setPref.t = setTimeout(() => DB.put('users', user).catch(() => {}), 400); }
}
$('#swGrid').innerHTML = THEMES.map(([id, n]) => `<button type="button" data-theme="${id}" aria-label="${n} theme"><i></i>${n}</button>`).join('');
$('#swGrid').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setPref({ theme: b.dataset.theme }); });
$('#modeBtn').onclick = () => setPref({ mode: pref.mode === 'dark' ? 'light' : 'dark' });
const pal = $('#pal');
$('#palBtn').onclick = e => { e.stopPropagation(); pal.classList.toggle('show'); };
document.addEventListener('click', e => { if (!pal.contains(e.target)) pal.classList.remove('show'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') pal.classList.remove('show'); });
applyPref(false);

/* ---------- segmented controls (generic) ---------- */
const SEG = {};
function segSet(s, v) {
  const b = $$('button', s), i = Math.max(0, b.findIndex(x => x.dataset.v === v));
  b.forEach((x, j) => x.classList.toggle('on', j === i));
  s.style.setProperty('--n', b.length); s.style.setProperty('--i', i);
}
document.addEventListener('click', e => {
  const b = e.target.closest('.seg button'); if (!b) return;
  const s = b.parentElement; segSet(s, b.dataset.v); SEG[s.dataset.k] && SEG[s.dataset.k](b.dataset.v);
});

/* ---------- views ---------- */
let view = 'make';
SEG.view = v => {
  view = v;
  $('#v-make').classList.toggle('hide', v !== 'make'); $('#v-hist').classList.toggle('hide', v !== 'hist');
  if (v === 'hist') renderHistory();
  scrollTo({ top: 0, behavior: 'smooth' });
};

/* =========================================================
   AUTH
   ========================================================= */
let authMode = 'login';
const authDlg = $('#authDlg'), profDlg = $('#profDlg');
const setErr = t => { $('#aErr').textContent = t || ''; };
function openAuth(mode) {
  segSet($('[data-k=auth]'), mode); SEG.auth(mode); setErr('');
  $('#authForm').reset(); authDlg.showModal();
}
SEG.auth = v => {
  authMode = v; const s = v === 'signup';
  $('#nameF').classList.toggle('hide', !s);
  $('#authTitle').textContent = s ? 'Create your account' : 'Welcome back';
  $('#aGo').textContent = s ? 'Create account' : 'Log in';
  $('#aPass').autocomplete = s ? 'new-password' : 'current-password'; setErr('');
};
async function signup(name, email, pw) {
  email = email.toLowerCase();
  if (await DB.get('users', email)) throw Error('An account with this email already exists here.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const u = { email, name, salt: b64(salt), hash: await hashPw(pw, salt), dp: '', created: Date.now(), prefs: { theme: pref.theme, mode: pref.mode } };
  await DB.put('users', u); return u;
}
async function login(email, pw) {
  const u = await DB.get('users', email.toLowerCase());
  if (!u || (await hashPw(pw, unb64(u.salt))) !== u.hash) throw Error('Wrong email or password.');
  return u;
}
$('#authForm').onsubmit = async e => {
  e.preventDefault();
  const em = $('#aEmail').value.trim(), pw = $('#aPass').value, nm = $('#aName').value.trim();
  if (!/^\S+@\S+\.\S+$/.test(em)) return setErr('Enter a valid email address.');
  if (authMode === 'signup' && !nm) return setErr('Please enter your name.');
  if (pw.length < 6) return setErr('Password must be at least 6 characters.');
  const b = $('#aGo'); b.disabled = true; setErr('');
  try {
    user = authMode === 'signup' ? await signup(nm, em, pw) : await login(em, pw);
    store.set('bk_session', user.email);
    if (authMode === 'login' && user.prefs) { Object.assign(pref, user.prefs); applyPref(true); }
    authDlg.close(); toast(authMode === 'signup' ? 'Welcome, ' + user.name.split(' ')[0] + '!' : 'Welcome back, ' + user.name.split(' ')[0]);
    refreshUser(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (er) { setErr(er.message || 'Something went wrong.'); }
  b.disabled = false;
};
function logout() {
  user = null; store.del('bk_session'); profDlg.close(); toast('Logged out'); refreshUser();
}
function setAvatar(el, u) { el.style.backgroundImage = u.dp ? `url(${u.dp})` : ''; el.textContent = u.dp ? '' : initials(u.name); }
function refreshUser() {
  const on = !!user;
  $('#signBtn').classList.toggle('hide', on); $('#userBtn').classList.toggle('hide', !on);
  $('#saveRow').classList.toggle('hide', !on); $('#saveHint').classList.toggle('hide', on);
  if (on) setAvatar($('#userBtn'), user);
  if (view === 'hist') renderHistory();
}
$('#signBtn').onclick = () => openAuth('login');
$('#saveHint').onclick = () => openAuth('signup');
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });

/* ---------- profile ---------- */
async function openProfile() {
  $('#pName').value = user.name; $('#pEmail').value = user.email; setAvatar($('#pAv'), user);
  $('#pStats').innerHTML = '';
  let n = 0; try { n = (await DB.byUser(user.email)).length; } catch {}
  $('#pStats').innerHTML = `<span class="chip"><b>${n}</b> booklet${n === 1 ? '' : 's'}</span><span class="chip">Joined <b>${esc(new Date(user.created).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }))}</b></span>`;
  resetDel(); profDlg.showModal();
}
$('#userBtn').onclick = openProfile;
async function toDP(file) {
  const bm = await createImageBitmap(file), c = document.createElement('canvas'); c.width = c.height = 192;
  const s = Math.min(bm.width, bm.height); c.getContext('2d').drawImage(bm, (bm.width - s) / 2, (bm.height - s) / 2, s, s, 0, 0, 192, 192);
  return c.toDataURL('image/jpeg', .86);
}
async function saveUser() { await DB.put('users', user); setAvatar($('#pAv'), user); refreshUser(); }
$('#dpBtn').onclick = () => $('#dpInp').click();
$('#dpInp').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { user.dp = await toDP(f); await saveUser(); toast('Photo updated'); } catch { toast('Couldn’t use that image'); }
};
$('#dpDel').onclick = async () => { user.dp = ''; await saveUser(); toast('Photo removed'); };
$('#pSave').onclick = async () => {
  const n = $('#pName').value.trim(); if (!n) return toast('Name can’t be empty');
  user.name = n; try { await saveUser(); toast('Profile saved'); } catch { toast('Couldn’t save'); }
};
$('#pOut').onclick = logout;
let delArmed = false;
function resetDel() { delArmed = false; $('#pDel').textContent = 'Delete account'; clearTimeout(resetDel.t); }
$('#pDel').onclick = async () => {
  if (!delArmed) { delArmed = true; $('#pDel').textContent = 'Tap again to confirm'; resetDel.t = setTimeout(resetDel, 3500); return; }
  try { for (const h of await DB.byUser(user.email)) await DB.del('history', h.id); await DB.del('users', user.email); } catch {}
  logout(); toast('Account deleted');
};

/* =========================================================
   MAKER
   ========================================================= */
//#BUILD
const SZ = { a4: [595.28, 841.89], letter: [612, 792], a3: [841.89, 1190.55] };
function imposition(n, rtl) {
  const t = Math.ceil(n / 4) * 4, s = [];
  for (let i = 0; i < t / 4; i++) {
    let f = [t - 1 - 2 * i, 2 * i], b = [2 * i + 1, t - 2 - 2 * i];
    if (rtl) { f = f.reverse(); b = b.reverse(); }
    s.push([f, b]);
  }
  return { t, s };
}
async function buildBooklet(src, o, onProg) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib, n = src.getPageCount(), { s } = imposition(n, o.bind === 'rtl');
  const out = await PDFDocument.create(), [pw, ph] = SZ[o.paper], W = ph, H = pw, cw = W / 2, m = o.num ? 26 : 0;
  // pages with no content stream (truly empty) can't be embedded: treat them as blank
  const ok = [...Array(n).keys()].filter(i => src.getPage(i).node.Contents());
  const got = ok.length ? await out.embedPdf(src, ok) : [], emb = [];
  ok.forEach((p, j) => { emb[p] = got[j]; });
  const font = o.num ? await out.embedFont(StandardFonts.Helvetica) : null;
  const put = (pg, idx, x) => {
    if (idx >= n) return;
    const e = emb[idx]; if (!e) return; let w = e.width, h = e.height;
    const sc = o.fit ? Math.min((cw - 8) / w, (H - m - 8) / h) : 1; w *= sc; h *= sc;
    pg.drawPage(e, { x: x + (cw - w) / 2, y: m + (H - m - h) / 2, width: w, height: h });
    if (font) { const tx = '- ' + (idx + 1) + ' -', tw = font.widthOfTextAtSize(tx, 9); pg.drawText(tx, { x: x + (cw - tw) / 2, y: 10, size: 9, font, color: rgb(.4, .4, .4) }); }
  };
  for (let i = 0; i < s.length; i++) {
    for (const side of s[i]) {
      const pg = out.addPage([W, H]); put(pg, side[0], 0); put(pg, side[1], cw);
      if (o.fold) pg.drawLine({ start: { x: cw, y: 0 }, end: { x: cw, y: H }, thickness: .5, color: rgb(.6, .6, .6), dashArray: [4, 4] });
    }
    if (onProg) { onProg((i + 1) / s.length); if (i % 6 === 5) await new Promise(r => setTimeout(r)); }
  }
  return out.save();
}
//#ENDBUILD

const O = Object.assign({ paper: 'a4', bind: 'ltr', num: true, fit: true, fold: false, save: true }, store.get('bk_opt', {}));
const st = { doc: null, name: '' };
const saveOpt = () => store.set('bk_opt', O);
$$('.row[data-o]').forEach(r => {
  const k = r.dataset.o; r.setAttribute('aria-checked', O[k]);
  r.onclick = () => { O[k] = !O[k]; r.setAttribute('aria-checked', O[k]); saveOpt(); };
});
SEG.paper = v => { O.paper = v; saveOpt(); };
SEG.bind = v => { O.bind = v; saveOpt(); preview(); };
segSet($('[data-k=paper]'), O.paper); segSet($('[data-k=bind]'), O.bind); segSet($('[data-k=view]'), 'make'); segSet($('[data-k=auth]'), 'login');

const drop = $('#drop'), inp = $('#inp');
drop.onclick = () => inp.click();
drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } };
$('#chg').onclick = () => inp.click();
['dragover', 'dragenter'].forEach(n => document.addEventListener(n, e => { e.preventDefault(); if (view === 'make') drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(n => document.addEventListener(n, e => { e.preventDefault(); if (n === 'drop' || !e.relatedTarget) drop.classList.remove('over'); }));
document.addEventListener('drop', e => { if (view === 'make' && e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
inp.onchange = () => { if (inp.files[0]) load(inp.files[0]); inp.value = ''; };

async function load(f) {
  if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') return toast('Please choose a PDF file');
  try { st.doc = await PDFLib.PDFDocument.load(new Uint8Array(await f.arrayBuffer()), { ignoreEncryption: true }); }
  catch { return toast('Couldn’t read that PDF'); }
  st.name = f.name.replace(/\.pdf$/i, '');
  $('#fn').textContent = f.name; $('#fm').textContent = st.doc.getPageCount() + ' pages · ' + fmtSize(f.size);
  drop.classList.add('hide'); $('#panel').classList.remove('hide');
  $$('#panel .seg').forEach(s => segSet(s, O[s.dataset.k])); preview();
}
function preview() {
  if (!st.doc) return;
  const n = st.doc.getPageCount(), { t, s } = imposition(n, O.bind === 'rtl');
  const cell = i => i < n ? `<div>${i + 1}</div>` : '<div class="blank">blank</div>';
  $('#stats').innerHTML = `<span class="chip"><b>${n}</b> pages</span><span class="chip"><b>${t / 2}</b> sides</span><span class="chip"><b>${t / 4}</b> sheets</span>` + (t > n ? `<span class="chip"><b>${t - n}</b> blank added</span>` : '');
  $('#sheets').innerHTML = s.slice(0, 8).flatMap(([f, b], i) => [[f, 'Front'], [b, 'Back']].map(([p, l], j) =>
    `<div class="sh" style="animation-delay:${(i * 2 + j) * 45}ms"><div class="pg">${cell(p[0])}${cell(p[1])}</div><small>Sheet ${i + 1} · ${l}</small></div>`)).join('')
    + (s.length > 8 ? `<div class="sh"><div class="pg"><div class="blank">+${(s.length - 8) * 2} more</div></div></div>` : '');
}
function saveFile(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
$('#go').onclick = async () => {
  const btn = $('#go'); if (btn.disabled || !st.doc) return;
  btn.disabled = true; $('#gl').textContent = 'Folding pages…';
  try {
    const data = await buildBooklet(st.doc, O, p => { $('#bar').style.transform = `scaleX(${p})`; });
    const blob = new Blob([data], { type: 'application/pdf' }), name = st.name + '-booklet.pdf', n = st.doc.getPageCount();
    saveFile(blob, name); let msg = 'Booklet ready ✨';
    if (user && O.save) {
      try {
        await DB.put('history', { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), uid: user.email, name, pages: n, sheets: Math.ceil(n / 4), paper: O.paper, num: O.num, size: data.length, created: Date.now(), blob });
        msg = 'Booklet ready & saved to history ✨';
      } catch { msg = 'Downloaded, but your browser storage is full'; }
    }
    toast(msg);
  } catch { toast('Something went wrong while building'); }
  btn.disabled = false; $('#gl').textContent = 'Create booklet'; setTimeout(() => $('#bar').style.transform = 'scaleX(0)', 700);
};

/* =========================================================
   HISTORY
   ========================================================= */
function showEmpty(icon, title, text, label, fn) {
  const e = $('#hempty'); e.classList.remove('hide');
  e.innerHTML = `<div class="eico">${icon}</div><h3>${esc(title)}</h3><p>${esc(text)}</p><button class="ghost rp" type="button">${esc(label)}</button>`;
  $('button', e).onclick = fn;
}
async function renderHistory() {
  const list = $('#hlist'), clear = $('#clearAll'); $('#hempty').classList.add('hide');
  if (!user) {
    list.innerHTML = ''; clear.classList.add('hide'); $('#hsub').textContent = 'Sign in to keep every booklet you make.';
    return showEmpty('🔒', 'Sign in to see your history', 'Booklets are saved privately in this browser, under your account.', 'Sign in', () => openAuth('login'));
  }
  let rows = []; try { rows = (await DB.byUser(user.email)).sort((a, b) => b.created - a.created); } catch {}
  if (!user) return;
  $('#hsub').textContent = rows.length ? rows.length + ' saved booklet' + (rows.length === 1 ? '' : 's') + ' on this device' : 'Nothing saved yet.';
  clear.classList.toggle('hide', !rows.length);
  if (!rows.length) { list.innerHTML = ''; return showEmpty('📚', 'No booklets yet', 'Make one and it will appear here, ready to download again.', 'Create a booklet', () => { segSet($('[data-k=view]'), 'make'); SEG.view('make'); }); }
  list.innerHTML = rows.map((h, i) => `<article class="hitem glass" style="animation-delay:${Math.min(i, 10) * 50}ms" data-id="${esc(h.id)}"><div class="hico">PDF</div><div class="hmeta"><b title="${esc(h.name)}">${esc(h.name)}</b><small>${h.pages} pages → ${h.sheets} sheets · ${esc(h.paper.toUpperCase())} · ${fmtSize(h.size)}</small><small>${esc(fmtDate(h.created))}${h.num ? ' · numbered' : ''}</small></div><div class="hact"><button class="ghost rp" type="button" data-a="dl">Download</button><button class="ghost danger" type="button" data-a="rm" aria-label="Delete">✕</button></div></article>`).join('');
}
$('#hlist').addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const card = b.closest('.hitem'), id = card.dataset.id;
  if (b.dataset.a === 'dl') { const h = await DB.get('history', id); if (h) saveFile(h.blob, h.name); }
  else { card.classList.add('out'); await DB.del('history', id).catch(() => {}); setTimeout(renderHistory, 420); }
});
let clearArmed = false;
$('#clearAll').onclick = async () => {
  const b = $('#clearAll');
  if (!clearArmed) { clearArmed = true; b.textContent = 'Tap again to confirm'; setTimeout(() => { clearArmed = false; b.textContent = 'Clear all'; }, 3500); return; }
  clearArmed = false; b.textContent = 'Clear all';
  try { for (const h of await DB.byUser(user.email)) await DB.del('history', h.id); } catch {}
  toast('History cleared'); renderHistory();
};

/* ---------- donation: copy bKash number ---------- */
$('#copyNum').onclick = async () => {
  const n = $('#payNum').textContent.trim();
  try { await navigator.clipboard.writeText(n); }
  catch { const r = document.createRange(); r.selectNodeContents($('#payNum')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); try { document.execCommand('copy'); } catch {} s.removeAllRanges(); }
  toast('bKash number copied');
};

/* ---------- boot: restore session ---------- */
(async () => {
  const em = store.get('bk_session', null);
  if (em) { try { const u = await DB.get('users', em); if (u) { user = u; if (u.prefs) { Object.assign(pref, u.prefs); applyPref(false); } } } catch {} }
  refreshUser();
})();
