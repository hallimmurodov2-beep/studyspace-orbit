'use strict';
/* ───────────── UI primitives: toasts, modals, menus, rings ───────────── */

function toast(msg, opts = {}) {
  const el = document.createElement('div');
  el.className = 'toast' + (opts.kind ? ' ' + opts.kind : '');
  el.innerHTML = html`<span>${msg}</span>${opts.action ? html`<button type="button">${opts.action}</button>` : ''}`;
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 220); };
  if (opts.action) el.querySelector('button').onclick = () => { opts.onAction && opts.onAction(); kill(); };
  const box = $('#toasts');
  // Messages of one kind replace each other, so writing down five homeworks shows one at a time.
  if (opts.kindOf) { el.dataset.kindOf = opts.kindOf; box.querySelectorAll(`[data-kind-of="${opts.kindOf}"]`).forEach(x => x.remove()); }
  while (box.children.length > 2) box.firstChild.remove();
  box.appendChild(el);
  setTimeout(kill, opts.ms || (opts.action ? 6000 : 3200));
}
/* "Done. [Undo]" — destructive actions never need a confirm dialog */
function toastUndo(msg) {
  const snapshot = undoStack.at(-1);
  toast(msg, { action: t('Undo'), onAction: () => {
    if (snapshot && undoStack.at(-1) === snapshot) undo();
    else toast('A newer edit is in the way. Undo that change first.');
  } });
}

/* ── modal stack ── */
const modalStack = [];
function containTab(e, container) {
  const items = [...container.querySelectorAll('button, input, textarea, select, a[href], summary, [tabindex]')]
    .filter(item => item.tabIndex >= 0 && !item.disabled && item.getClientRects().length);
  const first = items[0], last = items.at(-1);
  if (!first || !container.contains(document.activeElement) || (e.shiftKey ? document.activeElement === first : document.activeElement === last)) {
    e.preventDefault();
    (e.shiftKey ? last : first)?.focus();
  }
}

function openModal({ title, body, foot, cls = '', onSubmit, onClose, onMount, bare }) {
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.innerHTML = bare ? String(body) : html`
    <form class="modal ${cls}" novalidate role="dialog" aria-modal="true">
      <div class="modal-head"><h2 class="h2">${title}</h2><button type="button" class="btn ghost icon sm" data-close aria-label="${t('Close')}">${icon('x', 16)}</button></div>
      <div class="modal-body">${body}</div>
      ${foot ? html`<div class="modal-foot">${foot}</div>` : ''}
    </form>`;
  const entry = { el: scrim, onClose, prevFocus: document.activeElement };
  const dialog = scrim.querySelector('[role=dialog]');
  if (dialog) {
    dialog.tabIndex = -1;
    dialog.setAttribute('aria-modal', 'true');
    if (title) dialog.setAttribute('aria-label', title);
  }
  scrim.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || modalStack.at(-1) !== entry) return;
    containTab(e, scrim);
  });
  scrim.addEventListener('mousedown', e => { if (e.target === scrim) entry.downOnScrim = true; });
  scrim.addEventListener('mouseup', e => { if (e.target === scrim && entry.downOnScrim) closeModal(entry); entry.downOnScrim = false; });
  scrim.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeModal(entry); });
  const form = scrim.querySelector('form');
  if (form) form.addEventListener('submit', e => {
    e.preventDefault();
    if (!onSubmit) return;
    const data = Object.fromEntries(new FormData(form).entries());
    if (onSubmit(data, form, e.submitter) !== false) closeModal(entry);
  });
  $('#overlays').appendChild(scrim);
  const previous = modalStack.at(-1);
  if (previous) previous.el.inert = true;
  $('#app').inert = true;
  modalStack.push(entry);
  document.body.style.overflow = 'hidden';
  if (onMount) onMount(scrim, entry);
  const auto = scrim.querySelector('[autofocus]') || scrim.querySelector('input:not([type=hidden]),textarea,select,button.primary');
  const focus = auto || dialog;
  if (focus && modalStack.at(-1) === entry) {
    focus.focus({ preventScroll: true });
    if (focus.select && focus.type !== 'date' && focus.type !== 'time') try { focus.select(); } catch (e) {}
  }
  return entry;
}
function closeModal(entry) {
  entry = entry || modalStack[modalStack.length - 1];
  if (!entry) return;
  const i = modalStack.indexOf(entry);
  if (i < 0) return;
  modalStack.splice(i, 1);
  entry.el.remove();
  const top = modalStack.at(-1);
  if (top) top.el.inert = false;
  else { $('#app').inert = false; document.body.style.overflow = ''; }
  if (entry.onClose) entry.onClose();
  if (typeof detailOrigin !== 'undefined' && detailOrigin) requestRender();
  if (entry.prevFocus && entry.prevFocus.isConnected && !entry.prevFocus.closest('[inert]')) try { entry.prevFocus.focus({ preventScroll: true }); } catch (e) {}
}
function closeAllModals() { while (modalStack.length) closeModal(); }

