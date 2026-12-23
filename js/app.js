'use strict';
/* ───────────── app shell, router, command palette, shortcuts ───────────── */

const NAV = [
  'Plan',
  ['today', 'Today', 'sun'], ['tasks', 'Tasks', 'tasks'], ['calendar', 'Calendar', 'calendar'], ['diary', 'Diary', 'diary'], ['bag', 'School bag', 'bag'],
  'Study',
  ['focus', 'Focus', 'timer'], ['notes', 'Notebook', 'note'], ['cards', 'Flashcards', 'cards'], ['exams', 'Exams', 'exam'],
  'Progress',
  ['grades', 'Grades', 'star'], ['subjects', 'Subjects', 'book'], ['insights', 'Insights', 'chart'],
];
const SECTION_KEYS = ['today', 'tasks', 'calendar', 'diary', 'focus', 'cards', 'exams', 'grades', 'subjects'];
const NAV_VIEWS = NAV.filter(n => Array.isArray(n));
const TAB_KEY = STORE_KEY + '.phone-tabs';
const DEFAULT_TABS = ['today', 'diary', 'tasks', 'grades'];
function readPhoneTabs() {
  try {
    const tabs = JSON.parse(localStorage.getItem(TAB_KEY));
    if (Array.isArray(tabs) && tabs.length === 4 && tabs[0] === 'today' && new Set(tabs).size === 4) {
      // Replace only the former EduPage shortcut, preserving the other chosen slots.
      const schoolTab = tabs.indexOf('edupage');
      if (schoolTab !== -1) tabs[schoolTab] = DEFAULT_TABS.find(name => !tabs.includes(name));
      if (tabs.every(name => NAV_VIEWS.some(n => n[0] === name))) return tabs;
    }
  } catch { /* Private browsing or an invalid preference. */ }
  return DEFAULT_TABS.slice();
}
let phoneTabs = readPhoneTabs();

const LOGO = html`<span class="planet">${ORBIT_MARK}</span>`;
const DEFS = raw('<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="orbitGrad" x1="0" y1="0" x2="1" y2="1"><stop stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent-2)"/></linearGradient></defs></svg>');

function navCount(view) {
  if (view === 'tasks') {
    const today = todayStr();
    const tasks = plateTasks(today, plateBlocks(agendaOn(today), nowMin()));
    return tasks.length ? html`<span class="count ${tasks.some(isOverdue) ? 'hot' : ''}" title="Today’s tasks">${tasks.length}</span>` : '';
  }
  if (view === 'cards') { const n = dueCount(); return n ? html`<span class="count">${n}</span>` : ''; }
  if (view === 'exams') { const e = upcomingExams()[0]; if (e) { const d = diffDays(e.date, todayStr()); if (d <= 7) return html`<span class="count">${d}${t('d')}</span>`; } }
  return '';
}

// Navigation layout belongs to this browser, independently of the synced workspace.
const SIDEBAR_KEY = STORE_KEY + '.sidebar-hidden';
function readSidebarHidden() {
  try { return localStorage.getItem(SIDEBAR_KEY) === '1'; } catch { return false; }
}
let sidebarHidden = readSidebarHidden();

