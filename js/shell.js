'use strict';
/* ───────────── the shell: four places, one line to write on ───────────── */

const PLACES = [['today', 'Today', 'tasks'], ['week', 'Week', 'calendar'], ['study', 'Study', 'cards'], ['grades', 'Grades', 'star']];
/* addresses from version 7 still open something sensible */
const OLD_ROUTES = {
  tasks: () => 'week/all', day: () => 'today', bag: () => 'today', welcome: () => 'today', insights: () => 'week/review',
  diary: () => 'week', exams: () => 'study',
  calendar: arg => 'week' + (/^month/.test(arg) ? '/month' : /\d{4}-\d{2}-\d{2}/.test(arg) ? '/' + arg.match(/\d{4}-\d{2}-\d{2}/)[0] : ''),
  notes: arg => (arg ? 'study/note/' + arg : 'study'), cards: arg => (arg ? 'study/deck/' + arg : 'study'), subjects: arg => (arg ? 'study/subject/' + arg : 'study'),
};

/* ── the tick: the folded wing from the logo ── */
const WING = raw('<svg viewBox="5 8 35 33" aria-hidden="true"><path d="m7 19 14 7 17-16-14 29Z"/></svg>');
const attrs = o => raw(Object.entries(o).filter(([, v]) => v != null && v !== false && v !== '').map(([k, v]) => ` ${k}="${esc(v === true ? '' : v)}"`).join(''));
/* tickBox(done, { act, id, label, date }): `label` is what is being ticked, e.g. "Algebra: exercise 12" */
let justTicked = '';
function tickBox(done, { act, id, label, date } = {}) {
  return html`<button type="button" class="tick ${done && justTicked === id ? 'just' : ''}" role="checkbox" aria-checked="${String(!!done)}"${attrs({ 'aria-label': label, 'data-act': act, 'data-id': id, 'data-date': date })}><i>${WING}</i></button>`;
}
/* call right before the change that ticks something, so the wing unfolds once */
function animateTick(id) { justTicked = id; setTimeout(() => { if (justTicked === id) justTicked = ''; }, 600); }

const sticker = (subjectId, content, cls = '') => {
  const s = subjectOf(subjectId);
  return html`<span class="sticker ${cls}" style="--c:${s ? s.color : 'var(--box)'}" aria-hidden="true">${content ?? icon(s?.icon || 'pen', cls.includes('sm') ? 15 : 18)}</span>`;
};

/* ── drawing ── */
let _queued = 0, _shownView = '';
function requestRender() {
  if (_queued) return;
  _queued = 1;
  const go = () => { if (!_queued) return; _queued = 0; render(); };
  if (document.hidden) setTimeout(go, 0); else { requestAnimationFrame(go); setTimeout(go, 120); }
}
_renderHook = requestRender;

function skeleton() {
  $('#app').innerHTML = html`
    <a class="skip" href="#main" data-act="skip">Skip to content</a>
    <header class="topbar">
      <a class="brand" href="#/today" aria-label="Studyspace, Today"><img src="icons/icon.svg" width="34" height="34" alt="">Studyspace</a>
      <nav class="tabs" aria-label="Main">${PLACES.map(([id, name, ic]) => html`<a href="#/${id}" data-place="${id}">${icon(ic, 23)}<span>${name}</span></a>`)}</nav>
      <div class="capture" id="capture"></div>
      <div class="tools"><a class="timer-pill" id="timer-pill" href="#/focus" hidden><i></i><span data-clock></span></a>
        <button type="button" class="btn icon quiet" data-act="find" aria-label="Search" title="Search (Ctrl or ⌘ K)">${icon('search', 22)}</button>
        <a class="btn icon quiet" href="#/settings" aria-label="Settings" title="Settings">${icon('settings', 22)}</a></div>
    </header>
    <main id="main" tabindex="-1"><div class="page"><div id="notice"></div><div id="view"></div></div></main>`.s;
}

