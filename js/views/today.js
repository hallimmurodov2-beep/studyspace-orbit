'use strict';
/* ───────────── Today: the day at a glance ───────────── */

/* The Day Orbit: a 24-hour dial. Midnight sits at the bottom, noon at the top;
   classes and study blocks are arcs, finished focus time glows on the inner ring. */
function dayOrbit(date) {
  const S = 268, cx = S / 2, cy = S / 2, R = 108, W = 18;
  const ang = m => (m / 1440) * 360 + 180;
  const now = nowMin(), isToday = date === todayStr();
  const agenda = agendaOn(date);
  const arcs = agenda.map(a => {
    const a1 = ang(toMin(a.start)) + 0.7, a2 = Math.max(a1 + 0.6, ang(toMin(a.end)) - 0.7);
    const past = isToday && toMin(a.end) <= now;
    return html`<path d="${arcPath(cx, cy, R, a1, a2)}" stroke="${a.subjectId ? subjColor(a.subjectId) : 'var(--accent)'}" stroke-width="${W}" fill="none" opacity="${past ? 0.38 : a.kind === 'lesson' ? 0.92 : 1}" ${a.kind === 'event' ? raw('stroke-dasharray="2.5 2.5"') : ''}><title>${a.start}–${a.end} ${a.title}</title></path>`;
  });
  const sess = sessionsOn(date).map(s => {
    const d = new Date(s.at), m = d.getHours() * 60 + d.getMinutes();
    return html`<path d="${arcPath(cx, cy, R - 17, ang(m), ang(Math.min(1439, m + s.min)))}" stroke="url(#orbitGrad)" stroke-width="5" stroke-linecap="round" fill="none"/>`;
  });
  const ticks = [];
  for (let h = 0; h < 24; h++) {
    const major = h % 6 === 0;
    const [x1, y1] = polar(cx, cy, R + W / 2 + 5, ang(h * 60)), [x2, y2] = polar(cx, cy, R + W / 2 + (major ? 11 : 8), ang(h * 60));
    ticks.push(html`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--text-3)" stroke-width="${major ? 1.6 : 1}" opacity="${major ? 0.9 : 0.4}" stroke-linecap="round"/>`);
  }
  const labels = [[0, '00'], [360, '06'], [720, '12'], [1080, '18']].map(([m, l]) => { const [x, y] = polar(cx, cy, R - 34, ang(m)); return html`<text x="${x.toFixed(1)}" y="${(y + 3.5).toFixed(1)}" text-anchor="middle" class="orbit-lbl">${l}</text>`; });
  const [nx, ny] = polar(cx, cy, R, ang(now));
  const d = new Date();
  return html`<button class="orbit" type="button" data-act="today-schedule" aria-label="${pad(d.getHours())}:${pad(d.getMinutes())}. Jump to today’s schedule" title="Jump to today’s schedule">
    <svg viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" role="img" aria-label="${t('Your day as a 24-hour dial')}">
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="var(--surface-3)" stroke-width="${W}"/>
      <path d="${arcPath(cx, cy, R, ang(22 * 60), ang(24 * 60 + 6.5 * 60))}" stroke="var(--bg)" stroke-width="${W}" fill="none" opacity=".55"/>
      ${ticks}${labels}${arcs}${sess}
      ${isToday ? html`<g class="orbit-now"><circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="13" fill="var(--accent)" opacity=".22"/><circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="6.5" fill="#fff" stroke="var(--accent)" stroke-width="3.5"/></g>` : ''}
    </svg>
    <div class="orbit-center">
      <div class="orbit-time num">${pad(d.getHours())}<i>:</i>${pad(d.getMinutes())}</div>
      <div class="tiny faint">${fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}</div>
    </div>
  </button>`;
}

function greeting() {
  const h = new Date().getHours();
  const g = h < 5 ? 'Welcome back' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const name = (state.profile.name || '').trim().split(' ')[0];
  return name ? `${t(g)}, ${name}` : t(g);
}
function minsLabel(n) { return n < 60 ? `${n} ${t('min')}` : fmtDur(n); }

function todaySlot(agenda, clock = new Date()) {
  const now = clock.getHours() * 60 + clock.getMinutes();
  const pending = agenda.filter(a => !a.done);
  const active = pending.filter(a => toMin(a.start) <= now && now < toMin(a.end));
  const cur = active.find(a => a.kind === 'lesson') || active[0];
  const next = pending.find(a => toMin(a.start) > now);
  const boundary = Math.min(cur ? toMin(cur.end) : Infinity, next ? toMin(next.start) : Infinity);
  const available = Math.floor(boundary - now - (clock.getSeconds() + clock.getMilliseconds() / 1000) / 60);
  return { now, cur, next, available, minutes: Math.min(state.settings.focusMin, available), tooShort: available < (cur ? 1 : 5) };
}

function nowPanel(agenda, { now, cur, next, available }, sessionTask) {
  if (cur) {
    const left = toMin(cur.end) - now, total = toMin(cur.end) - toMin(cur.start);
    return html`<div class="now">
      <div class="eyebrow"><i class="pulse" style="display:inline-block;margin-right:8px"></i>${t('Now')} · ${t('{n} left', { n: minsLabel(left) })}</div>
      <div class="now-title">${cur.taskId && cur.taskId === sessionTask ? 'Scheduled study time' : cur.title}</div>
      <div class="small muted">${cur.start} – ${cur.end}${cur.room ? ` · ${cur.room}` : ''}${next ? html` · ${t('then')} ${next.title}` : ''}</div>
      <div class="bar" style="--c:${cur.subjectId ? subjColor(cur.subjectId) : 'var(--accent)'};margin-top:10px"><i style="width:${Math.round((1 - left / total) * 100)}%"></i></div>
      ${cur.kind === 'lesson' ? html`<button class="btn sm soft now-hw" data-act="open-class" data-id="${cur.id}" data-date="${todayStr()}">${icon('edit', 14)}Add homework</button>` : ''}
    </div>`;
  }
  if (next) {
    const inMin = available;
    return html`<div class="now">
      <div class="eyebrow">${inMin ? t('Free for {n}', { n: minsLabel(inMin) }) : t('Starting in less than a minute')}</div>
      <div class="now-title">${next.taskId && next.taskId === sessionTask ? 'Study block' : next.title}</div>
      <div class="small muted">${next.start} – ${next.end}${next.room ? ` · ${next.room}` : ''}</div>
    </div>`;
  }
  const tomorrow = agendaOn(addDays(todayStr(), 1)).find(item => !item.done);
  return html`<div class="now">
    <div class="eyebrow">${tomorrow ? t('Tomorrow’s first booking') : t('Calendar')}</div>
    <div class="now-title">${tomorrow ? tomorrow.title : agenda.length ? t('Done for the day') : t('No bookings today')}</div>
    ${tomorrow ? html`<div class="small muted">${tomorrow.start} – ${tomorrow.end}${tomorrow.room ? ' · ' + tomorrow.room : ''}</div>` : ''}
  </div>`;
}