function confirmModal(title, text, yesLabel, onYes) {
  openModal({
    title, cls: 'narrow',
    body: html`<p class="muted">${text}</p>`,
    foot: html`<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary" style="background:var(--danger);box-shadow:none">${yesLabel}</button>`,
    onSubmit: () => { onYes(); },
  });
}

/* ── popover menu ── */
let _menuEl = null, _menuAnchor = null;
function closeMenu(restoreFocus = false) {
  if (!_menuEl) return;
  _menuEl.remove();
  const anchor = _menuAnchor;
  _menuEl = _menuAnchor = null;
  anchor.removeAttribute('aria-expanded');
  if (restoreFocus === true && anchor.isConnected) anchor.focus({ preventScroll: true });
}
function openMenu(anchor, items) {
  if (_menuAnchor === anchor) return closeMenu(true);
  closeMenu();
  const el = document.createElement('div');
  const directory = anchor.dataset.act === 'more-menu';
  el.className = directory ? 'menu mobile-directory' : 'menu';
  el.setAttribute('role', 'menu');
  el.setAttribute('aria-label', anchor.getAttribute('aria-label') || anchor.title || anchor.textContent.trim() || 'Actions');
  anchor.setAttribute('aria-expanded', 'true');
  _menuAnchor = anchor;
  el.innerHTML = items.map((it, i) => it === '-' ? '<div class="menu-sep"></div>'
    : html`<button type="button" tabindex="-1" role="menuitem" class="menu-item ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon ? icon(it.icon, 16) : ''}<span>${it.label}</span>${it.checked ? html`<span style="margin-left:auto;color:var(--accent)">${icon('check', 15)}</span>` : ''}</button>`.s).join('');
  document.body.appendChild(el);
  const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  let x = Math.min(r.left, innerWidth - w - 10), y = r.bottom + 6;
  if (r.right - w > 10 && r.left + w > innerWidth - 10) x = r.right - w;
  if (y + h > innerHeight - 10) y = Math.max(10, r.top - h - 6);
  el.style.left = Math.max(10, x) + 'px'; el.style.top = y + 'px';
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const it = items[+b.dataset.i];
    closeMenu(true);
    it.fn && it.fn();
  });
  _menuEl = el;
  const buttons = [...el.querySelectorAll('button')];
  const focusItem = i => {
    const button = buttons[(i + buttons.length) % buttons.length];
    if (!button) return;
    button.focus({ preventScroll: true });
    const item = button.getBoundingClientRect(), menu = el.getBoundingClientRect();
    if (item.bottom > menu.bottom) el.scrollTop += item.bottom - menu.bottom + 6;
    if (item.top < menu.top) el.scrollTop -= menu.top - item.top + 6;
  };
  el.addEventListener('keydown', e => {
    if (e.key === 'Tab') { closeMenu(true); return; }
    const i = buttons.indexOf(document.activeElement);
    // The phone menu ends with a two-button row. Follow the nearest column.
    const vertical = direction => {
      if (!directory || i < 0) return i + direction;
      const rows = [...new Set(buttons.map(b => b.offsetTop))];
      const from = rows.indexOf(buttons[i].offsetTop);
      const top = rows[(from + direction + rows.length) % rows.length];
      const center = b => b.offsetLeft + b.offsetWidth / 2;
      const distance = b => Math.abs(center(b) - center(buttons[i]));
      const row = buttons.filter(b => b.offsetTop === top);
      return buttons.indexOf(row.reduce((a,b) => distance(a) <= distance(b) ? a : b));
    };
    const to = { ArrowDown: vertical(1), ArrowUp: vertical(-1), Home: 0, End: buttons.length - 1,
      ...(directory ? { ArrowLeft: i - 1, ArrowRight: i + 1 } : {}) }[e.key];
    if (typeof to === 'number') { e.preventDefault(); focusItem(to); }
  });
  focusItem(0);
}
document.addEventListener('mousedown', e => { if (_menuEl && !_menuEl.contains(e.target) && !_menuAnchor.contains(e.target)) closeMenu(); }, true);
window.addEventListener('scroll', e => { if (_menuEl && e.target !== _menuEl) closeMenu(); }, true);
window.addEventListener('resize', closeMenu);

/* ── progress ring ── */
function ring(pct, size = 64, stroke = 7, color = 'var(--accent)', label = '') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const off = c * (1 - clamp(pct, 0, 1));
  return html`<div class="ring-wrap" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)">
      <circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"/>
      <circle class="ring-val" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}"/>
    </svg>
    <div class="ring-label">${label}</div>
  </div>`;
}