let offlineReadiness = 'unavailable';
let shellUpdated = false;
function startOfflineShell() {
  if (SANDBOX || !('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  const workers = navigator.serviceWorker;
  let controller = workers.controller;
  const setStatus = status => { offlineReadiness = status; requestRender(); };
  setStatus(controller ? 'ready' : 'preparing');
  workers.addEventListener('controllerchange', () => {
    if (controller && workers.controller && workers.controller !== controller) shellUpdated = true;
    controller = workers.controller;
    setStatus(controller ? 'ready' : 'unavailable');
  });
  workers.register('sw.js').then(registration => {
    const track = () => {
      const worker = registration.installing;
      if (!worker) return;
      if (!workers.controller) setStatus('preparing');
      const changed = () => {
        if (worker.state === 'redundant' && !workers.controller) setStatus('failed');
      };
      worker.addEventListener('statechange', changed);
      changed();
    };
    registration.addEventListener('updatefound', track);
    track();
  }).catch(() => { if (!workers.controller) setStatus('failed'); });
}

// The tour moves through working views of the disposable planner. It never
// creates data or changes a student's saved navigation preferences.
const SAMPLE_TOUR = [
  ['today', 'Today', 'Open an assignment to see its steps.'],
  ['day/bells', 'School day', 'Pick a lesson to capture homework.'],
  ['notes', 'Notebook', 'Use Make cards to turn a note into flashcards.'],
  ['cards', 'Flashcards', 'Try a five-card review.'],
  ['focus', 'Focus', 'Start a timer and try Zen mode.'],
  ['exams', 'Exams', 'Open the readiness ring to find topics to practise.'],
  ['insights', 'Insights', 'Select a study day to see the work behind it.'],
];
function sampleGuide() {
  const index = SAMPLE_TOUR.findIndex(([path]) => path.split('/')[0] === route.view);
  const next = SAMPLE_TOUR[(index+1) % SAMPLE_TOUR.length];
  const note = next[0] === 'notes' && (state.notes.find(n=>n.pinned) || state.notes[0]);
  const exit = new URLSearchParams(location.search).get('from') === 'welcome' ? './index.html#/welcome' : './index.html';
  return html`<div class="sample-notice" role="region" aria-label="Sample planner tour">
    ${icon('orbit',21)}
    <div class="grow"><b>Sample week${index<0?'':' · '+(index+1)+'/'+SAMPLE_TOUR.length}</b><span>Changes reset on reload.</span></div>
    ${index >= 0 ? html`<span class="sample-hint" id="sample-tip">${SAMPLE_TOUR[index][2]}</span>` : ''}
    <button class="btn sm sample-next" data-act="tour-next" ${index >= 0 ? raw('aria-describedby="sample-tip"') : ''} data-to="${note ? noteRoute(note.id) : next[0]}" aria-label="Next stop, ${next[1]}">
      ${next[1]} ${icon('arrow',15)}
    </button>
    <a class="btn sm sample-exit" href="${exit}" aria-label="Exit preview" title="Exit preview">${icon('x',15)}<span>Exit preview</span></a>
  </div>`;
}

function workspaceNotice() {
  if (PREVIEW) return sampleGuide();
  if (!storageOK) return html`<div class="banner" role="alert"><div class="grow"><b>${t('Changes could not be saved on this device')}</b><div class="small muted">${t('Export a copy before you close this tab.')}</div></div>
    <button class="btn sm" data-act="export">${icon('download',15)}${t('Export backup')}</button></div>`;
  if (navigator.onLine === false) return html`<div class="banner info" role="status"><div class="grow"><b>${t('Working offline')}</b>
    <div class="small muted">${Sync.on ? t('Edits stay on this device. Sync resumes when you reconnect.') : t('You can keep studying and saving changes on this device.')}</div></div></div>`;
  if (shellUpdated) return html`<div class="banner info"><div class="grow">${t('An app update is ready.')}</div>
    <button class="btn sm" data-act="reload-app">${t('Reload app')}</button></div>`;
  return '';
}
ACT['reload-app'] = () => { if (_saveTimer) saveNow(); if (storageOK) location.reload(); };

// The clock opens the full timer. Its adjacent control never starts an idle session.
function compactTimer(rail) {
  if (!Timer.active()) return '';
  const tm = state.timer, paused = tm.status === 'paused';
  const name = Timer.isFocus() ? byId(state.tasks, tm.taskId)?.title || subjName(tm.subjectId) || 'Focusing' : 'On a break';
  const action = (paused ? 'Resume ' : 'Pause ') + (Timer.isFocus() ? 'focus timer' : 'break timer');
  const cls = rail ? 'side-timer' : 'header-timer' + (sidebarHidden ? '' : ' only-m');
  return html`<div class="mini-timer ${cls} ${paused ? 'is-paused' : ''}" data-key="mini-timer">
    <button class="mini-open" data-act="go" data-to="focus" title="Open Focus · ${name}">
      ${rail ? html`<i class="pulse ${paused ? 'paused' : ''}"></i>` : ''}
      <div class="grow"><span class="sr-only">Open Focus, ${paused ? 'paused' : 'running'}</span>
        <b data-clock>${Timer.clock()}</b>${rail ? html`<span class="mini-task">${name}</span>` : ''}</div>
    </button>
    <button class="mini-toggle" data-act="mini-toggle" aria-label="${action}" title="${action}">
      ${icon(paused ? 'play' : 'pause', 16)}
    </button>
  </div>`;
}
ACT['mini-toggle'] = () => {
  if (!Timer.active()) return;
  if (state.timer.status === 'running' && !state.timer.flow && !Timer.remaining()) { Timer.tick(); return; }
  Timer.toggle();
};

function shellHTML(v) {
  const sidebarAction = t(sidebarHidden ? 'Show sidebar' : 'Hide sidebar');
  const toggle = html`<button type="button" class="sidebar-toggle hide-m" data-act="toggle-sidebar" aria-controls="side" aria-expanded="${String(!sidebarHidden)}" aria-label="${sidebarAction}" title="${sidebarAction}">${icon('sidebar', 20)}</button>`;
  const p = state.profile;
  const initial = (p.name || 'S').trim().charAt(0).toUpperCase();
  return html`
  ${DEFS}
  <button class="skip-link" data-act="skip-nav">Skip to content</button>
  <div data-view="${route.view}" data-backdrop="${currentScene()}" class="shell ${state.settings.stillSky || currentScene() === 'quiet' ? 'sky-still' : ''} ${sidebarHidden ? 'sidebar-hidden' : ''}" id="shell">
    <aside class="side" id="side" ${sidebarHidden ? raw('inert') : ''}>
      <div class="side-brand"><a class="logo" href="#/today">${LOGO}<div class="logo-name">Orbit<small>Studyspace</small></div></a>${sidebarHidden ? '' : toggle}</div>
      <nav class="nav" aria-label="Workspace">
        ${NAV.map(n => typeof n === 'string' ? html`<div class="nav-label">${t(n)}</div>` : html`
          <a class="nav-item ${route.view === n[0] ? 'active' : ''}" href="#/${n[0]}" ${route.view === n[0] ? raw('aria-current="page"') : ''} aria-label="${t(n[1])}" title="${t(n[1])}">${icon(n[2], 19)}<span>${t(n[1])}</span>${navCount(n[0])}</a>`)}
      </nav>
      <div class="side-foot">
        ${compactTimer(true)}
        <button type="button" class="nav-item shortcut-link" data-act="shortcuts" title="Keyboard shortcuts" aria-label="Keyboard shortcuts">${icon('keyboard', 19)}<span>Shortcuts</span><kbd>?</kbd></button>
        <a class="nav-item ${route.view === 'settings' ? 'active' : ''}" href="#/settings" ${route.view === 'settings' ? raw('aria-current="page"') : ''} title="${t('Settings')}">${icon('settings', 19)}<span>${t('Settings')}</span></a>
        <button class="me" aria-label="Profile settings" data-act="go" data-to="settings">
          <span class="avatar">${initial}</span>
          <span class="me-text"><div class="me-name trunc">${p.name || t('Student')}</div><div class="me-sub trunc">${[p.school, p.grade ? t('Grade {g}', { g: p.grade }) : ''].filter(Boolean).join(' · ') || t('Your space')}</div></span>
        </button>
      </div>
    </aside>
    <div class="main">
      <header class="topbar ${scrollY > 6 ? 'scrolled' : ''}" id="topbar">
        ${sidebarHidden ? toggle : ''}
        <a href="#/today" class="only-m topbar-home" aria-label="Orbit home">${ORBIT_MARK}Orbit</a>
        <div class="topbar-title">${t(v.title)}</div>
        <button class="searchbtn" data-act="palette" aria-label="Search workspace">${icon('search', 16)}<span>${t('Search or jump to…')}</span><kbd>${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd></button>
        <div class="grow"></div>
        ${schoolHeader()}
        <a class="topbar-date hide-m" href="#/today" title="Go to Today">${icon('calendar', 17)}${fmtDate(todayStr(), 'long')}</a>
        ${compactTimer(false)}
        <button class="btn icon ghost" data-act="toggle-theme" aria-label="${document.documentElement.dataset.theme === 'dark' ? 'Use light theme' : 'Use dark theme'}" title="${t('Toggle theme')}">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon', 17)}</button>
        <button class="btn primary" data-act="new-menu" aria-label="New" aria-haspopup="menu">${icon('plus', 16)}<span class="hide-m">${t('New|button')}</span></button>
      </header>
      <main class="view" tabindex="-1" aria-label="${t(v.title)}" data-key="view-${route.view}">${workspaceNotice()}${v.render(route.arg)}</main>
    </div>
    ${ui.taskOpen && byId(state.tasks, ui.taskOpen) ? taskDrawer(byId(state.tasks, ui.taskOpen)) : ''}
    ${ui.classSheet && !ui.taskOpen ? classSheet() : ''}
    <nav class="tabbar" aria-label="Workspace">
      ${phoneTabs.map(name => { const n = NAV_VIEWS.find(x => x[0] === name), active = (route.view==='day' ? 'today' : route.view) === name; return html`<a class="tab ${active ? 'active' : ''}" href="#/${name}" ${active ? raw('aria-current="page"') : ''}>${icon(n[2], 22)}<span>${t(n[1])}</span></a>`; })}
      <button class="tab ${route.view==='day' || phoneTabs.includes(route.view) ? '' : 'active'}" data-act="more-menu" aria-haspopup="menu">${icon('menu', 22)}<span>${t('More')}</span></button>
    </nav>
  </div>`;
}

/* ── render loop ── */
let _raf = 0, _lastDay = todayStr();
/* Coalesce in a microtask (not requestAnimationFrame): the DOM is always current before the next paint,
   and rendering never stalls when the browser throttles animation frames for a background window. */
function requestRender() { if (!_raf) { _raf = 1; queueMicrotask(render); } }
function render() {
  _raf = 0;
  if (ui.dragging) return;
  if (!state.profile.onboarded || route.view==='welcome') { renderOnboarding(); return; }
  const v = VIEWS[route.view] || VIEWS.today;
  const oldDetail = $('.drawer, .classsheet');
  const previousFocus = document.activeElement;
  morph($('#app'), shellHTML(v));
  const detail = $('.drawer, .classsheet');
  if (detail && detail !== oldDetail) {
    if (ui.taskOpen) rememberRecord('tasks', ui.taskOpen);
    else if (ui.classSheet) rememberRecord('lessons', ui.classSheet.lessonId, ui.classSheet.date);
  }
  if (route.view === 'exams' && ui.exams.jumpId) rememberRecord('exams', ui.exams.jumpId);
  if (detail && !modalStack.length && detail !== oldDetail) {
    if (!oldDetail) detailTrigger = previousFocus;
    detail.querySelector('button[aria-label="Close"]')?.focus({ preventScroll: true });
  } else if (!detail && oldDetail) {
    if (!modalStack.length && !detailOrigin && detailTrigger?.isConnected)
      detailTrigger.focus({ preventScroll: true });
    detailTrigger = null;
  }
  Timer.paint();
  const dt = $('.drawer-title');                              // browsers without field-sizing: grow the title to fit
  if (dt && !(window.CSS && CSS.supports('field-sizing', 'content'))) { dt.style.height = 'auto'; dt.style.height = dt.scrollHeight + 'px'; }
  const main = $('main');
  main.dataset.reading = readingContext();
  if (v.after) v.after();
  if (route.view === 'calendar' && pendingCalendarDraft) {
    // Wait for onboarding to finish. Consume exactly once, even on rerenders.
    const draft = pendingCalendarDraft;
    pendingCalendarDraft = null;
    openEventModal(draft, true);
  }
  if (restoreView) {
    restoreView = false;
    const saved = readingPlaces.get(main.dataset.reading);
    if (saved) {
      main.getAnimations().filter(animation => animation.animationName === 'viewIn').forEach(animation => animation.finish());
      returnToPlace(saved, false);
    }
  } else if (detailOrigin && !ui.taskOpen && !ui.classSheet && !modalStack.length) {
    returnToPlace(detailOrigin, true);
    detailOrigin = null;
  }
}
_renderHook = requestRender;

// Reading positions are local to a tab. Each week and task filter has its own return point.
const readingPlaces = new Map();
const readingKey = STORE_KEY + '.reading';
let detailOrigin = null, detailTrigger = null;
let restoreView = false;
function readingContext() {
  if (route.view === 'day') return 'day/' + route.arg;
  if (route.view === 'bag') return 'bag/' + route.arg;
  if (route.view === 'diary') return 'diary/' + diaryWeek() + (ui.diary.mode === 'homework' ? '/homework/' + (ui.diary.day || 'week') : '');
  if (route.view === 'calendar') return 'calendar/' + (ui.cal.anchor || todayStr()) + (ui.cal.agenda ? (ui.cal.deadlines ? '/agenda/due' : '/agenda') : ui.cal.month ? '/month' : ui.cal.single ? '/day' : '');
  if (route.view === 'tasks') return 'tasks/' + ui.tasks.filter + '/' + ui.tasks.layout + '/' + ui.tasks.group;
  return '';
}
function layoutTop(node) {
  let top = 0;
  for (; node; node = node.offsetParent) top += node.offsetTop;
  return top;
}
function capturePlace(el) {
  const main = $('main'), context = main?.dataset.reading;
  if (!context) return null;
  let row = el?.closest('[data-key]');
  if (!row && scrollY > 60) {
    row = $$('.dy-row[data-key], .task[data-key], .kan-card[data-key], .cal-ev[data-key], .agenda-row[data-key]', main)
      .find(node => node.getBoundingClientRect().bottom > 64 && node.getBoundingClientRect().top < innerHeight);
  }
  return { context, y: scrollY, row: row && row !== main ? row.dataset.key : '',
    offset: row ? layoutTop(row) - scrollY : 0, action: el?.dataset.act, id: el?.dataset.id };
}
function rememberPlace(place) {
  if (!place) return;
  readingPlaces.delete(place.context);
  readingPlaces.set(place.context, place);
  if (readingPlaces.size > 32) readingPlaces.delete(readingPlaces.keys().next().value);
}
function returnToPlace(place, focus) {
  if (!place || place.context !== readingContext()) return;
  const row = place.row && $('main [data-key="' + CSS.escape(place.row) + '"]');
  window.scrollTo(0, row ? layoutTop(row) - place.offset : place.y);
  if (!row) return;
  let target = row;
  if (place.action && row.dataset.act !== place.action) {
    target = $$('[data-act]', row).find(el => el.dataset.act === place.action && el.dataset.id === place.id) || row;
  }
  if (focus) {
    if (target.matches('.task, .kan-card')) target = target.querySelector('.task-title, .kan-title') || target;
    if (target.tabIndex < 0) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    row.classList.add('reading-return');
    setTimeout(() => row.classList.remove('reading-return'), 950);
  } else {
    row.animate([{ outline: '2px solid var(--accent)', outlineOffset: '-2px' },
      { outline: '2px solid transparent', outlineOffset: '-2px' }], { duration: 1000, easing: 'ease-out' });
  }
}
window.addEventListener('pagehide', () => {
  rememberPlace(detailOrigin || capturePlace());
  try {
    sessionStorage.setItem(readingKey, JSON.stringify({ day: todayStr(), places: [...readingPlaces],
      recent: PREVIEW ? undefined : recentWindow,
      diary: ui.diary.anchor, diaryMode: ui.diary.mode, diaryDay: ui.diary.day, calendar: ui.cal.anchor, single: ui.cal.single, month: ui.cal.month, agenda: ui.cal.agenda, deadlines: ui.cal.deadlines, filter: ui.tasks.filter, layout: ui.tasks.layout, group: ui.tasks.group }));
  } catch { /* A private tab can still remember positions while open. */ }
});
function loadReadingPlaces() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(readingKey));
    if (!saved || saved.day !== todayStr() || (SANDBOX && new URLSearchParams(location.search).has('fresh'))) return;
    for (const [, place] of saved.places) rememberPlace(place);
    const recent = saved.recent;
    if (!PREVIEW && Array.isArray(recent?.items) && recent.items.length <= 4 &&
        recent.items.every(r => typeof r?.id === 'string' && typeof r.kind === 'string' && typeof r.date === 'string')) {
      recentWindow = recent;
    }
    ui.diary.anchor = saved.diary;
    ui.diary.mode = saved.diaryMode === 'homework' ? 'homework' : 'timetable';
    ui.diary.day = isYmd(saved.diaryDay) ? saved.diaryDay : '';
    ui.cal.anchor = saved.calendar;
    ui.cal.single = saved.single === true;
    ui.cal.month = saved.month === true;
    ui.cal.agenda = !ui.cal.month && !ui.cal.single && saved.agenda === true;
    ui.cal.deadlines = ui.cal.agenda && saved.deadlines === true;
    Object.assign(ui.tasks, { filter: saved.filter, layout: saved.layout, group: saved.group });
  } catch { /* Start with the default view. */ }
}