/* Keep the choice on Today while the student moves between screens. Calendar bookings
   and task estimates are re-read immediately before starting the timer. */
function todaySession(slot, assignments) {
  const today = todayStr();
  const choice = ui.todaySession?.date === today ? ui.todaySession : {};
  const budget = Math.min(slot.available, choice.budget || state.settings.focusMin);
  const linked = slot.cur?.kind === 'event' && byId(state.tasks, slot.cur.taskId);
  const fixed = !!linked && isOpen(linked);
  // Once today's work is done, homework for the next school day comes next.
  const soon = new Set(fixed ? [] : upcomingHomework(today, assignments.tasks).ready);
  const tasks = fixed ? [linked] : [...assignments.tasks.filter(task => {
    const block = assignments.blocks.get(task.id);
    return dueOrPlannedToday(task, today) || (block && toMin(block.end) <= slot.now);
  }), ...soon];
  const logged = new Map();
  for (const session of state.sessions) logged.set(session.taskId, (logged.get(session.taskId) || 0) + session.min);
  const remaining = task => Math.max(0, (task.est || 0) - (logged.get(task.id) || 0));
  // When the student chooses a time budget, look for something finishable among
  // tasks with the same urgency. An approaching deadline keeps precedence.
  const urgency = task => isOverdue(task) ? 0 : task.due === today ? 1 : soon.has(task) ? 3 : 2;
  if (choice.budget) tasks.sort((a, b) => {
    const fits = task => remaining(task) > 0 && remaining(task) <= budget;
    return urgency(a) - urgency(b) || Number(fits(b)) - Number(fits(a));
  });
  const task = tasks.find(item => item.id === choice.taskId) || tasks[0];
  const left = task ? remaining(task) : 0;
  return { task, tasks, fixed, soon: soon.has(task), left, logged: task ? logged.get(task.id) || 0 : 0,
    minutes: Math.min(budget, left || Infinity), budget: choice.budget || state.settings.focusMin };
}
function upNext(slot, session) {
  const { cur, tooShort } = slot;
  if (Timer.active()) {
    const tk = byId(state.tasks, state.timer.taskId);
    const label = state.timer.status === 'paused' ? t('Paused') : Timer.isFocus() ? t('In focus') : t('On a break');
    return html`<div class="upnext stack live">
      <div><div class="session-label">${label}</div><div class="upnext-title">${Timer.isFocus() ? (tk ? tk.title : t('Open focus')) : t('Break timer')}</div></div>
      ${state.timer.status === 'paused' ? html`<button class="btn primary" data-act="timer-toggle">${icon('play',14)}${t('Resume timer')}</button>` : ''}
      <button class="btn ${state.timer.status === 'paused' ? 'soft' : 'primary'}" data-act="go" data-to="focus" aria-label="${t('Return to timer')}">${icon('timer', 16)}<span data-clock class="num">${Timer.clock()}</span></button>
    </div>`;
  }
  // Let the active lesson take priority over a new focus session.
  if (cur?.kind === 'lesson' || tooShort) return '';
  const { task, tasks, fixed, soon, left, logged, minutes, budget } = session;
  if (!task) {
    if (!state.tasks.length && !state.lessons.length && !state.cards.length && !state.exams.length && !state.events.length && !state.notes.length) return html`
      <div class="upnext stack session-empty">
        <div class="session-label">${icon('sun',17)}Your first day</div>
        <h2 class="upnext-title">What’s on your list?</h2>
        <p class="session-meta">Add an assignment or set up your class schedule.</p>
        <div class="session-actions"><button class="btn primary" data-act="today-add-task">${icon('plus',16)}Add a task</button>
        <button class="btn soft" data-act="build-day">Build timetable</button></div>
      </div>`;
    const nearest = upcomingExams()[0];
    const until = nearest && diffDays(nearest.date, todayStr());
    if (nearest && until <= 3) {
      return html`<div class="upnext stack session-empty">
        <div class="session-label">${icon('exam',17)}Exam ${daysAway(until)}</div>
        <h2 class="upnext-title">${nearest.title}</h2>
        <div class="session-meta">${subjChip(nearest.subjectId)}${nearest.time || fmtDate(nearest.date,'short')}</div>
        <div class="session-actions">
          ${nearest.topics?.length ? html`<button class="btn primary" data-act="exam-recall" data-id="${nearest.id}">${icon('play',14)}Practise topics</button>` : ''}
          <button class="btn soft" data-act="jump-exam" data-id="${nearest.id}">View exam</button>
        </div>
      </div>`;
    }
    const cards = dueCount();
    return html`<div class="upnext stack session-empty">
      <div class="session-label">${icon('tasks',17)}${cards ? 'Time to review' : 'Your study plan'}</div>
      <h2 class="upnext-title">${cards ? nt(cards, 'flashcard ready to review', 'flashcards ready to review') : 'No tasks waiting'}</h2>
      <div>${cards ? html`<button class="btn primary" data-act="study" data-deck="">${icon('cards', 16)}Review flashcards</button>`
        : html`<button class="btn soft" data-act="today-add-task">${icon('plus', 16)}Add a task</button>`}</div>
    </div>`;
  }
  const why = fixed ? t('Scheduled now') : isOverdue(task) ? t('Overdue') : task.due === todayStr() ? t('Due today') : task.status === 'doing' ? t('In progress') : task.planned === todayStr() ? t('Planned today') : soon ? t('Due {day}', { day: dayIn(task.due) }) : t('On today’s schedule');
  const step = task.steps.find(item => !item.done && item.title);
  // Show a usable session length even when a class starts in a few minutes.
  const cap = Math.min(slot.available, fixed && left ? left : Infinity);
  const lengths = [...new Set([10, state.settings.focusMin, 45].map(n=>Math.min(n,cap)))].sort((a,b) => a - b);
  return html`<div class="upnext stack session-pick">
    <div class="session-heading"><span class="session-label">${icon('timer',15)}Next up</span>
      <span class="session-reason">${why}</span></div>
    <button class="upnext-open" data-act="open-task" data-id="${task.id}"><span class="upnext-title">${task.title}</span></button>
    <div class="session-meta">${task.subjectId ? subjChip(task.subjectId) : ''}
      ${left ? html`<span>${fmtDur(left)} ${logged ? 'remaining' : 'estimated'}</span>` : logged ? html`<span>${fmtDur(logged)} logged</span>` : ''}</div>
    ${step ? html`<div class="session-step">${icon('list', 15)}<span class="trunc">${step.title}</span></div>` : ''}
    <div class="session-budget" role="group" aria-label="Time available for this session">
      <span>I have</span><div class="budget-options">
      ${lengths.map(n => html`<button type="button" data-act="today-budget" data-budget="${n}" aria-pressed="${String(Math.min(budget,cap) === n)}">${n} min</button>`)}
      </div>
    </div>
    <div class="session-actions">
      <button class="btn primary" data-act="today-focus" data-block="${fixed ? cur.id : ''}" data-id="${task.id}" data-minutes="${minutes}">${icon('play', 14)}${t('Focus {n} min', { n: minutes })}</button>
      ${tasks.length > 1 ? html`<label class="session-switch">${icon('swap', 14)}Change task
        <select data-change="today-task" aria-label="Choose a task for this session">
          ${tasks.map(item => html`<option value="${item.id}" ${item.id === task.id ? raw('selected') : ''}>${item.title}</option>`)}
        </select></label>` : ''}
    </div>
  </div>`;
}

