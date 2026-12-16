'use strict';
/* ───────────── Calendar: agenda, month, week time-grid, drag to plan, auto-planner ───────────── */

const HOUR_H = 54, SNAP = 15;
const calSpan = () => (innerWidth < 640 || ui.cal.single ? 1 : innerWidth < 1000 ? 3 : 7);
const calStartHour = () => clamp(state.settings.dayStart, 0, 12);
const calEndHour = () => clamp(state.settings.dayEnd, 16, 24);
const snapMin = m => Math.round(m / SNAP) * SNAP;

function layoutDay(items) {
  const evs = items.map(i => ({ ...i, s: toMin(i.start), e: Math.max(toMin(i.end), toMin(i.start) + 20) })).sort((a, b) => a.s - b.s || b.e - a.e);
  const out = []; let cluster = [], clusterEnd = -1;
  const flush = () => {
    const cols = [];
    for (const ev of cluster) { let c = cols.findIndex(end => end <= ev.s); if (c < 0) { c = cols.length; cols.push(0); } cols[c] = ev.e; ev.col = c; }
    for (const ev of cluster) { ev.cols = cols.length; out.push(ev); }
    cluster = []; clusterEnd = -1;
  };
  for (const ev of evs) { if (cluster.length && ev.s >= clusterEnd) flush(); cluster.push(ev); clusterEnd = Math.max(clusterEnd, ev.e); }
  flush();
  return out;
}

function calColumn(date) {
  const h0 = calStartHour() * 60, h1 = calEndHour() * 60;
  const px = m => ((clamp(m, h0, h1) - h0) / 60 * HOUR_H).toFixed(1);
  const isToday = date === todayStr(), now = nowMin();
  const items = layoutDay(agendaOn(date).filter(a => toMin(a.end) > h0 && toMin(a.start) < h1));
  return html`<div class="cal-col ${isToday ? 'today' : ''}" data-date="${date}" data-act="cal-tap">
    ${items.map(a => {
      const top = px(a.s), height = Math.max(18, px(a.e) - top - 2);
      const past = date < todayStr() || (isToday && a.e <= now);
      const subject = subjectOf(a.subjectId);
      const caption = subject && a.kind === 'event' ? (subject.shortName || subject.name) + ' · ' + a.title : a.title;
      const description = `${caption} · ${a.start}–${a.end}${a.room ? ' · ' + a.room : ''}`;
      return html`<button type="button" title="${description}" aria-label="${fmtDate(date,'long')} · ${description}" class="cal-ev ${a.kind} ${a.done ? 'done' : ''} ${past ? 'past' : ''} ${height < 34 ? 'tiny-ev' : ''}" data-key="ev-${a.id}" data-id="${a.id}" data-kind="${a.kind}" data-act="${a.kind === 'event' ? 'edit-event' : 'edit-lesson'}"
        style="top:${top}px;height:${height}px;left:calc(${(a.col / a.cols * 100).toFixed(2)}% + 2px);width:calc(${(100 / a.cols).toFixed(2)}% - 4px);--c:${a.subjectId ? subjColor(a.subjectId) : 'var(--accent)'}">
        <b>${subject && a.kind === 'lesson' ? subjectLabel(subject.id) : html`${subject ? icon(subject.icon || 'book', 13) : ''}<span class="trunc">${a.title}</span>`}</b>
        <span class="num">${a.start}–${a.end}<span class="cal-context">${a.room ? ` · ${a.room}` : ''}${subject && a.kind === 'event' ? ' · ' + (subject.shortName || subject.name) : ''}</span></span>
        ${a.kind === 'event' ? html`<i class="cal-resize"></i>` : ''}
      </button>`; })}
    ${isToday && now > h0 && now < h1 ? html`<div class="cal-now" style="top:${px(now)}px"></div>` : ''}
  </div>`;
}

function calAllDay(date) {
  const exams = state.exams.filter(e => e.date === date);
  const due = sortTasks(state.tasks.filter(x => x.due === date)), off = dayOff(date);
  if (!exams.length && !due.length && !off) return html`<div class="cal-all"></div>`;
  const expanded = ui.cal.expandedDue.has(date);
  const pill = x => html`<button class="cal-pill ${x.status === 'done' ? 'done' : ''}" data-key="due-${x.id}" data-act="open-task" data-id="${x.id}" title="${[subjName(x.subjectId), x.title].filter(Boolean).join(' · ')}" style="--c:${subjColor(x.subjectId)}">${icon(subjectOf(x.subjectId)?.icon || 'tasks', 12)}<span class="trunc">${x.title}</span></button>`;
  return html`<div class="cal-all">
    ${off ? html`<span class="cal-pill off" title="${off.name || t('No school')}">${icon('sun', 12)}<span class="trunc">${off.name || t('No school')}</span></span>` : ''}
    ${exams.map(e => html`<button class="cal-pill exam" type="button" data-act="cal-exam" data-exam="${e.id}" style="--c:${subjColor(e.subjectId)}">${icon('exam', 12)}<span class="trunc">${e.title}</span></button>`)}
    ${due.slice(0, 3).map(pill)}
    ${due.length > 3 ? html`<button type="button" class="cal-more" data-act="cal-more-due" data-date="${date}" aria-label="${t(expanded ? 'Show fewer deadlines for {d}' : 'Show {n} more deadlines for {d}', { n: due.length - 3, d: fmtDate(date, 'long') })}" aria-expanded="${String(expanded)}" aria-controls="more-due-${date}">${expanded ? t('Show less') : t('+{n} more', { n: due.length - 3 })}</button>
      <div class="cal-extra" id="more-due-${date}" ${expanded ? '' : raw('hidden')}>${expanded ? due.slice(3).map(pill) : ''}</div>` : ''}
  </div>`;
}

/* Month groups the workload by calendar date. Keep a linked block and its
   assignment's deadline visible even when both fall on the same day. */
function shiftCalMonth(date, delta, n = pd(date).getDate()) {
  const d = pd(date);
  d.setMonth(d.getMonth() + delta, 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(n, last));
  return validCalendarDate(ymd(d)) ? ymd(d) : date;
}

function calendarMonth(anchor) {
  const month = anchor.slice(0,7), first = month + '-01', start = weekStart(first);
  const n = new Date(pd(first).getFullYear(), pd(first).getMonth()+1, 0).getDate();
  const count = Math.ceil((dow(first) - 1 + n) / 7) * 7;
  const due = groupBy(openTasks(), x => x.due);
  const exams = groupBy(state.exams, x => x.date);
  const study = groupBy(state.events, x => x.date);
  const days = Array.from({length:count}, (_, i) => {
    const date = addDays(start, i), blocks = study.get(date) || [];
    return {
      date, adjacent: !date.startsWith(month), off: dayOff(date),
      tasks: due.get(date) || [], exams: exams.get(date) || [],
      minutes: sum(blocks, e => Math.max(0,toMin(e.end)-toMin(e.start))),
    };
  });
  const visible = days.filter(day => !day.adjacent);
  return {
    days, selected: days.find(day => day.date === anchor),
    minutes: sum(visible,d => d.minutes), exams: sum(visible,d => d.exams.length),
    tasks: sum(visible,d => d.tasks.length),
  };
}

function monthDay(day, selected, today) {
  const { date, adjacent, off, tasks, exams, minutes } = day;
  const label = [fmtDate(date, {weekday:'long',day:'numeric',month:'long',year:'numeric'}),
    off && (off.name || 'No school'), exams.length && nt(exams.length, 'exam', 'exams'),
    tasks.length && nt(tasks.length,'task due','tasks due'), minutes && fmtDur(minutes) + ' booked'].filter(Boolean).join(', ');
  const subject = exams.length === 1 && subjectOf(exams[0].subjectId);
  const examLabel = exams.length > 1 ? nt(exams.length,'exam','exams') : subject?.shortName || subject?.name || exams[0]?.title || 'Exam';
  return html`<button class="month-day ${adjacent ? 'adjacent' : ''} ${off ? 'holiday' : ''}" type="button"
    data-date="${date}" data-act="month-select" data-keydown="month-keys" tabindex="${selected ? 0 : -1}"
    aria-label="${label}" title="${label}" aria-controls="month-detail" aria-pressed="${String(selected)}" ${date === today ? raw('aria-current="date"') : ''}>
    <span class="month-date"><b class="num">${pd(date).getDate()}</b>${off ? icon('sun',14) : ''}</span>
    <span class="month-entries" aria-hidden="true">
      ${exams.length ? html`<span class="m-exam">${icon('exam',13)}<span class="trunc">${examLabel}</span></span>` : ''}
      ${tasks.length ? html`<span class="m-due">${icon('tasks',13)}${tasks.length} due</span>` : ''}
      ${minutes ? html`<span class="m-study">${icon('clock',13)}${fmtDur(minutes)}</span>` : ''}
    </span>
  </button>`;
}

function monthDetails(day) {
  const {date, off} = day;
  const agenda = agendaOn(date), blocks = agenda.filter(x => x.kind === 'event');
  const classes = agenda.filter(x => x.kind === 'lesson');
  const booked = new Set(blocks.filter(b => !b.done).map(b => b.taskId));
  const planned = sortTasks(openTasks().filter(x => x.planned === date && x.due !== date && !booked.has(x.id)));
  const due = sortTasks(day.tasks);
  const hasWork = !!(day.exams.length || due.length || planned.length || blocks.length);
  const showClasses = !hasWork || ui.cal.expandedClasses === date;
  const row = (x, action, ic, info) => html`<button type="button" data-key="month-${date}-${action}-${x.id}" class="month-item" data-date="${date}" data-id="${x.id}" data-act="${action}" style="--c:${subjColor(x.subjectId)}">
    <span class="month-glyph">${icon(ic,16)}</span>
    <span class="grow"><b>${x.title}</b><small>${info.filter(Boolean).join(' · ')}</small></span>${icon('right',14)}
  </button>`;
  const tasks = (items, title) => items.length ? html`<h4 class="h3">${title}</h4>
    ${items.map(x => row(x,'open-task',subjectOf(x.subjectId)?.icon || 'tasks',
       [subjName(x.subjectId),x.est && fmtDur(x.est),x.due && x.due !== date && 'Due ' + fmtDate(x.due),isOverdue(x) && 'Overdue']))}` : '';
  return html`<section id="month-detail" class="month-detail card" aria-label="Selected day">
    <div class="spread">
      <h3 class="h2" aria-live="polite" aria-atomic="true">${fmtDate(date,'long')}</h3>
      <button class="btn sm primary" data-act="month-add" data-date="${date}" aria-haspopup="menu" aria-label="Add to ${fmtDate(date,'long')}">${icon('plus',15)}Add</button>
    </div>
    <div class="month-links">
      <button data-act="cal-view" data-view="single" data-date="${date}">${icon('calendar',16)}View day</button>
      <a href="#/bag/${date}">${icon('bag',16)}Pack bag</a>
    </div>
    <div data-key="month-detail-${date}">
      ${off ? html`<p class="month-break">${icon('sun',16)}${off.name || 'No school'}</p>` : ''}
      ${day.exams.length ? html`<h4 class="h3">Exams</h4>${day.exams.map(x => row(x,'jump-exam','exam',[x.time,subjName(x.subjectId),x.room]))}` : ''}
      ${tasks(due, 'Due this day')}
      ${tasks(planned, 'Planned tasks')}
      ${blocks.length ? html`<h4 class="h3">Study blocks</h4>${blocks.map(x => row(x,'edit-event',x.done ? 'check' : 'timer',[x.start + '–' + x.end,subjName(x.subjectId),x.done && 'Done']))}` : ''}
      ${classes.length ? html`<h4 class="h3">${!hasWork ? 'Classes' :
        html`<button data-act="month-classes" data-date="${date}" aria-expanded="${String(showClasses)}" aria-controls="month-classes" class="spread">${nt(classes.length,'class','classes')}${icon(showClasses ? 'up':'down',16)}</button>`}</h4>
        <div id="month-classes" ${showClasses ? '' : raw('hidden')}>${classes.map(x => row(x,'open-class',subjectOf(x.subjectId)?.icon || 'book',[x.start+'–'+x.end,x.room && 'Room '+x.room]))}</div>` : ''}
      ${!classes.length && !hasWork ?
        html`<div class="month-empty">${icon('calendar',26)}<strong>Nothing scheduled</strong>Choose Add to plan a study block, homework or an exam.</div>` : ''}
    </div>
  </section>`;
}

