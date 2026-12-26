/* ============================================================
   SpinPro Portal — Central Client Config
   ------------------------------------------------------------
   Ported from the ITAKE portal's config.js so the shared modules
   behave identically. The itake* names are kept deliberately: the
   modules call them by name, and keeping them means a fix in
   either portal can be carried across unchanged.

   Three things differ from ITAKE and are marked SPINPRO below:
   access control, email, and document scanning.
   ------------------------------------------------------------
   Original header follows.
   ------------------------------------------------------------
   ITAKE Portal — Central Client Config
   ------------------------------------------------------------
   ⚠️  This file is loaded by the BROWSER. Anything in here is
       PUBLIC — anyone can read it via View-Source / DevTools.

   🔒 No AI key is stored here. The document scanners (PO, Staff
      Claim, PCM, Receipt Sender) use Claude through our own Worker
      endpoint /api/claude/scan; the Claude API key is an encrypted
      Cloudflare Worker secret (env.ANTHROPIC_API_KEY) and never
      reaches the browser. Set it in Cloudflare: Workers & Pages →
      itake-portal → Settings → Variables and Secrets. Do NOT put
      it in this file.

   Who is an admin is stored in the database table portal_admins
   (see supabase/migrations). The email list below is only a
   fallback for the short time before that migration is applied.
   ============================================================ */
window.ITAKE_CONFIG = {};

// Fallback only. After the access-control migration, portal_whoami() is the source of truth.
window.ITAKE_ADMIN_FALLBACK = {
  'spinproengineering@gmail.com': 'HFS'
};

// ── Safe text ───────────────────────────────────────────────────────────────
// Values from the database, a scanned document or a form must go through these
// before they go into HTML, so a name like "<b>Ali</b>" shows as typed and can't
// run code. Never put raw data in innerHTML or an onclick.
//   itakeEsc(v)      text, or an attribute value:  <td>${itakeEsc(name)}</td>
//   itakeJsArg(v)    text argument in a handler:   onclick="open(${itakeJsArg(code)})"
//   itakeSafeUrl(u)  saved link in href: allows web, mail and phone links only
window.itakeEsc = function (v) {
  return v == null ? '' : String(v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};
window.itakeJsArg = function (v) {
  return window.itakeEsc(JSON.stringify(v == null ? '' : v));
};
window.itakeSafeUrl = function (u) {
  const s = String(u == null ? '' : u).trim();
  // Browsers ignore control characters inside "java\nscript:", so test without them.
  const bare = s.replace(/[\u0000-\u0020\u007f-\u00a0]/g, '');
  if (/^[a-z][a-z0-9+.-]*:/i.test(bare) && !/^(https?|mailto|tel|blob):/i.test(bare)) return '#';
  return s;
};

window.itakeKuchingDate = function (d) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuching', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(d || new Date());
};

// Whole cents. Matches Postgres round(numeric, 2) closely enough for ringgit amounts.
window.itakeCents = function (n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return (x < 0 ? -1 : 1) * Math.round(Math.abs(x) * 100 + 1e-8);
};
window.itakeMoney = function (n) { return window.itakeCents(n) / 100; };

// Reads an amount the way it is printed: 1234.5, "1,234.50", "RM 45.60", "45,60". Returns null when there is none.
window.itakeAmount = function (v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const found = String(v == null ? '' : v).match(/-?(?:\d+|(?=[.]\d))(?:[.,]\d+|\s\d{3}(?!\d))*/);
  if (!found) return null;
  const s = found[0].replace(/\s/g, '');
  // The last dot or comma is the decimal point, unless it only groups thousands ("1,234", "1.234.567").
  const cut = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const groups = s.length - cut - 1 === 3 && (s[cut] === ',' || s.split('.').length > 2);
  const n = parseFloat(cut < 0 || groups ? s.replace(/[.,]/g, '') : s.slice(0, cut).replace(/[.,]/g, '') + '.' + s.slice(cut + 1));
  return Number.isFinite(n) ? n : null;
};

window.itakePoLines = function (rows) {
  let subC = 0, taxC = 0;
  const items = (rows || []).map(function (r) {
    const qty = Number(r.qty) || 0;
    const price = window.itakeMoney(r.price);
    const sst = Number(r.sst) || 0;
    const amountC = window.itakeCents(qty * price);
    const sstC = Math.round(amountC * sst / 100);
    subC += amountC;
    taxC += sstC;
    return {
      desc: r.desc, qty: qty, unit: r.unit, price: price, sst: sst,
      amount: amountC / 100, sst_amount: sstC / 100
    };
  });
  return { items: items, subtotal: subC / 100, total_tax: taxC / 100, total_amount: (subC + taxC) / 100 };
};