function agendaList(agenda, date) {
  const now = nowMin(), isToday = date === todayStr();
  if (!agenda.length) return html`<div class="empty" style="padding:22px 10px"><p>${t('No classes or study blocks today.')}</p><button class="btn sm soft" data-act="new-event">${icon('plus', 14)}${t('Add a study block')}</button></div>`;
  return html`<div class="agenda">${agenda.map(a => {
    const live = isToday && !a.done && toMin(a.start) <= now && now < toMin(a.end), past = isToday && (a.done || toMin(a.end) <= now);
    const hw = a.kind === 'lesson' && a.subjectId ? state.tasks.filter(x => x.subjectId === a.subjectId && x.due === date) : [];
    const hwOpen = hw.filter(isOpen).length;
    return html`<button type="button" class="agenda-item ${live ? 'live' : ''} ${past ? 'past' : ''}" style="--c:${a.subjectId ? subjColor(a.subjectId) : 'var(--accent)'}" data-act="${a.kind === 'event' ? 'edit-event' : 'open-class'}" data-id="${a.id}" data-date="${date}">
      <div class="agenda-time num"><b>${a.start}</b><span>${a.end}</span></div>
      <i class="agenda-bar"></i>
      <div class="grow"><div class="trunc" style="font-weight:600">${a.kind === 'lesson' && subjectOf(a.subjectId) ? subjectLabel(a.subjectId) : a.title}</div><div class="tiny faint">${a.kind === 'lesson' ? t('Class') : t('Study block')}${a.room ? ` · ${a.room}` : ''}</div></div>
      ${hw.length ? html`<span class="chip ${hwOpen ? 'warn' : 'ok'}" title="${t('Homework for this class')}">${icon(hwOpen ? 'book' : 'check', 12)}${hwOpen ? hwOpen : hw.length}</span>` : ''}
      ${live ? html`<span class="chip accent">${t('now')}</span>` : ''}
    </button>`;
  })}</div>`;
}

/* where the school year stands: the quarter's progress, school days left, and the next day off */
function yearCard() {
  if (!state.lessons.length) return '';
  const today = todayStr(), tr = termOf(today), nx = nextDayOff(today);
  if (!tr && !nx) return '';
  const over = !lessonsOn(today).some(l => toMin(l.end) > nowMin());                      // today's classes are done: count from tomorrow
  const from = over ? addDays(today, 1) : today;
  const total = tr ? diffDays(tr.end, tr.start) + 1 : 1, pct = tr ? clamp((diffDays(today, tr.start) + (over ? 1 : 0.5)) / total, 0, 1) : 0;
  const left = tr ? schoolDaysBetween(from, tr.end) : 0;
  const before = nx && !nx.on ? schoolDaysBetween(from, addDays(nx.off.start, -1)) : 0;       // counted the same way as "left"
  const offs = tr ? state.daysOff.filter(x => x.end >= tr.start && x.start <= tr.end) : [];
  const pos = d => (clamp(diffDays(d, tr.start), 0, total) / total * 100).toFixed(2);
  const when = o => o.start === o.end ? fmtDate(o.start, { weekday: 'short', day: 'numeric', month: 'short' }) : `${fmtDate(o.start, 'short')} – ${fmtDate(o.end, 'short')}`;
  return html`<section class="card pad year-card" data-key="year-card">
    <div class="card-head"><div style="min-width:0"><h2 class="h2">${tr ? t(tr.name) : t('School year')}</h2><div class="small muted">${tr ? t('ends {d}', { d: fmtDate(tr.end, 'short') }) : t('between terms')}</div></div>
      ${tr ? html`<div class="year-left"><b class="num">${left}</b><span>${tn(left, 'school day left', 'school days left')}</span></div>` : ''}</div>
    ${tr ? html`<div class="year-bar" title="${t('{a} of {b} days', { a: Math.min(total, diffDays(today, tr.start) + 1), b: total })}"><i style="width:${(pct * 100).toFixed(1)}%"></i>${offs.map(o => html`<u style="left:${pos(o.start)}%;width:max(3px, ${(pos(addDays(o.end, 1)) - pos(o.start)).toFixed(2)}%)" title="${o.name || t('No school')} · ${when(o)}"></u>`)}</div>` : ''}
    ${nx ? html`<a class="year-next" href="#/settings/study">${icon('sun', 15)}<span class="grow trunc"><b>${nx.off.name || t('Day off')}</b> · ${when(nx.off)}</span><span class="tiny muted num">${nx.on ? t('now') : before ? t('in {n}', { n: nt(before, 'school day', 'school days') }) : relDay(nx.off.start).toLowerCase()}</span></a>`
      : html`<a class="year-next add" href="#/settings/study">${icon('plus', 14)}<span>${t('Add holidays and breaks')}</span></a>`}
  </section>`;
}
ACT['goal-open'] = el => { ui.grades.term = ''; ui.grades.open = el.dataset.id; go('grades'); };