let pendingCalendarDraft = null;
function parseRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const [view, ...rest] = h.split('/');
  const arg = rest.join('/');
  const next = { view: (view==='welcome' || Object.hasOwn(VIEWS, view)) ? view : 'today', arg: '' };
  const fromCalendar = view === 'calendar' && (arg === 'cooly' || arg.startsWith('cooly?'));
  pendingCalendarDraft = null;
  if (fromCalendar) {
    // Remove the fragment before rendering or saving any navigation state.
    history.replaceState(history.state, '', '#/calendar');
    pendingCalendarDraft = readCalendarDraft(arg.slice('cooly?'.length));
    if (!pendingCalendarDraft) toast('This Calendar link is invalid. No block was added.', { kind: 'danger' });
  } else {
    try { next.arg = decodeURIComponent(arg); } catch { /* Render the base view. */ }
  }
  const [mode, anchor] = next.arg.split('/');
  const range = view === 'calendar' && (mode === 'month' || mode === 'agenda');
  const day = pendingCalendarDraft?.date || (view === 'calendar' && validCalendarDate(next.arg) ? next.arg : '');
  const changed = next.view !== route.view;
  const detailChanged = next.arg !== route.arg && ['subjects','cards','notes','settings','bag','day'].includes(view);
  if (changed || next.arg !== route.arg || day) {
    rememberPlace(detailOrigin || capturePlace());
    detailOrigin = null;
    restoreView = true;
  }
  if (range) {
    ui.cal.month = mode === 'month';
    ui.cal.agenda = mode === 'agenda';
    if (!ui.cal.agenda) ui.cal.deadlines = false;
    ui.cal.single = false;
    ui.cal.anchor = anchor && validCalendarDate(anchor) ? anchor : todayStr();
  } else if (day) {
    ui.cal.deadlines = ui.cal.agenda = ui.cal.month = false;
    ui.cal.anchor = day;
    ui.cal.single = true;
  }
  route = next;
  if (['notes','subjects','cards'].includes(view) && next.arg) rememberRecord(view, next.arg);
  closeMenu();
  if (changed && view==='welcome') {
    closeAllModals();
    $('#toasts').replaceChildren();
  }
  if (detailChanged && !changed) window.scrollTo(0,0);
  if (changed) {
    finishTaskEdit();
    ui.taskOpen = ''; ui.classSheet = null;
    if (next.view !== 'focus') ui.zen = false;
    if (next.view !== 'cards') ui.study = null;
    window.scrollTo(0, 0);
  }
  requestRender();
}
window.addEventListener('hashchange', parseRoute);
window.addEventListener('scroll', () => { const tb = $('#topbar'); if (tb) tb.classList.toggle('scrolled', scrollY > 6); }, { passive: true });