window.itakePoLineFigures = function (item) {
  if (item && item.amount != null && item.sst_amount != null && item.amount !== '' && item.sst_amount !== '') {
    const amount = window.itakeMoney(item.amount);
    const sst = window.itakeMoney(item.sst_amount);
    return { amount: amount, sst: sst, total: window.itakeMoney(amount + sst) };
  }
  const line = window.itakePoLines([item || {}]).items[0];
  return { amount: line.amount, sst: line.sst_amount, total: window.itakeMoney(line.amount + line.sst_amount) };
};

window.itakeCashLines = function (rows) {
  let totalC = 0;
  const items = (rows || []).map(function (r) {
    const qty = Number(r.qty) || 0;
    const price = window.itakeMoney(r.price);
    const amountC = window.itakeCents(qty * price);
    totalC += amountC;
    return { desc: r.desc, qty: qty, price: price, amount: amountC / 100 };
  });
  return { items: items, total_amount: totalC / 100 };
};

window.itakeStaffLines = function (rows) {
  let totalC = 0;
  const items = (rows || []).map(function (r) {
    const amountC = window.itakeCents(r.amount);
    totalC += amountC;
    return {
      vendor: r.vendor, amount: amountC / 100, project: r.project, remarks: r.remarks
    };
  });
  return { items: items, total_amount: totalC / 100 };
};

// Print a stored timestamp in Malaysia time. Legacy "28/10/2026, 14:39:19" text is left as-is.
window.itakeFormatStamp = function (value) {
  if (value == null || value === '') return '';
  const s = String(value);
  if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(s) && s.indexOf('T') === -1) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuching', day: '2-digit', month: '2-digit', year: 'numeric'
  }).format(d);
  const hm = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuching', hour: '2-digit', minute: '2-digit', hour12: false
  }).format(d).replace(':', '');
  return date + ' @ ' + hm + 'hours';
};

window.itakeDbMessage = function (error) {
  if (!error) return '';
  if (error.code === '23505') return 'That number is already used. Reload the page to take the next number, then save again.';
  if (error.code === 'PGRST116') return 'Nothing was changed. You may not have permission, or your login has ended. Refresh to see the latest.';
  if (itakeNoConnection(error)) return 'No connection. Check the list before you try again.';
  if (itakeNoAnswer(error)) return 'The database did not answer. Check the list before you try again.';
  if (error.code === '42501' || itakeLoginEnded(error)) return 'The database refused this. Your login may have ended: sign in again in a new tab, then save here once more.';
  return error.message || 'Save failed.';
};

// The everyday reasons a request fails: no internet, the login has ended, or the database gave no proper answer
// (a timeout, or an outage page from the service in front of it).
function itakeNoConnection(e) {
  return !!e && (e.name === 'AuthRetryableFetchError' || /failed to fetch|load failed|networkerror|fetch failed/i.test(String(e.message)));
}
function itakeLoginEnded(e) {
  return !!e && (e.code === 'signed_out' || /^PGRST3/.test(String(e.code)) || /jwt|refresh token|auth session missing/i.test(String(e.message)));
}
function itakeNoAnswer(e) {
  return !!e && (/^(PGRST00|08|53|57)/.test(String(e.code)) || /^\s*<|upstream|name resolution|gateway|unavailable|timed? ?out/i.test(String(e.message)));
}

// Signs out on this device only; the person's other devices stay signed in. The saved login is also removed
// here, because without internet the library keeps it.
window.itakeSignOut = async function (client) {
  try { if (client) await client.auth.signOut({ scope: 'local' }); } catch (e) { /* no internet */ }
  try { localStorage.removeItem('sb-bszndksgqdvrblvtsmmr-auth-token'); } catch (e) { /* storage blocked */ }
};

// ---- Saving ------------------------------------------------------------------
// Runs one save at a time. Its buttons are greyed out meanwhile and a second tap does nothing, so a double tap
// can't create or send the same thing twice. `buttons` is a CSS selector.
// Return 'keep' to leave the buttons locked, for a page that is about to reload.
window.itakeOnce = (function () {
  const running = new Set();
  return async function (key, buttons, work) {
    if (running.has(key)) return;
    running.add(key);
    const locked = Array.from(document.querySelectorAll(buttons)).filter(b => !b.disabled);
    locked.forEach(b => { b.disabled = true; b.style.opacity = '0.5'; });
    let result;
    try {
      result = await work();
    } catch (e) {
      console.error(e);
      window.itakeNotify('That did not work. ' + window.itakeDbMessage(e));
    }
    if (result === 'keep') return;
    running.delete(key);
    locked.forEach(b => { b.disabled = false; b.style.opacity = ''; });
  };
})();