function backupBanner() {
  if (!backupDue()) return '';
  const last = state.meta.lastExport;
  return html`<details class="backup-reminder" data-key="backup-banner" ${ui.backupExpanded ? raw('open') : ''}><summary data-act="backup-expand">${icon('download', 15)}${t('Time for a backup')}</summary><div class="banner">
    <span class="glyph" style="--c:var(--warn)">${icon('download', 17)}</span>
    <div class="grow"><b>${t('Time for a backup')}</b><div class="small muted">${t('Everything you write lives only in this browser.')} ${last ? t('Last copy: {d}.', { d: fmtDate(ymd(new Date(last)), 'short') }) : t('You have not saved a copy yet.')}</div></div>
    <button class="btn sm ghost" data-act="backup-later">${t('Later')}</button>
    <button class="btn sm primary" data-act="export">${icon('download', 14)}${t('Download')}</button>
  </div></details>`;
}
ACT['backup-expand'] = (_, e) => { e.preventDefault(); setUI(u => { u.backupExpanded = !u.backupExpanded; }); };
ACT['backup-later'] = () => commit(s => { s.meta.backupSnooze = Date.now() + 7 * DAY; }, { noUndo: true });

ACT['expand-plate'] = () => setUI(u => {
  const today = todayStr();
  u.expandedPlateDate = u.expandedPlateDate === today ? '' : today;
});

/* The schedule is independently browsable. A day selection never shifts a
   deadline, changes Today's focus recommendation, or rewrites Calendar. */
function orbitDay(date, current, now) {
  const agenda = agendaOn(date);
  const earlier = [], upcoming = [];
  for (const item of agenda) {
    if (date === current && (item.done || toMin(item.end) <= now)) earlier.push(item);
    else upcoming.push(item);
  }
  const bookings = new Set(agenda.filter(x => x.taskId && !x.done).map(x => x.taskId));
  const tasks = state.tasks.filter(x => isOpen(x) && (x.due === date || (x.planned === date && !bookings.has(x.id))));
  const exams = state.exams.filter(e => e.date === date);
  return { agenda, earlier, upcoming, tasks, exams };
}
function dailySchedule(today, slot) {
  const selected = ui.dayBrowser?.today === today ? ui.dayBrowser.date : today;
  const monday = weekStart(selected);
  const days = Array.from({length:7}, (_,i) => addDays(monday, i));
  const selectedDay = orbitDay(selected, today, slot.now);
  const { agenda, earlier, upcoming, tasks, exams } = selectedDay;
  const hasDay = selected === today, off = dayOff(selected);
  const showEarlier = ui.earlierDate === selected;
  const next = hasDay && !upcoming.length ? nextSchoolDay(today) : '';
  const showDeadlines = !hasDay && tasks.length > 0;
  const heading = hasDay ? 'Today' : relDay(selected);
  return html`<section class="card pad day-browser" id="today-schedule" tabindex="-1" aria-label="Browse your week">
    <div class="spread day-top">
      <h2 class="h2">Schedule</h2>
      <div class="row">
        <button class="btn icon ghost sm" data-act="browse-day" data-date="${addDays(selected,-7)}" aria-label="Previous week">${icon('left',16)}</button>
        <button class="month-label" data-act="browse-day" data-date="${today}" title="Return to today">${fmtDate(selected,'month')}</button>
        <button class="btn icon ghost sm" data-act="browse-day" data-date="${addDays(selected,7)}" aria-label="Next week">${icon('right',16)}</button>
      </div>
    </div>
    <div class="day-strip" role="group" aria-label="Schedule day">
      ${days.map(d => {
        const info = d === selected ? selectedDay : orbitDay(d,today,slot.now);
        const count = info.agenda.length + info.tasks.length + info.exams.length;
        return html`<button class="day-pick ${d === today ? 'is-today' : ''}" data-act="browse-day" data-date="${d}"
          aria-label="${fmtDate(d,'long')}, ${nt(count,'item','items')}" aria-pressed="${String(d === selected)}" ${d === today ? raw('aria-current="date"') : ''}>
          <span>${fmtDate(d,'wd')}</span><b>${pd(d).getDate()}</b>
          <span class="day-marks" aria-hidden="true">${info.agenda.length ? html`<i></i>` : ''}${info.exams.length ? html`<i class="test"></i>` : ''}${info.tasks.length ? html`<i class="work"></i>` : ''}</span>
        </button>`;
      })}
    </div>
    <div class="day-summary spread">
      <h3 class="h3" aria-live="polite">${heading}${Math.abs(diffDays(selected,today)) < 7 && selected >= addDays(today,-1) ? ' · ' + fmtDate(selected,'short') : ''}</h3>
      ${hasDay ? html`<button data-act="day-block" data-date="${selected}" class="add-block">${icon('plus',15)}Study block</button>`
        : html`<button class="add-block" data-act="browse-day" data-date="${today}">${icon('reset',14)}Today</button>`}
    </div>
    <div class="day-body" data-key="schedule-${selected}">
      ${off ? html`<div class="small muted day-holiday">${icon('sun',15)}${off.name || 'No school'}</div>` : ''}
      ${exams.map(exam => html`<button class="day-deadline" data-act="jump-exam" data-id="${exam.id}">${icon('exam',17)}<span>${exam.title}</span><small>${exam.time || 'Exam'}</small></button>`)}
      ${earlier.length ? html`<button class="past-toggle" data-act="earlier-agenda" aria-expanded="${String(showEarlier)}" aria-controls="earlier-list">${icon('clock',14)}Earlier today (${earlier.length})${icon('down',14)}</button>
        <div id="earlier-list" ${showEarlier ? '' : raw('hidden')}>${agendaList(earlier,selected)}</div>` : ''}
      ${upcoming.length ? agendaList(upcoming,selected) : ''}
      ${!upcoming.length && !exams.length && !showDeadlines ? html`<div class="day-clear">
        <b>${earlier.length ? 'That’s the last one for today' : 'No classes or study blocks'}</b>
        ${next ? html`<button class="next-school" data-act="browse-day" data-date="${next}">${icon('book',17)}<span class="grow">${relDay(next)} · ${lessonsOn(next)[0].start}<b>${subjName(lessonsOn(next)[0].subjectId) || 'Class'}</b></span>${icon('right',17)}</button>`
          : !state.lessons.length ? html`<a class="linkbtn" href="#/settings/timetable">Set up your timetable</a>` : ''}
      </div>` : ''}
      ${showDeadlines ? html`<h4 class="small muted">Homework</h4>${tasks.map(x => html`<button class="day-deadline" data-act="open-task" data-id="${x.id}">${icon('tasks',16)}<span>${x.title}</span><small>${x.due === selected ? 'Due' : 'Planned'}</small></button>`)}` : ''}
      ${!hasDay ? html`<div class="row wrap day-create">
        <button class="btn sm" data-act="day-task" data-date="${selected}">${icon('plus',14)}Task due</button>
        <button class="btn sm" data-act="day-block" data-date="${selected}">${icon('plus',14)}Study block</button>
      </div>` : ''}
    </div>
    <div class="schedule-actions">
      <a href="#/calendar/${selected}">${icon('calendar',16)}Open day</a>
      <a href="#/calendar/agenda/${selected}">Agenda</a>
      <a href="#/calendar/month/${selected}">Month view${icon('right',15)}</a>
    </div>
  </section>`;
}
ACT['browse-day'] = el => setUI(u => {
  u.dayBrowser = { today: todayStr(), date: el.dataset.date };
  u.earlierDate = '';
});
ACT['earlier-agenda'] = () => setUI(u => { u.earlierDate = u.earlierDate === todayStr() ? '' : todayStr(); });
ACT['day-task'] = el => openQuickAdd('', { due: el.dataset.date });
ACT['day-block'] = el => openEventModal({ date: el.dataset.date });
ACT['jump-exam'] = el => showExam(el.dataset.id);