/* ── small render helpers ── */
function subjectLabel(id) {
  const s = subjectOf(id);
  if (!s) return '';
  return html`<span class="subject-label" style="--c:${s.color}" title="${s.name}">${icon(s.icon || 'book', 14)}<span class="trunc">${s.shortName || s.name}</span></span>`;
}
function subjChip(id, cls = '') {
  const s = subjectOf(id); if (!s) return '';
  return html`<span class="chip subj ${cls}" style="--c:${s.color}">${subjectLabel(id)}</span>`;
}
function subjGlyph(id, cls = '') {
  const s = subjectOf(id);
  return html`<span class="glyph ${cls}" style="--c:${s ? s.color : 'var(--text-3)'}">${icon(s ? (s.icon || 'book') : 'layers', cls === 'lg' ? 24 : cls === 'sm' ? 15 : 19)}</span>`;
}
function subjectOptions(selected, emptyLabel) {
  return html`${emptyLabel !== false ? html`<option value="">${emptyLabel || t('No subject')}</option>` : ''}${state.subjects.map(s => html`<option value="${s.id}" ${s.id === selected ? raw('selected') : ''}>${s.name}</option>`)}`;
}
function options(list, selected) {
  return list.map(([v, label]) => html`<option value="${v}" ${String(v) === String(selected) ? raw('selected') : ''}>${label}</option>`);
}
function emptyState(ic, title, text, action) {
  return html`<div class="empty"><div class="empty-art">${icon(ic, 28)}</div><b>${title}</b><p>${text}</p>${action || ''}</div>`;
}
function dueChip(task, labelDue = false) {
  if (!task.due) return '';
  const d = diffDays(task.due, todayStr());
  const done = task.status === 'done';
  const cls = done ? '' : d < 0 ? 'danger' : d === 0 ? 'warn' : d === 1 ? 'accent' : '';
  return html`<span class="chip ${cls}">${icon('calendar', 12)}${labelDue ? t('Due {day}', { day: dayIn(task.due) }) : relDay(task.due)}</span>`;
}

function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#7b6cff', '#38c6ff', '#2fbf71', '#f2b92f', '#ff5c9a', '#ff8a3d'];
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + '%';
    p.style.background = colors[i % colors.length];
    p.style.setProperty('--dx', (Math.random() * 240 - 120) + 'px');
    p.style.setProperty('--rot', (Math.random() * 900 - 450) + 'deg');
    p.style.animationDuration = 1.4 + Math.random() * 1.4 + 's';
    p.style.animationDelay = Math.random() * 0.25 + 's';
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3400);
}

/* minimal, safe Markdown → HTML (notes) */
function md(src) {
  const inline = s => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const lines = String(src || '').split('\n');
  let out = '', list = '', inCode = false;
  const closeList = () => { if (list) { out += `</${list}>`; list = ''; } };
  for (const line of lines) {
    if (line.trim().startsWith('```')) { closeList(); out += inCode ? '</pre>' : '<pre>'; inCode = !inCode; continue; }
    if (inCode) { out += esc(line) + '\n'; continue; }
    let m;
    if ((m = line.match(/^(#{1,3})\s+(.*)/))) { closeList(); out += `<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`; }
    else if ((m = line.match(/^\s*[-*]\s+\[( |x)\]\s+(.*)/i))) { if (list !== 'ul') { closeList(); out += '<ul>'; list = 'ul'; } out += `<li class="todo ${m[1] !== ' ' ? 'done' : ''}">${inline(m[2])}</li>`; }
    else if ((m = line.match(/^\s*[-*]\s+(.*)/))) { if (list !== 'ul') { closeList(); out += '<ul>'; list = 'ul'; } out += `<li>${inline(m[1])}</li>`; }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { closeList(); out += '<ol>'; list = 'ol'; } out += `<li>${inline(m[1])}</li>`; }
    else if ((m = line.match(/^>\s?(.*)/))) { closeList(); out += `<blockquote>${inline(m[1])}</blockquote>`; }
    else if (/^---+$/.test(line.trim())) { closeList(); out += '<hr>'; }
    else if (!line.trim()) { closeList(); }
    else { closeList(); out += `<p>${inline(line)}</p>`; }
  }
  closeList(); if (inCode) out += '</pre>';
  return raw(out);
}

/* ───────────── registries shared by every view ───────────── */
const VIEWS = {};                                           // name → { title, icon, render(arg), after? }
const ACT = {};                                             // click handlers: data-act="name"
const ON = { input: {}, change: {}, submit: {}, keydown: {} };  // other delegated events: data-input="name" …
const ui = {                                                // transient UI state (never persisted)
  expandedPlateDate: '',
  taskOpen: '', tasks: { filter: 'all', group: 'date', layout: 'list' },
  cal: { anchor: '', expandedDue: new Set() }, insights: { range: 30 },
  cards: { q: '' }, grades: { open: '' }, diary: { anchor: '', add: '' }, exams: { past: false }, settings: { tab: 'profile' }, dragging: false,
};
let route = { view: 'today', arg: '' };
function go(path) { if (location.hash === '#/' + path) requestRender(); else location.hash = '#/' + path; }
function setUI(fn) { fn(ui); requestRender(); }