// Runs a change and reports it as failed when the database refused it. A refused update is not an error to the
// database, it simply changes no row, so without this check the page would say "saved".
window.itakeSaveRow = async function (query) {
  const { data, error } = await query.select('id');
  if (error) return { error: error };
  if (data && data.length) return { error: null };
  return { error: { code: 'PGRST116', message: 'No row was changed.' } };
};

// The same, with a message on the page when it failed. Returns true when it worked.
window.itakeChange = async function (query, what) {
  const { error } = await window.itakeSaveRow(query);
  if (error) window.itakeNotify('Could not ' + what + ': ' + window.itakeDbMessage(error));
  return !error;
};

// Approves or rejects a record, but only while it is still Pending, so two admins can't both decide it.
// Returns '' when it worked, otherwise the reason.
window.itakeDecide = async function (client, table, id, change) {
  const saved = await client.from(table).update(change).eq('id', id).eq('status', 'Pending').is('deleted_at', null).select('id');
  if (saved.error) return window.itakeDbMessage(saved.error);
  if (saved.data && saved.data.length) return '';
  const { data: now } = await client.from(table).select('status, approved_by, deleted_at').eq('id', id).maybeSingle();
  if (!now) return 'It could not be found. If your login has ended, sign in again.';
  if (now.deleted_at) return 'Someone moved it to Trash.';
  if (now.status !== 'Pending') return 'It is already ' + now.status + (now.approved_by ? ' by ' + now.approved_by : '') + '.';
  return 'The database refused the change.';
};

// ---- Loading and messages ----------------------------------------------------
// Runs database reads together and returns their rows. Throws when one fails, and also when the login has ended:
// a signed-out person gets empty lists from the database, not an error, and the page would say "Queue Clear".
window.itakeLoad = async function (client, ...queries) {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (!data.session) throw Object.assign(new Error('Signed out'), { code: 'signed_out' });
  const results = await Promise.all(queries);
  const failed = results.find(r => r.error);
  if (failed) throw failed.error;
  return results.map(r => r.data || []);
};

// Puts "Could not load" and a Retry button where the lists would be, so a failed load never looks like an empty list.
window.itakeLoadError = function (ids, error, retry) {
  console.error('Load failed:', error);
  const ended = itakeLoginEnded(error);
  const text = ended ? 'Your login has ended. Sign in again to see the records.'
    : itakeNoConnection(error) ? 'No connection. Check your internet, then tap Retry.'
    : 'The database did not answer. Tap Retry, or try again in a minute.';
  ids.forEach(function (id) {
    const el = document.getElementById(id);
    if (!el) return;
    const box = document.createElement('div');
    box.className = 'itake-load-error bg-white border border-red-200 rounded-2xl p-6 text-center whitespace-normal';
    box.setAttribute('role', 'alert');
    box.innerHTML = '<p class="text-sm font-black text-red-600">Could not load</p>' +
      '<p class="text-xs font-bold text-slate-500 mt-1 mb-4">' + text + '</p>' +
      '<button type="button" class="bg-slate-900 text-white px-6 py-3 rounded-xl text-xs font-black">' + (ended ? 'Sign in' : 'Retry') + '</button>';
    box.querySelector('button').onclick = function () {
      if (ended) { window.location.href = '../index.html'; return; }
      this.disabled = true;
      this.textContent = 'Loading...';
      retry();
    };
    if (el.tagName !== 'TBODY') { el.replaceChildren(box); return; }
    // In a table: one row across all columns. A table wider than the screen scrolls sideways, so keep the box in view.
    const table = el.closest('table');
    const cell = document.createElement('td');
    cell.colSpan = Array.from(table.rows[0].cells).reduce((n, c) => n + c.colSpan, 0);
    box.style.cssText = 'position:sticky;left:16px;width:min(440px,calc(100vw - 80px));margin:16px ' + (table.offsetWidth > window.innerWidth ? '16px' : 'auto');
    cell.appendChild(box);
    const row = document.createElement('tr');
    row.appendChild(cell);
    el.replaceChildren(row);
  });
};