const scenes = { campus:'Campus', summit:'Stargazing', harbour:'Harbour', valley:'Valley', desk:'Study desk', quiet:'Quiet' };
function currentScene() { return Object.hasOwn(scenes, state.settings.scene) ? state.settings.scene : 'campus'; }
function chooseScene() {
  openModal({
    title:'Today’s backdrop',
    body: html`<div class="scene-options">${Object.entries(scenes).map(([key, label]) => html`
      <button type="button" data-scene-choice="${key}" aria-pressed="${String(currentScene()===key)}">
        <span class="scene-sample"></span><b>${label}</b>${icon('check',15)}
      </button>`)}</div>
      <p class="hint">Campus follows the day from sunrise to stargazing. Choose Stargazing for a permanent night sky or Quiet for plain backgrounds.</p>`,
    onMount: (root,entry) => {
      root.querySelectorAll('[data-scene-choice]').forEach(b => b.onclick = () => {
        commit(s=>{ s.settings.scene = b.dataset.sceneChoice; },{noUndo:true});
        closeModal(entry);
      });
      root.querySelector('[aria-pressed=true]').setAttribute('autofocus','');
    }
  });
}
ACT['choose-scene'] = chooseScene;

ACT['toggle-sky'] = () => setSetting('stillSky', !state.settings.stillSky);

function campusSky(phase) {
  const scene = currentScene();
  if (scene !== 'campus' && scene !== 'summit') return '';
  const daylight = scene === 'campus' && phase === 'day';
  const points = daylight ? [[47,73],[63,81],[89,83],[76,66],[68,71],[94,59]] :
    [[56,71],[72,82],[77,62],[84,66],[90,78],[71,63],[88,50],[61,69]];
  const stars = [[42,29],[47,12],[55,21],[69,18],[78,28],[83,12],[51,37],[74,40],[30,17]];
  const paused = state.settings.stillSky;
  return html`<div class="campus-sky ${daylight?'sunrise':'sunset'}" aria-hidden="true" data-key="landscape-${daylight ? 'day' : 'night'}" data-keep>
    ${daylight ? '' : html`${stars.map(([x,y],i)=>html`<i class="sky-star" style="left:${x}%;top:${y}%;animation-delay:-${i*.77}s"></i>`)}
      <i class="sky-meteor"></i><i class="sky-lamp"></i>`}
    ${points.map(([x,y],i)=>html`<i class="sky-ember" style="left:${x}%;top:${y}%;animation-delay:-${i*1.29}s"></i>`)}
  </div>
  <button type="button" data-act="toggle-sky" class="pause-sky" title="${paused?'Play scenery':'Pause scenery'}" aria-label="${paused?'Play scenery':'Pause scenery'}">${icon(paused?'play':'pause',15)}</button>`;
}

// The defaults match the original four tools. Keep layout preferences on this device.
const DAY_TOOL_KEY = STORE_KEY + '.day-tools';
const DEFAULT_DAY_TOOLS = ['schedule', 'focus', 'cards', 'bag'];
const DAY_TOOLS = [
  ['schedule', 'Schedule', 'calendar'], ['focus', 'Focus', 'timer'],
  ['cards', 'Flashcards', 'cards'], ['bag', 'School bag', 'bag'],
  ['task', 'Add task', 'plus'], ['note', 'New note', 'pen'],
  ['agenda', 'Agenda', 'list'], ['tomorrow', 'Tomorrow', 'sun'],
  ['notes', 'Notebook', 'note'], ['queue', 'Study queue', 'queue'],
  ['links', 'Study links', 'link'], ['exams', 'Exams', 'exam'],
  ['bells', 'My day', 'bell'], ['review', 'Day review', 'dusk'],
];
let dayTools = readDayTools();
function readDayTools() {
  try {
    const keys = !PREVIEW && JSON.parse(localStorage.getItem(DAY_TOOL_KEY));
    if (Array.isArray(keys) && keys.length === 4 && new Set(keys).size === 4 &&
        keys.every(key => DAY_TOOLS.some(tool => tool[0] === key))) return keys;
  } catch { /* A blocked or damaged preference should leave Today usable. */ }
  return DEFAULT_DAY_TOOLS.slice();
}