/* ── delegated events ── */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act];
  if (fn) {
    if (el.closest('main') && ['open-task', 'open-class', 'edit-event', 'edit-lesson'].includes(el.dataset.act))
      detailOrigin = capturePlace(el);
    fn(el, e);
  }
});
for (const type of ['input', 'change', 'submit', 'keydown']) {
  document.addEventListener(type, e => {
    const el = e.target.closest && e.target.closest(`[data-${type}]`);
    if (!el) return;
    const fn = ON[type][el.getAttribute('data-' + type)];
    if (fn) fn(el, e);
  });
}

/* ── global actions ── */
ACT['toggle-sidebar'] = () => {
  sidebarHidden = !sidebarHidden;
  try { if (!PREVIEW) localStorage.setItem(SIDEBAR_KEY, sidebarHidden ? '1' : '0'); } catch { /* The control still works for this session. */ }
  requestRender();
  queueMicrotask(() => $('.sidebar-toggle')?.focus({ preventScroll: true }));
};
ACT['skip-nav'] = () => { $('main').focus({ preventScroll: true }); window.scrollTo(0, 0); };
ACT['tour-next'] = el => {
  if (!PREVIEW) return;
  window.addEventListener('hashchange', () => queueMicrotask(() => {
    window.scrollTo(0, 0);
    $('.sample-next')?.focus({preventScroll:true});
  }), {once:true});
  go(el.dataset.to);
};
ACT.go = el => {
  if (el.dataset.to === 'focus' && route.view === 'focus') {
    $('.focus-stage')?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
    return;
  }
  go(el.dataset.to);
};
ACT['toggle-theme'] = () => {
  const cur = document.documentElement.dataset.theme;
  commit(s => { s.settings.theme = cur === 'dark' ? 'light' : 'dark'; }, { noUndo: true });
  applySettings(); requestRender();
};
ACT.palette = () => openPalette();
ACT.shortcuts = () => openShortcuts();
ACT['new-menu'] = el => openMenu(el, newItems());
ACT['more-menu'] = el => openMenu(el, [
  ...NAV_VIEWS.filter(n => !phoneTabs.includes(n[0])).map(n => ({ icon: n[2], label: t(n[1]), fn: () => go(n[0]) })),
  '-', { icon: 'settings', label: t('Settings'), fn: () => go('settings') },
  { icon: 'brush', label: 'Edit tabs', fn: () => ACT['edit-tabs']() },
]);

// Both shortcut rows support replacement and reordering. A tool already in use swaps slots.
function editShortcuts(home) {
  const first = home ? 0 : 1;
  const choices = home ? DAY_TOOLS : NAV_VIEWS.slice(1);
  const choice = key => choices.find(row => row[0] === key);
  const title = home ? 'Today’s shortcuts' : 'Phone shortcuts';
  let draft = (home ? dayTools : phoneTabs).slice(), slot = first;
  openModal({
    title, cls: home ? 'phone-tabs day-tools' : 'phone-tabs',
    body: html`
      <p class="muted small">${home ? 'Choose a shortcut, then pick a tool. Pick one already in the row to swap places.' : 'Choose a tab, then pick the tool you want in its place. Today and More always stay in reach.'}</p>
      <div class="tab-preview" role="group" aria-label="Shortcut to change">
        ${home ? '' : html`<span>${icon('sun', 20)}Today</span>`}
        ${draft.map((key, i) => i < first ? '' : html`<button type="button" data-slot="${i}" ${i === first ? raw('autofocus') : ''}></button>`)}
        ${home ? '' : html`<span>${icon('menu', 20)}More</span>`}
      </div>
      <div class="tool-list" role="group" aria-label="Replacement tool">
        ${choices.map(([key, label, ic]) => html`<button type="button" data-tool="${key}">${icon(ic, 18)}${t(label)}<span></span></button>`)}
      </div>
      <span class="sr-only" role="status"></span>`,
    foot: html`<button type="button" class="btn ghost left" data-reset-tabs>Reset</button>
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button class="btn primary">Save</button>`,
    onMount: scrim => {
      function update() {
        for (const b of scrim.querySelectorAll('[data-slot]')) {
          const i = +b.dataset.slot, [, label, ic] = choice(draft[i]);
          b.innerHTML = html`${icon(ic, 20)}<span>${t(label)}</span>`;
          b.setAttribute('aria-pressed', String(i === slot));
          b.setAttribute('aria-label', 'Shortcut ' + (i + 1 - first) + ', ' + t(label));
        }
        for (const b of scrim.querySelectorAll('[data-tool]')) {
          const i = draft.indexOf(b.dataset.tool);
          b.setAttribute('aria-pressed', String(i === slot));
          b.querySelector('span').textContent = i >= first ? i + 1 - first : '';
        }
        scrim.querySelector('[role=status]').textContent = 'Shortcut ' + (slot + 1 - first) + ' is ' + t(choice(draft[slot])[1]);
      }
      scrim.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.slot) slot = +b.dataset.slot;
        else if (b.dataset.tool) {
          const other = draft.indexOf(b.dataset.tool);
          if (other >= first) draft[other] = draft[slot];
          draft[slot] = b.dataset.tool;
        } else if (b.hasAttribute('data-reset-tabs')) { draft = (home ? DEFAULT_DAY_TOOLS : DEFAULT_TABS).slice(); slot = first; }
        else return;
        update();
      });
      update();
    },
    onSubmit: () => {
      if (home) dayTools = draft;
      else phoneTabs = draft;
      try { if (!PREVIEW) localStorage.setItem(home ? DAY_TOOL_KEY : TAB_KEY, JSON.stringify(draft)); }
      catch { toast('Shortcuts updated for this session only.'); }
      requestRender();
    },
  });
}
ACT['edit-tabs'] = () => editShortcuts(false);
ACT['edit-day-tools'] = () => editShortcuts(true);

ACT.undo = () => { if (!undo()) toast(t('Nothing to undo')); };
ACT['quick-add'] = () => openQuickAdd();

function newItems() {
  return [
    { icon: 'tasks', label: t('Task'), fn: () => openQuickAdd() },
    { icon: 'note', label: 'Note', fn: () => ACT['new-note']() },
    { icon: 'list', label: 'Paste assignments', fn: () => openAssignmentList({}) },
    { icon: 'calendar', label: t('Study block'), fn: () => openEventModal() },
    { icon: 'exam', label: t('Exam'), fn: () => openExamModal() },
    { icon: 'link', label: 'Study link', fn: () => editResource(null, route.view === 'subjects' ? route.arg : '') },
    { icon: 'star', label: t('Grade'), fn: () => openGradeModal() },
    { icon: 'cards', label: t('Flashcard'), fn: () => openCardModal() },
  ];
}