function render() {
  const view = VIEWS[route.view] || VIEWS.today;
  const main = $('#main'), capture=$('#capture');
  if (!main) return;
  const editing = capture?.contains(document.activeElement) && document.activeElement;
  const title = typeof view.title === 'function' ? view.title(route.arg) : view.title;
  document.title = (title ? title + ' – ' : '') + 'Studyspace';
  const place = { edupage: 'settings' }[route.view] || route.view;
  for (const a of $$('.tabs a')) { if (a.dataset.place === place) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  const writes = route.view==='today' || (route.view==='week' && (!route.arg || isYmd(route.arg)));
  document.body.classList.toggle('writes', writes);
  document.body.classList.toggle('in-focus', route.view === 'focus' && Focus.active());
  main.className = writes ? '' : 'no-capture';
  main.dataset.view = route.view;
  morph($('#notice'), notice());
  try {
    const box = $('#view');
    if (_shownView !== route.view) { box.replaceChildren(); _shownView = route.view; }
    morph(box, view.render(route.arg));
    if (view.after) view.after(route.arg);
  } catch (e) {
    /* one broken screen must never lock a student out of the rest of their planner */
    console.error(e);
    morph($('#view'), html`<div class="page-head"><h1>This page didn’t open</h1></div>
      <div class="sheet empty"><b>Your homework and marks are safe</b><p>They are stored on this device. Try the page again, or save a copy first.</p>
      <div class="pills"><button class="btn primary" data-act="reload-app">Try again</button><button class="btn" data-act="export">Save a copy</button></div></div>`);
  }
  // Reuse one composer on the first page and in the toolbar. Never clone
  // an input, its draft or its focus when a background render occurs.
  const first=$('.first-capture'), target=first||$('.topbar');
  document.body.classList.toggle('first-visit',!!first);
  if(capture && target && capture.parentNode!==target)target.insertBefore(capture,first?null:$('.tools',target));
  if(editing && editing.isConnected && Capture.isOpen && document.activeElement===document.body)editing.focus({preventScroll:true});
  if (!Capture.isOpen) Capture.draw();
  Focus.paint();
}

/* ── one message at a time, the most important first ── */
let shellUpdated = false;
function notice() {
  if (PREVIEW) return html`<div class="note" data-key="n-preview"><span class="grow"><b>Sample planner.</b> Changes won’t be saved.</span><a class="btn sm primary" href="${location.pathname}">Start my own</a></div>`;
  if (!storageOK) return html`<div class="note bad" role="alert" data-key="n-storage"><span class="grow"><b>This browser isn’t saving your changes.</b> Its storage is full or blocked. Save a copy before you close this tab.</span><button class="btn sm primary" data-act="export">Save a copy</button></div>`;
  const file = fileBackupBanner();
  if (String(file)) return file;
  if (shellUpdated) return html`<div class="note" data-key="n-update"><span class="grow">A new version of Studyspace is ready.</span><button class="btn sm" data-act="reload-app">Reload</button></div>`;
  if (state.meta.moved === 'show') return html`<div class="note" data-key="n-moved"><span class="grow"><b>Welcome back to Studyspace.</b> Your planner now has four tabs. Your homework, notes and history are still here.</span>
    <button class="btn sm" data-act="what-moved">What moved where</button><button class="btn sm quiet" data-act="moved-ok">Got it</button></div>`;
  if (route.view === 'today' && backupDue()) return html`<div class="note warn" data-key="n-backup"><span class="grow"><b>Your planner lives only on this device.</b> Keep a copy somewhere else, or connect a second device.</span>
    <a class="btn sm" href="#/settings/data">Keep a copy</a><button class="btn sm quiet" data-act="backup-later">Later</button></div>`;
  return '';
}
ACT['moved-ok'] = () => commit(s => { s.meta.moved = 'seen'; }, { noUndo: true });
ACT['backup-later'] = () => commit(s => { s.meta.backupSnooze = Date.now() + 7 * DAY; }, { noUndo: true });
ACT['what-moved'] = () => openModal({
  title: 'What moved where',
  body: html`<dl class="moved">
    <dt>My day, School bag, Day review</dt><dd>Today. It opens on the homework for your next school day, with your bag at the bottom of the page.</dd>
    <dt>Diary, Calendar, Agenda, Tasks, Insights</dt><dd>Week. It has a week, a month, all your homework and how the week went.</dd>
    <dt>Focus and the study queue</dt><dd>The study timer. Press Start on Today, and what is left for tomorrow follows by itself.</dd>
    <dt>Exams, Flashcards, Quiz, Notebook, links, projects</dt><dd>Study, on each subject’s page.</dd>
    <dt>Subjects, report card, goals</dt><dd>Grades.</dd>
    <dt>Priorities and work days</dt><dd>Open a homework to highlight it or choose the day you’ll do it. The old ones came along.</dd>
  </dl>`,
  foot: html`<button class="btn primary">Got it</button>`,
  onSubmit: () => ACT['moved-ok'](),
});

/* ── where are we? ── */
function parseRoute() {
  const raw0 = location.hash.replace(/^#\/?/, '');
  const at = raw0.indexOf('/'), view = at < 0 ? raw0 : raw0.slice(0, at), arg0 = at < 0 ? '' : raw0.slice(at + 1);
  if (view === 'calendar' && arg0.startsWith('cooly?')) {                          // a plan sent from coolyUI Calendar
    history.replaceState(history.state, '', '#/week');
    route = { view: 'week', arg: '' };
    requestRender(); setTimeout(() => openSharedPlan(arg0.slice(6)), 0);
    return;
  }
  if (Object.hasOwn(OLD_ROUTES, view) && !Object.hasOwn(VIEWS, view)) { history.replaceState(history.state, '', '#/' + OLD_ROUTES[view](arg0)); parseRoute(); return; }
  let arg = arg0; try { arg = decodeURIComponent(arg0); } catch { /* open the place itself */ }
  const next = { view: Object.hasOwn(VIEWS, view) ? view : 'today', arg };
  const moved = next.view !== route.view || next.arg !== route.arg;
  if(moved && route.view==='week' && route.arg==='all')Week.reset();
  route = next;
  closeMenu(); Capture.close();
  if (moved) { closeAllModals(); window.scrollTo(0, 0); if (_shownView) $('#main')?.focus({ preventScroll: true }); }
  requestRender();
}
addEventListener('hashchange', parseRoute);

/* ── events are handled in one place, by name ── */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act];
  if (fn) fn(el, e);
});
for (const type of ['input', 'change', 'submit', 'keydown']) {
  document.addEventListener(type, e => {
    const el = e.target.closest && e.target.closest(`[data-${type}]`);
    const fn = el && ON[type][el.getAttribute('data-' + type)];
    if (fn) fn(el, e);
  });
}
document.addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  const mod = e.metaKey || e.ctrlKey;
  if (e.key === 'Escape') {
    if (_menuEl) closeMenu(true); else if (modalStack.length) closeModal(); else Capture.close();
    return;
  }
  if (recovery || e.isComposing || e.defaultPrevented) return;
  if (mod && e.key.toLowerCase()==='k' && !e.altKey && !modalStack.length) { e.preventDefault(); ACT.find(); return; }
  if (mod && e.key.toLowerCase() === 'z' && !typing && !e.shiftKey && !modalStack.length) { e.preventDefault(); if (undo()) toast('Undone'); return; }
  if (typing || mod || e.altKey || modalStack.length || _menuEl) return;
  if (e.key === '?') { e.preventDefault(); ACT.shortcuts(); return; }
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); Capture.open(); return; }
  if (/^[1-4]$/.test(e.key)) go(PLACES[+e.key - 1][0]);
});