// ---- Messages ------------------------------------------------------------------
// The portal's own messages. Don't use window.alert or window.confirm: the installed app on a phone can block them.
//   itakeNotify(text)             a problem, or something to read: stays until OK is tapped
//   itakeDone(text)               it worked: green, goes away by itself
//   itakeNextPage(text, done)     the same two, shown after the reload or page change that follows
//   await itakeConfirm(text, { ok: 'Delete', danger: true })     true only when that button is tapped
// Messages stack up, so a new one never hides the one before it.
function itakeBar(text, done) {
  let box = document.getElementById('itake-notice');
  if (!box) {
    box = document.createElement('div');
    box.id = 'itake-notice';
    box.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9999;display:flex;flex-direction:column;gap:8px;max-height:70vh;overflow-y:auto;padding:16px 16px calc(16px + env(safe-area-inset-bottom));pointer-events:none';
    document.body.appendChild(box);
  }
  if (Array.from(box.children).some(b => b.firstChild.textContent === String(text))) return;   // already on the screen
  const bar = document.createElement('div');
  bar.setAttribute('role', done ? 'status' : 'alert');
  bar.style.cssText = `pointer-events:auto;flex:none;width:100%;max-width:560px;margin:0 auto;display:flex;gap:12px;align-items:center;background:${done ? '#047857' : '#0f172a'};color:#fff;padding:14px 16px;border-radius:16px;font-size:14px;font-weight:600;line-height:1.4;box-shadow:0 6px 16px rgba(0,0,0,.3)`;
  bar.innerHTML = '<span style="flex:1;min-width:0;white-space:pre-line;overflow-wrap:anywhere;max-height:40vh;overflow:auto"></span><button type="button" style="background:#fff;color:#0f172a;border-radius:10px;padding:10px 16px;font-weight:800">OK</button>';
  bar.firstChild.textContent = text;
  // Counts only the seconds in which the person can see it.
  let left = 8;
  const timer = done && setInterval(() => { if (!document.hidden && bar.getClientRects().length && --left <= 0) close(); }, 1000);
  const close = () => { clearInterval(timer); bar.remove(); if (!box.children.length) box.remove(); };
  bar.lastChild.onclick = close;
  box.appendChild(bar);
}
window.itakeNotify = function (text) { if (text) itakeBar(text, false); };
window.itakeDone = function (text) { if (text) itakeBar(text, true); };
window.itakeNextPage = function (text, done) {
  try {
    const list = JSON.parse(sessionStorage.getItem('itake_next_page') || '[]');
    sessionStorage.setItem('itake_next_page', JSON.stringify(list.concat([[String(text), !!done]])));
  } catch (e) { /* storage blocked: only the message is missing */ }
};
window.itakeConfirm = function (text, opts) {
  const o = opts || {};
  return new Promise(resolve => {
    const before = document.activeElement, box = document.createElement('div');
    let ready = false;
    const button = 'flex:1;border-radius:14px;padding:14px 12px;font-size:14px;font-weight:800;line-height:1.2;';
    box.id = 'itake-ask';
    box.style.cssText = 'position:fixed;inset:0;z-index:9998;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(15,23,42,.6)';
    box.innerHTML = `<div role="alertdialog" aria-modal="true" aria-labelledby="itake-ask-text" style="width:100%;max-width:420px;background:#fff;color:#0f172a;border-radius:20px;padding:22px;box-shadow:0 20px 50px rgba(0,0,0,.35)">
      <p id="itake-ask-text" style="margin:0 0 20px;font-size:15px;font-weight:600;line-height:1.5;white-space:pre-line;overflow-wrap:anywhere;max-height:55vh;overflow:auto"></p>
      <div style="display:flex;gap:10px"><button type="button" style="${button}background:#e2e8f0;color:#0f172a">Cancel</button><button type="button" style="${button}background:${o.danger ? '#dc2626' : '#0f172a'};color:#fff"></button></div></div>`;
    const [no, yes] = box.querySelectorAll('button');
    box.querySelector('p').textContent = text;
    yes.textContent = o.ok || 'OK';
    const close = answer => {
      if (!ready) return;   // the second tap of a double tap must not answer the question
      document.removeEventListener('keydown', keys, true);
      box.remove();
      if (before && /^(A|BUTTON)$/.test(before.tagName)) before.focus({ preventScroll: true });
      resolve(answer);
    };
    const keys = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); }
      if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === yes ? no : yes).focus(); }
    };
    no.onclick = () => close(false);
    yes.onclick = () => close(true);
    box.onclick = e => { if (e.target === box) close(false); };
    document.addEventListener('keydown', keys, true);
    document.body.appendChild(box);
    setTimeout(() => { ready = true; }, 350);
    (o.danger ? no : yes).focus();
  });
};
document.addEventListener('DOMContentLoaded', () => {
  let list = [];
  try { list = JSON.parse(sessionStorage.getItem('itake_next_page') || '[]'); sessionStorage.removeItem('itake_next_page'); } catch (e) { /* nothing was left */ }
  list.forEach(m => itakeBar(m[0], m[1]));
  // The year in "© 2026 ALL RIGHTS RESERVED" changes by itself.
  document.querySelectorAll('.itake-year').forEach(el => { el.textContent = window.itakeKuchingDate().slice(0, 4); });
});