/* ── quick add (natural language) ── */
function quickTaskFields(text, options = {}, edits = {}, smart = true) {
  const { homework, ...defaults } = options;
  const p = smart ? parseQuick(text) : { title: text.trim(), repeat: 'none' };
  const subjectId = edits.subjectId ?? (p.subjectId || defaults.subjectId || '');
  // “Next class” can refer to a subject picked in the form as well as one in the title.
  const next = /(?:^|\s)(?:for |by )?(?:the )?next (?:class|lesson)(?=\s|$)/i;
  if (smart && subjectId !== p.subjectId && next.test(text)) {
    p.due = parseQuick(text.replace(next, ' ')).due || nextLessonDate(subjectId);
  }
  const due = edits.due === 'lesson' ? nextLessonDate(subjectId)
    : edits.due ?? (p.due || (smart && homeworkDue(p, subjectId, options)) || defaults.due || '');
  return {
    ...defaults, title: p.title, subjectId, due, repeat: p.repeat,
    priority: edits.priority ?? (p.priority || defaults.priority || 0),
    est: edits.est ?? (p.est || defaults.est || 0),
  };
}
function openQuickAdd(prefill = '', defaults = {}) {
  const today = todayStr(), tomorrow = addDays(today, 1);
  let edits = {}, carried = {}, added = 0;
  defaults = { homework: !defaults.due && !defaults.projectId && !defaults.examId, ...defaults };
  const fields = f => quickTaskFields(f.q.value, { ...defaults, ...carried }, edits, f.smart.checked);
  openModal({
    title: t('New task'), cls: 'capture',
    body: html`
      <div class="capture-entry">
        <div class="quick">${icon('tasks', 19)}<input name="q" aria-label="Task title" autocomplete="off" value="${prefill}" placeholder="Physics lab tomorrow 30m !!" autofocus></div>
        <div class="capture-options">
          <label title="Recognise subject, date, time, priority and repetition from your title"><input type="checkbox" name="smart" checked> Detect details as I type</label>
          <button type="button" data-reset-fields hidden>${icon('reset', 14)}Reset details</button>
        </div>
      </div>
      <div class="capture-grid">
        <label class="field"><span>${icon('book', 15)}Subject</span><select class="select" name="subjectId">${subjectOptions()}</select></label>
        <label class="field"><span>${icon('calendar', 15)}Due date</span><input class="input" type="date" name="due" max="9999-12-31"></label>
        <div class="capture-days" role="group" aria-label="Due date shortcuts">
          ${[[today, 'Today'], [tomorrow, 'Tomorrow'], ['lesson', 'Next class'], ['', 'No date']].map(([day, label]) => html`<button type="button" data-capture-day="${day}">${label}</button>`)}
        </div>
        <label class="field"><span>${icon('clock', 15)}Estimate (min)</span><input class="input" type="number" name="est" inputmode="numeric" min="0" step="1" placeholder="Optional"></label>
        <label class="field"><span>${icon('flag', 15)}Priority</span><select class="select" name="priority">${options(PRIORITY.map((label, i) => [i, label || 'None']), 0)}</select></label>
      </div>
      <div class="capture-preview" role="status" aria-atomic="true">
        <strong data-preview-title></strong>
        <div class="parsed" id="qa-parsed"></div>
      </div>`,
    foot: html`<button type="button" class="btn ghost left" data-close>Cancel</button>
      <button type="button" class="btn" data-add-another title="Save and keep the subject and date for another task (Ctrl or ⌘ + Enter)">Add &amp; next</button>
      <button type="submit" class="btn primary">${icon('plus', 15)}Add task</button>`,
    onMount: (scrim, entry) => {
      const f = $('form', scrim), days = $$('[data-capture-day]', f), reset = $('[data-reset-fields]', f);
      const update = () => {
        const p = fields(f), next = nextLessonDate(p.subjectId);
        const viaClass = !!next && (edits.due === 'lesson' || (!('due' in edits) && f.smart.checked && !!homeworkDue(parseQuick(f.q.value), p.subjectId, { ...defaults, ...carried })));
        for (const key of ['subjectId', 'due', 'est', 'priority']) {
          if (!(key in edits) || edits[key] === 'lesson') f[key].value = key === 'est' && !p.est ? '' : p[key];
        }
        for (const day of days) {
          const value = day.dataset.captureDay;
          if (value === 'lesson') {
            day.hidden = !next;
            day.title = next ? fmtDate(next, 'long') : '';
          }
          day.setAttribute('aria-pressed', String(value === (viaClass ? 'lesson' : p.due)));
        }
        $('.modal-foot [data-close]', f).textContent = added && !f.q.value.trim() ? 'Done' : 'Cancel';
        reset.hidden = !Object.keys(edits).length && !Object.keys(carried).length;
        const title = $('[data-preview-title]', f), chips = $('#qa-parsed', f);
        title.textContent = p.title || (f.q.value.trim() ? 'Add a title for your task' : added ? nt(added, 'task added', 'tasks added') : 'Task preview');
        title.classList.toggle('muted', !p.title);
        chips.innerHTML = html`${parsedChips(p, viaClass)}`;
        if (!f.q.value && f.smart.checked && !chips.childElementCount) {
          chips.textContent = 'Type “next school day” or “30m”, or paste a list of assignments.';
        }
        f.q.setCustomValidity('');
      };
      const change = e => {
        const { name, value } = e.target;
        if (name === 'subjectId' || name === 'due') edits[name] = value;
        if (name === 'est' || name === 'priority') edits[name] = +value;
        update();
      };
      f.addEventListener('input', change);
      f.addEventListener('change', change);
      for (const day of days) day.onclick = () => {
        edits.due = day.dataset.captureDay;
        f.due.value = edits.due === 'lesson' ? nextLessonDate(f.subjectId.value) : edits.due;
        update();
      };
      reset.onclick = () => { edits = {}; carried = {}; update(); f.q.focus(); };
      $('[data-add-another]', f).onclick = () => {
        if (!save(f, true)) return;
        f.q.value = '';
        edits = {};
        update(); f.q.focus();
      };
      f.q.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || e.isComposing || !(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        if (!e.repeat) $('[data-add-another]', f).click();
      });
      f.q.addEventListener('paste', e => {
        const text = e.clipboardData?.getData('text/plain') || '';
        if (f.q.value.trim() || !f.smart.checked || !text.trim().includes('\n')) return;
        e.preventDefault();
        const p = fields(f);
        openAssignmentList({ subject:p.subjectId, due:p.due, project:p.projectId, exam:p.examId,
          est:p.est, priority:p.priority }, text, () => queueMicrotask(() => closeModal(entry)));
      });
      update();
    },
    onSubmit: (d, f) => save(f, false),
  });
  function save(f, again) {
    const task = fields(f);
    f.q.setCustomValidity(task.title ? '' : 'Give your task a title or turn off Detect details.');
    if (!f.reportValidity()) return false;
    if (task.subjectId && !subjectOf(task.subjectId)) { toast('Choose a current subject.'); return false; }
    saveQuickTask(task, !again);
    if (again) {
      added++;
      // A date the student chose stays for the next task; a date that came from the class follows the subject.
      const chosen = 'due' in edits ? edits.due !== 'lesson' : f.smart.checked && !!parseQuick(f.q.value).due;
      carried = { subjectId: task.subjectId, due: task.due, homework: (carried.homework ?? defaults.homework) && !chosen };
    }
    return true;
  }
}
function addQuickTask(text, defaults) {
  return saveQuickTask(quickTaskFields(text, { homework: true, ...defaults }));
}
function saveQuickTask(fields, notify = true) {
  if (!fields.title) return null;
  const task = newTask(fields);
  commit(s => { s.tasks.push(task); });
  if (notify) toast(t('Task added'), { action: t('Open'), onAction: () => setUI(u => { u.taskOpen = task.id; }) });
  return task;
}