function todayShortcuts(agenda, slot, focus, goal) {
  const today = todayStr();
  const tool = key => {
    const [, name, glyph] = DAY_TOOLS.find(row => row[0] === key);
    const button = (action, detail, label = name, ic = glyph) => html`<button data-key="tool-${key}" ${action}>
      ${icon(ic,20)}<div>${label}<small>${detail}</small></div></button>`;
    switch (key) {
      case 'schedule': {
        const pending = agenda.filter(a => !a.done && toMin(a.end) > slot.now).length;
        return button(html`data-act="today-schedule"`, pending ? pending+' left' : agenda.length ? 'All clear' : 'Plan day');
      }
      case 'focus':
        return button(html`data-act="go" data-to="focus"`, Timer.active() ? (state.timer.status === 'paused' ? 'Paused' : Timer.isFocus() ? 'In session' : 'On break') : focus >= goal ? 'Goal met' : focus+' / '+goal+'m');
      case 'cards': {
        const draft = typeof reviewDraft === 'function' && reviewDraft();
        if (draft) return button(html`data-act="study-resume" aria-label="Resume flashcards, ${draft.queue.length} left"`, draft.queue.length+' left', 'Resume');
        const due = dueCount(), count = nt(Math.min(due,5),'card','cards');
        if (due) return button(html`data-act="study" data-deck="" data-limit="5" aria-label="Review ${count} of ${due} due"`, due+' due', count);
        return state.cards.length ? button(html`data-act="quiz-start"`, 'Practise', 'Quiz', 'zap')
          : button(html`data-act="new-card"`, 'Flashcards', 'New card');
      }
      case 'bag': {
        const bag = bagDay(schoolBagDate());
        return button(html`data-act="go" data-to="bag"`, bag.list.length ? bag.done+'/'+bag.list.length+' packed' : 'Add items');
      }
      case 'task': return button(html`data-act="quick-add"`, 'Homework');
      case 'note': return button(html`data-act="new-note"`, 'Write now');
      case 'agenda': return button(html`data-act="go" data-to="calendar/agenda/${today}"`, 'Next 7 days');
      case 'tomorrow': {
        const date = addDays(today,1);
        const count = state.tasks.filter(x => isOpen(x) && x.due === date).length;
        return button(html`data-act="go" data-to="calendar/agenda/${date}"`, count ? count+' due' : fmtDate(date,'wd')+' '+pd(date).getDate());
      }
      case 'notes': return button(html`data-act="go" data-to="notes"`, nt(state.notes.length,'note','notes'));
      case 'queue': return button(html`data-act="edit-queue"`, focusQueue().length+' queued');
      case 'links': return button(html`data-act="go" data-to="bag/links"`, state.resources.length+' saved');
      case 'exams': {
        const exam = upcomingExams()[0];
        return button(html`data-act="go" data-to="exams"`, exam ? daysAway(diffDays(exam.date,today)) : 'Plan exam');
      }
      case 'bells': return button(html`data-act="go" data-to="day/bells"`, 'Lessons');
      case 'review': return button(html`data-act="go" data-to="day/review"`, 'Wrap up');
    }
  };
  return html`<div class="jump-row quick-day" role="group" aria-label="Today’s shortcuts">
    ${dayTools.map(tool)}
    <button class="edit-day-tools" data-act="edit-day-tools" title="Customize Today’s shortcuts" aria-label="Customize Today’s shortcuts">${icon('settings',17)}</button>
  </div>`;
}