// ---- Tables on a phone -----------------------------------------------------------
// <table class="itake-cards">: on a phone every row is a card (phone.css) and a column heading is the label of its
// value. data-card on a <th> says how that column is shown there:
//   head, side   first line, left and right, without label     text    a whole line, without label
//   wide         a whole line, left out when it is empty       third   a third of a line (normal: half)
//   last         below the other values                        act     the buttons, at the end        off   not shown
window.itakeCards = function (table) {
  const heads = Array.from(table.tHead.rows[0].cells).map(th => ({
    label: Array.from(th.childNodes).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim(), card: th.dataset.card || ''
  }));
  Array.from(table.rows).slice(1).forEach(row => {
    if (row.cells.length !== heads.length) return;   // "nothing found" and the like
    heads.forEach((head, i) => {
      const cell = row.cells[i], empty = head.card.includes('wide') && /^[-—]?$/.test(cell.textContent.trim()) && !cell.querySelector('input,select,a,button');
      cell.dataset.label = head.label;
      cell.dataset.card = head.card + (empty ? ' none' : '');
    });
  });
};
document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('table.itake-cards').forEach(table => {
  window.itakeCards(table);
  new MutationObserver(() => window.itakeCards(table)).observe(table, { childList: true, subtree: true });
}));

// ---- PDF -----------------------------------------------------------------------
// What comes after a table (total, notes, approval) needs `need` mm. When the page has less than that left, it goes on a
// new page as one block. Returns the height to draw from. A page is 297 mm high.
window.itakePdfRoom = function (doc, y, need) {
  if (y + need <= 287) return y;
  doc.addPage();
  return 10;
};
// "PO-20261223-01 - Page 1 of 2" at the bottom, only when there is more than one page.
window.itakePdfPages = function (doc, name) {
  const pages = doc.getNumberOfPages();
  if (pages < 2) return;
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(100, 116, 139);
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.text(`${name} - Page ${i} of ${pages}`, 196, 293, { align: 'right' });
  }
  doc.setTextColor(0, 0, 0);
};