/* ── command palette ── */
// Keep just four references in this tab for the school day. Titles, rooms and
// deadlines are read from the live planner so edits, deletions and days off apply.
let recentWindow = { planner: 0, day: '', items: [] };
function recentRefs() {
  const day = todayStr();
  if (recentWindow.planner !== state.createdAt || recentWindow.day !== day) {
    recentWindow = { planner: state.createdAt, day, items: [] };
  }
  return recentWindow.items;
}
function rememberRecord(kind, id, date = '') {
  if (!id) return;
  const refs = recentRefs();
  const i = refs.findIndex(item => item.kind === kind && item.id === id && item.date === date);
  if (i >= 0) refs.splice(i, 1);
  refs.unshift({ kind, id, date });
  if (refs.length > 4) refs.pop();
}
function lessonResult(lesson, date) {
  const subject = subjectOf(lesson.subjectId);
  return {
    ic: 'bell', label: lesson.exam?.title || subject?.name || 'Class',
    hint: [relDay(date), lesson.start, lesson.room && 'Room ' + lesson.room].filter(Boolean).join(' · '),
    run: () => openClassSheet(lesson.id, date),
  };
}
function recentResults() {
  return recentRefs().map(({kind, id, date}) => {
    if (kind === 'lessons') {
      const lesson = validCalendarDate(date) && byId(lessonsOn(date), id);
      return lesson && lessonResult(lesson, date);
    }
    if (!['tasks','notes','subjects','cards','exams'].includes(kind)) return;
    const record = byId(kind === 'cards' ? state.decks : state[kind], id);
    if (!record) return;
    const dest = kind + '/' + encodeURIComponent(id);
    const jump = () => go(dest);
    const result = (ic, type, run = jump, extra = '') => ({
      ic, label: record.title || record.name || 'Untitled note', run,
      hint: [type, subjName(record.subjectId), extra].filter(Boolean).join(' · '),
    });
    if (kind === 'tasks') return result(isOpen(record) ? 'tasks' : 'check', isOpen(record) ? 'Task' : 'Completed',
      () => setUI(u => { u.taskOpen = id; }), record.due && 'Due ' + dayIn(record.due));
    if (kind === 'exams') return result('exam', 'Exam', () => showExam(id), relDay(record.date));
    if (kind === 'subjects') return result('book', 'Subject');
    if (kind === 'cards') return result('cards', 'Deck');
    return result('note', 'Note');
  }).filter(Boolean);
}

const PALETTE_SCOPES = ['All', 'Tasks', 'Exams', 'Cards', 'Calendar', 'Grades', 'Notes', 'Links'];
const searchText = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