function monthView(model, today) {
  return html`<div class="cal-month">
    <section class="month-overview card">
      <div class="month-weekdays" aria-hidden="true">${WD_KEYS.map(k => html`<span>${wdName(k,'short')}</span>`)}</div>
      <div class="month-grid" role="group" aria-label="Month dates. Use the arrow keys to explore days and Page Up or Page Down to change months.">
        ${model.days.map(day => monthDay(day, day === model.selected, today))}
      </div>
      <div class="month-key">
        <span class="m-exam">Exam</span><span class="m-due">Due</span><span class="m-study">Study</span>
        <span class="m-off">${icon('sun',14)}Day off</span>
      </div>
    </section>
    ${monthDetails(model.selected)}
  </div>`;
}

/* The agenda starts on the chosen date, even in the middle of a school week.
   A booked work session takes the place of an untimed plan, never a deadline. */
function calendarAgenda(anchor) {
  const tasks = openTasks();
  const dates = Array.from({length:7}, (_,i) => addDays(anchor,i)).filter(validCalendarDate);
  const days = dates.map(date => {
    const exams = state.exams.filter(e => e.date === date);
    const blocks = eventsOn(date);
    const booked = new Set(blocks.filter(b => !b.done).map(b => b.taskId));
    const due = sortTasks(tasks.filter(x => x.due === date));
    const planned = sortTasks(tasks.filter(x => x.planned === date && x.due !== date && !booked.has(x.id)));
    const minutes = sum(blocks,b => Math.max(0,toMin(b.end)-toMin(b.start)));
    return {date, exams, blocks, due, planned, minutes, lessons:lessonsOn(date), off:dayOff(date), cancelled:cancelledOn(date)};
  });
  return {days, tasks:sum(days,d => d.due.length), exams:sum(days,d => d.exams.length), minutes:sum(days,d => d.minutes)};
}

function agendaRange(start, end) {
  const withYear = date => fmtDate(date,{day:'numeric',month:'short',year:'numeric'}).replaceAll(' ','\u00a0');
  if (start === end) return withYear(end);
  if (start.slice(0,4) !== end.slice(0,4)) return withYear(start)+' – '+withYear(end);
  return (start.slice(0,7) === end.slice(0,7) ? pd(start).getDate() : fmtDate(start))+'–'+withYear(end);
}

function agendaDay(day, today, deadlines) {
  const {date, off, lessons, blocks, exams, cancelled, due, planned} = day;
  const title = fmtDate(date,'long');
  const heading = date === today ? 'Today' : date === addDays(today,1) ? 'Tomorrow' : fmtDate(date,'wdlong');
  const now = date === today ? nowMin() : -1;
  const task = x => ({
    item:x, action:'open-task', label:x.due === date ? 'Due' : 'Plan', title:x.title,
    meta:[subjName(x.subjectId), x.est && fmtDur(x.est), x.due && x.due !== date && 'Due '+fmtDate(x.due), isOverdue(x) && 'Overdue'],
  });
  // A timed exam can replace a class. Show one time slot with its actual room
  // and let the student reach both the exam and the dated class sheet.
  const rows = [
    ...due.map(task),
    ...exams.map(e => {
      const lesson = lessons.find(l => l.exam === e), room = e.room || lesson?.room;
      return {item:e, action:'jump-exam', lesson, start:e.time, end:lesson?.end, label:'Exam', title:e.title, glyph:'exam',
        meta:[e.time && 'Exam', subjName(e.subjectId), room && 'Room '+room, lesson?.was && 'Replaces '+subjName(lesson.was)]};
    }),
  ];
  if (!deadlines) rows.push(
    ...planned.map(task),
    ...lessons.filter(l => !l.exam).map(l => ({
      item:l, action:'open-class', start:l.start, end:l.end, title:subjName(l.subjectId) || 'Class',
      meta:[l.room ? 'Room '+l.room : 'Class', l.was && 'Replaces '+subjName(l.was)],
    })),
    ...blocks.map(b => {
      const linked = byId(state.tasks,b.taskId);
      const subjectId = b.subjectId || linked?.subjectId;
      return {item:b, action:'edit-event', start:b.start, end:b.end, title:b.title || linked?.title || subjName(subjectId) || 'Study block',
        glyph:b.done ? 'check' : 'timer', meta:['Study block',subjName(subjectId),b.done && 'Done']};
    }),
  );
  rows.sort((a,b) => (a.start || '').localeCompare(b.start || ''));
  return html`<section class="card agenda-day" id="agenda-${date}" aria-labelledby="agenda-title-${date}">
    <div class="agenda-head">
      <h3 id="agenda-title-${date}">
        <button type="button" data-act="cal-view" data-view="single" data-date="${date}" aria-label="View day, ${title}" title="View day">
          <span>${heading}<small>${fmtDate(date)}</small></span>${icon('right',16)}
        </button>
      </h3>
      <a href="#/bag/${date}" title="Pack bag" aria-label="Pack bag for ${title}">${icon('bag',17)}<span>Pack bag</span></a>
      <button class="btn sm soft" type="button" data-act="month-add" data-date="${date}" aria-label="Add to ${title}" aria-haspopup="menu">${icon('plus',16)}Add</button>
    </div>
    ${off ? html`<div class="agenda-change">${icon('sun',16)}${off.name || 'No school'}</div>` : ''}
    ${!deadlines && cancelled.length ? html`<div class="agenda-change">${icon('bell',16)}
      <span>Cancelled · ${cancelled.map(l => subjName(l.subjectId) || 'Class').join(', ')}</span>
      <button class="linkbtn" data-act="diary-restore" data-date="${date}" aria-label="Restore cancelled classes on ${title}">Restore</button></div>` : ''}
    ${rows.map(({item, action, start, end, title, meta, label, glyph, lesson}) => {
      const active = start && end && !item.done && toMin(start) <= now && now < toMin(end);
      return html`<div class="agenda-row ${active ? 'live' : ''}" data-key="ag-${date}-${action}-${item.id}" data-kind="${action}" style="--c:${subjColor(item.subjectId)}">
        <button type="button" class="agenda-main" data-act="${action}" data-date="${date}" data-id="${item.id}">
          <span class="agenda-hour num">${start || label}${end ? html`<small>${end}</small>` : ''}</span>
          <span class="agenda-glyph">${icon(glyph || subjectOf(item.subjectId)?.icon || 'book',17)}</span>
          <span class="agenda-copy"><b>${title}</b><small>${[active && 'Now',...meta].filter(Boolean).join(' · ')}</small></span>
          ${action !== 'open-task' && !lesson ? icon('right',16) : ''}
        </button>
        ${action === 'open-task' ? html`<button type="button" class="agenda-complete" data-act="toggle-task" data-id="${item.id}" aria-label="Complete ${title}" title="Complete task">
          <span class="check p${item.priority}">${icon('check',13)}</span></button>` : ''}
        ${lesson ? html`<button type="button" class="btn icon ghost" data-act="open-class" data-date="${date}" data-id="${lesson.id}" aria-label="Class details, ${subjName(lesson.subjectId)} at ${start}" title="Class details">${icon('book',16)}</button>` : ''}
      </div>`;
    })}
    ${!rows.length ? html`<p class="agenda-empty">${deadlines ? 'No deadlines or exams' : 'Nothing scheduled'}</p>` : ''}
  </section>`;
}

function agendaView({days}, today) {
  const deadlines = !!ui.cal.deadlines;
  return html`<div class="cal-agenda">
    <nav class="card agenda-index" aria-label="Agenda">
      <div class="agenda-filters" role="group" aria-label="Show in agenda">
        <button type="button" data-act="agenda-filter" data-scope="all" aria-pressed="${String(!deadlines)}">All</button>
        <button type="button" data-act="agenda-filter" data-scope="due" aria-pressed="${String(deadlines)}">Due &amp; exams</button>
      </div>
      <div class="agenda-dates">${days.map(({date,due,exams,minutes,lessons,planned,off}) => {
        const summary = [due.length && due.length+' due', exams.length && nt(exams.length,'exam','exams')].filter(Boolean).join(' · ');
        const other = [lessons.length && nt(lessons.length,'class','classes'), minutes && fmtDur(minutes)+' booked'].filter(Boolean).join(' · ');
        const fallback = planned.length ? planned.length+' planned' : off ? 'No school' : 'Nothing scheduled';
        const info = summary || (deadlines ? 'No deadlines' : other || fallback);
        return html`<button type="button" data-act="agenda-jump" data-date="${date}" aria-controls="agenda-${date}"
          aria-label="Jump to ${fmtDate(date,'long')}, ${info}" ${date === today ? raw('aria-current="date"') : ''}>
          <span class="agenda-number num">${pd(date).getDate()}</span>
          <span class="agenda-weekday">${fmtDate(date,'wdlong')}</span><span class="agenda-abbr">${fmtDate(date,'wd')}</span>
          <small>${info}</small>
          <span class="agenda-dots" aria-hidden="true">${due.length ? html`<i></i>` : ''}${exams.length ? html`<i class="exam"></i>` : ''}</span>
        </button>`;
      })}</div>
    </nav>
    <div class="agenda-days">${days.map(day => agendaDay(day,today,deadlines))}</div>
  </div>`;
}

// The top date follows the list. Near the end, several dates can fit on
// screen at once, so favour the one the student deliberately jumped to.
function markAgendaDate() {
  const index = $('.agenda-index');
  if (!index) return;
  const top = Math.max($('.topbar').getBoundingClientRect().bottom,
    index.offsetWidth === index.parentElement.clientWidth ? index.getBoundingClientRect().bottom : 0);
  const days = $$('.agenda-day');
  const focused = document.activeElement?.closest('.agenda-head h3')?.getBoundingClientRect();
  const current = focused && focused.top >= top && focused.bottom <= innerHeight
    ? document.activeElement.closest('.agenda-day')
    : days.find(day => day.getBoundingClientRect().bottom > top + 40);
  for (const button of $$('[data-act=agenda-jump]',index)) {
    button.toggleAttribute('data-reading', button.getAttribute('aria-controls') === current?.id);
  }
}
window.addEventListener('scroll', () => {
  if (route.view === 'calendar' && ui.cal.agenda) markAgendaDate();
}, {passive:true});

ACT['agenda-filter'] = el => {
  setUI(u => { u.cal.deadlines = el.dataset.scope === 'due'; });
  const agenda = $('.cal-agenda');
  if (agenda.getBoundingClientRect().top < 0) agenda.scrollIntoView({block:'start'});
};
ACT['agenda-jump'] = el => {
  const section = document.getElementById(el.getAttribute('aria-controls'));
  $('h3 button',section).focus({preventScroll:true});
  markAgendaDate();
  section.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
};