// Shows a PDF: on a computer in a new tab. Phones, tablets and the installed iPhone app don't do that reliably (nothing
// opens, or only page 1 shows), so there every page is drawn in a full-screen box inside the portal. The same box is used
// when the browser blocks the new tab. Close, Escape or the phone's Back closes it, and the form behind it stays as it was.
window.ITAKE_PDFJS = 'https://unpkg.com/pdfjs-dist@3.11.174/legacy/build/';   // loaded only when the box is needed
window.itakeShowPdf = async function (blob, name) {
  const url = URL.createObjectURL(blob);
  const touch = matchMedia('(pointer: coarse)').matches || navigator.standalone === true
    || /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
  if (!touch && window.open(url)) return;
  if (document.getElementById('itake-pdf')) return URL.revokeObjectURL(url);   // a double tap

  const box = document.createElement('div'), scroll = document.documentElement.style.overflow;
  box.id = 'itake-pdf';
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'PDF preview');
  box.style.cssText = 'position:fixed;inset:0;z-index:9990;display:flex;flex-direction:column;background:#475569';
  box.innerHTML = `<div style="display:flex;align-items:center;gap:12px;padding:calc(10px + env(safe-area-inset-top, 0px)) 14px 10px;background:#0f172a;color:#fff">
      <p style="flex:1;min-width:0;margin:0;font-size:15px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></p>
      <button type="button" style="border-radius:12px;padding:12px 18px;background:#fff;color:#0f172a;font-size:14px;font-weight:800;line-height:1.2">Close</button></div>
    <div style="flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:10px"><p style="margin:40px 16px;text-align:center;color:#fff;font-size:15px;font-weight:600;line-height:1.5">Opening the PDF...</p></div>`;
  const [head, pages] = box.children, note = pages.querySelector('p');
  head.querySelector('p').textContent = name || 'PDF';
  const close = byBack => {
    if (!box.isConnected) return;
    removeEventListener('popstate', back); document.removeEventListener('keydown', keys, true);
    box.remove(); URL.revokeObjectURL(url); document.documentElement.style.overflow = scroll;
    if (!byBack) history.back();
  };
  const back = () => close(true), keys = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  head.querySelector('button').onclick = () => close();
  history.pushState({ itakePdf: true }, '');   // so that Back closes the box instead of leaving the page with a half-filled form
  addEventListener('popstate', back); document.addEventListener('keydown', keys, true);
  document.documentElement.style.overflow = 'hidden';
  document.body.appendChild(box);
  head.querySelector('button').focus();

  try {
    if (!window.pdfjsLib) await new Promise((done, failed) => {
      const s = document.createElement('script');
      s.src = window.ITAKE_PDFJS + 'pdf.min.js';
      s.onload = done; s.onerror = () => { s.remove(); failed(new Error('Check the internet connection, then close this and try again.')); };
      document.head.appendChild(s);
    });
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = window.ITAKE_PDFJS + 'pdf.worker.min.js';
    // isEvalSupported: a PDF from outside must not be able to run code (CVE-2024-4367)
    const pdf = await window.pdfjsLib.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false }).promise;
    // sharp enough to zoom in with two fingers; less for a long document, because a phone has little memory for pictures
    const width = Math.min(pdf.numPages > 10 ? 1200 : 1800, pages.clientWidth * 3);
    for (let i = 1; i <= pdf.numPages && box.isConnected; i++) {
      const page = await pdf.getPage(i), view = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
      canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `Page ${i} of ${pdf.numPages}`);
      canvas.style.cssText = 'display:block;width:100%;max-width:900px;height:auto;margin:0 auto 10px;background:#fff';
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: view }).promise;
      note.remove(); pages.appendChild(canvas); page.cleanup();
    }
    pdf.destroy();
  } catch (e) {
    note.textContent = 'The PDF could not be shown. ' + ((e && e.message) || '');
    pages.prepend(note);
  }
};

// Asks the database who the signed-in person is. Falls back to the hardcoded admin list when the database
// can't be asked. `error` says why the check failed (null when it worked).
// SPINPRO: ITAKE resolves this through its portal_whoami() RPC. SpinPro has no
// such RPC -- admin is a row in `admins`, staff a row in `staff` -- so this
// reads those two tables directly. Both are readable by any signed-in user
// under SpinPro's RLS, so one round trip each is enough.
window.itakeWhoami = async function (client) {
  const empty = { email: '', is_staff: false, is_admin: false, initials: '' };
  if (!client) return empty;
  try {
    const { data } = await client.auth.getSession();
    const email = String(data?.session?.user?.email || '').toLowerCase();
    if (!email) return empty;

    const [adminRes, staffRes] = await Promise.all([
      client.from('admins').select('email').eq('email', email).limit(1),
      client.from('staff').select('id').eq('email', email).limit(1)
    ]);
    const isAdmin = Array.isArray(adminRes.data) && adminRes.data.length > 0;
    const isStaff = isAdmin || (Array.isArray(staffRes.data) && staffRes.data.length > 0);

    return {
      email: email,
      is_staff: isStaff,
      is_admin: isAdmin,
      initials: window.ITAKE_ADMIN_FALLBACK[email] || email.slice(0, 3).toUpperCase(),
      error: adminRes.error || staffRes.error || null
    };
  } catch (e) {
    return Object.assign({}, empty, { error: e });
  }
};

// Delete and purge buttons are shown only to admins, as listed in the database
// (portal_admins, read through portal_whoami). The database refuses deletes from
// anyone else, so this only keeps the screen in line with it. (Project Coordination
// does not use this: there, delete buttons are drawn per row for admins and that
// project's leads.)
window.itakeDeleteGuard = function (client) {
  const st = document.createElement('style');
  st.textContent = 'button[onclick*="delete"],button[onclick*="Delete"],button[onclick*="purge"],button[onclick*="Purge"]{display:none!important}';
  (document.head || document.documentElement).appendChild(st);
  window.itakeWhoami(client).then(who => { if (who && who.is_admin) st.remove(); }).catch(() => {});
};