function paletteIndex(includeRecords) {
  const items = [];
  const push = (scope, group, ic, label, run, hint = '', details = '') => {
    items.push({ scope, group, ic, label, run, hint, name: searchText(label), text: searchText([label, hint, details].join(' ')) });
  };
  for (const n of [...NAV_VIEWS, ['settings', 'Settings', 'settings']]) push('All', t('Go to'), n[2], t(n[1]), () => go(n[0]));
  if (includeRecords && !PREVIEW) push('All', t('Go to'), 'school', 'EduPage', () => go('edupage'), 'Settings · Your data');
  const acts = [
    ['tasks', 'New task', () => openQuickAdd()],
    ['list', 'Paste assignments', () => openAssignmentList({})],
    ['timer', 'Start a focus session', () => Timer.requestFocus()],
    ['sparkles', 'Auto-plan my week', () => { go('calendar'); openAutoPlan(); }],
    ['bell','School day',()=>go('day/bells')],
    ['dusk','Day review',()=>go('day/review')],
    ['queue','Study queue',()=>openQueue()],
    ['school','Build a school day',()=>buildSchoolDay()],
    ['list', 'Agenda · next 7 days', () => go('calendar/agenda/' + todayStr())],
    ['calendar', 'Month view', () => go('calendar/month/' + todayStr())],
    ['link', 'Save study link', () => editResource()],
    ['bag', 'Pack for the next school day', () => go('bag')],
    ['cards', 'Review quiz mistakes', () => openQuizMistakes()],
    ['note', 'New note', () => ACT['new-note']()],
    ['cards', 'Test yourself', () => openCardQuiz()],
    ['calendar', 'Unscheduled tasks', () => go('tasks/unscheduled')],
    ['exam', 'New exam', () => openExamModal()],
    ['star', 'Add a grade', () => openGradeModal()],
    ['list', 'Paste timetable', () => { go('settings/timetable'); openTimetablePaste(); }],
    ['chat', 'Share tomorrow’s homework', () => shareHomework(nextSchoolDay() || addDays(todayStr(), 1))],
    ['layers', 'Enter report card marks', () => { go('grades'); openTermMarks(); }],
    ['cards', 'New flashcard', () => openCardModal()],
    ['calendar', 'New study block', () => openEventModal()],
    ['settings', 'Customize Today’s shortcuts', () => editShortcuts(true)],
    ['landscape', 'Change today’s backdrop', chooseScene],
    ['moon', 'Toggle light / dark theme', () => ACT['toggle-theme']()],
    ['download', 'Export backup', () => exportBackup()],
    ['folder', 'Save to a file automatically', () => go('settings/data')],
    ['swap', 'Sync between devices', () => go('settings/data')],
    ['sun', 'Holidays and days off', () => { go('settings/study'); setTimeout(() => { const el = $('#days-off'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 80); }],
    ['undo', 'Undo last change', () => ACT.undo()],
    ['keyboard', 'Keyboard shortcuts', () => openShortcuts()],
  ];
  for (const [ic, label, run] of acts) push('All', t('Actions'), ic, t(label), run);
  if (!includeRecords) return items;

  const hint = (...parts) => parts.filter(Boolean).join(' · ');
  const day = date => isYmd(date) ? fmtDate(date, 'short') : '';
  const decks = new Map(state.decks.map(deck => [deck.id,deck]));
  for (const x of state.tasks) {
    const done = !isOpen(x), group = done ? 'Completed' : 'Tasks';
    push('Tasks',group,done ? 'check' : 'tasks',x.title,() => setUI(u => { u.taskOpen = x.id; }),
      hint(done ? 'Completed task' : 'Task', subjName(x.subjectId), x.due && 'Due ' + day(x.due)),
      [x.notes, x.due, ...(x.steps || []).map(step => step.title)].join(' '));
  }
  for (const x of state.resources) {
    push('Links', 'Study links', 'link', x.title, () => editResource(x), hint(subjName(x.subjectId), new URL(x.url).hostname), x.url);
  }
  for (const x of state.notes) {
    push('Notes','Notebook','note',x.title || 'Untitled note',() => go('notes/' + encodeURIComponent(x.id)),
      hint(x.pinned ? 'Pinned note' : 'Note', subjName(x.subjectId),byId(state.projects,x.projectId)?.title), x.body);
  }
  for (const x of state.projects) push('Tasks','Projects','folder',x.title,() => go('tasks/project/' + x.id),hint('Project',subjName(x.subjectId)),x.notes);
  for (const x of state.subjects) push('All','Subjects',x.icon || 'book',x.name,() => go('subjects/' + x.id),'Subject',x.shortName);
  for (const x of state.exams) {
    const subject = subjName(x.subjectId);
    push('Exams','Exams','exam',x.title,() => showExam(x.id),hint('Exam',subject,day(x.date)),hint(x.notes,x.date,x.room));
    for (const topic of x.topics || []) push('Exams','Exam topics','note',topic.title,
      () => openTopicNote(x,topic),hint('Topic', x.title, subject),topic.studyNote);
  }
  for (const x of state.decks) push('Cards','Decks','cards',x.name,() => go('cards/' + x.id),hint('Deck',subjName(x.subjectId)));
  for (const x of state.cards) {
    const deck = decks.get(x.deckId);
    push('Cards','Flashcards','cards',x.front,() => openCardModal(x),hint('Flashcard',deck?.name,(x.back || '').slice(0,65)),
      hint(subjName(deck?.subjectId),x.back));
  }
  const today = todayStr();
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    for (const lesson of lessonsOn(date)) {
      const item = lessonResult(lesson, date), sub = subjectOf(lesson.subjectId);
      push('Calendar', 'Lessons', item.ic, item.label, item.run, item.hint,
        hint('Class', date, fmtDate(date, 'wdlong'), sub?.name, sub?.teacher));
    }
  }
  for (const x of state.events) push('Calendar','Study blocks','calendar',x.title || 'Study block',() => openEventModal(x),
    hint('Study block',subjName(x.subjectId), day(x.date), x.start && x.start + '–' + x.end),x.date);
  for (const x of state.grades) push('Grades','Grades','star',x.title || 'Grade',() => openGradeModal(x),
    hint('Grade',subjName(x.subjectId),x.eduId ? x.eduMark || 'Feedback' : x.value + '/' + (x.max || state.settings.gradeScale),day(x.date)),hint(x.date,x.kind,x.comment));
  return items;
}

function paletteItems(query, scope, index) {
  const text = searchText(query.trim()), tokens = text.split(/\s+/);
  const matches = index.filter(item => (scope === 'All' || item.scope === scope) && tokens.every(token => item.text.includes(token)));
  if (!text) return matches;
  const rank = item => item.name === text ? 0 : item.name.startsWith(text) ? 1 : item.name.includes(text) ? 2 :
    tokens.every(token => item.name.includes(token)) ? 3 : 4;
  matches.sort((a,b) => rank(a) - rank(b));
  return matches;
}

function openPalette() {
  if (modalStack.length || ui.study || ui.zen) return;
  closeMenu();
  const entry = openModal({
    bare: true,
    body: html`<div class="palette" role="dialog" aria-label="Search workspace">
      <div class="palette-input">${icon('search', 19)}<input autofocus autocomplete="off" spellcheck="false" role="combobox"
        aria-label="Search workspace" aria-controls="pal-list" aria-expanded="true" aria-autocomplete="list"
        placeholder="Search your workspace…"><button type="button" class="btn icon ghost sm" data-close aria-label="Close search">${icon('x',16)}</button></div>
      <div class="pal-scopes" role="group" aria-label="Search in">${PALETTE_SCOPES.map(scope => html`<button type="button" data-scope="${scope}" aria-pressed="${String(scope === 'All')}">${scope}</button>`)}</div>
      <div class="pal-recent" hidden>${icon('clock',14)}Recently opened
        <button type="button" class="linkbtn" data-clear-recent aria-label="Clear recently opened items">Clear</button>
      </div>
      <div class="palette-list" id="pal-list" role="listbox" aria-label="Search results"></div>
      <div class="palette-foot"><span data-result-count role="status"></span><button type="button" class="linkbtn" data-more hidden>Show more</button>
        <span class="hide-m"><kbd>↑</kbd> <kbd>↓</kbd> navigate · <kbd>Enter</kbd> open</span></div>
    </div>`,
    onMount: scrim => {
      const input = $('.palette-input input',scrim), list = $('#pal-list',scrim);
      const more = $('[data-more]',scrim);
      let items = [], selected = 0, scope = 'All', limit = 24, index, indexedState, indexedAt, indexedRecords;
      function select(i, scroll) {
        const old = list.children[selected];
        old?.classList.remove('sel');
        old?.setAttribute('aria-selected','false');
        selected = i;
        const row = list.children[i];
        if (!row?.dataset.i) { input.removeAttribute('aria-activedescendant'); return; }
        row.classList.add('sel');
        row.setAttribute('aria-selected','true');
        input.setAttribute('aria-activedescendant',row.id);
        if (scroll) row.scrollIntoView({block:'nearest'});
      }
      function refresh() {
        const q = input.value.trim(), records = !!q || scope !== 'All';
        if (indexedState !== state || indexedAt !== state.updatedAt || records !== indexedRecords) {
          index = paletteIndex(records); indexedState = state; indexedAt = state.updatedAt; indexedRecords = records;
        }
        const recent = records ? [] : recentResults();
        $('.pal-recent',scrim).hidden = !recent.length;
        const matches = recent.concat(paletteItems(q,scope,index));
        items = matches.slice(0,limit);
        more.hidden = matches.length <= limit;
        $('[data-result-count]',scrim).textContent = nt(matches.length,'result','results');
        if (q && scope === 'All') {
          const parsed = quickTaskFields(q, { homework: true });
          if (parsed.title) items.push({ group:'Create', ic:'plus', label:'Add task “' + parsed.title + '”', run:() => addQuickTask(q),
            hint:[parsed.due && relDay(parsed.due), parsed.est && fmtDur(parsed.est),subjName(parsed.subjectId)].filter(Boolean).join(' · ') });
        }
        list.innerHTML = items.length ? items.map((it,i) => html`<div class="palette-item${i < recent.length ? ' recent-item' : ''}" role="option" id="pal-r-${i}" aria-selected="false" data-i="${i}">
          ${icon(it.ic,17)}<span class="pal-copy"><span class="trunc">${it.label}</span><small>${it.hint || it.group}</small></span></div>`).join('') :
          '<div class="empty"><p>No results. Try another word or search in All.</p></div>';
        select(0,false); list.scrollTop = 0;
      }
      input.addEventListener('input', () => { limit = 24; refresh(); });
      const run = i => {
        if (indexedState !== state || indexedAt !== state.updatedAt) { refresh(); toast('Workspace changed. Choose from the refreshed results.'); return; }
        const it = items[i];
        if (!it) return;
        closeModal(entry);
        if (ui.taskOpen || ui.classSheet) {
          finishTaskEdit();
          ui.taskOpen = ''; ui.classSheet = null;
          requestRender();
        }
        it.run();
      };
      input.addEventListener('keydown', e => {
        if (e.isComposing || !items.length) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); select((selected + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length,true);
        } else if (e.key === 'Enter') { e.preventDefault(); run(selected); }
      });
      scrim.addEventListener('click', e => {
        const filter = e.target.closest('[data-scope]'), row = e.target.closest('[data-i]');
        if (row) { run(+row.dataset.i); return; }
        if (filter) {
          scope = filter.dataset.scope;
          $$('[data-scope]',scrim).forEach(b => b.setAttribute('aria-pressed',String(b === filter)));
          limit = 24; refresh(); input.focus();
        }
        if (e.target.closest('[data-clear-recent]')) {
          recentRefs().length = 0;
          refresh(); input.focus();
        }
        if (e.target.closest('[data-more]')) {
          const firstNew = limit;
          limit += 24; refresh(); input.focus(); select(firstNew,true);
        }
      });
      list.addEventListener('mousemove', e => { const row = e.target.closest('[data-i]'); if (row && +row.dataset.i !== selected) select(+row.dataset.i,false); });
      refresh();
    },
  });
}

function openShortcuts() {
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
  const rows = [[`${mod} K`, 'Search and command palette'], ['N', 'New task'], [`${mod} Enter`, 'Add another task (New task)'], ['B', 'Open Notebook'], ['Shift B', 'New note'], ['1 – 9', 'Jump between sections'], [`${mod} Z`, 'Undo last change'], ['Space', 'Start / pause the timer (Focus)'], ['Space · 1 2 3 4', 'Flip and grade a flashcard'], ['Esc', 'Close dialogs'], ['?', 'Show this list']];
  openModal({
    title: t('Keyboard shortcuts'), cls: 'narrow',
    body: html`<div class="col" style="gap:4px">${rows.map(([k, l]) => html`<div class="spread" style="padding:7px 0;border-bottom:1px solid var(--line)"><span>${t(l)}</span><kbd>${k}</kbd></div>`)}</div>`,
  });
}