ACT['cal-exam'] = el => showExam(el.dataset.exam);
ACT['month-add'] = el => {
  const date = el.dataset.date;
  openMenu(el, [
    {icon:'tasks', label:'Homework due', fn:() => openQuickAdd('',{due:date})},
    {icon:'timer', label:'Study block', fn:() => openEventModal({date})},
    {icon:'exam', label:'Exam', fn:() => openExamModal(null,{date})},
    ...(!dayOff(date) ? [{icon:'sun',label:'Day off',fn:() => openDayOff(date)}] : []),
  ]);
};
ACT['month-classes'] = el => setUI(u => {
  u.cal.expandedClasses = u.cal.expandedClasses === el.dataset.date ? '' : el.dataset.date;
});
/* Keep bookmarked days usable after moving around, without accumulating
   dozens of browser history entries while the student browses weeks. */
function moveCalendar(date, view, preferredDay) {
  if (date && !validCalendarDate(date)) return;
  const cal = ui.cal;
  cal.monthStep = preferredDay ? {date,preferredDay} : null;
  if (date !== undefined) cal.anchor = date;
  if (view) {
    cal.agenda = view === 'agenda';
    if (!cal.agenda) cal.deadlines = false;
    cal.month = view === 'month';
    cal.single = view === 'single';
  }
  const anchor = cal.anchor || todayStr();
  const arg = cal.agenda ? 'agenda/' + anchor : cal.month ? 'month/' + anchor : cal.single || innerWidth < 640 ? anchor : '';
  if (route.view === 'calendar' && (cal.agenda || cal.month || route.arg) && arg !== route.arg) {
    try {
      history.replaceState(history.state,'','#/calendar' + (arg ? '/' + arg : ''));
      route.arg = arg;
    } catch { /* The view still works where local history changes are blocked. */ }
  }
  requestRender();
}
function selectMonthDay(date, fromPointer = false) {
  moveCalendar(date);
  queueMicrotask(() => {
    const current = $('.month-day[aria-pressed="true"]');
    if (!current) return;
    current.focus({preventScroll:true});
    if (!fromPointer) { current.scrollIntoView({block:'nearest'}); return; }
    // Keep the selected date in view and reveal the detail header on small screens.
    const top = $('.month-detail').getBoundingClientRect().top;
    const available = innerHeight - ($('.tabbar')?.offsetHeight || 0);
    const room = current.getBoundingClientRect().top - 80;
    const scroll = Math.min(top + 135 - available, room);
    if (scroll > 0) window.scrollBy({top:scroll, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  });
}
ACT['month-select'] = (el,e) => selectMonthDay(el.dataset.date, !!e?.detail);
ON.keydown['month-keys'] = (el,e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const date = el.dataset.date;
  const delta = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7,Home:1-dow(date),End:7-dow(date)}[e.key];
  const page = {PageUp:-1,PageDown:1}[e.key];
  if (delta === undefined && !page) return;
  e.preventDefault();
  selectMonthDay(page ? shiftCalMonth(date,page * (e.shiftKey ? 12 : 1)) : addDays(date,delta));
};
ACT['cal-jump'] = () => {
  const date = ui.cal.anchor || todayStr();
  const exam = upcomingExams()[0];
  openModal({
    title:'Jump to date', cls:'narrow',
    body:html`<label class="field"><span>Go to</span><input class="input" type="date" name="date" required min="1000-01-01" max="9999-12-31" value="${date}" autofocus></label>
      <div class="row wrap">
        <button type="button" class="btn sm soft" data-jump="${todayStr()}">Today</button>
        ${exam ? html`<button type="button" class="btn sm soft" data-jump="${exam.date}">${icon('exam',15)}Next exam · ${fmtDate(exam.date,'short')}</button>` : ''}
      </div>`,
    foot:html`<button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Go to date</button>`,
    onMount: scrim => {
      for (const button of $$('[data-jump]', scrim)) button.onclick = () => {
        button.form.elements.date.value = button.dataset.jump;
        button.form.requestSubmit();
      };
    },
    onSubmit: (values,form) => {
      if (!form.reportValidity() || !validCalendarDate(values.date)) return false;
      moveCalendar(values.date);
    },
  });
};

VIEWS.calendar = {
  title: 'Calendar', icon: 'calendar',
  after() { if (ui.cal.agenda) markAgendaDate(); },
  render() {
    const span = calSpan(), today = todayStr();
    const anchor = ui.cal.anchor || today;
    const month = ui.cal.month ? calendarMonth(anchor) : null;
    const agenda = ui.cal.agenda ? calendarAgenda(anchor) : null;
    const overview = agenda || month;
    const start = span === 7 && !agenda ? weekStart(anchor) : anchor;
    const days = Array.from({ length: span }, (_, i) => addDays(start, i));
    const h0 = calStartHour(), h1 = calEndHour();
    const hours = Array.from({ length: h1 - h0 }, (_, i) => h0 + i);
    const ws = weekStart(anchor), week = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const planned = !overview && sum(week, d => sum(eventsOn(d), e => toMin(e.end) - toMin(e.start)));
    const last = agenda ? agenda.days.at(-1).date : days[span - 1];
    const sameMonth = start.slice(0, 7) === last.slice(0, 7);
    const title = agenda ? agendaRange(start,last) :
      month ? fmtDate(anchor,'month') : sameMonth ? fmtDate(start, 'month') :
      `${fmtDate(start, 'mon')}${start.slice(0, 4) !== last.slice(0, 4) ? ' ' + start.slice(0, 4) : ''} – ${fmtDate(last, { month: 'short', year: 'numeric' })}`;
    const unscheduled = !overview && filterTasks('unscheduled').length;
    const summary = overview ? [nt(overview.exams,'exam','exams'),nt(overview.tasks,'task due','tasks due'),fmtDur(overview.minutes)+' booked'].join(' · ')
      : html`${fmtDur(planned)} planned ${ws === weekStart(today) ? 'this week' : 'for the week'}${unscheduled ? html` · <a class="linkbtn" href="#/tasks/unscheduled">${nt(unscheduled, 'unscheduled task', 'unscheduled tasks')}</a>` : ''}`;
    const modes = [['single','Day'], ...(innerWidth >= 640 ? [['range',innerWidth < 1000 ? '3 days' : 'Week']] : []), ['month','Month'], ['agenda','Agenda']];
    const mode = agenda ? 'agenda' : month ? 'month' : span === 1 ? 'single' : 'range';
    return html`
    <div class="page-head">
      <div><h1 class="h1">${t('Calendar')}</h1><div class="sub">${summary}</div></div>
      <div class="row wrap cal-actions">
        <button class="btn icon hide-m" data-act="export-ics" title="${t('Export .ics')}">${icon('download', 16)}</button>
        <button class="btn" data-act="go" data-to="settings/timetable" aria-label="${t('Timetable')}">${icon('book', 16)}<span class="hide-m">${t('Timetable')}</span></button>
        <button class="btn" data-act="new-event">${icon('plus', 16)}${t('Study block')}</button>
        <button class="btn primary" data-act="auto-plan">${icon('sparkles', 16)}${t('Auto-plan')}</button>
      </div>
    </div>
    <div class="row cal-toolbar">
      <h2 class="h2"><button type="button" data-act="cal-jump" aria-label="Jump to date, ${title}" title="Jump to date">${title}${icon('down',15)}</button></h2>
      <div class="row date-controls">
        <button class="btn icon" data-act="cal-nav" data-d="-1" aria-label="${t('Previous')}">${icon('left', 16)}</button>
        <button class="btn" data-act="cal-nav" data-d="0">${t('Today')}</button>
        <button class="btn icon" data-act="cal-nav" data-d="1" aria-label="${t('Next')}">${icon('right', 16)}</button>
      </div>
      <div class="seg" role="group" aria-label="Calendar view">
        ${modes.map(([key,name]) => html`<button data-act="cal-view" data-view="${key}" class="${mode === key ? 'on' : ''}" aria-pressed="${String(mode === key)}">${name}</button>`)}
      </div>
    </div>
    ${agenda ? agendaView(agenda,today) : month ? monthView(month,today) : html`
    ${span < 7 ? html`<div class="weekstrip" role="group" aria-label="Days of the week">${week.map(d => html`<button class="${days.includes(d) ? 'on' : ''} ${d === today ? 'today' : ''}" data-act="cal-day" data-date="${d}" aria-pressed="${String(days.includes(d))}" aria-label="${fmtDate(d, 'long')}"><span>${wdName(dow(d), 'short')}</span><b>${pd(d).getDate()}</b>${agendaOn(d).length ? html`<i></i>` : ''}</button>`)}</div>` : ''}
    <div class="card cal ${span === 7 ? 'cal-week' : ''}" style="--cols:${span};--hour:${HOUR_H}px">
      <div class="cal-head">
        <div class="cal-gutter"></div>
        ${days.map(d => html`<div class="cal-dayhead ${d === today ? 'today' : ''}">
          ${span === 1 ? html`<strong>${fmtDate(d, 'long')}</strong>` : html`<button data-act="cal-view" data-view="single" data-date="${d}" title="View ${fmtDate(d, 'long')}"><span>${wdName(dow(d), 'short')}</span><b class="num">${pd(d).getDate()}</b></button>`}
          ${focusMinOn(d) ? html`<small class="num" title="${t('Focus logged')}" aria-label="Focus logged · ${fmtDur(focusMinOn(d))}">${fmtDur(focusMinOn(d))}</small>` : ''}
        </div>`)}
      </div>
      <div class="cal-head allday">
        <div class="cal-gutter tiny faint">${t('due')}</div>
        ${days.map(calAllDay)}
      </div>
      <div class="cal-body" id="cal-body" style="height:${hours.length * HOUR_H}px">
        <div class="cal-gutter">${hours.map(h => html`<div class="cal-hour num"><span>${pad(h)}:00</span></div>`)}</div>
        ${days.map(calColumn)}
      </div>
    </div>
    <div class="hint hide-m" style="margin-top:10px">${t('Drag on empty space to create a block · drag a block to move it · pull its bottom edge to resize')}</div>`}`;
  },
};

ACT['cal-nav'] = el => {
  const d = +el.dataset.d, date = ui.cal.anchor || todayStr();
  if (!d) { moveCalendar(''); return; }
  if (!ui.cal.month) { moveCalendar(addDays(date,d*(ui.cal.agenda ? 7 : calSpan()))); return; }
  // 31 January → 28 February → 31 March, until a day is explicitly chosen.
  const preferred = ui.cal.monthStep?.date === date ? ui.cal.monthStep.preferredDay : pd(date).getDate();
  moveCalendar(shiftCalMonth(date,d,preferred), undefined, preferred);
};
ACT['cal-day'] = el => moveCalendar(el.dataset.date);
ACT['cal-view'] = el => {
  const {date,view} = el.dataset;
  moveCalendar(date,view);
  if (date) queueMicrotask(() => {
    const target = $('.weekstrip .on') || $('.cal-toolbar [data-view="single"]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({block:'nearest'});
  });
};
ACT['cal-more-due'] = el => setUI(u => {
  const dates = u.cal.expandedDue, date = el.dataset.date;
  if (dates.has(date)) dates.delete(date); else dates.add(date);
});
ACT['new-event'] = () => openEventModal(route.view === 'calendar' && (ui.cal.agenda || ui.cal.month || calSpan() === 1) ? { date: ui.cal.anchor } : {});
ACT['auto-plan'] = () => openAutoPlan();
ACT['edit-event'] = el => { if (_calSuppress) return; const ev = byId(state.events, el.dataset.id); if (ev) openEventModal(ev); };
ACT['edit-lesson'] = el => {
  const l = byId(state.lessons, el.dataset.id); if (!l) return;
  const col = el.closest('[data-date]');
  if (el.closest('.cal-col') && col) { openClassSheet(l.id, col.dataset.date); return; }      // calendar → class sheet
  openLessonModal(l);                                                                         // timetable editor → edit
};

/* ── class sheet: one class on one day — its homework, and a place to write down the next one ── */
/* A date and a period identify one occurrence. A substitute needs its own work,
   even if the school later restores the original lesson. */
const lessonKey = (lesson, date) => JSON.stringify([date,lesson.id,lesson.subjectId]);
function lessonNote(lesson, date) {
  const key = lessonKey(lesson,date);
  return state.notes.find(n => n.lessonKey === key && n.subjectId === lesson.subjectId);
}
ACT['lesson-note'] = el => {
  const {id,date} = el.dataset;
  const lesson = lessonsOn(date).find(l=>l.id === id);
  if (!lesson || !subjectOf(lesson.subjectId)) { toast('This lesson has changed. Reopen the timetable.'); return; }
  const {subjectId} = lesson, saved = lessonNote(lesson,date);
  const draft = saved ? null : {
    id:uid(), lessonKey:lessonKey(lesson,date), lessonDate:date, subjectId, projectId:'', body:'', pinned:false, updatedAt:Date.now(),
    title:subjName(subjectId) + ' · ' + fmtDate(date) + ' · ' + lesson.start,
  };
  const note = saved || draft;
  ui.classSheet = null;
  Object.assign(notebook, { editing:note.id, draft, focus:'body', query:'', subject:'', openChecks:false });
  go(noteRoute(note.id));
};

// Unfinished entries stay in this tab, including while looking at notes or
// another class. Drafts do not become tasks, sync or enter backups.
const classDrafts = new Map();
function classDraft(key) {
  if (!classDrafts.has(key)) {
    let saved;
    try { if (!PREVIEW) saved = JSON.parse(sessionStorage.getItem(key)); } catch { /* This tab can still keep a draft in memory. */ }
    classDrafts.set(key, {
      text: typeof saved?.text === 'string' ? saved.text : '',
      due: saved?.due === '' || validCalendarDate(saved?.due) ? saved.due : null,
      literal: !!saved?.literal,
    });
  }
  return classDrafts.get(key);
}
function saveClassDraft(key, draft) {
  if (PREVIEW) return;
  try {
    if (draft.text || draft.due != null) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
  } catch { /* Private browsing or full storage. */ }
}
function classHomework(draft, next) {
  const parsed = draft.literal ? {title:draft.text.trim(),est:0,priority:0,repeat:'none'} : parseQuick(draft.text);
  if (parsed.due && !validCalendarDate(parsed.due)) return {title:draft.text.trim(),est:0,priority:0,repeat:'none',due:draft.due ?? next};
  return {...parsed, due:draft.due ?? (parsed.due || next)};
}
function homeworkPreview(p,draft) {
  if (!draft.text.trim()) {
    if (!p.due) return 'No deadline yet. Pick a due date if you know it.';
    return draft.literal ? 'Your title will be saved exactly as typed.' : 'Type a day or “20m” to set a deadline or estimate.';
  }
  if (!p.title) return 'Add a title or switch off detection.';
  return [p.title, p.due ? 'Due ' + fmtDate(p.due,{weekday:'short',day:'numeric',month:'short'}) : 'No deadline',
    p.est && fmtDur(p.est), PRIORITY[p.priority], p.repeat !== 'none' && REPEAT_LABEL[p.repeat]].filter(Boolean).join(' · ');
}
function openClassSheet(lessonId, date) {
  closeMenu(); setUI(u => { u.classSheet = { lessonId, date: date || todayStr() }; });
  queueMicrotask(() => {
    const body = $('.classsheet .modal-body');
    if (!body) return;
    body.scrollTop = 0;
    if (innerWidth > 760 && !modalStack.length) $('form.quick input',body)?.focus({preventScroll:true});
  });
}
function classSheet() {
  const { lessonId, date } = ui.classSheet;
  const classes = lessonsOn(date), index = classes.findIndex(l=>l.id === lessonId);
  const l = classes[index], s = l && subjectOf(l.subjectId);
  if (!l) return html`<div class="scrim" data-act="close-class"><div class="modal narrow classsheet" role="dialog" aria-label="Class unavailable" aria-modal="true">
    <div class="modal-head"><h2 class="h2">Timetable changed</h2><button class="btn icon ghost" aria-label="Close" data-act="close-class-x">${icon('x')}</button></div>
    <div class="modal-body">There’s no longer a class at this time.</div></div></div>`;
  const changed = (state.changes[date] || {})[l.id] != null;
  const next = nextLessonDate(l.subjectId, date);
  const key = STORE_KEY + '.hw.' + state.createdAt + '.' + lessonKey(l,date);
  const draft = classDraft(key), preview = classHomework(draft,next);
  const note = lessonNote(l,date);
  const latest = state.notes.filter(n => n.subjectId === l.subjectId && n !== note).sort((a,b) => b.updatedAt - a.updatedAt)[0];
  const tasks = sortTasks(state.tasks.filter(x=>x.subjectId === l.subjectId));
  const dueHere = tasks.filter(x=>x.due === date);
  const assigned = tasks.filter(x=>x.assignedOn === date && x.assignedLessonId === l.id && x.due !== date);
  const dueNext = next ? tasks.filter(x=>x.due === next && !assigned.includes(x)) : [];
  const grades = state.grades.filter(g => g.subjectId === l.subjectId).sort((a,b) => b.date.localeCompare(a.date)).slice(0,5);
  const tr = currentTerm(), avg = tr ? subjectAverage(l.subjectId,tr) : null;
  const homework = (label, list) => list.length ? html`<section class="lesson-work">
    <h3>${label}</h3><div class="tasklist">${list.map(x=>taskRow(x,{noSubject:true}))}</div></section>` : '';
  const step = (lesson,back) => {
    const label = (back ? 'Previous' : 'Next') + ' lesson' + (lesson ? ' · ' + subjName(lesson.subjectId) + ' ' + lesson.start : '');
    return html`<button type="button" class="btn icon sm" data-act="open-class" data-id="${lesson?.id}" data-date="${date}" aria-label="${label}" title="${label}" ${lesson ? '' : raw('disabled')}>${icon(back ? 'left' : 'right',16)}</button>`;
  };
  return html`<div class="scrim" data-act="close-class" data-key="class-sheet">
    <div class="modal classsheet" role="dialog" aria-label="Class details" aria-modal="true" style="--c:${s?.color || 'var(--accent)'}">
      <div class="modal-head">
        <div class="lesson-title">
          ${subjGlyph(l.subjectId,'lg')}
          <div class="grow">
            <h2 class="h2 trunc" title="${s?.name}">${s?.name || 'Class'}</h2>
            <div class="small muted">${l.start}–${l.end}${l.room ? ' · Room ' + l.room : ''}${s?.teacher ? ' · ' + s.teacher : ''}</div>
            ${l.was ? html`<div class="small swap-note">${icon('swap',13)} Replaces ${subjName(l.was)}</div>` : ''}
          </div>
          <button type="button" class="btn ghost icon sm" data-act="close-class-x" aria-label="Close">${icon('x',17)}</button>
        </div>
        <div class="lesson-strip">
          <span class="grow">${fmtDate(date,{weekday:'short',day:'numeric',month:'short'})}</span>
          ${classes.length>1 ? html`${step(classes[index-1],true)}<span aria-live="polite">Class ${index+1} of ${classes.length}</span>${step(classes[index+1],false)}` : ''}
        </div>
      </div>
      <div class="modal-body" data-key="work-${key}">
        <section class="lesson-capture">
          <div class="spread">
            <h3>New homework</h3>
            <label class="lesson-auto"><input type="checkbox" data-change="class-auto" ${draft.literal ? '' : raw('checked')}>Detect details</label>
          </div>
          <form class="quick" data-submit="class-hw" data-key="${key}" data-subject="${l.subjectId}" data-due="${next}" data-lesson="${l.id}" data-date="${date}">
            <input name="q" autocomplete="off" placeholder="e.g. Page 54, ex. 3–7" value="${draft.text}" data-input="class-text" aria-label="Homework title" enterkeyhint="done" required>
            <button class="btn sm primary" type="submit">${icon('plus',16)}Add</button>
          </form>
          <div class="lesson-due">
            <label>Due <input type="date" class="input" name="due" aria-label="Homework deadline" data-change="class-due" max="9999-12-31" value="${preview.due}"></label>
            ${next ? html`<button class="btn sm" data-act="class-next" aria-pressed="${String(preview.due===next)}" title="${fmtDate(next,'long')}">Next class</button>` : ''}
          </div>
          <div class="lesson-feedback" role="status">${homeworkPreview(preview,draft)}</div>
        </section>
        ${homework('Set in this class',assigned)}
        ${homework('Due this class',dueHere)}
        <section class="lesson-library">
          <div class="spread"><h3>Class notes</h3>
            <button class="btn sm ghost" type="button" data-act="new-note" data-subject="${l.subjectId}">${icon('plus',15)}Blank note</button>
          </div>
          <button class="lesson-page" data-act="lesson-note" data-id="${l.id}" data-date="${date}">
            ${icon('pen',18)}<span class="grow trunc">${note ? noteName(note) : 'Start lesson note · ' + fmtDate(date)}</span>${icon('right',16)}
          </button>
          ${latest ? html`<a class="lesson-recent" href="#/notes/${encodeURIComponent(latest.id)}">${icon('note',16)}<span class="grow trunc">${noteName(latest)}</span>${icon('right',16)}</a>` : ''}
        </section>
        ${next ? homework('Due next class · ' + fmtDate(next),dueNext) : ''}
        <section class="lesson-materials"><div class="spread"><h3>Study links</h3>
          <button type="button" data-act="edit-resource" data-subject="${l.subjectId}" class="btn sm ghost">${icon('link',15)}Save link</button></div>
          ${subjectLinks(l.subjectId,3)}
        </section>
        ${grades.length ? html`<details class="lesson-grades"><summary>Recent grades</summary>
          <div class="row wrap">${grades.map(recordedGradeBadge)}${avg != null ? html`<span class="small muted">${tr.name} · ${fmtGrade(avg)}</span>` : ''}</div></details>` : ''}
      </div>
      <div class="modal-foot">
        <button type="button" class="btn ghost left" data-act="class-change" data-id="${l.id}" data-date="${date}">${icon('swap',15)}${changed ? 'Changed' : 'This day'}</button>
        <button type="button" class="btn" data-act="class-grade" data-subject="${l.subjectId}" data-date="${date}">${icon('star',15)}Add grade</button>
        <button type="button" class="btn" data-act="go" data-to="subjects/${l.subjectId}" aria-label="Open subject">${icon('book',15)}<span class="hide-m">Subject</span></button>
      </div>
    </div>
  </div>`;
}
ACT['open-class'] = el => openClassSheet(el.dataset.id, el.dataset.date);
ACT['close-class'] = (el, e) => { if (e.target === el) setUI(u => { u.classSheet = null; }); };
ACT['close-class-x'] = () => setUI(u => { u.classSheet = null; });
/* a class that is different on one day only: cancelled, or another subject in its place */
ACT['class-change'] = el => {
  const id = el.dataset.id, date = el.dataset.date, base = byId(state.lessons, id); if (!base) return;
  const cur = (state.changes[date] || {})[id];
  const day = fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
  openMenu(el, [
    { icon: 'x', label: t('Cancelled on {d}', { d: day }), fn: () => { commit(s => setLessonChange(s, date, id, '')); ui.classSheet = null; requestRender(); toastUndo(t('{name} cancelled on {d}', { name: subjName(base.subjectId) || t('Class'), d: day })); } },
    { icon: 'swap', label: t('Another subject instead…'), fn: () => openReplaceClass(id, date) },
    ...(cur != null ? [{ icon: 'undo', label: t('Back to the usual class'), fn: () => { commit(s => setLessonChange(s, date, id, null)); toastUndo(t('Usual class restored')); } }] : []),
    '-',
    { icon: 'edit', label: t('Edit the weekly class…'), fn: () => { ui.classSheet = null; requestRender(); openLessonModal(base); } },
  ]);
};
function openReplaceClass(lessonId, date) {
  const base = byId(state.lessons, lessonId); if (!base) return;
  const others = state.subjects.filter(x => x.id !== base.subjectId);
  if (!others.length) { toast(t('Add another subject first.')); return; }
  openModal({
    title: t('Another subject instead'), cls: 'narrow',
    body: html`<p class="small muted" style="margin-top:-4px">${t('{d}, {a}–{b}: instead of {name}', { d: fmtDate(date, 'long'), a: base.start, b: base.end, name: subjName(base.subjectId) || t('Class') })}</p>
      <label class="field"><span>${t('Subject')}</span><select class="select" name="subjectId" autofocus>${others.map(x => html`<option value="${x.id}">${x.name}</option>`)}</select></label>`,
    foot: html`<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary">${t('Replace for this day')}</button>`,
    onSubmit: d => { if (!subjectOf(d.subjectId)) return false; commit(s => setLessonChange(s, date, lessonId, d.subjectId)); toastUndo(t('{name} on {d}', { name: subjName(d.subjectId), d: fmtDate(date, 'short') })); },
  });
}
ACT['class-edit'] = el => { const l = byId(state.lessons, el.dataset.id); ui.classSheet = null; requestRender(); if (l) openLessonModal(l); };
ACT['class-grade'] = el => { ui.classSheet = null; requestRender(); openGradeModal(null, { subjectId: el.dataset.subject, date: el.dataset.date <= todayStr() ? el.dataset.date : todayStr() }); };
function updateHomework(control, changes) {
  const section = control.closest('.lesson-capture'), form = $('form', section);
  const draft = Object.assign(classDraft(form.dataset.key), changes);
  saveClassDraft(form.dataset.key, draft);
  const p = classHomework(draft, form.dataset.due);
  form.elements.q.setCustomValidity('');
  $('[name=due]', section).value = p.due;
  $('[data-act=class-next]',section)?.setAttribute('aria-pressed',String(p.due===form.dataset.due));
  $('.lesson-feedback',section).textContent = homeworkPreview(p,draft);
}
ON.input['class-text'] = input => updateHomework(input,{text:input.value});
ON.change['class-auto'] = input => updateHomework(input,{literal:!input.checked});
ON.change['class-due'] = input => {
  if (input.validity.valid) updateHomework(input,{due:input.value});
};
ACT['class-next'] = button => {
  const form = $('form',button.closest('.lesson-capture'));
  updateHomework(button,{due:form.dataset.due});
};
ON.submit['class-hw'] = (form,e) => {
  e.preventDefault();
  const {key,lesson,date,subject} = form.dataset, input = form.elements.q;
  const actual = lessonsOn(date).find(l => l.id===lesson);
  if (actual?.subjectId !== subject) { requestRender(); toast('This lesson has changed. Check the subject.'); return; }
  const due = $('[name=due]',form.closest('.lesson-capture'));
  if (!due.reportValidity()) return;
  const draft = classDraft(key), next = nextLessonDate(subject,date);
  const p = classHomework({...draft,text:input.value},next);
  input.setCustomValidity(p.title ? '' : 'Enter a homework title or switch off detection.');
  if (!form.reportValidity()) return;
  if (p.due !== due.value) { requestRender(); toast('The due date changed. Review it before adding.'); return; }
  commit(s => s.tasks.push(newTask({...p, subjectId:subject, assignedOn:date, assignedLessonId:lesson})));
  input.value = '';
  updateHomework(input,{text:'', due:null});
  input.focus({preventScroll:true});
  toastUndo(p.due ? 'Homework added for ' + fmtDate(p.due) : 'Homework added without a deadline');
};
let _calSuppress = false;
ACT['cal-tap'] = (el, e) => {
  if (_calSuppress || e.target !== el) return;
  const r = el.getBoundingClientRect();
  const start = clamp(snapMin(calStartHour() * 60 + (e.clientY - r.top) / HOUR_H * 60 - 10), 0, 23 * 60);
  openEventModal({ date: el.dataset.date, start: fromMin(start), end: fromMin(Math.min(1439, start + 45)) });
};

/* ── pointer interactions on the grid (mouse / pen) ── */
let calDrag = null;
function calYToMin(col, y) { const r = col.getBoundingClientRect(); return calStartHour() * 60 + (y - r.top) / HOUR_H * 60; }
document.addEventListener('pointerdown', e => {
  if (route.view !== 'calendar' || e.button !== 0 || e.pointerType === 'touch') return;
  const col = e.target.closest && e.target.closest('.cal-col'); if (!col) return;
  const evEl = e.target.closest('.cal-ev');
  if (evEl && evEl.dataset.kind === 'event') {
    const ev = byId(state.events, evEl.dataset.id); if (!ev) return;
    calDrag = { type: e.target.closest('.cal-resize') ? 'resize' : 'move', el: evEl, id: ev.id, x: e.clientX, y: e.clientY, s: toMin(ev.start), e: toMin(ev.end), date: ev.date, col, grab: calYToMin(col, e.clientY) - toMin(ev.start), moved: false };
  } else if (!evEl) {
    const m = snapMin(calYToMin(col, e.clientY));
    calDrag = { type: 'create', col, date: col.dataset.date, a: m, b: m, x: e.clientX, y: e.clientY, moved: false };
  }
});
document.addEventListener('pointermove', e => {
  const d = calDrag; if (!d) return;
  if (!d.moved) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return; d.moved = true; ui.dragging = true; document.body.classList.add('dragging'); }
  const h0 = calStartHour() * 60, h1 = calEndHour() * 60;
  const px = m => ((m - h0) / 60 * HOUR_H);
  if (d.type === 'create') {
    d.b = clamp(snapMin(calYToMin(d.col, e.clientY)), h0, h1);
    if (!d.ghost) { d.ghost = document.createElement('div'); d.ghost.className = 'cal-ev event ghost'; d.ghost.style.left = '2px'; d.ghost.style.width = 'calc(100% - 4px)'; d.col.appendChild(d.ghost); }
    const a = Math.min(d.a, d.b), b = Math.max(d.a, d.b, a + SNAP);
    d.ghost.style.top = px(a) + 'px'; d.ghost.style.height = px(b) - px(a) + 'px';
    d.ghost.innerHTML = `<b>${esc(t('New block'))}</b><span class="num">${fromMin(a)}–${fromMin(b)}</span>`;
  } else if (d.type === 'move') {
    const cols = $$('.cal-col');
    const over = cols.find(c => { const r = c.getBoundingClientRect(); return e.clientX >= r.left && e.clientX < r.right; }) || d.col;
    if (over !== d.el.parentNode) { over.appendChild(d.el); d.el.style.left = '2px'; d.el.style.width = 'calc(100% - 4px)'; }
    d.col = over; d.date = over.dataset.date;
    const len = d.e - d.s;
    const ns = clamp(snapMin(calYToMin(over, e.clientY) - d.grab), h0, h1 - len);
    d.ns = ns; d.ne = ns + len;
    d.el.style.top = px(ns) + 'px'; d.el.classList.add('lifting');
    const sp = d.el.querySelector('.num'); if (sp) sp.textContent = `${fromMin(ns)}–${fromMin(ns + len)}`;
  } else {
    const ne = clamp(snapMin(calYToMin(d.col, e.clientY)), d.s + SNAP, h1);
    d.ns = d.s; d.ne = ne;
    d.el.style.height = px(ne) - px(d.s) - 2 + 'px';
    const sp = d.el.querySelector('.num'); if (sp) sp.textContent = `${fromMin(d.s)}–${fromMin(ne)}`;
  }
});
document.addEventListener('pointerup', () => {
  const d = calDrag; if (!d) return;
  calDrag = null;
  if (!d.moved) return;
  ui.dragging = false; document.body.classList.remove('dragging');
  _calSuppress = true; setTimeout(() => { _calSuppress = false; }, 60);
  if (d.type === 'create') {
    if (d.ghost) d.ghost.remove();
    const a = Math.min(d.a, d.b), b = Math.max(d.a, d.b, a + SNAP);
    openEventModal({ date: d.date, start: fromMin(a), end: fromMin(Math.min(1439, b)) });
  } else if (d.ns != null) {
    const ev = byId(state.events, d.id);
    requestRender();
    if (!ev) return;
    const proposed = { date: d.date, start: fromMin(d.ns), end: fromMin(d.ne) };
    if (reviewBlockTime(proposed, ev.id).overlaps.length) {
      openEventModal({ ...ev, ...proposed });
    } else {
      commit(() => Object.assign(ev, proposed, { auto: false }));
      toastUndo(t('Study block updated'));
    }
  } else requestRender();
});
window.addEventListener('resize', debounce(() => { if (route.view === 'calendar') requestRender(); }, 150));

/* ── free time ── */
function busyOn(date, events = state.events, pad5 = 5) {
  return [...lessonsOn(date).map(l => [toMin(l.start) - pad5, toMin(l.end) + pad5 * 2]), ...events.filter(e => e.date === date).map(e => [toMin(e.start) - pad5, toMin(e.end) + pad5])].sort((a, b) => a[0] - b[0]);
}
function studyWindows(date, usual = false) {
  const entry = (!usual && byId(state.availability, date)) || byId(state.availability, 'weekday-' + dow(date));
  const windows = entry ? entry.windows : [[state.settings.windowStart, state.settings.windowEnd]];
  return (Array.isArray(windows) ? windows : []).filter(w => Array.isArray(w) && isTime(w[0]) && isTime(w[1]) && w[0] < w[1]);
}
function setStudyWindows(s, keys, windows) {
  s.availability = s.availability.filter(row => !keys.includes(row.id));
  if (windows !== null) for (const id of keys) s.availability.push({ id, windows: windows.map(w => w.slice()) });
}
function freeOn(date, busy, minLen = 15, earliest = date === todayStr() ? Math.ceil((nowMin() + 10) / 15) * 15 : 0) {
  return studyWindows(date).flatMap(([start, end]) => {
    const to = toMin(end), free = [];
    let cur = Math.max(toMin(start), earliest);
    for (const [a, b] of busy) {
      if (a > cur) free.push([cur, Math.min(a, to)]);
      cur = Math.max(cur, b);
      if (cur >= to) break;
    }
    if (cur < to) free.push([cur, to]);
    return free.filter(([a, b]) => b - a >= minLen);
  });
}
function findSlot(date, minutes) {
  minutes = clamp(minutes, 1, 1439);
  const free = freeOn(date, busyOn(date), Math.min(minutes, 15));
  const fit = free.find(([a, b]) => b - a >= minutes);
  const earliest = Math.max(toMin(state.settings.windowStart), date === todayStr() ? Math.ceil((nowMin() + 10) / 15) * 15 : 0);
  const start = Math.min(fit?.[0] ?? free[0]?.[0] ?? earliest, 1439 - minutes);
  return [start, start + minutes];
}

/* A handoff is a single draft in local wall time. Never merge workspace
   records, infer a linked task, or accept an id from the other app. */
const validCalendarDate = value => isYmd(value) && ymd(pd(value)) === value;
function calendarDraft({ date, start, end, title }) {
  if (!validCalendarDate(date) || !isTime(start) || !isTime(end) || end <= start ||
      typeof title !== 'string' || !title.trim() || [...title].length > 200 || /[\u0000-\u001f\u007f-\u009f]/.test(title)) return null;
  return { date, start, end, title: title.trim() };
}

function readCalendarDraft(query) {
  if (!query || query.length > 4096) return null;
  // URLSearchParams alone would silently substitute a replacement character
  // for malformed UTF-8. Check encoding first, then split before decoding.
  try { decodeURIComponent(query); } catch { return null; }
  const params = new URLSearchParams(query);
  if ([...params].length !== 4 || !['date', 'start', 'end', 'title'].every(key => params.has(key))) return null;
  return calendarDraft(Object.fromEntries(params));
}

function shareCalendarDraft(form) {
  const draft = calendarDraft(Object.fromEntries(new FormData(form)));
  if (!draft) {
    toast(t('Enter a title of up to 200 characters and a valid start and end on the same day.'), { kind: 'danger' });
    return;
  }
  openModal({
    title: t('Open in coolyUI Calendar?'), cls: 'narrow',
    body: html`<div class="stack" style="overflow-wrap:anywhere">
        <strong>${draft.title}</strong>
        <div class="muted">${fmtDate(draft.date, 'long')} · ${draft.start}–${draft.end}</div>
      </div>
      <p class="small muted">Only this title, date and time will open in the Mac app. Review the copy there before saving. Changes in either app stay separate.</p>`,
    foot: html`<button type="button" class="btn ghost" data-close>Cancel</button>
      <button class="btn primary">${icon('calendar', 16)}Open Calendar</button>`,
    onSubmit: () => { location.href = 'coolycalendar://study?' + new URLSearchParams(draft); },
  });
}

/* ── study block editor ── */
function reviewBlockTime({ date, start, end }, editingId) {
  if (!isYmd(date) || !isTime(start) || !isTime(end) || end <= start) return { overlaps: [] };
  const agenda = agendaOn(date).filter(item => item.kind !== 'event' || item.id !== editingId);
  const overlaps = agenda.filter(item => item.start < end && item.end > start);
  if (!overlaps.length) return { overlaps };
  const duration = toMin(end) - toMin(start);
  const earliest = Math.max(toMin(start), date === todayStr() ? nowMin() : 0);
  const busy = agenda.map(item => [toMin(item.start), toMin(item.end)]);
  const slot = freeOn(date, busy, duration, earliest)[0];
  return { overlaps, suggestion: slot && { start: fromMin(slot[0]), end: fromMin(slot[0] + duration) } };
}

function showBlockReview(form, review, editing) {
  const { overlaps, suggestion } = review;
  const panel = form.querySelector('[data-block-review]');
  panel.hidden = !overlaps.length;
  form.querySelector('[data-save-block]').textContent = overlaps.length ? t('Save anyway') : editing ? t('Save') : t('Add block');
  panel.innerHTML = overlaps.length ? html`
    <strong>${t('Scheduling conflict')}</strong>
    <ul>${overlaps.map(item => html`<li>${t(item.kind === 'lesson' ? 'Class' : 'Study block')} · ${item.title} · ${item.start}–${item.end}</li>`)}</ul>
    ${suggestion ? html`<button type="button" class="btn sm" data-use-slot data-start="${suggestion.start}" data-end="${suggestion.end}">${t('Use {start}–{end}', suggestion)}</button>`
      : html`<span>${t('No later opening fits the full block within your study hours that day.')}</span>`}` : '';
}

function openEventModal(pre = {}, fromCalendar = false) {
  const editing = pre.id && byId(state.events, pre.id);
  let lastReview;
  function refreshReview(form) {
    const values = Object.fromEntries(new FormData(form));
    const review = reviewBlockTime(values, pre.id);
    const signature = JSON.stringify([values.date, values.start, values.end, review]);
    const reviewed = lastReview === signature;
    lastReview = signature;
    if (!reviewed) showBlockReview(form, review, editing);
    return reviewed || !review.overlaps.length;
  }
  const date = pre.date || todayStr();
  let start = pre.start, end = pre.end;
  if (!start) { const [a, b] = findSlot(date, pre.minutes || 45); start = fromMin(a); end = fromMin(b); }
  const tasks = openTasks().slice().sort((a, b) => taskScore(b) - taskScore(a));
  openModal({
    title: editing ? t('Study block') : t('New study block'), cls: 'block-editor',
    body: html`
      ${fromCalendar ? html`<div class="row small muted">${icon('calendar',16)}<span>From coolyUI Calendar · Review before adding to Orbit.</span></div>` : ''}
      <label class="field"><span>${t('What will you work on?')}</span>
        <select class="select" name="taskId" id="ev-task"><option value="">${t('— Free study (no task) —')}</option>${tasks.map(x => html`<option value="${x.id}" ${x.id === pre.taskId ? raw('selected') : ''}>${x.title}</option>`)}${pre.taskId && !tasks.some(x => x.id === pre.taskId) && byId(state.tasks, pre.taskId) ? html`<option value="${pre.taskId}" selected>${byId(state.tasks, pre.taskId).title}</option>` : ''}</select></label>
      <div class="form-grid">
        <label class="field"><span>${t('Title')}</span><input class="input" name="title" value="${pre.title || ''}" placeholder="${t('e.g. Revise chapter 4')}" ${editing || pre.taskId ? '' : raw('autofocus')}></label>
        <label class="field"><span>${t('Subject')}</span><select class="select" name="subjectId">${subjectOptions(pre.subjectId)}</select></label>
        <label class="field full"><span>${t('Date')}</span><input type="date" class="input" name="date" value="${date}" required></label>
        <label class="field"><span>${t('Start')}</span><input type="time" class="input" name="start" value="${start}" step="60" required></label>
        <label class="field"><span>${t('End')}</span><input type="time" class="input" name="end" value="${end}" step="60" required></label>
      </div>
      <div aria-live="polite"><div class="block-review" data-block-review hidden></div></div>
      ${editing && /Mac/.test(navigator.platform) && !(navigator.maxTouchPoints > 1) ?
        html`<div><button type="button" class="btn sm soft" data-cooly-calendar>${icon('calendar', 15)}Open in coolyUI Calendar</button></div>` : ''}
      ${editing ? html`<label class="row" style="cursor:pointer"><span class="switch"><input type="checkbox" name="done" ${editing.done ? raw('checked') : ''}><i></i></span><span>${t('Done')}</span></label>` : ''}`,
    foot: html`${editing ? html`<button type="button" class="btn danger left" data-del>${icon('trash', 15)}${t('Delete')}</button>${byId(state.tasks, editing.taskId) && isOpen(byId(state.tasks, editing.taskId)) ? html`<button type="button" class="btn" data-focus>${icon('play', 13)}${t('Focus')}</button>` : ''}` : ''}<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary" data-save-block>${editing ? t('Save') : t('Add block')}</button>`,
    onMount: (scrim, entry) => {
      const form = scrim.querySelector('form');
      form.querySelector('[data-cooly-calendar]')?.addEventListener('click', () => shareCalendarDraft(form));
      const reviewInput = e => {
        if (['date', 'start', 'end'].includes(e.target.name)) refreshReview(form);
      };
      form.addEventListener('input', reviewInput);
      form.addEventListener('change', reviewInput);
      form.addEventListener('click', e => {
        const use = e.target.closest('[data-use-slot]');
        if (!use) return;
        form.elements.start.value = use.dataset.start;
        form.elements.end.value = use.dataset.end;
        refreshReview(form);
        form.querySelector('[data-save-block]').focus();
      });
      refreshReview(form);
      const sel = scrim.querySelector('#ev-task'), title = scrim.querySelector('[name=title]'), sub = scrim.querySelector('[name=subjectId]');
      sel.addEventListener('change', () => { const task = byId(state.tasks, sel.value); if (task) { title.value = task.title; if (task.subjectId) sub.value = task.subjectId; } });
      const del = scrim.querySelector('[data-del]');
      if (del) del.onclick = () => { commit(s => { s.events = s.events.filter(x => x.id !== editing.id); }); closeModal(entry); toastUndo(t('Block deleted')); };
      const fc = scrim.querySelector('[data-focus]');
      if (fc) fc.onclick = () => { closeModal(entry); Timer.requestFocus({ taskId: editing.taskId, blockId: editing.done ? '' : editing.id, flow: false, minutes: clamp(toMin(editing.end) - toMin(editing.start), 5, 180) }); };
    },
    onSubmit: (d, form) => {
      if (!isYmd(d.date) || !isTime(d.start) || !isTime(d.end)) return false;
      if (d.end <= d.start) { toast(t('The end time must be after the start.'), { kind: 'danger' }); return false; }
      if (!refreshReview(form)) return false;
      const task = byId(state.tasks, d.taskId);
      const data = { title: d.title.trim() || (task ? task.title : ''), subjectId: d.subjectId || (task ? task.subjectId : ''), taskId: d.taskId, date: d.date, start: d.start, end: d.end };
      if (editing) {
        const block = byId(state.events, editing.id);
        if (!block) { toast(t('This block was removed.')); return; }
        const moved = block.date !== data.date || block.start !== data.start || block.end !== data.end;
        commit(() => { Object.assign(block, data, { done: !!d.done, auto: false }); });
        if (moved) toastUndo(t('Block moved to {day}, {start}–{end}', { day: fmtDate(data.date, 'short'), start: data.start, end: data.end }));
      }
      else { commit(s => { s.events.push({ id: uid(), ...data, done: false, auto: false }); }); toastUndo(t('Block added to {day}', { day: relDay(d.date).toLowerCase() })); }
    },
  });
}

/* ── timetable lesson editor ── */
function openLessonModal(lesson, preDay) {
  const editing = lesson && lesson.id ? lesson : null;
  const l = lesson || {};
  if (!state.subjects.length) { toast(t('Add a subject first.')); go('subjects'); return; }
  const last = state.lessons.filter(x => x.day === (preDay || 1)).sort((a, b) => b.end.localeCompare(a.end))[0];
  const defStart = l.start || (last ? fromMin(Math.min(1380, toMin(last.end) + 10)) : '08:00');
  const defEnd = l.end || fromMin(Math.min(1439, toMin(defStart) + 45));
  openModal({
    title: editing ? t('Edit class') : t('Add class'),
    body: html`
      <label class="field"><span>${t('Subject')}</span><select class="select" name="subjectId" required>${subjectOptions(l.subjectId || state.subjects[0].id, false)}</select></label>
      <div class="field"><span>${editing ? t('Day') : t('Days — pick every day this class repeats')}</span>
        <div class="daypick">${WD_KEYS.map(n => html`<label><input type="${editing ? 'radio' : 'checkbox'}" name="${editing ? 'day' : 'day' + n}" value="${n}" ${(editing ? l.day === n : n === (preDay || 0)) ? raw('checked') : ''}><span>${wdName(n, 'short')}</span></label>`)}</div>
      </div>
      <div class="form-grid">
        <label class="field"><span>${t('Start')}</span><input type="time" class="input" name="start" value="${defStart}" required></label>
        <label class="field"><span>${t('End')}</span><input type="time" class="input" name="end" value="${defEnd}" required></label>
        <label class="field full"><span>${t('Room (optional)')}</span><input class="input" name="room" value="${l.room || ''}" placeholder="${t('e.g. 204')}"></label>
      </div>`,
    foot: html`${editing ? html`<button type="button" class="btn danger left" data-del>${icon('trash', 15)}${t('Delete')}</button>` : ''}<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary">${editing ? t('Save') : t('Add class')}</button>`,
    onMount: (scrim, entry) => {
      const del = scrim.querySelector('[data-del]');
      if (del) del.onclick = () => { commit(s => { s.lessons = s.lessons.filter(x => x.id !== editing.id); }); closeModal(entry); toastUndo(t('Class removed')); };
      const st = scrim.querySelector('[name=start]'), en = scrim.querySelector('[name=end]');
      st.addEventListener('change', () => { if (isTime(st.value)) en.value = fromMin(Math.min(1439, toMin(st.value) + 45)); });
    },
    onSubmit: d => {
      if (!isTime(d.start) || !isTime(d.end) || d.end <= d.start) { toast(t('The end time must be after the start.'), { kind: 'danger' }); return false; }
      const days = editing ? [+d.day || l.day] : WD_KEYS.filter(n => d['day' + n]);
      if (!days.length) { toast(t('Pick at least one day.'), { kind: 'danger' }); return false; }
      if (editing) commit(s => { Object.assign(byId(s.lessons, editing.id), { subjectId: d.subjectId, day: days[0], start: d.start, end: d.end, room: d.room.trim() }); });
      else commit(s => { for (const day of days) s.lessons.push({ id: uid(), subjectId: d.subjectId, day, start: d.start, end: d.end, room: d.room.trim() }); });
    },
  });
}

/* ── auto-planner: reserve one sitting at a time, spreading large tasks across eligible days ── */
function placePlanBlock(item, day, proposals) {
  const budget = Math.min(day.capacity, item.need);
  if (budget < Math.min(15, item.need) || !day.free.length) return false;
  // For 55–60 minutes, leave enough time for a second sitting of at least 15 minutes.
  const want = budget <= 50 ? budget : Math.min(50, budget - 15);
  const length = ([a, b]) => b - a;
  const gap = day.free.find(g => length(g) >= want) || day.free.reduce((a, b) => length(a) >= length(b) ? a : b);
  const duration = Math.min(want, length(gap));
  const start = gap[0], end = start + duration;
  const { id, title, subjectId, due } = item.task;
  proposals.push({ taskId: id, title, subjectId, due, date: day.date, start, end });
  gap[0] = end + 10;
  if (length(gap) < 15) day.free.splice(day.free.indexOf(gap), 1);
  day.capacity -= duration;
  item.need -= duration;
  return true;
}

function fillPlanDays(item, days, proposals) {
  let placed = true;
  while (item.need > 0 && placed) {
    placed = false;
    for (const day of days) {
      if (placePlanBlock(item, day, proposals)) placed = true;
      if (item.need <= 0) break;
    }
  }
}

function computePlan(days = 7) {
  const today = todayStr(), now = nowMin(), lastDay = addDays(today, days - 1);
  const previous = [], keep = [], reserved = new Map();
  const loggedBlocks = groupBy(state.sessions.filter(s => s.blockId), s => s.blockId);
  for (const ev of state.events) {
    const upcoming = ev.date > today || (ev.date === today && toMin(ev.start) > now);
    const active = state.timer.status !== 'idle' && state.timer.blockId === ev.id;
    if (ev.auto && !ev.done && !active && !loggedBlocks.has(ev.id) && upcoming && ev.date <= lastDay) {
      previous.push(ev);
    } else {
      keep.push(ev);
      if (!ev.taskId || ev.done || ev.date < today) continue;
      const due = byId(state.tasks, ev.taskId)?.due;
      if (due >= today && ev.date > due) continue;
      const start = Math.max(toMin(ev.start), ev.date === today ? now : 0);
      const duration = toMin(ev.end) - toMin(ev.start);
      const credited = sum(loggedBlocks.get(ev.id) || [], session => session.min);
      const minutes = Math.max(0, Math.min(toMin(ev.end) - start, duration - credited));
      reserved.set(ev.taskId, (reserved.get(ev.taskId) || 0) + minutes);
    }
  }
  const dailyLimit = Number(state.settings.planningLimit) || 0;
  const byDay = groupBy(keep, ev => ev.date);
  const week = Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i), events = byDay.get(date) || [];
    return { date, free: freeOn(date, busyOn(date, events)), capacity: dailyLimit ? dailyLimit - sum(events, e => toMin(e.end) - toMin(e.start)) : Infinity };
  });
  const calendarDays = week.map(({date}) => ({
    date, windows: studyWindows(date), exception: !!byId(state.availability,date),
    deadlines: state.tasks.filter(task => isOpen(task) && task.due === date).map(task => task.title),
    exams: state.exams.filter(exam => exam.date === date).map(exam => exam.title),
    booked: keep.filter(event => event.date === date).map(({title,start,end,done}) => ({title,start,end,done})),
    classes: lessonsOn(date).map(l => ({title:subjName(l.subjectId) || t('Class'), start:l.start, end:l.end})),
    removed: [],
  }));
  const missed = state.events.filter(ev => {
    if (!ev.taskId || ev.date > today || (ev.date === today && toMin(ev.end) > now)) return false;
    const logs = loggedBlocks.get(ev.id);
    return !ev.done || (logs && sum(logs, s => s.min) < toMin(ev.end) - toMin(ev.start));
  });
  const recovery = [];
  const items = [];
  for (const task of openTasks()) {
    const pinned = task.planned >= today ? task.planned : '';
    const deadline = task.due >= today ? task.due : '';
    if (pinned > lastDay && (!deadline || deadline > lastDay)) continue;
    const past = missed.filter(ev => ev.taskId === task.id);
    const pastMinutes = sum(past, ev => toMin(ev.end) - toMin(ev.start));
    const logged = taskLogged(task.id);
    const need = (task.est || Math.max(30, pastMinutes)) - logged - (reserved.get(task.id) || 0);
    if (past.length && need > 0) recovery.push({ id: task.id, title: task.title, logged, need, date: past.map(b => b.date).sort().pop() });
    const cutoff = deadline && deadline <= lastDay ? deadline : '';
    if (need > 0) items.push({ task, need, pinned, cutoff, score: taskScore(task) });
  }
  items.sort((a, b) => (a.cutoff || '9999').localeCompare(b.cutoff || '9999') || b.score - a.score);
  const proposals = [];
  for (const item of items) {
    if (item.pinned && (!item.cutoff || item.pinned <= item.cutoff)) {
      fillPlanDays(item, week.filter(d => d.date === item.pinned), proposals);
    }
  }
  // After fixed bookings, tackle today's deadlines and overdue work with today's available time.
  const flexible = items.filter(item => !item.pinned);
  for (const item of flexible) {
    if (item.task.due && item.task.due <= today) fillPlanDays(item, week.slice(0, 1), proposals);
  }
  // Reserve the remaining days for the nearest live deadlines before allocating more catch-up time.
  for (const item of flexible) {
    if (item.need <= 0) continue;
    fillPlanDays(item, week.filter(d => !item.cutoff || d.date < item.cutoff), proposals);
    if (item.cutoff) fillPlanDays(item, week.filter(d => d.date === item.cutoff), proposals);
  }

  // Keep the identity of blocks which already match the preview, including across repeated runs.
  const previousByTask = groupBy(previous, ev => ev.taskId), matched = new Set();
  for (const p of proposals) {
    const same = (previousByTask.get(p.taskId) || []).find(e => e.date === p.date && e.start === fromMin(p.start) && e.end === fromMin(p.end)
      && e.title === p.title && (e.subjectId || '') === (p.subjectId || ''));
    if (same) { p.existingId = same.id; matched.add(same.id); }
  }
  for (const p of proposals) {
    if (p.existingId) continue;
    const old = (previousByTask.get(p.taskId) || []).find(e => !matched.has(e.id));
    if (old) {
      p.moveId = old.id;
      p.from = { date:old.date, start:old.start, end:old.end };
      matched.add(old.id);
    }
  }
  proposals.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const remaining = items.filter(x => x.need > 0).map(({ task, need, pinned }) =>
    ({ taskId: task.id, title: task.title, due: task.due, planned: pinned, minutes: need }));
  const removed = previous.filter(e => !matched.has(e.id));
  for (const day of calendarDays) day.removed = removed.filter(e => e.date === day.date).map(({id,title,start,end}) => ({id,title,start,end}));
  return { calendarDays, recovery, proposals, replaced: removed.map(e => e.id), remaining, dailyLimit };
}