ACT.skip = (el, e) => { e.preventDefault(); $('#main').focus(); };
ACT.go = el => go(el.dataset.to);
ACT.undo = () => { if (!undo()) toast('Nothing to undo'); };
ACT.export = () => { exportBackup(); toast('Copy saved to your downloads'); };
ACT['reload-app'] = () => { if (_saveTimer) saveNow(); if (storageOK) location.reload(); };

/* a saved row is pointed out once, wherever it landed */
let _flash = [];
function flash(keys) {
  _flash = [].concat(keys);
  setTimeout(() => {
    const el = _flash.map(k => $(`#view [data-key="${CSS.escape(k)}"]`)).find(Boolean);
    _flash = [];
    if (!el) return;
    const fold = el.closest('details:not([open])'); if (fold) fold.open = true;
    el.classList.add('landed'); setTimeout(() => el.classList.remove('landed'), 2200);
    const r = el.getBoundingClientRect();
    if (r.top < 90 || r.bottom > innerHeight - 220) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, 160);
}

/* ── the evening reminder: once a day, only if something is still open ── */
function reminderDue(now = new Date()) {
  const at = state.settings.remindAt, today = ymd(now);
  if (!at || !isTime(at) || state.meta.lastRemind === today || now.getHours() * 60 + now.getMinutes() < toMin(at)) return null;
  const p = Plan.today(now);
  return { day: p.target, rows: p.groups.filter(g => g.id === 'today' || g.id === 'next').flatMap(g => g.rows) };
}
function checkReminder() {
  const r = reminderDue(); if (!r) return;
  commit(s => { s.meta.lastRemind = todayStr(); }, { noUndo: true });
  if (!r.rows.length) return;
  const title = `${r.rows.length} left for ${relDayIn(r.day)}`;
  const body = r.rows.slice(0, 4).map(x => (x.kind === 'prep' ? 'Practice for ' + (subjName(x.exam.subjectId) || x.exam.title) : (subjName(x.task.subjectId) ? subjName(x.task.subjectId) + ': ' : '') + x.task.title)).join('\n');
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { const n = new Notification(title, { body, icon: 'icons/icon-192.png', tag: 'studyspace-evening' }); n.onclick = () => { window.focus(); go('today'); n.close(); }; } catch { /* not allowed here */ }
  } else toast(title, { action: 'Show', onAction: () => go('today'), ms: 9000 });
}