/* ── keyboard ── */
document.addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  const mod = e.metaKey || e.ctrlKey;
  if (e.key === 'Tab' && !modalStack.length && !_menuEl) {
    const sheet = $('.classsheet') || (innerWidth <= 760 && $('.drawer'));
    if (sheet) containTab(e, sheet);
  }
  if (mod && e.key.toLowerCase() === 'k' && state.profile.onboarded && route.view!=='welcome') { e.preventDefault(); if ($('.palette')) closeModal(); else openPalette(); return; }
  if (e.key === 'Escape') {
    if (_menuEl) { closeMenu(true); return; }
    if (modalStack.length) { closeModal(); return; }
    if (ui.zen) { ACT.zen(); return; }
    if (ui.study) { ACT['study-exit'](); return; }
    if (ui.taskOpen) { ACT['close-task'](); return; }
    if (ui.classSheet) { setUI(u => { u.classSheet = null; }); return; }
    return;
  }
  if (!state.profile.onboarded || route.view==='welcome') return;
  if (mod && e.key.toLowerCase() === 'z' && !typing && !e.shiftKey) { e.preventDefault(); if (undo()) toast(t('Undone')); return; }
  if (typing || mod || e.altKey || modalStack.length || _menuEl) return;
  if (ui.study) { if (studyKey(e)) e.preventDefault(); return; }
  if (e.key === '/') { e.preventDefault(); openPalette(); return; }
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openQuickAdd(); return; }
  if (e.key.toLowerCase() === 'b') { e.preventDefault(); if (e.shiftKey) ACT['new-note'](); else go('notes'); return; }
  if (e.key === '?') { openShortcuts(); return; }
  if (e.key === ' ' && route.view === 'focus' && !e.target.closest?.('button, a, [role=button]')) { e.preventDefault(); Timer.toggle(); return; }
  if (/^[1-9]$/.test(e.key) && SECTION_KEYS[+e.key - 1]) { go(SECTION_KEYS[+e.key - 1]); return; }
  if (e.key === '0') go('insights');
});

/* ── the evening reminder: what is still open for the next school day, once a day at the chosen time ── */
function reminderDue(now = new Date()) {
  const at = state.settings.remindAt, today = ymd(now);
  if (!at || !isTime(at) || state.meta.lastRemind === today) return null;
  if (now.getHours() * 60 + now.getMinutes() < toMin(at)) return null;
  const day = nextSchoolDay(today); if (!day) return null;
  return { day, open: sortTasks(state.tasks.filter(x => x.due === day && isOpen(x))) };
}
function checkReminder() {
  if (route.view==='welcome') return;
  const r = reminderDue(); if (!r) return;
  commit(s => { s.meta.lastRemind = todayStr(); }, { noUndo: true });
  if (!r.open.length) return;                                                   // all done: no need to say anything
  const title = t('{n} for {d}', { n: nt(r.open.length, 'homework left', 'homework left'), d: dayIn(r.day) });
  const body = r.open.slice(0, 4).map(x => (subjName(x.subjectId) ? subjName(x.subjectId) + ': ' : '') + x.title).join('\n');
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { const n = new Notification(title, { body, icon: 'icons/icon-192.png', tag: 'studyspace-evening' }); n.onclick = () => { window.focus(); go('today'); n.close(); }; } catch (e) { /* not allowed here */ }
  } else toast(title, { action: t('Show'), onAction: () => go('today'), ms: 9000 });
}

/* ── boot ── */
function boot() {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';   // each screen opens at its own start (the Diary jumps to today)
  if (SANDBOX && /[?&]fresh\b/.test(location.search)) {
    localStorage.removeItem(STORE_KEY);
    localStorage.removeItem(BACKUP_KEY);
    clearReviewDraft();
  }
  loadState();
  clearExpiredEduTasks();
  loadReadingPlaces();
  /* index.html?demo opens straight into the sample workspace (nothing is saved until you change something) */
  if (!state.profile.onboarded && (PREVIEW || /[?&]demo\b/.test(location.search))) {
    const th = location.search.match(/[?&]theme=(light|dark)/);
    if (th) state.settings.theme = th[1];
    applySettings();
    state = normalizeState(demoState({ name: 'Sam' }, { theme: state.settings.theme }));
    applySettings();
  }
  restoreMockDrafts();
  parseRoute();
  Timer.recover();
  if (!PREVIEW) {
    retryEduAlertStop();
    resumeEduRead();
  }
  render();
  if (!PREVIEW) {
    FileBackup.init();
    Sync.init();
  }
  /* coming back to the app: the linked backup file may have been changed on another computer meanwhile */
  document.addEventListener('visibilitychange', () => { if (!document.hidden && FileBackup.status === 'on') FileBackup.checkNewer(); });
  setInterval(checkReminder, 30000); setTimeout(checkReminder, 3000);
  /* a plan sent from Studyspace SAT on this same address */
  if (!SANDBOX) {
    setTimeout(checkPackInbox, 400);
    addEventListener('focus', checkPackInbox);
    addEventListener('storage', e => { if (e.key === PACK_INBOX && e.newValue) checkPackInbox(); });
  }
  // Keep the countdown accurate across phone sleep, without repainting every
  // form or interrupting a partially entered assignment each second.
  let lastMinute = nowMin();
  const updateBells = () => {
    if (document.hidden || !state.profile.onboarded) return;
    const minute = nowMin(), day = todayStr();
    if (lastMinute!==minute || day!==_lastDay) {
      lastMinute=minute;
      if (day!==_lastDay) { _lastDay=day; clearExpiredEduTasks(); requestRender(); return; }
      if (['day','today','bag','diary'].includes(route.view) && !ui.taskOpen && !ui.classSheet) requestRender();
      else {
        const old = $('.day-link');
        if (old) {
          const wasFocused = old===document.activeElement;
          old.outerHTML=String(schoolHeader());
          if (wasFocused) $('.day-link')?.focus({preventScroll:true});
        }
      }
    }
    for (const el of $$('[data-school-date][data-bell]')) {
      const value=bellText(el.dataset.schoolDate,el.dataset.bell);
      if(el.textContent!==value) el.textContent=value;
    }
  };
  setInterval(updateBells,1000);
  document.addEventListener('visibilitychange',updateBells);
  setInterval(() => {
    if (document.hidden) return;
    const day = todayStr();
    if (day !== _lastDay) { _lastDay = day; clearExpiredEduTasks(); requestRender(); return; }
    if ((['today', 'calendar'].includes(route.view) || (route.view === 'tasks' && $('.task-gap, .tasks-layout') && !ui.dragging)) && !modalStack.length && !ui.taskOpen) requestRender();
  }, 30000);
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { applySettings(); requestRender(); });
  /* paper is white: print in the light theme whatever is on screen, then put the chosen theme back */
  addEventListener('beforeprint', () => { document.documentElement.dataset.theme = 'light'; });
  addEventListener('afterprint', () => applySettings());
  /* ask the browser not to clear this site's storage when the disk fills up (granted silently for installed / often-used sites) */
  if (!SANDBOX && navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {});
  addEventListener('online', requestRender);
  addEventListener('offline', requestRender);
  startOfflineShell();
  /* index.html?sandbox&selftest runs the in-browser test suite (tests/selftest.js) against the real app */
  if (SANDBOX && /[?&]selftest\b/.test(location.search)) { const sc = document.createElement('script'); sc.src = 'tests/selftest.js'; document.body.appendChild(sc); }
}
boot();