function openStudyHours(date, usual, finish) {
  const weekday = dow(date), key = usual ? 'weekday-' + weekday : date;
  const snapshot = new Map(state.availability.map(r => [r.id, JSON.stringify(r.windows)]));
  const originalWindows = JSON.stringify(studyWindows(date, usual));
  const originalLimit = state.settings.planningLimit || 0;
  const row = ([start, end]) => html`<div class="hours-row">
    <input class="input" type="time" aria-label="Start time" required value="${start}">
    <span>–</span><input class="input" type="time" aria-label="End time" required value="${end}">
    <button type="button" class="btn icon ghost" data-remove-hour aria-label="Remove window">${icon('x',15)}</button></div>`;
  openModal({
    title: usual ? t('Usual {day} hours', {day:wdName(weekday,'long')}) : fmtDate(date,'long'),
    body: html`<div class="small muted">${usual ? t('Repeats each week. Dates with their own hours take precedence.') : t('These hours apply only to this date.')}</div>
      <div class="hours-list">${studyWindows(date, usual).map(row)}</div>
      <div class="hours-empty small muted">Unavailable for study</div>
      <button type="button" class="btn" data-add-hour>${icon('plus',14)} Add a study window</button>
      ${usual ? html`<label><input type="checkbox" name="copy"> Copy to school days</label>
        <label class="field">Daily booking limit for all days (minutes, optional)<input class="input" type="number" name="limit" min="15" max="1440" value="${state.settings.planningLimit || ''}"></label>` : ''}
      ${byId(state.availability,key) ? html`<button class="btn ghost" name="reset" formnovalidate>${usual ? 'Use default hours' : 'Use usual weekday hours'}</button>` : ''}`,
    foot: html`<button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Save availability</button>`,
    onMount: scrim => scrim.addEventListener('click', e => {
      if (e.target.closest('[data-add-hour]')) {
        const list = $('.hours-list', scrim);
        list.insertAdjacentHTML('beforeend', String(row(['',''])));
        list.lastElementChild.querySelector('input').focus();
      }
      e.target.closest('[data-remove-hour]')?.closest('.hours-row').remove();
    }),
    onSubmit: (d, form, submitter) => {
      const reset = submitter?.name === 'reset';
      if (!reset && !form.reportValidity()) return false;
      const ranges = $$('.hours-row', form).map(r => $$('input',r).map(i => i.value)).sort((a,b) => a[0].localeCompare(b[0]));
      if (!reset && ranges.some(([a,b],i) => a >= b || (i && ranges[i-1][1] > a))) {
        toast('Choose separate windows with the end after the start.'); return false;
      }
      const schoolDays = [...new Set(state.lessons.map(l => l.day))];
      const keys = new Set([key]);
      if (!reset && usual && d.copy) for (const n of schoolDays.length ? schoolDays : [1,2,3,4,5]) keys.add('weekday-' + n);
      const stale = [...keys].some(id => snapshot.get(id) !== JSON.stringify(byId(state.availability,id)?.windows));
      if (stale || originalWindows !== JSON.stringify(studyWindows(date, usual)) ||
          (usual && originalLimit !== (state.settings.planningLimit || 0))) {
        closeModal(); openStudyHours(date, usual, finish); toast('Availability changed. Review the latest hours.'); return false;
      }
      commit(s => {
        setStudyWindows(s,[...keys],reset ? null : ranges);
        if (usual && !reset) s.settings.planningLimit = Number(d.limit) || 0;
      });
      closeModal(); finish(); return false;
    },
  });
}