/* ── works without a connection once it has been opened ── */
function startOffline() {
  if (SANDBOX || !('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  const sw = navigator.serviceWorker, had = sw.controller;
  sw.addEventListener('controllerchange', () => { if (had) { shellUpdated = true; requestRender(); } });
  sw.register('sw.js').catch(() => { /* the app still works online */ });
}

/* Startup recovery runs before the planner, timer, linked file, school and
   sync services. The only write is the replacement the student confirms. */
function recoveryScreen() {
  const copies = listBackups().slice().reverse();
  const hasOriginal = recovery.original !== null;
  const linked = FileBackup.name;
  const holder = $('#app');
  document.title = 'Recover your planner – Studyspace';
  holder.innerHTML = html`<main class="recover" aria-labelledby="recover-heading">
    <div class="brand"><img src="icons/icon.svg" width="34" height="34" alt="">Studyspace</div>
    <h1 id="recover-heading">Recover your planner</h1>
    <p>${hasOriginal ? 'This browser’s saved planner couldn’t be read.' : 'This browser’s saved planner is missing.'} Automatic saving and sync are paused. Your other copies are untouched.</p>
    <div class="pills">
      <button type="button" class="btn" data-act="recover-retry">Try again</button>
      ${hasOriginal ? html`<button type="button" class="btn" data-act="recover-original">Download original</button>` : ''}
    </div>
    <h2>Choose a copy</h2>
    <div class="sheet rows first-doors">
      ${Sync.on && Sync.available ? html`<button type="button" class="row" data-act="recover-sync">${icon('swap',19)}<span class="row-main">Check synced planner</span>${icon('right',17)}</button>` : ''}
      <button type="button" class="row" data-act="recover-file">${icon('download',19)}
        <span class="row-main">Open a backup file${linked ? html`<span class="row-sub">Last linked file · ${linked}</span>` : ''}</span>${icon('right',17)}</button>
      ${copies.map((copy,i)=>html`<button type="button" class="row" data-act="recover-day" data-i="${i}">
        ${icon('calendar',19)}<span class="row-main">${fmtDate(copy.day,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</span>${icon('right',17)}</button>`)}
    </div>
    <p data-recovery-note role="status"></p>
    ${Sync.on ? html`<p class="soft">Sync will combine your chosen copy with work on your other devices.</p>` :
      html`<button type="button" class="linkbtn" data-act="recover-empty">Start an empty planner</button>`}
  </main>`.s;
  const say = text => { $('[data-recovery-note]',holder).textContent = text; };
  function offer(data, empty = false) {
    if (!readablePlanner(data)) return say('This copy couldn’t be read. Try another Studyspace backup.');
    let chosen;
    try { chosen = normalizeState(data); }
    catch { return say('This copy couldn’t be read. Try another Studyspace backup.'); }
    const summary = empty ? 'This starts a new planner.' :
      'This copy has '+[nt(chosen.tasks.length,'assignment','assignments'),nt(chosen.notes.length,'note','notes'),
      nt(chosen.cards.length,'card','cards')].join(', ')+' and '+nt(chosen.grades.length,'grade','grades')+'.';
    const details = [summary,hasOriginal ? 'It will replace the unreadable planner in this browser. Download the original first if you want to keep it.' : '',
      linked ? 'The linked file will stay untouched. You can reconnect it in Settings.' : ''].filter(Boolean).join(' ');
    confirmModal(empty?'Start an empty planner?':'Restore this copy?',details,empty?'Start empty':'Restore',async()=>{
      try {
        if (localStorage.getItem(STORE_KEY)!==recovery.original) return say('Another tab changed the planner. Choose Try again to open the latest copy.');
        chosen.profile.onboarded=true;
        chosen.meta.replacedAt=Date.now();
        if (Sync.on) chosen.meta.recoveredAt=chosen.meta.replacedAt;
        localStorage.setItem(STORE_KEY,JSON.stringify(chosen));
        if (linked) await FileBackup.stop();
        location.reload();
      } catch { say('This browser couldn’t save the planner. Check free space and site storage, then try again.'); }
    });
  }
  ACT['recover-retry'] = () => location.reload();
  ACT['recover-original'] = () => downloadFile('studyspace-original-'+todayStr()+'.json',recovery.original);
  ACT['recover-empty'] = () => offer(freshState(),true);
  ACT['recover-day'] = el => {
    try { offer(JSON.parse(copies[+el.dataset.i].data)); }
    catch { say('That daily copy couldn’t be read. Try a different day.'); }
  };
  ACT['recover-file'] = () => pickFile(text => {
    try {
      const data=JSON.parse(text);
      offer(data?.app==='studyspace-orbit' ? data.state : data?.v && data.profile ? data : null);
    } catch { say('That file couldn’t be read. Choose a Studyspace backup.'); }
  });
  ACT['recover-sync'] = async el => {
    el.disabled=true; say('Checking your synced planner…');
    try {
      const data=await Sync.recoveryCopy();
      say('');
      if (data) offer(data);
      else say('No synced copy was found. Try another backup.');
    } catch { say('The synced copy couldn’t be opened. Check your connection or try another backup.'); }
    finally { el.disabled=false; }
  };
}


/* ── boot ── */
function boot() {
  if (/[?&]demo\b/.test(location.search) && !PREVIEW) { location.replace(location.pathname + '?preview' + location.hash); return; }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  if (SANDBOX && /[?&]fresh\b/.test(location.search)) { localStorage.removeItem(STORE_KEY); localStorage.removeItem(BACKUP_KEY); }
  loadState();
  if (!SANDBOX && !localSaved && !recovery && (Sync.on || FileBackup.name || listBackups().length)) recovery = { original:null };
  if (recovery) { recoveryScreen(); return; }
  Capture.restore();
  if (PREVIEW) {
    const th = location.search.match(/[?&]theme=(light|dark)/);
    state = normalizeState(demoState({ name: 'Sam' }, th ? { theme: th[1] } : {}));
    applySettings();
  } else if (state.profile.onboarded && !state.meta.moved) state.meta.moved = 'show';       // came here from version 7
  /* no setup to finish first: the planner is ready the moment it opens */
  state.profile.onboarded = true;
  if (!state.meta.moved) state.meta.moved = 'new';
  document.documentElement.dataset.paper = state.settings.paper || 'plain';
  if (typeof clearExpiredEduTasks === 'function') clearExpiredEduTasks();
  skeleton();
  parseRoute();
  _queued = 0; render();
  Focus.recover();
  if (!PREVIEW) {
    if (typeof retryEduAlertStop === 'function') retryEduAlertStop();
    if (typeof resumeEduRead === 'function') resumeEduRead();
    FileBackup.init();
    Sync.init();
  }
  setTimeout(checkReminder, 3000); setInterval(checkReminder, 30000);
  if (!SANDBOX) {                                                                          // a study plan sent from Studyspace SAT or IELTS
    setTimeout(checkPackInbox, 400);
    addEventListener('focus', checkPackInbox);
    addEventListener('storage', e => { if (e.key === PACK_INBOX && e.newValue) checkPackInbox(); });
  }
  /* the page follows the clock: lessons end, days change */
  let minute = nowMin(), day = todayStr();
  const clock = () => {
    if (document.hidden || (minute === nowMin() && day === todayStr())) return;
    const newDay = day !== todayStr(); minute = nowMin(); day = todayStr();
    if (newDay && typeof clearExpiredEduTasks === 'function') clearExpiredEduTasks();
    if (newDay || (['today', 'week'].includes(route.view) && !modalStack.length && !_menuEl)) requestRender();
  };
  setInterval(clock, 5000);
  document.addEventListener('visibilitychange', () => { clock(); if (!document.hidden && FileBackup.status === 'on') FileBackup.checkNewer(); });
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { applySettings(); requestRender(); });
  addEventListener('beforeprint', () => { document.documentElement.dataset.theme = 'light'; });
  addEventListener('afterprint', () => applySettings());
  if (!SANDBOX && navigator.storage?.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {});
  startOffline();
}