// When the check itself failed (no connection), the page stays open and shows its own "Could not load".
// That gives nothing away: the database decides what a person may read.
window.itakePortalAllowed = async function (client) {
  const who = await window.itakeWhoami(client);
  return !!(who && (who.is_staff || who.is_admin || who.error));
};

// Shows the next PO / CC / SC number (preview only; the database gives the real
// number when the record is saved). Falls back to a count only if the
// database function is not installed yet (that count can still race).
window.itakeNextNumber = async function (client, docType, fallback) {
  try {
    const res = await client.rpc('next_doc_number', { p_type: docType });
    if (!res.error && res.data) return String(res.data);
  } catch (e) { /* not installed yet */ }
  if (typeof fallback === 'function') return fallback();
  return '';
};

// SPINPRO: ITAKE posts to its own Cloudflare Worker at /api/send-email.
// SpinPro is static on GitHub Pages with no Worker, and already sends through
// EmailJS from the browser, so this routes there instead. The payload keys are
// passed straight through as template variables, which is what the portal's
// EmailJS template expects.
window.itakeSendEmail = async function (client, payload) {
  // SPINPRO: two routes, because the portal has two kinds of mail.
  //
  // With an attachment, EmailJS cannot help -- it delivers template variables,
  // not files -- so this goes to the send-email Edge Function, which holds the
  // provider key server-side and takes the recipient list and raw HTML the way
  // ITAKE's Worker did.
  //
  // Without one, it stays on EmailJS, which the portal already uses and which
  // needs no extra service. EmailJS sends to one address per call and names
  // its variables differently, so the list is fanned out and the fields mapped
  // onto the existing template.
  const body = Object.assign({}, payload || {});
  delete body.from;

  const to = [].concat(body.to || body.to_email || [])
    .map(function (e) { return String(e || '').trim(); })
    .filter(function (e) { return e.indexOf('@') > -1; });
  delete body.to;
  delete body.to_email;
  if (!to.length) throw new Error('No recipient for this email.');

  const attachments = Array.isArray(body.attachments) ? body.attachments : [];

  if (attachments.length) {
    const { data } = await client.auth.getSession();
    const token = data && data.session && data.session.access_token;
    if (!token) throw new Error('Please sign in again, then send.');
    const base = String(client.supabaseUrl || '').replace(/\/$/, '');
    const res = await fetch(base + '/functions/v1/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({
        to: to,
        subject: body.subject || 'Message from SpinPro Portal',
        html: body.html || body.html_body || '',
        attachments: attachments
      })
    }).catch(function () { throw new Error('No connection, so the email may not have been sent.'); });
    const out = await res.json().catch(function () { return {}; });
    if (!res.ok || out.error) {
      throw new Error(out.detail || out.error || ('Email failed (HTTP ' + res.status + ')'));
    }
    return out;
  }

  if (typeof emailjs === 'undefined') {
    throw new Error('Email is not available on this page (EmailJS not loaded).');
  }
  // The vendored SDK keeps the public key in module state, so init() is just an
  // assignment and is safe to repeat. Ported modules never call it themselves.
  try { emailjs.init('aws-Hq2Z0cS35IBFX'); } catch (e) { /* already set */ }

  // The template reads html_body with three braces, so raw HTML survives.
  const vars = Object.assign({}, body, {
    system_name: body.system_name || 'SPINPRO PORTAL',
    title:       body.title || body.subject || 'Notification',
    header_bg:   body.header_bg || '#0e6091',
    html_body:   body.html_body || body.html || '',
    remark_text: body.remark_text || '',
    cta_url:     body.cta_url || 'https://spinproengineering.github.io/Spinpro/',
    cta_label:   body.cta_label || 'Open SpinPro Portal'
  });
  delete vars.subject; delete vars.html; delete vars.attachments;

  const results = [];
  for (const address of to) {
    try {
      results.push(await emailjs.send('service_zytsygg', 'template_tgivglk',
        Object.assign({}, vars, { to_email: address, to_name: address.split('@')[0] })));
    } catch (e) {
      const msg = (e && (e.text || e.message)) || 'Email failed.';
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
  }
  return results.length === 1 ? results[0] : results;
};