function correctRecoveryTime(taskId, refresh) {
  const sessions = state.sessions.filter(s => s.taskId === taskId && isYmd(s.date)).sort((a,b) => b.at - a.at);
  if (!sessions.length) return;
  const original = new Map(sessions.map(s => [s.id, s.min]));
  openModal({
    title: t('Correct logged time'),
    body: html`<label class="field">Study session<select class="select" name="sessionId">
      ${sessions.map(s => html`<option value="${s.id}">${fmtDate(s.date, 'short')} · ${fmtDur(s.min)} · ${s.kind === 'focus' ? 'Focus timer' : 'Manual log'}</option>`)}
      </select></label>
      <label class="field">Minutes studied<input class="input" type="number" min="1" name="minutes" value="${sessions[0].min}" required></label>`,
    foot: html`<button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Save correction</button>`,
    onMount: el => $('select', el).addEventListener('change', e => { $('input', el).value = original.get(e.target.value); }),
    onSubmit: (data, form) => {
      if (!form.reportValidity()) return false;
      const live = byId(state.sessions, data.sessionId);
      if (!live || live.taskId !== taskId || live.min !== original.get(data.sessionId)) {
        closeModal(); refresh(); toast('This session changed. Review the latest time.'); return false;
      }
      if (+data.minutes !== live.min) {
        commit(() => { live.min = +data.minutes; });
        toastUndo(t('Study time corrected'));
      }
      closeModal(); refresh(); return false;
    },
  });
}

