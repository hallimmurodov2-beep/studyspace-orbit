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
  const g = h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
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
      ${cur.kind === 'lesson' ? html`<button class="btn sm soft now-hw" data-act="open-class" data-id="${cur.id}" data-date="${todayStr()}">${icon('edit', 14)}${t('Write down the homework')}</button>` : ''}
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
  const tasks = fixed ? [linked] : assignments.tasks.filter(task => {
    const block = assignments.blocks.get(task.id);
    return dueOrPlannedToday(task, today) || (block && toMin(block.end) <= slot.now);
  });
  const logged = new Map();
  for (const session of state.sessions) logged.set(session.taskId, (logged.get(session.taskId) || 0) + session.min);
  const remaining = task => Math.max(0, (task.est || 0) - (logged.get(task.id) || 0));
  // When the student chooses a time budget, look for something finishable among
  // tasks with the same urgency. An approaching deadline keeps precedence.
  const urgency = task => isOverdue(task) ? 0 : task.due === today ? 1 : 2;
  if (choice.budget) tasks.sort((a, b) => {
    const fits = task => remaining(task) > 0 && remaining(task) <= budget;
    return urgency(a) - urgency(b) || Number(fits(b)) - Number(fits(a));
  });
  const task = tasks.find(item => item.id === choice.taskId) || tasks[0];
  const left = task ? remaining(task) : 0;
  return { task, tasks, fixed, left, logged: task ? logged.get(task.id) || 0 : 0,
    minutes: Math.min(budget, left || Infinity), budget: choice.budget || state.settings.focusMin };
}
function upNext(slot, session) {
  const { cur, tooShort } = slot;
  if (Timer.active()) {
    const tk = byId(state.tasks, state.timer.taskId);
    const label = state.timer.status === 'paused' ? t('Paused') : Timer.isFocus() ? t('In focus') : t('On a break');
    return html`<div class="upnext live">
      <div class="grow"><div class="eyebrow">${label}</div><div class="h3 trunc">${Timer.isFocus() ? (tk ? tk.title : t('Open focus')) : t('Break timer')}</div></div>
      ${state.timer.status === 'paused' ? html`<button class="btn primary" data-act="timer-toggle">${icon('play',14)}${t('Resume timer')}</button>` : ''}
      <button class="btn ${state.timer.status === 'paused' ? 'soft' : 'primary'}" data-act="go" data-to="focus" aria-label="${t('Return to timer')}">${icon('timer', 16)}<span data-clock class="num">${Timer.clock()}</span></button>
    </div>`;
  }
  // The adjoining Now panel already shows the class action or the imminent commitment.
  if (cur?.kind === 'lesson' || tooShort) return '';
  const { task, tasks, fixed, left, logged, minutes, budget } = session;
  if (!task) {
    const cards = dueCount();
    return html`<div class="upnext stack session-empty">
      <h2 class="h2">${cards ? nt(cards, 'flashcard ready to review', 'flashcards ready to review') : t('No tasks for today')}</h2>
      <div>${cards ? html`<button class="btn primary" data-act="study" data-deck="">${icon('cards', 16)}Review flashcards</button>`
        : html`<button class="btn soft" data-act="today-add-task">${icon('plus', 16)}Add a task</button>`}</div>
    </div>`;
  }
  const why = fixed ? t('Scheduled now') : isOverdue(task) ? t('Overdue') : task.due === todayStr() ? t('Due today') : task.status === 'doing' ? t('In progress') : task.planned === todayStr() ? t('Planned today') : t('On today’s schedule');
  const step = task.steps.find(item => !item.done && item.title);
  const lengths = [...new Set([10, state.settings.focusMin, 45])].sort((a,b) => a - b);
  return html`<div class="upnext stack session-pick">
    <div class="session-heading"><span class="session-label">${icon('timer',15)}Your next session</span>
      <span class="session-reason">${why}</span></div>
    <button class="upnext-open" data-act="open-task" data-id="${task.id}"><span class="upnext-title">${task.title}</span></button>
    <div class="session-meta">${task.subjectId ? subjChip(task.subjectId) : ''}
      ${left ? html`<span>${fmtDur(left)} ${logged ? 'remaining' : 'estimated'}</span>` : logged ? html`<span>${fmtDur(logged)} logged</span>` : ''}</div>
    ${step ? html`<div class="session-step">${icon('list', 15)}<span>Next step · ${step.title}</span></div>` : ''}
    <div class="session-budget" role="group" aria-label="Time available for this session">
      <span>Time available</span><div class="budget-options">
      ${lengths.map(n => html`<button type="button" data-act="today-budget" data-budget="${n}" aria-pressed="${String(budget === n)}">${n} min</button>`)}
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
    const live = isToday && toMin(a.start) <= now && now < toMin(a.end), past = isToday && toMin(a.end) <= now;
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

VIEWS.today = {
  title: 'Today', icon: 'sun',
  render() {
    const today = todayStr();
    const agenda = agendaOn(today);
    const slot = todaySlot(agenda);
    const { tasks, blocks } = todayAssignments(today, agenda, slot.now);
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
    const nLessons = agenda.filter(a => a.kind === 'lesson').length;
    const parts = [nLessons && nt(nLessons, 'class', 'classes'), tasks.length && nt(tasks.length, 'task', 'tasks')].filter(Boolean);
    const off = dayOff(today);

    return html`
    <div class="page-head today-head">
      <div>
        <div class="only-m today-date">${fmtDate(today, 'long')}</div>
        <h1 class="h1">${greeting()}</h1>
        <div class="sub">${off ? html`<span class="chip warn off-chip">${icon('sun', 12)}${t('No school today')}${off.name ? ` · ${off.name}` : ''}</span> ` : ''}${parts.length ? parts.join('  ·  ') + ' today' : off ? '' : t('You’re all caught up for today.')}</div>
      </div>
      <div class="row">
        ${st ? html`<span class="chip streak" title="${t('Days in a row with study activity')}">${icon('flame', 14)}${nt(st, 'day streak', 'day streak')}</span>` : ''}
        <button class="btn" data-act="plan-day">${icon('sparkles', 16)}${t('Plan my week')}</button>
      </div>
    </div>

    ${fileBackupBanner()}
    <section class="card orbit-card today-brief">
      ${upNext(slot, session)}
      <div class="today-context">${dayOrbit(today)}${nowPanel(agenda, slot, session?.task?.id)}</div>
    </section>
    <div class="today-grid">
      <div class="col" style="gap:18px">

        <section class="card pad">
          <div class="card-head">
            <h2 class="h2">Today’s tasks</h2>
            <a class="btn sm ghost" href="#/tasks/today">${t('View all')}${icon('right', 14)}</a>
          </div>
          ${tasks.length ? html`<div class="tasklist" id="plate-tasks">${(expanded ? tasks : tasks.slice(0, 8)).map(x => taskRow(x, { studyStart: blocks.get(x.id)?.start }))}</div>`
            : html`<div class="empty" style="padding:18px 10px"><b>${doneToday.length ? t('All done for today') : t('Nothing due today')}</b><p>${doneToday.length ? t('{n} finished. Enjoy the breathing room.', { n: nt(doneToday.length, 'task', 'tasks') }) : t('Add what is on your mind — it takes two seconds.')}</p></div>`}
          ${tasks.length > 8 ? html`<button class="btn sm ghost" data-act="expand-plate" aria-controls="plate-tasks" aria-expanded="${String(expanded)}">${expanded ? t('Show less') : t('Show {n} more', { n: tasks.length - 8 })}</button>` : ''}
          ${doneToday.length ? html`<button class="finished-toggle" data-act="today-finished" aria-expanded="${String(showFinished)}" aria-controls="plate-finished">${icon('tasks', 16)}${doneToday.length} completed today ${icon('down', 14)}</button>
            <div id="plate-finished" ${showFinished ? '' : raw('hidden')}>${showFinished ? doneToday.map(task => taskRow(task)) : ''}</div>` : ''}
          <form class="quick inline" data-submit="inline-add" data-due="${today}" style="margin-top:12px">${icon('plus', 17)}<input name="q" aria-label="Add a task for today" autocomplete="off" placeholder="${t('Add a task for today…')}"><button class="btn icon sm primary" aria-label="Save task">${icon('arrow', 16)}</button></form>
        </section>

        ${exams.length ? html`<section class="card pad">
          <div class="card-head"><h2 class="h2">${t('Exams ahead')}</h2><a class="btn sm ghost" href="#/exams">${t('All')}${icon('right', 14)}</a></div>
          <div class="col" style="gap:12px">${exams.map(e => {
            const d = diffDays(e.date, today), r = examReadiness(e);
            return html`<a class="row" href="#/exams" style="gap:12px">
              <div class="countdown ${d <= 3 ? 'hot' : ''}" style="--c:${subjColor(e.subjectId)}"><b class="num">${d}</b><span>${tn(d, 'day', 'days')}</span></div>
              <div class="grow"><div class="trunc" style="font-weight:600">${e.title}</div><div class="tiny faint">${subjectLabel(e.subjectId)} · ${fmtDate(e.date, 'short')}</div>
              ${r != null ? html`<div class="bar" style="margin-top:6px;--c:${subjColor(e.subjectId)}"><i style="width:${r}%"></i></div>` : ''}</div>
              ${r != null ? html`<span class="small num muted">${r}%</span>` : ''}
            </a>`; })}</div>
        </section>` : ''}
      </div>

      <div class="col" style="gap:18px">
        <section class="card pad today-goal">
          <div class="card-head"><h2 class="h2">Focus goal</h2><a class="btn sm ghost" href="#/insights">Insights ${icon('right', 14)}</a></div>
          <div class="row" style="gap:18px">
            ${ring(focus / goal, 92, 9, 'url(#orbitGrad)', html`<div><div class="big-num" style="font-size:22px">${focus}</div><div class="tiny faint">/ ${goal} ${t('min')}</div></div>`)}
            <div class="grow">
              <div class="h2">${focus >= goal ? t('Goal reached') : focus ? t('{n} to go', { n: minsLabel(goal - focus) }) : minsLabel(goal) + ' to go'}</div>
              <div class="small muted">${t('This week')}: <b class="num" style="color:var(--text)">${fmtDur(sum(week, w => w.min))}</b></div>
              <div class="weekbars">${week.map(w => html`<div class="${w.d === today ? 'on' : ''}" title="${fmtDate(w.d, 'short')}: ${fmtDur(w.min)}"><i style="height:${Math.max(6, Math.round(w.min / weekMax * 100))}%" class="${w.min >= goal ? 'hit' : ''} ${w.min ? '' : 'zero'}"></i><span>${wdName(dow(w.d), 'narrow')}</span></div>`)}</div>
            </div>
          </div>
        </section>

        <section class="card pad" id="today-schedule" tabindex="-1">
          <div class="card-head"><h2 class="h2">${t('Schedule')}</h2><a class="btn sm ghost" href="#/calendar">${t('Week')}${icon('right', 14)}</a></div>
          ${agendaList(agenda, today)}
        </section>
        ${yearCard()}
        ${backupBanner()}

      </div>
    </div>`;
  },
};

ACT['today-finished'] = () => setUI(u => { u.finishedDate = u.finishedDate === todayStr() ? '' : todayStr(); });
ACT['today-schedule'] = () => {
  const schedule = $('#today-schedule');
  schedule.focus({ preventScroll: true });
  schedule.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
};
ACT['today-add-task'] = () => openQuickAdd('', { due: todayStr() });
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
  const d = {};
  if (form.dataset.due) d.due = form.dataset.due;
  if (form.dataset.subject) d.subjectId = form.dataset.subject;
  if (form.dataset.project) d.projectId = form.dataset.project;
  if (form.dataset.exam) d.examId = form.dataset.exam;
  const p = parseQuick(inp.value); if (!p.title) return;
  commit(s => { s.tasks.push(newTask({ ...d, title: p.title, due: p.due || d.due || '', est: p.est, priority: p.priority, subjectId: p.subjectId || d.subjectId || '', repeat: p.repeat })); });
  inp.value = '';
};