// ---- Request and approval emails (PO, claims, leave) --------------------------
// "New PO Request", "Claim Approved" and so on. The portal's own server sends them (EmailJS did until Dec 2026) with
// the same look, subject and recipients: the person in to_email, plus a copy of every one to the owner.
//   itakeSendNotice(client, { system_name, header_bg, title, to_email, to_name, html_body, remark_text })
// title is also the subject. Values in html_body must be escaped already (createRow in the pages does that).
// Resolves to '' when the email went out, otherwise to a message for itakeNotify.
window.itakeNoticeHtml = function (n) {
  const esc = window.itakeEsc, color = esc(n.header_bg);
  return `<div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;background-color:#f8fafc;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
  <div style="background-color:${color};padding:20px;text-align:center">
    <h1 style="color:#ffffff;margin:0;font-size:24px;font-weight:900;letter-spacing:2px;text-transform:uppercase">${esc(n.system_name)}</h1>
  </div>
  <div style="padding:30px;background-color:#ffffff">
    <h2 style="color:#1e293b;margin-top:0;font-size:18px;font-weight:700">${esc(n.title)}</h2>
    <table style="width:100%;border-collapse:collapse;margin-top:20px">${n.html_body || ''}</table>
    <div style="margin-top:20px;padding:15px;background-color:#f1f5f9;border-left:4px solid ${color};border-radius:4px">
      <p style="margin:0;font-size:10px;font-weight:bold;color:#64748b;text-transform:uppercase">REMARKS / NOTES</p>
      <p style="margin:5px 0 0 0;font-size:14px;color:#334155;font-style:italic">${esc(n.remark_text).replace(/\r?\n/g, '<br>')}</p>
    </div>
    <div style="text-align:center;margin-top:30px">
      <a href="https://spinproengineering.github.io/Spinpro/" target="_blank" style="display:inline-block;background-color:#1e293b;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:bold;font-size:12px;text-transform:uppercase;letter-spacing:1px">Access ITAKE Portal</a>
    </div>
  </div>
  <div style="background-color:#f1f5f9;padding:15px;text-align:center;border-top:1px solid #e2e8f0">
    <p style="color:#94a3b8;font-size:10px;margin:0;text-transform:uppercase;letter-spacing:1px">Automated Notification System | ITAKE GROUP</p>
  </div>
</div>`;
};

window.itakeSendNotice = async function (client, n) {
  const owner = 'hiu.fs.itake@gmail.com';
  // Some claimants have no email address; then only the owner gets it.
  const to = String(n.to_email || '').split(/[,;]/).map(a => a.trim()).filter(a => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(a));
  const person = to.length ? (n.to_name || to[0]) : 'ITAKE Admin';
  if (!to.some(a => a.toLowerCase() === owner)) to.push(owner);
  try {
    // Replies go to the office Gmail, as before.
    await window.itakeSendEmail(client, { to: to, reply_to: 'itakessb@gmail.com', subject: n.title, html: window.itakeNoticeHtml(n) });
    return '';
  } catch (e) {
    console.warn('Notification email failed:', e);
    return 'Saved, but there was a problem with the email to ' + person + '. ' + ((e && e.message) || '') + ' Please tell them yourself.';
  }
};

// ---- Claude document scanner -------------------------------------------------
// Reads a PDF or image with Claude (via the Worker) and returns the parsed JSON.
//   itakeScanDocument(client, fileOrBlob, prompt, { effort: 'low'|'medium'|'high' })
// Big phone photos are shrunk first (Claude reads images up to ~1600 px anyway).
// SPINPRO: not available. ITAKE scans documents through a Cloudflare Worker at
// /api/claude/scan that holds the API key as a server-side secret. SpinPro is
// static on GitHub Pages, so there is nowhere to keep that key -- putting one
// in this file would publish it. The modules that offer scanning catch this and
// fall back to manual entry, so the rest of the page keeps working.
window.itakeScanDocument = async function () {
  throw new Error('Document scanning is not set up on this portal. Please enter the details manually.');
};

// Claude is asked for JSON only; this still copes with ```json fences or stray text.
window.itakeParseJson = function (text) {
  let t = String(text || '').replace(/```json/gi, '').replace(/```/g, '').trim();
  try { return JSON.parse(t); } catch (e) { /* fall through */ }
  const start = t.search(/[\[{]/);
  const end = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (start >= 0 && end > start) return JSON.parse(t.slice(start, end + 1));
  throw new Error('The scanner did not return readable data.');
};

window.itakeShrinkImage = function (file, maxSide) {
  maxSide = maxSide || 2000;
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => (b ? resolve(b) : reject(new Error('Could not read the photo.'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read the photo (try JPG or PNG).')); };
    img.src = url;
  });
};