function weekPreview(plan, selected) {
  return html`<div class="week-strip" aria-label="Choose a day">${plan.calendarDays.map(d => html`<button type="button" data-select-day="${d.date}" aria-pressed="${String(d.date === selected)}">${wdName(dow(d.date),'short')}<b>${pd(d.date).getDate()}</b></button>`)}</div>
    <div class="week-columns">${plan.calendarDays.map(day => {
      const blocks = plan.proposals.filter(p => p.date === day.date);
      return html`<section class="week-column" data-week-date="${day.date}" data-selected="${String(day.date === selected)}">
        <h3>${fmtDate(day.date,{weekday:'short',day:'numeric',month:'short'})}</h3>
        <div class="week-hours">${day.exception ? html`<small>Just this date</small>` : ''}${day.windows.length ? day.windows.map(w => html`<span>${w.join('–')}</span>`) : 'Unavailable'}</div>
        <details class="week-actions"><summary>Study hours</summary>
        <button type="button" class="linkbtn" data-hours="${day.date}">Edit this date</button>
        <button type="button" class="linkbtn" data-usual="${day.date}">Usual ${wdName(dow(day.date),'short')}</button>
        ${day.windows.length ? html`<button type="button" class="linkbtn" data-off="${day.date}">Unavailable this day</button>` : ''}</details>
        ${day.classes.length ? html`<details class="week-classes"><summary>${nt(day.classes.length,'class','classes')}</summary>${day.classes.map(c => html`<div><small>${c.start}–${c.end}</small> ${c.title}</div>`)}</details>` : ''}
        ${day.exams.map(name => html`<div class="week-deadline">Exam · ${name}</div>`)}
        ${day.deadlines.map(name => html`<div class="week-deadline">Due · ${name}</div>`)}
        ${day.booked.map(b => html`<div class="week-booking"><small>${b.done ? 'Completed' : 'Booked'} · ${b.start}–${b.end}</small>${b.title}</div>`)}
        ${blocks.map(b => html`<div class="week-booking proposed"><small>${b.moveId ? 'Move' : b.existingId ? 'Keep' : 'Add'} · ${fromMin(b.start)}–${fromMin(b.end)}</small>${b.title}${b.from ? html`<small>From ${fmtDate(b.from.date,'short')} · ${b.from.start}</small>` : ''}</div>`)}
        ${day.removed.map(b => html`<div class="week-booking removing"><small>Remove · ${b.start}–${b.end}</small>${b.title}</div>`)}
      </section>`;
    })}</div>`;
}