function studyShelf() {
  const mistakes = quizMistakeCount();
  const notes = state.notes.slice().sort((a,b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt).slice(0,3);
  const due = dueCount();
  return html`<section class="card pad study-shelf" id="today-study" tabindex="-1">
    <div class="card-head"><h2 class="h2">Study tools</h2><a href="#/cards" class="btn sm ghost">Flashcards ${icon('right',14)}</a></div>
    <div class="shelf-links">
      ${due ? html`<button data-act="study" data-deck="">${icon('cards',19)}<span>Review ${nt(due, 'card', 'cards')}</span></button>`
        : html`<button data-act="new-card">${icon('cards',19)}Add flashcard</button>`}
      ${state.cards.length ? html`<button data-act="quiz-start">${icon('zap',19)}Test yourself</button>`
        : html`<a href="#/focus">${icon('timer',19)}Start focus</a>`}
    </div>
    ${mistakes ? html`<button class="shelf-note" data-act="quiz-mistakes">${icon('reset',16)}<span class="grow">Review ${nt(mistakes,'missed question','missed questions')}</span>${icon('right',16)}</button>` : ''}
    <div class="spread shelf-label"><a class="h3" href="#/notes">Notebook ${icon('right',14)}</a><button class="btn icon sm ghost" aria-label="New note" title="New note" data-act="new-note">${icon('plus',17)}</button></div>
    ${notes.length ? notes.map(n => html`<a class="shelf-note" href="#/notes/${encodeURIComponent(n.id)}">${icon('note',16)}
      <span class="grow trunc">${n.title || 'Untitled note'}</span>${n.pinned ? icon('pin',13) : ''}</a>`)
      : html`<button class="shelf-note" data-act="new-note">${icon('pen',16)}Write your first class note</button>`}
  </section>`;
}

VIEWS.today = {
  title: 'Today', icon: 'sun',
  render() {
    const today = todayStr();
    const agenda = agendaOn(today);
    const slot = todaySlot(agenda);
    const { tasks, blocks } = todayAssignments(today, agenda, slot.now);
    const soon = upcomingHomework(today, tasks);
    const session = !Timer.active() && slot.cur?.kind !== 'lesson' && !slot.tooShort ? todaySession(slot, { tasks, blocks }) : null;
    const showFinished = ui.finishedDate === today;
    const expanded = ui.expandedPlateDate === today;
    const doneToday = state.tasks.filter(x => x.status === 'done' && x.doneAt >= startOfDay());
    const focus = focusMinOn(today), goal = state.settings.dailyGoal;
    const exams = upcomingExams().slice(0, 3);
    const st = streak();
    const ws = weekStart(today);
    const week = [0, 1, 2, 3, 4, 5, 6].map(i => { const d = addDays(ws, i); return { d, min: focusMinOn(d) }; });
    const weekMax = Math.max(goal, ...week.map(w => w.min));

    const unplanned = filterTasks('unscheduled').length;
    const timetable = schoolClock(today,slot.now);
    const lesson = schoolSpotlight(timetable,slot);
    const nextSession = lesson || upNext(slot,session);
    const review = timetable.phase==='after' || (!timetable.next && !timetable.current && slot.now>=900);
    const firstRun = !state.lessons.length && !state.tasks.length && !state.exams.length && !state.notes.length && !state.cards.length && !state.events.length && !state.sessions.length;
    const phase = slot.now < 360 || slot.now >= 1200 ? 'night' : slot.now >= 1020 ? 'dusk' : 'day';
    const off = dayOff(today);

    return html`
    <div class="page-head today-head">
      <div>
        <div class="today-date">${fmtDate(today, 'long')}${st?html`<a href="#/insights" class="mobile-streak">${icon('flame',14)}${st}-day streak</a>`:''}</div>
        <h1 class="h1">${greeting()}<svg class="greeting-light" aria-hidden="true" viewBox="0 0 38 36"><path fill="currentColor" d="M14 5Q15 19 28 20Q15 22 14 35Q12 22 0 20Q12 19 14 5ZM30 0Q31 8 38 9Q31 10 30 18Q29 10 22 9Q29 8 30 0Z"/></svg></h1>
        ${off ? html`<span class="chip warn off-chip">${icon('sun', 12)}${t('No school today')}${off.name ? ` · ${off.name}` : ''}</span>` : ''}
      </div>
      <div class="row">
        ${st ? html`<a href="#/insights" class="chip streak" title="${t('Days in a row with study activity')}">${icon('flame', 14)}${st}-day streak</a>` : ''}
        <button class="btn" data-act="plan-day" title="Plan my week" aria-label="Plan my week">${icon('sparkles', 16)}${t('Plan my week')}</button>
      </div>
    </div>

    ${fileBackupBanner()}
    <div class="day-stage" data-scene="${currentScene()}" data-phase="${phase}">
        <section class="card orbit-card today-brief ${slot.now >= 360 && slot.now < 1080 ? 'daylight' : ''}" aria-label="${lesson?'School schedule':'Next study session'}">
          <button type="button" data-act="choose-scene" class="change-scene" aria-label="Change backdrop" title="Change backdrop">${icon('landscape',18)}</button>
          ${campusSky(phase)}
          ${nextSession || html`<div class="upnext stack class-brief">${nowPanel(agenda, slot)}</div>`}
        </section>
    </div>
    ${firstRun ? '' : todayShortcuts(agenda, slot, focus, goal)}
    <div class="today-grid">
      <div class="col day-main">
        ${queueBanner()}
        ${slot.next && !slot.cur && !slot.tooShort && !lesson ? html`<button class="next-mobile" data-act="${slot.next.kind === 'lesson' ? 'open-class' : 'edit-event'}" data-date="${today}" data-id="${slot.next.id}">
          ${icon('clock',17)}<span class="grow trunc"><b>${slot.next.start}</b> · ${slot.next.title}${slot.next.room ? ' · Room ' + slot.next.room : ''}</span>${icon('right',16)}
        </button>` : ''}
        ${firstRun ? html`<section class="card pad first-week">
           <h2 class="h2">Already have a timetable?</h2>
           <p class="small muted">Paste the week from your school, then check each lesson before adding it.</p>
           <button class="btn soft" data-act="paste-timetable">${icon('list',16)}Paste timetable</button>
         </section>` : html`<section class="card pad home-work">
          <div class="card-head">
            <h2 class="h2">Today’s tasks <span class="work-count">${tasks.length}</span></h2>
            ${tasks.length ? html`<button class="btn sm soft today-queue" data-act="edit-queue" aria-label="Study queue">${icon('queue',16)}${focusQueue().length?'Edit queue':'Study queue'}</button>`:''}
            <a class="btn sm ghost" href="#/tasks/today">View all${icon('arrow', 14)}</a>
          </div>
          ${tasks.length || doneToday.length ? html`<div class="work-meter" role="progressbar" aria-label="Today's tasks completed" aria-valuenow="${doneToday.length}" aria-valuemax="${Math.max(1,tasks.length + doneToday.length)}"><i style="width:${Math.round(100*doneToday.length/Math.max(1, tasks.length+doneToday.length))}%"></i></div>` : ''}
          ${tasks.length ? html`<div class="tasklist" id="plate-tasks">${(expanded ? tasks : tasks.slice(0, 8)).map(x => taskRow(x, { studyStart: blocks.get(x.id)?.start }))}</div>`
            : soon.tasks.length ? html`<p class="small muted today-clear">${icon('check', 15)}${doneToday.length ? 'All done for today' : 'Nothing due today'}</p>`
            : html`<div class="empty" style="padding:18px 10px"><b>${doneToday.length ? t('All done for today') : t('Nothing due today')}</b><p>${doneToday.length ? t('{n} finished. Enjoy the breathing room.', { n: nt(doneToday.length, 'task', 'tasks') }) : 'Add homework here or choose a work day in Tasks.'}</p></div>`}
          ${tasks.length > 8 ? html`<button class="btn sm ghost" data-act="expand-plate" aria-controls="plate-tasks" aria-expanded="${String(expanded)}">${expanded ? t('Show less') : t('Show {n} more', { n: tasks.length - 8 })}</button>` : ''}
          ${soon.tasks.length ? html`<div class="soon-work">
            <h3 class="h3">${soon.exact ? 'For' : 'By'} ${dayIn(soon.day)} <span class="work-count">${soon.tasks.length}</span></h3>
            <div class="tasklist" id="soon-tasks">${soon.tasks.slice(0, 6).map(x => taskRow(x))}</div>
            ${soon.tasks.length > 6 ? html`<button class="btn sm ghost" data-act="soon-all">Show ${soon.tasks.length - 6} more</button>` : ''}
          </div>` : ''}
          ${findTimeButton([...tasks, ...soon.ready])}
          ${doneToday.length ? html`<button class="finished-toggle" data-act="today-finished" aria-expanded="${String(showFinished)}" aria-controls="plate-finished">${icon('tasks', 16)}${doneToday.length} completed today ${icon('down', 14)}</button>
            <div id="plate-finished" ${showFinished ? '' : raw('hidden')}>${showFinished ? doneToday.map(task => taskRow(task)) : ''}</div>` : ''}
          <form class="quick inline" data-submit="inline-add" data-input="quick-parse" data-due="${today}" data-homework="yes" style="margin-top:12px">${icon('plus', 17)}<input name="q" aria-label="Add homework or a task" autocomplete="off" placeholder="${t('Add homework or a task…')}"><button class="btn icon sm primary" aria-label="Save task">${icon('arrow', 16)}</button></form>
          <div class="parsed" id="inline-parsed" data-keep></div>
        </section>`}

        ${review && !firstRun ? html`<a class="evening-link" href="#/day/review">${icon('dusk',22)}
          <span class="grow"><b>Get ready for ${dayIn(nextSchoolDay(today) || addDays(today, 1))}</b><small>Review unfinished work, notes and packing</small></span>${icon('right',17)}</a>`:''}
        ${unplanned ? html`<a class="arrange-work" href="#/tasks/unscheduled">${icon('inbox',18)}<span class="grow">${nt(unplanned,'task has no study time yet','tasks have no study time yet')}</span>Plan ${icon('right',15)}</a>` : ''}
        ${exams.length ? html`<section class="card pad">
          <div class="card-head"><h2 class="h2">${t('Exams ahead')}</h2><a class="btn sm ghost" href="#/exams">${t('All')}${icon('right', 14)}</a></div>
          <div class="col" style="gap:12px">${exams.map(e => {
            const d = diffDays(e.date, today), r = examReadiness(e);
            return html`<button class="row exam-jump" data-act="jump-exam" data-id="${e.id}">
              <div class="countdown ${d <= 3 ? 'hot' : ''}" style="--c:${subjColor(e.subjectId)}"><b class="num">${d}</b><span>${tn(d, 'day', 'days')}</span></div>
              <div class="grow"><div class="trunc" style="font-weight:600">${e.title}</div><div class="tiny faint">${subjectLabel(e.subjectId)} · ${fmtDate(e.date, 'short')}</div>
              ${r != null ? html`<div class="bar" style="margin-top:6px;--c:${subjColor(e.subjectId)}"><i style="width:${r}%"></i></div>` : ''}</div>
              ${r != null ? html`<span class="small num muted">${r}%</span>` : ''}
            </button>`; })}</div>
        </section>` : ''}
      </div>

      <div class="col day-aside">
        ${dailySchedule(today,slot)}
        ${firstRun ? '' : html`<section class="card pad today-goal">
          <div class="card-head"><h2 class="h2">Focus goal</h2><a class="btn sm ghost" href="#/insights">Insights ${icon('right', 14)}</a></div>
          <div class="row" style="gap:18px">
            ${dayOrbit(today)}
            <div class="grow">
              <div class="h2">${focus} <span class="small muted">/ ${goal} min today</span></div>
              <div class="bar" style="--c:var(--accent);margin:7px 0"><i style="width:${clamp(100*focus/goal,0,100)}%"></i></div>
              <div class="small muted">${focus>=goal ? 'Goal reached' : minsLabel(goal-focus) + ' left'} · ${fmtDur(sum(week,w=>w.min))} this week</div>
              <div class="weekbars">${week.map(w => html`<div class="${w.d === today ? 'on' : ''}" title="${fmtDate(w.d, 'short')}: ${fmtDur(w.min)}"><i style="height:${Math.max(6, Math.round(w.min / weekMax * 100))}%" class="${w.min >= goal ? 'hit' : ''} ${w.min ? '' : 'zero'}"></i><span>${wdName(dow(w.d), 'narrow')}</span></div>`)}</div>
            </div>
          </div>
        </section>

        ${studyShelf()}
        ${yearCard()}`}
        ${backupBanner()}

      </div>
    </div>`;
  },
};

ACT['today-finished'] = () => setUI(u => { u.finishedDate = u.finishedDate === todayStr() ? '' : todayStr(); });
ACT['today-schedule'] = () => {
  ui.dayBrowser = null;
  render();
  const schedule = $('#today-schedule');
  schedule.focus({ preventScroll: true });
  schedule.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
};
ACT['today-add-task'] = () => openQuickAdd('', { due: todayStr(), homework: true });
ACT['today-budget'] = el => setUI(u => {
  u.todaySession = { date: todayStr(), budget: Number(el.dataset.budget) };
});
ON.change['today-task'] = el => setUI(u => {
  const today = todayStr();
  u.todaySession = { ...(u.todaySession?.date === today ? u.todaySession : {}), date: today, taskId: el.value };
});
ACT['today-focus'] = el => {
  if (Timer.active()) { go('focus'); return; }
  const today = todayStr(), agenda = agendaOn(today), slot = todaySlot(agenda);
  const { task, fixed, minutes } = todaySession(slot, todayAssignments(today, agenda, slot.now));
  const blockId = fixed ? slot.cur.id : '';
  if (slot.cur?.kind === 'lesson' || slot.tooShort || task?.id !== el.dataset.id ||
      minutes !== +el.dataset.minutes || blockId !== (el.dataset.block || '')) {
    requestRender();
    toast(t('Your schedule changed. Review the current session.'));
    return;
  }
  Timer.requestFocus({ flow: false, taskId: task.id, blockId, minutes });
};
ACT['focus-task'] = el => Timer.requestFocus({ taskId: el.dataset.id });
ACT['plan-day'] = () => { go('calendar'); openAutoPlan(); };
ON.submit['inline-add'] = (form, e) => {
  e.preventDefault();
  const inp = form.querySelector('input'); if (!inp.value.trim()) return;
  const fields = quickTaskFields(inp.value, inlineDefaults(form)); if (!fields.title) return;
  const task = newTask(fields);
  commit(s => { s.tasks.push(task); });
  inp.value = '';
  ON.input['quick-parse'](form);
  // From Today, say where homework went when it belongs to a later class.
  if (route.view === 'today' && fields.due > todayStr()) toast(t('Added for {day}', { day: dayIn(fields.due) }), {
    kindOf: 'added', action: 'Make it today', onAction: () => commit(s => { const x = byId(s.tasks, task.id); if (x) setTaskField(x, 'due', todayStr()); }) });
};
function inlineDefaults(form) {
  const { due, subject, project, exam, homework } = form.dataset, d = {};
  if (due) d.due = due;
  if (subject) d.subjectId = subject;
  if (project) d.projectId = project;
  if (exam) d.examId = exam;
  d.homework = homework === 'yes' || (!due && !project && !exam);
  return d;
}
ACT['soon-all'] = () => { ui.tasks.filter = 'week'; go('tasks'); };