function openAutoPlan(plan = computePlan(), refreshed = false, selected = todayStr()) {
  const byDay = groupBy(plan.proposals, p => p.date);
  const total = sum(plan.proposals, p => p.end - p.start);
  const additions = plan.proposals.filter(p => !p.existingId);
  const moves = additions.filter(p => p.moveId).length;
  const summary = [[moves,'Move'],[additions.length - moves,'Add'],[plan.replaced.length,'Remove']].filter(([n]) => n).map(([n,label]) => label + ' ' + nt(n,'block','blocks')).join(' · ');
  const changes = !!summary;
  let overview;
  if (plan.proposals.length) {
    overview = html`<div class="plan-stats">
      <div><b class="num">${plan.proposals.length}</b><span>${tn(plan.proposals.length, 'block', 'blocks')}</span></div>
      <div><b class="num">${fmtDur(total)}</b><span>${t('study time')}</span></div>
      <div><b class="num">${byDay.size}</b><span>${tn(byDay.size, 'day', 'days')}</span></div>
    </div>`;
  } else if (plan.remaining.length) {
    overview = emptyState('calendar', t('No blocks fit'), t('Review the deadline and edit the available hours below.'));
  } else {
    overview = emptyState('calendar', t('No blocks to add'), openTasks().length ? t('There is no work left to schedule in the next seven days.') : t('Add a task to start planning.'));
  }
  const body = html`
    ${refreshed ? html`<p class="plan-notice" role="status">${t('Your schedule changed. Review the updated preview before applying it.')}</p>` : ''}
    ${total > 0 && !changes ? html`<p class="small">${t('Your calendar already matches this plan.')}</p>` : ''}
    <p class="plan-limits small muted">${plan.dailyLimit ? t('{n} daily booking limit',{n:fmtDur(plan.dailyLimit)}) : t('Bookings follow your available study windows.')}</p>
    ${overview}
    ${weekPreview(plan, selected)}
    ${plan.remaining.length ? html`<details class="plan-remaining" ${!total || plan.remaining.length <= 3 ? raw('open') : ''}>
      <summary>${t('Still to schedule')} <span class="num">${fmtDur(sum(plan.remaining, x => x.minutes))} · ${nt(plan.remaining.length, 'task', 'tasks')}</span></summary>
      <ul>${plan.remaining.map(x => {
        const dates = [x.planned && t('Planned for {d}', { d: fmtDate(x.planned, 'short') }), x.due && t('Due {d}', { d: fmtDate(x.due, 'short') })].filter(Boolean);
        const allocated = sum(plan.proposals.filter(p => p.taskId === x.taskId), p => p.end - p.start);
        const reason = x.planned && x.due && x.planned > x.due ? t('The planned day is after the deadline.') :
          t('{fit} fits in the available study windows {when}.', {fit:fmtDur(allocated), when:x.planned ? t('on the planned day') : x.due && x.due >= todayStr() ? t('before the deadline') : t('this week')});
        return html`<li><div class="grow">${x.title}<div class="tiny muted">${dates.join(' · ')}</div><div class="small muted">${reason}</div>
          <div class="row wrap">${plan.calendarDays.filter(d => (!x.planned || x.planned === d.date) && (!x.due || x.due < todayStr() || d.date <= x.due)).map(d => html`<button type="button" class="btn sm ghost" data-hours="${d.date}" title="Edit availability">${wdName(dow(d.date),'short')}</button>`)}</div><button type="button" class="btn sm" data-adjust="${x.taskId}">${t('Adjust task')}</button></div><b class="num">${fmtDur(x.minutes)}</b></li>`;
      })}</ul></details>` : ''}
    ${plan.recovery.length ? html`<section class="recover-list"><h3>After an unfinished block</h3>
      ${plan.recovery.map(r => html`<div><strong>${r.title}</strong><p class="small muted">${fmtDur(r.logged)} logged on this task · ${fmtDur(r.need)} left to schedule</p>
      <button type="button" class="btn sm" data-log="${r.id}">Log additional time</button>
      ${r.logged ? html`<button type="button" class="btn sm" data-correct="${r.id}">Correct logged time</button>` : ''}
      <button type="button" class="btn sm" data-finish="${r.id}">Mark task finished</button></div>`)}</section>` : ''}
    `;
  const entry = openModal({
    title: t('Auto-plan the next 7 days'), cls: 'wide weekly-planner', body,
    foot: changes ? html`<small class="left">${summary}</small><button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary" data-plan-apply>${icon('check', 15)}${t('Apply changes')}</button>` : html`<button type="button" class="btn" data-close>${t('Close')}</button>`,
    onMount: (scrim, preview) => scrim.addEventListener('click', e => {
      const control = e.target.closest('button');
      if (!control) return;
      const {selectDay, hours, usual, off, log, finish} = control.dataset;
      const refresh = (date = selected) => { closeModal(preview); openAutoPlan(computePlan(), false, date); };
      if (selectDay) {
        selected = selectDay;
        for (const col of $$('[data-week-date]',scrim)) col.dataset.selected = String(col.dataset.weekDate === selected);
        for (const tab of $$('[data-select-day]',scrim)) tab.setAttribute('aria-pressed',String(tab.dataset.selectDay === selected));
      }
      if (hours || usual) openStudyHours(hours || usual, !!usual, () => refresh(hours || usual));
      if (off) { commit(s => setStudyWindows(s,[off],[])); refresh(off); }
      if (finish && byId(state.tasks,finish) && isOpen(byId(state.tasks,finish))) { toggleTask(finish,true); refresh(); toastUndo('Task finished'); }
      if (control.dataset.correct) correctRecoveryTime(control.dataset.correct, refresh);
      if (log) {
        const task = byId(state.tasks,log);
        if (task) openLogModal({taskId:log, subjectId:task.subjectId, date:plan.recovery.find(r => r.id === log)?.date}, refresh.bind(null,selected));
      }
      const button = e.target.closest('[data-adjust]');
      if (!button) return;
      const task = byId(state.tasks, button.dataset.adjust); if (!task) return;
      const initial = { est: String(task.est || 30), planned: task.planned || '', due: task.due || '' };
      openModal({ title: task.title, body: html`
        <label class="field">${t('Estimate in minutes')}<input class="input" name="est" type="number" min="1" max="600" value="${task.est || 30}"></label>
        <label class="field">${t('Do it on')}<input class="input" name="planned" type="date" value="${task.planned || ''}"></label>
        <label class="field">${t('Due date')}<input class="input" name="due" type="date" value="${task.due || ''}"></label>`,
        foot: html`<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary">${t('Update preview')}</button>`,
        onSubmit: (d, form) => {
          if (!form.reportValidity() || !Number.isInteger(+d.est) || +d.est < 1) return false;
          const live = byId(state.tasks, task.id);
          if (live && Object.keys(initial).some(key => d[key] !== initial[key])) commit(() => {
            if (d.est !== initial.est) live.est = +d.est;
            if (d.planned !== initial.planned) live.planned = d.planned;
            if (d.due !== initial.due) setTaskField(live, 'due', d.due);
          });
          closeModal(); closeModal(preview); openAutoPlan(); return false;
        },
      });
    }),
    onSubmit: () => {
      if (!changes) return;
      const current = computePlan();
      if (JSON.stringify(current) !== JSON.stringify(plan)) {
        closeModal(entry);
        openAutoPlan(current, true, selected);
        return false;
      }
      const removed = new Set(plan.replaced);
      commit(s => {
        s.events = s.events.filter(e => !removed.has(e.id));
        for (const p of additions) {
          const existing = p.moveId && byId(s.events,p.moveId);
          if (existing) { Object.assign(existing,{date:p.date,start:fromMin(p.start),end:fromMin(p.end),title:p.title,subjectId:p.subjectId}); continue; }
          s.events.push({ id: uid(), title: p.title, subjectId: p.subjectId, taskId: p.taskId, date: p.date, start: fromMin(p.start), end: fromMin(p.end), done: false, auto: true });
        }
      });
      toastUndo(summary);
    },
  });
}
