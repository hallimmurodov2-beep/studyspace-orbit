'use strict';
/* ───────────── Tasks: list, board, projects, detail drawer ───────────── */


/* A deadline, a preferred work day and a booked time are independent.
   A missed plan belongs back in Unscheduled so it can be picked up again. */
function nextTaskBookings(today = todayStr(), now = nowMin()) {
  const byTask = new Map();
  for (const event of state.events) {
    if (!event.taskId || event.done || !isYmd(event.date) || event.date < today || (event.date === today && (!isTime(event.end) || toMin(event.end) <= now))) continue;
    const current = byTask.get(event.taskId);
    if (!current || event.date < current.date || (event.date === current.date && event.start < current.start))
      byTask.set(event.taskId, event);
  }
  return byTask;
}

/* Find one block for one task. A suggestion never changes a deadline, preferred
   day, or another booking. The editor asks for confirmation before writing. */
function taskTimeOptions(task, today = todayStr(), now = nowMin()) {
  if (!task || !isOpen(task) || nextTaskBookings(today, now).has(task.id)) return null;
  const {focusMin, planningLimit} = state.settings;
  const logged = taskLogged(task.id);
  const minutes = Math.max(0, task.est - logged) || focusMin;
  const planned = isYmd(task.planned) && task.planned >= today ? task.planned : '';
  const from = planned || today;
  let through = planned || addDays(today, 6);
  // Missed work can still be picked up today. Keep linked revision before
  // the exam. Without a start time, the last safe date is the day before.
  if (task.due && task.due < through) through = task.due < today ? today : task.due;
  const exam = task.examId && byId(state.exams, task.examId);
  if (exam?.date) {
    const last = isTime(exam.time) ? exam.date : addDays(exam.date, -1);
    if (last < through) through = last;
  }
  const running = state.timer.status === 'running' && !state.timer.flow ? Math.ceil(Timer.remaining() / MIN) : 0;
  const slots = [], alternatives = [];
  for (let date = from; date <= through; date = addDays(date, 1)) {
    const events = eventsOn(date);
    const capacity = planningLimit ? planningLimit - sum(events, e => toMin(e.end) - toMin(e.start)) : Infinity;
    // Treat timed exams as 45-minute bookings, as in Calendar export.
    const exams = state.exams.filter(e => e.date === date && isTime(e.time))
      .map(e => ({date, start:e.time, end:fromMin(toMin(e.time) + 45)}));
    const busy = busyOn(date, events.concat(exams));
    const earliest = date === today ? Math.ceil((now + Math.max(10, running + 5)) / 15) * 15 : 0;
    const cutoff = exam?.date === date && isTime(exam.time) ? toMin(exam.time) - 5 : 1439;
    const minimum = Math.min(minutes, 10);
    for (const [start, end] of freeOn(date, busy, minimum, earliest)) {
      const stop = Math.min(end, cutoff);
      const duration = Math.min(minutes, capacity, stop - start);
      if (duration < minimum) continue;
      const option = a => ({date, start:fromMin(a), end:fromMin(a + duration), duration});
      slots.push(option(start));
      // On a busy day there may be only one free stretch. Give the student
      // a choice of starts without flooding the list with adjacent times.
      const last = stop - duration;
      const middle = Math.round((start + last) / 30) * 15;
      if (middle - start >= 30 && last - middle >= 30) alternatives.push(option(middle));
      if (last - start >= 15) alternatives.push(option(last));
    }
  }
  const choices = [];
  const longest = (a,b) => b.duration - a.duration;
  // Stable sort favours distinct gaps over alternate starts of the same length.
  for (const slot of slots.concat(alternatives).sort(longest)) {
    if (!choices.some(c => c.date === slot.date && c.start === slot.start)) choices.push(slot);
    if (choices.length === 3) break;
  }
  choices.sort((a,b) => longest(a,b) || a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  return {from, through, logged, minutes, choices};
}

function taskGapButton(task, drawer = false) {
  const plan = taskTimeOptions(task);
  if (!plan) return '';
  const slot = plan.choices[0];
  const duration = fmtDur(plan.minutes);
  const need = task.est > plan.logged ? duration + ' left' : duration + ' session';
  const when = slot ? relDay(slot.date) + ' · ' + slot.start + '–' + slot.end : 'Check your study hours';
  const fit = !slot ? '' : slot.duration < plan.minutes ? ' · Partial' : ' · Free';
  return html`<button type="button" class="task-gap" data-key="find-${task.id}" data-act="find-time" data-id="${task.id}" aria-haspopup="dialog">
    <span class="task-gap-icon">${icon('clock',18)}</span>
    <span class="task-gap-info"><strong class="trunc">${drawer ? when : task.title}</strong>
      <small>${drawer ? need : when}${fit}</small></span>
    <span class="task-gap-link">Find time${icon('right',15)}</span>
  </button>`;
}

function findTimeButton(tasks, bookings = nextTaskBookings()) {
  const today = todayStr();
  const task = tasks.filter(x => isOpen(x) && !bookings.has(x.id) && !(x.planned > today))
    .sort((a,b) => taskScore(b) - taskScore(a))[0];
  return task ? taskGapButton(task) : '';
}

function openTaskTimes(id) {
  const task = byId(state.tasks, id);
  const plan = taskTimeOptions(task);
  if (!plan) { requestRender(); toast('This task is already booked or no longer open.'); return; }
  const {from, through, minutes, logged, choices} = plan;
  const snapshot = JSON.stringify(task);
  const need = task.est > logged ? fmtDur(minutes) + ' remaining' : fmtDur(minutes) + (task.est ? ' extra study' : ' focus session');
  const day = date => date === todayStr() ? 'today' : date === addDays(todayStr(), 1) ? 'tomorrow' : fmtDate(date);
  const when = task.due ? (isOverdue(task) ? 'Overdue' : 'Due ' + day(task.due)) : '';
  const range = from === through ? day(from) : fmtDate(from) + '–' + fmtDate(through);
  const message = from > through ? 'No study time remains before the deadline or exam on your chosen day.'
    : 'No opening fits your study hours and booking limit for ' + range + '.';
  // Recheck the task and calendar, including new logs, new bookings and
  // elapsed time, for both a suggested block and the manual fallback.
  function current(slot) {
    const live = byId(state.tasks, id), updated = taskTimeOptions(live);
    if (!updated || JSON.stringify(live) !== snapshot || logged !== updated.logged || minutes !== updated.minutes ||
      (slot && !updated.choices.some(c => c.date === slot.date && c.start === slot.start && c.end === slot.end))) {
      requestRender();
      toast('Your task or schedule changed. Check the latest openings.');
      return false;
    }
    return true;
  }
  openModal({
    title:'Find time', cls:'task-times',
    body: html`<div class="task-times-heading"><strong>${task.title}</strong>
        <span class="small muted">${need}${when ? ' · ' + when : ''}</span>
      </div>
      ${choices.length ? html`<fieldset><legend>Choose one study block</legend>
        ${choices.map((slot,i) => html`<label>
          <input type="radio" name="slot" value="${i}" ${i === 0 ? raw('checked') : ''}>
          <span><strong>${diffDays(slot.date, todayStr()) < 2 ? relDay(slot.date) : fmtDate(slot.date,'wdlong')}</strong><small>${fmtDate(slot.date)}</small></span>
          <span class="num"><strong>${slot.start}–${slot.end}</strong><small>${fmtDur(slot.duration)}${slot.duration < minutes ? ' · ' + fmtDur(minutes - slot.duration) + ' left' : ''}</small></span>
        </label>`)}
      </fieldset>` : html`<div class="task-times-empty">${icon('calendar',20)}<p>${message} Choose a time manually to see any conflicts.</p></div>`}`,
    foot:html`<button type="button" class="btn ghost left" data-manual-slot>Choose manually</button>
      ${choices.length ? html`<button class="btn primary">Add block</button>` : html`<button type="button" class="btn" data-close>Cancel</button>`}`,
    onMount: (el, entry) => {
      el.querySelector('[data-manual-slot]').onclick = () => {
        closeModal(entry);
        if (current()) openEventModal({taskId:id, title:task.title, subjectId:task.subjectId, date:from, minutes});
      };
    },
    onSubmit: data => {
      const slot = choices[data.slot];
      if (!slot || !current(slot)) return;
      const {date, start, end} = slot;
      commit(s => s.events.push({id:uid(), taskId:id, title:task.title, subjectId:task.subjectId, date, start, end, done:false, auto:false}));
      toastUndo('Study block added · ' + relDay(date) + ' at ' + start);
    },
  });
}
ACT['find-time'] = el => { finishTaskEdit(); openTaskTimes(el.dataset.id); };

function taskDates(task, studyStart, bookings) {
  const event = isOpen(task) && bookings?.get(task.id);
  const planned = isOpen(task) && bookings && task.planned;
  const timed = studyStart ? t('Today at {time}', { time: studyStart }) : event ? relDay(event.date) + ' at ' + event.start : '';
  const needsDay = planned && planned < todayStr();
  const showDay = planned && planned !== event?.date && !(needsDay && event);
  return html`${timed ? html`<span class="chip" title="Study block">${icon('clock', 12)}${timed}</span>` : ''}
    ${showDay ? html`<span class="chip task-workday ${needsDay ? 'missed' : ''}">${icon('pin', 12)}${needsDay ? 'Missed plan' : 'Plan'} · ${relDay(planned)}</span>` : ''}
    ${dueChip(task, !!timed || !!showDay)}`;
}

function taskSelectToggle(task, picked) {
  return html`<button type="button" class="task-pick" aria-label="Select ${task.title}" aria-pressed="${String(picked)}" data-act="task-pick" data-id="${task.id}">
    ${icon('check', 15)}
  </button>`;
}

function taskRow(task, opts = {}) {
  const done = task.status === 'done';
  const selecting = opts.selection && !done, picked = selecting && opts.selection.has(task.id);
  const stepsDone = task.steps.filter(s => s.done).length;
  const proj = byId(state.projects, task.projectId);
  return html`<div class="task ${done ? 'done' : ''} ${ui.taskOpen === task.id ? 'sel' : ''} ${picked ? 'picked' : ''}" data-key="t-${task.id}" data-act="${selecting ? 'task-pick' : 'open-task'}" data-id="${task.id}">
    ${selecting ? taskSelectToggle(task, picked) : html`<button class="check p${task.priority} ${done ? 'done' : ''}" data-act="toggle-task" data-id="${task.id}" aria-label="${t(done ? 'Reopen {name}' : 'Complete {name}', { name: task.title })}">${icon('check', 13)}</button>`}
    <div class="grow">
      ${selecting ? html`<span class="task-title trunc">${task.title}</span>` : html`<button type="button" class="task-title trunc" data-act="open-task" data-id="${task.id}">${task.title}</button>`}
      <div class="task-meta">
        ${opts.noSubject ? '' : subjChip(task.subjectId)}
        ${taskDates(task, opts.studyStart, opts.bookings)}
        ${task.status === 'doing' ? html`<span class="chip accent">${t('In progress')}</span>` : ''}
        ${task.est ? html`<span class="meta task-duration">${icon('clock', 12)}${fmtDur(task.est)}</span>` : ''}
        ${task.steps.length ? html`<span class="meta">${icon('list', 12)}${stepsDone}/${task.steps.length}</span>` : ''}
        ${task.repeat && task.repeat !== 'none' ? html`<span class="meta">${icon('repeat', 12)}</span>` : ''}
        ${proj && !opts.noProject ? html`<span class="meta">${icon('folder', 12)}<span class="trunc" style="max-width:120px">${proj.title}</span></span>` : ''}
      </div>
    </div>
    ${opts.bookings && !done && !selecting ? html`<button class="btn icon sm ghost task-plan" data-act="plan-tasks" data-id="${task.id}" aria-label="Choose a work day for ${task.title}" title="Choose a work day">${icon('calendar', 16)}</button>` : ''}
    ${done || selecting ? '' : html`<button class="btn icon sm ghost task-play" data-act="focus-task" data-id="${task.id}" aria-label="${t('Start focus on {name}', { name: task.title })}" title="${t('Start focus on this')}">${icon('play', 13)}</button>`}
  </div>`;
}

const TASK_FILTERS = [['all', 'All open', 'inbox'], ['today', 'Today', 'sun'], ['week', 'Next 7 days', 'calendar'], ['overdue', 'Overdue', 'alert'], ['unscheduled', 'Unscheduled', 'clock'], ['done', 'Completed', 'check']];

function filterTasks(f, day, bookings) {
  const today = todayStr(), wk = addDays(today, 7);
  if (f === 'done') return state.tasks.filter(x => x.status === 'done').sort((a, b) => b.doneAt - a.doneAt);
  if (f.startsWith('exam:')) return state.tasks.filter(x => x.examId === f.slice(5));
  if (f === 'today') return (day || todayAssignments()).tasks;
  let list = openTasks();
  if (f === 'unscheduled') {
    const booked = bookings || nextTaskBookings(today);
    return list.filter(x => (!x.planned || x.planned < today) && !booked.has(x.id));
  }
  if (f === 'week') list = list.filter(x => (x.due && x.due <= wk) || (x.planned && x.planned <= wk));
  else if (f === 'overdue') list = list.filter(x => x.due && x.due < today);
  else if (f.startsWith('subject:')) list = list.filter(x => x.subjectId === f.slice(8));
  else if (f.startsWith('project:')) list = state.tasks.filter(x => x.projectId === f.slice(8));
  return list;
}
function sortTasks(list) {
  return list.slice().sort((a, b) => (a.status === 'done') - (b.status === 'done') || (b.priority - a.priority) || (a.due || '9999').localeCompare(b.due || '9999') || a.createdAt - b.createdAt);
}
function groupTasks(list, mode) {
  const today = todayStr();
  const groups = [];
  const add = (key, label, items, cls = '') => { if (items.length) groups.push({ key, label, items: sortTasks(items), cls }); };
  if (mode === 'subject') {
    for (const s of state.subjects) add(s.id, s.name, list.filter(x => x.subjectId === s.id));
    add('none', t('No subject'), list.filter(x => !subjectOf(x.subjectId)));
  } else if (mode === 'priority') {
    for (const p of [3, 2, 1]) add('p' + p, t(PRIORITY[p]), list.filter(x => x.priority === p));
    add('p0', t('No priority'), list.filter(x => !x.priority));
  } else {
    const end = addDays(today, 7);
    add('over', t('Overdue'), list.filter(x => x.due && x.due < today), 'danger');
    add('today', t('Today'), list.filter(x => x.due === today));
    add('tom', t('Tomorrow'), list.filter(x => x.due === addDays(today, 1)));
    add('week', t('This week'), list.filter(x => x.due > addDays(today, 1) && x.due <= end));
    add('later', t('Later'), list.filter(x => x.due > end));
    add('none', t('No date'), list.filter(x => !x.due));
  }
  return groups;
}

function projectProgress(p) {
  const ts = state.tasks.filter(x => x.projectId === p.id);
  const total = ts.length + p.milestones.length;
  const done = ts.filter(x => x.status === 'done').length + p.milestones.filter(m => m.done).length;
  return { total, done, pct: total ? done / total : 0 };
}

function tasksRail(f, todayCount, unplanned) {
  const counts = { all: openTasks().length, today: todayCount, unscheduled: unplanned, week: filterTasks('week').length, overdue: filterTasks('overdue').length };
  const activeProjects = state.projects.filter(p => p.status !== 'archived');
  return html`<aside class="rail" aria-label="Task filters">
    ${TASK_FILTERS.map(([k, label, ic]) => html`<button class="rail-item ${f === k ? 'on' : ''}" aria-pressed="${String(f === k)}" data-act="task-filter" data-f="${k}">${icon(ic, 16)}<span class="grow trunc">${t(label)}</span>${counts[k] ? html`<small class="${k === 'overdue' ? 'hot' : ''}">${counts[k]}</small>` : ''}</button>`)}
    <div class="rail-label">${t('Projects')}<button class="btn icon sm ghost" data-act="new-project" title="${t('New project')}">${icon('plus', 14)}</button></div>
    ${activeProjects.map(p => { const pr = projectProgress(p); return html`<button class="rail-item task-project ${f === 'project:' + p.id ? 'on' : ''}" aria-pressed="${String(f === 'project:' + p.id)}" data-act="task-filter" data-f="project:${p.id}" title="${p.title}" style="--c:${p.color || subjColor(p.subjectId)}">
      ${icon('folder', 16)}<span class="grow trunc">${p.title}</span><small>${Math.round(pr.pct * 100)}%</small>
      <span class="project-meter"><i style="width:${pr.pct * 100}%"></i></span>
    </button>`; })}
    ${activeProjects.length ? '' : html`<div class="tiny faint" style="padding:2px 10px 8px">${t('Group big assignments into projects.')}</div>`}
    <div class="rail-label">${t('Subjects')}</div>
    ${state.subjects.map(s => { const n = openTasks().filter(x => x.subjectId === s.id).length; return html`<button class="rail-item ${f === 'subject:' + s.id ? 'on' : ''}" aria-pressed="${String(f === 'subject:' + s.id)}" data-act="task-filter" data-f="subject:${s.id}"><span class="grow trunc">${subjectLabel(s.id)}</span>${n ? html`<small>${n}</small>` : ''}</button>`; })}
  </aside>`;
}

function projectHeader(p) {
  const pr = projectProgress(p);
  const d = p.due ? diffDays(p.due, todayStr()) : null;
  return html`<section class="card pad project-head" style="--c:${p.color || subjColor(p.subjectId)}">
    <div class="row" style="gap:16px;align-items:flex-start">
      ${ring(pr.pct, 68, 7, 'var(--c)', html`<b class="num small">${Math.round(pr.pct * 100)}%</b>`)}
      <div class="grow">
        <div class="row wrap" style="gap:8px"><h2 class="h2">${p.title}</h2>${p.status === 'done' ? html`<span class="chip ok">${t('Completed')}</span>` : ''}${subjChip(p.subjectId)}${d != null ? html`<span class="chip ${d < 0 ? 'danger' : d <= 3 ? 'warn' : ''}">${icon('calendar', 12)}${relDay(p.due)}</span>` : ''}</div>
        ${p.notes ? html`<p class="small muted" style="margin-top:6px;white-space:pre-wrap">${p.notes}</p>` : ''}
        <div class="small faint" style="margin-top:6px">${t('{a} of {b} done', { a: pr.done, b: pr.total })}</div>
      </div>
      <button class="btn icon sm ghost" data-act="project-menu" data-id="${p.id}">${icon('more', 16)}</button>
    </div>
    <div class="milestones">
      <div class="eyebrow" style="margin:14px 0 6px">${t('Milestones')}</div>
      ${p.milestones.map(m => html`<div class="step" data-key="ms-${m.id}">
        <button class="check sq ${m.done ? 'done' : ''}" data-act="toggle-milestone" data-id="${p.id}" data-m="${m.id}">${icon('check', 12)}</button>
        <input class="input bare ${m.done ? 'struck' : ''}" value="${m.title}" data-change="milestone-title" data-id="${p.id}" data-m="${m.id}">
        <button class="btn icon sm ghost" data-act="del-milestone" data-id="${p.id}" data-m="${m.id}">${icon('x', 13)}</button>
      </div>`)}
      <form class="step" data-submit="add-milestone" data-id="${p.id}">${icon('plus', 15, 'faint')}<input class="input bare" name="title" placeholder="${t('Add a milestone…')}" autocomplete="off"></form>
    </div>
  </section>`;
}

function taskBoard(list, studyBlocks, bookings, selection) {
  const cols = [['todo', 'To do'], ['doing', 'In progress'], ['done', 'Done']];
  return html`<div class="kanban">${cols.map(([st, label]) => {
    const items = st === 'done' && !studyBlocks && !ui.tasks.filter.startsWith('exam:') && ui.tasks.filter !== 'unscheduled' ? state.tasks.filter(x => x.status === 'done' && (ui.tasks.filter.startsWith('project:') ? x.projectId === ui.tasks.filter.slice(8) : ui.tasks.filter.startsWith('subject:') ? x.subjectId === ui.tasks.filter.slice(8) : true)).sort((a, b) => b.doneAt - a.doneAt).slice(0, 15)
      : sortTasks(list.filter(x => x.status === st));
    return html`<div class="kan-col" data-status="${st}">
      <div class="kan-head"><span>${t(label)}</span><small>${items.length}</small></div>
      <div class="kan-list">${items.map(x => {
        const selecting = selection && isOpen(x), picked = selecting && selection.has(x.id);
        return html`<div class="kan-card ${x.status === 'done' ? 'done' : ''} ${picked ? 'picked' : ''}" draggable="${String(!selection)}" data-key="k-${x.id}" data-id="${x.id}" data-act="${selecting ? 'task-pick' : 'open-task'}" style="--c:${subjColor(x.subjectId)}">
        ${selecting ? html`<div class="kan-pick">${taskSelectToggle(x, picked)}<span class="kan-title">${x.title}</span></div>` : html`<button type="button" class="kan-title" data-act="open-task" data-id="${x.id}">${x.title}</button>`}
        <div class="task-meta">${subjChip(x.subjectId)}${taskDates(x, studyBlocks?.get(x.id)?.start, bookings)}${x.priority ? html`<span class="meta" style="color:${['', '#3d8bff', '#f2a52f', '#ff5d5d'][x.priority]}">${icon('flag', 12)}</span>` : ''}${x.est ? html`<span class="meta">${fmtDur(x.est)}</span>` : ''}</div>
      </div>`; })}
      ${items.length ? '' : html`<div class="kan-empty">${t('Drop tasks here')}</div>`}</div>
    </div>`; })}</div>`;
}

function taskSection(group, options) {
  const { key, items, label, cls } = group;
  const scope = JSON.stringify([ui.tasks.filter, ui.tasks.group, key]);
  const collapsed = !options.selection && ui.tasks.collapsed?.has(scope);
  const estimate = key === 'done' ? 0 : sum(items, x => x.est);
  return html`<section data-key="g-${key}" class="task-section">
    <h2><button class="group-head ${cls || ''}" aria-expanded="${String(!collapsed)}" data-act="task-fold" data-scope="${scope}" ${options.selection ? raw('disabled') : ''}>
      ${icon('down', 15)}<span class="trunc">${label}</span><small class="num">${items.length}</small>
      ${estimate ? html`<small class="group-time num">${icon('clock', 13)}${fmtDur(estimate)}</small>` : ''}
    </button></h2>
    <div class="card tasklist framed" ${collapsed ? raw('hidden') : ''}>${items.map(x => taskRow(x, { ...options, studyStart: options.studyBlocks?.get(x.id)?.start }))}</div>
  </section>`;
}
ACT['task-fold'] = el => setUI(u => {
  const collapsed = u.tasks.collapsed ||= new Set();
  const key = el.dataset.scope;
  if (collapsed.has(key)) collapsed.delete(key); else collapsed.add(key);
});

/* Selection only lives in the current Tasks view. The action bar always
   describes open items in the current filter, including expanded groups. */
function taskSelectionBar(tasks, selection) {
  const count = selection.size;
  const disabled = count ? '' : raw('disabled');
  const total = sum(tasks.filter(task => selection.has(task.id)), task => task.est);
  return html`<div class="task-selection" role="group" aria-label="Organize tasks" data-key="task-selection">
    <div class="pick-summary">
      <span role="status" class="num">${count} selected${total ? html`<span> · ${fmtDur(total)}</span>` : ''}</span>
      <button class="btn sm ghost" data-act="task-pick-all">${count === tasks.length ? 'Deselect all' : 'Select all ' + tasks.length}</button>
    </div>
    <div class="pick-actions">
      <button class="btn sm primary" data-act="plan-tasks" ${disabled}>${icon('calendar', 15)}Plan day</button>
      <button class="btn sm" data-act="edit-tasks" ${disabled}>${icon('edit', 15)}Edit</button>
      <button class="btn sm" data-act="finish-tasks" ${disabled}>${icon('check', 15)}Complete</button>
    </div>
    <button class="btn sm ghost icon" data-act="task-select" aria-label="Exit selection">${icon('x', 17)}</button>
  </div>`;
}

function clearTaskSelection() {
  ui.tasks.selected = null;
  ui.tasks.selectFilter = '';
}
window.addEventListener('hashchange', clearTaskSelection);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ui.tasks.selected && !ui.taskOpen && !modalStack.length && !_menuEl) ACT['task-select']();
});
ACT['task-select'] = () => {
  if (ui.tasks.selected) clearTaskSelection();
  else {
    ui.taskOpen = '';
    ui.tasks.selected = new Set();
    ui.tasks.selectFilter = ui.tasks.filter;
  }
  requestRender();
  queueMicrotask(() => $(ui.tasks.selected ? '[data-act="task-pick-all"]' : '.task-select')?.focus({ preventScroll: true }));
};
ACT['task-pick'] = el => setUI(u => {
  const ids = u.tasks.selected;
  if (!ids) return;
  if (ids.has(el.dataset.id)) ids.delete(el.dataset.id);
  else ids.add(el.dataset.id);
});
ACT['task-pick-all'] = () => setUI(u => {
  const ids = filterTasks(u.tasks.filter).filter(isOpen).map(task => task.id);
  u.tasks.selected = new Set(u.tasks.selected?.size === ids.length ? [] : ids);
});

/* Recheck the records before writing, in case a sync, Undo or another tab
   changed the selection while the dialog was open. Keep one Undo per batch. */
function taskEditSet(el) {
  const single = el.dataset.id, view = route.view, arg = route.arg;
  const ids = single ? new Set([single]) : ui.tasks.selected;
  const records = () => (single ? openTasks() : filterTasks(ui.tasks.filter)).filter(task=>isOpen(task) && ids?.has(task.id));
  const tasks = records();
  if (!tasks.length) return null;
  const snapshot = JSON.stringify(tasks);
  return {
    tasks,
    apply(change, message) {
      const live = records();
      if (route.view !== view || route.arg !== arg || (!single && view!=='tasks') || JSON.stringify(live) !== snapshot) {
        toast('Your task list changed. Review it and try again.');
        requestRender();
        return;
      }
      commit(s => { for (const task of live) change(task, s); });
      if (view==='tasks') clearTaskSelection();
      const snap = undoStack.at(-1);
      toast(message, {action: t('Undo'), onAction: () => {
        if (undoStack.at(-1) === snap) undo();
        else toast('Undo the newer edit first.');
      }});
    },
  };
}

function taskEditSummary(tasks) {
  return html`<div class="selected-tasks">
    ${tasks.slice(0, 3).map(task => html`<div>
      <i class="dot" style="--c:${subjColor(task.subjectId)}"></i><span class="trunc">${task.title}</span>
      ${task.due ? html`<small class="${isOverdue(task) ? 'late' : ''}">Due ${dayIn(task.due)}</small>` : ''}
    </div>`)}
    ${tasks.length > 3 ? html`<small>+ ${tasks.length - 3} more</small>` : ''}
  </div>`;
}

ACT['plan-tasks'] = el => {
  const batch = taskEditSet(el);
  if (!batch) return;
  const { tasks } = batch;
  const today = todayStr(), tomorrow = addDays(today, 1);
  const sameDay = tasks.every(task => task.planned === tasks[0].planned) && tasks[0].planned;
  const initial = sameDay && sameDay >= today ? sameDay : today;
  const label = nt(tasks.length, 'task', 'tasks');
  const chosen = new Set(tasks.map(task => task.id));
  const others = openTasks().filter(task => !chosen.has(task.id));
  const workDays = Array.from({length:7}, (_, i) => addDays(today, i));
  const countOn = day => others.filter(tk => tk.planned === day).length;
  const shortcuts = [[today, 'Today'], [tomorrow, 'Tomorrow']];
  openModal({
    title: 'Plan a work day', cls: 'task-organize',
    body: html`${taskEditSummary(tasks)}
      <div class="work-shortcuts">${shortcuts.map(([day,name]) => html`<button type="button" data-work-day="${day}">${name}</button>`)}</div>
      <div class="work-strip" role="group" aria-label="Next seven days">
        ${workDays.map(day => html`<button type="button" data-work-day="${day}" aria-label="${fmtDate(day,'long')}">
          <span>${fmtDate(day, 'wd')}</span><b>${pd(day).getDate()}</b>
        </button>`)}
      </div>
      <label class="field work-custom"><span>Do it on</span><input class="input" type="date" name="planned" min="${today}" value="${initial}" required></label>
      <div class="work-preview small" role="status"></div>
      <p class="small muted">Deadlines and calendar bookings stay in place.</p>`,
    foot: html`${tasks.some(task => task.planned) ? html`<button type="button" class="btn ghost left" data-clear-plan>Clear plan</button>` : ''}
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button class="btn primary" data-apply-plan>Save day</button>`,
    onMount: container => {
      const input = $('input[name=planned]',container), choices = $$('[data-work-day]',container);
      (choices.find(b => b.dataset.workDay === initial) || choices[0]).autofocus = true;
      const refresh = () => {
        const day = input.value;
        for (const b of choices) b.setAttribute('aria-pressed', String(b.dataset.workDay === day));
        const valid = isYmd(day) && day >= todayStr();
        $('[data-apply-plan]',container).disabled = !valid || day === sameDay;
        const late = tasks.filter(task => task.due && day > task.due).length;
        const count = countOn(day);
        $('.work-preview',container).innerHTML = String(!valid ? 'Choose today or a future day.' : html`<span>${count ? nt(count, 'other task', 'other tasks') + ' planned' : 'No other tasks planned'} for ${fmtDate(day, 'short')}.</span>
          ${late ? html`<span class="late">${icon('alert', 14)}${nt(late, 'deadline falls', 'deadlines fall')} before this day.</span>` : ''}`);
      };
      for (const b of choices) b.onclick = () => { input.value = b.dataset.workDay; refresh(); };
      input.oninput = refresh;
      const clear = $('[data-clear-plan]', container);
      if (clear) clear.onclick = () => {
        batch.apply(task => setTaskField(task, 'planned', ''), 'Work day cleared for ' + label);
        closeModal();
      };
      refresh();
    },
    onSubmit: ({planned: day}) => {
      if (day === sameDay || !isYmd(day) || day < todayStr()) return false;
      batch.apply(task => setTaskField(task, 'planned', day), label + ' planned for ' + fmtDate(day, 'short'));
    },
  });
};

ACT['edit-tasks'] = el => {
  const batch = taskEditSet(el);
  if (!batch) return;
  const { tasks } = batch;
  const label = nt(tasks.length, 'task', 'tasks');
  openModal({
    title: 'Edit ' + label, cls: 'task-organize',
    body: html`${taskEditSummary(tasks)}
      <label class="field"><span>Subject</span><select class="select" name="subject">
        <option value="keep">Keep current subject</option>${subjectOptions()}
      </select></label>
      <label class="field"><span>Priority</span><select class="select" name="priority">
        <option value="keep">Keep current priority</option>${options([[0,'No priority'],[1,'Low'],[2,'Medium'],[3,'High']])}
      </select></label>`,
    foot: html`<button class="btn ghost" type="button" data-close>Cancel</button><button class="btn primary" data-apply-edits disabled>Save changes</button>`,
    onMount: container => {
      const form = $('form', container);
      form.onchange = () => {
        const subject = form.elements.subject.value, priority = form.elements.priority.value;
        $('[data-apply-edits]',form).disabled = !tasks.some(tk => (subject !== 'keep' && tk.subjectId !== subject) || (priority !== 'keep' && tk.priority !== +priority));
      };
    },
    onSubmit: ({subject, priority}) => {
      if (subject === 'keep' && priority === 'keep') return false;
      if (subject && subject !== 'keep' && !subjectOf(subject)) { toast('Choose an existing subject.'); return false; }
      batch.apply(task => {
        if (subject !== 'keep') setTaskField(task, 'subjectId', subject);
        if (priority !== 'keep') setTaskField(task, 'priority', +priority);
      }, label + ' updated');
    },
  });
};

ACT['finish-tasks'] = el => {
  const batch = taskEditSet(el);
  if (!batch) return;
  const { tasks } = batch;
  const label = nt(tasks.length, 'task', 'tasks');
  const repeats = tasks.filter(task => task.repeat && task.repeat !== 'none').length;
  openModal({
    title: 'Complete ' + label + '?', cls: 'task-organize',
    body: html`${taskEditSummary(tasks)}
      ${repeats ? html`<p>${nt(repeats, 'repeating task will', 'repeating tasks will')} also create the next occurrence.</p>` : ''}`,
    foot: html`<button class="btn ghost" type="button" data-close autofocus>Cancel</button><button class="btn primary" data-apply-finish>Complete ${label}</button>`,
    onSubmit: () => batch.apply((task, s) => applyTaskStatus(s, task.id, true), label + ' completed'),
  });
};

VIEWS.tasks = {
  title: 'Tasks', icon: 'tasks',
  render(arg = '') {
    if (arg !== ui.tasks._arg) {
      ui.tasks._arg = arg;
      if (arg.startsWith('exam/')) ui.tasks.filter = 'exam:' + arg.slice(5);
      else if (arg.startsWith('project/')) ui.tasks.filter = 'project:' + arg.slice(8);
      else if (arg.startsWith('subject/')) ui.tasks.filter = 'subject:' + arg.slice(8);
      else if (arg === 'today' || arg === 'unscheduled') ui.tasks.filter = arg;
    }
    let f = ui.tasks.filter;
    if (f.startsWith('project:') && !byId(state.projects, f.slice(8))) f = ui.tasks.filter = 'all';
    if (f.startsWith('subject:') && !subjectOf(f.slice(8))) f = ui.tasks.filter = 'all';
    const exam = f.startsWith('exam:') ? byId(state.exams, f.slice(5)) : null;
    if (f.startsWith('exam:') && !exam) f = ui.tasks.filter = 'all';
    const day = todayAssignments(), bookings = nextTaskBookings();
    const unscheduled = filterTasks('unscheduled', day, bookings);
    const list = f === 'unscheduled' ? unscheduled : filterTasks(f, day);
    const studyBlocks = f === 'today' ? day.blocks : null;
    const project = f.startsWith('project:') ? byId(state.projects, f.slice(8)) : null;
    const subject = f.startsWith('subject:') ? subjectOf(f.slice(8)) : null;
    const title = exam ? exam.title : project ? project.title : subject ? subject.name : t((TASK_FILTERS.find(x => x[0] === f) || TASK_FILTERS[0])[1]);
    const board = ui.tasks.layout === 'board' && f !== 'done';
    const openList = project || exam ? list.filter(isOpen) : list;
    const groups = f === 'done' ? [{ key: 'done', label: t('Completed'), items: list.slice(0, 100) }] : groupTasks(openList, ui.tasks.group);
    const completed = project || exam ? list.filter(x => x.status === 'done') : [];
    const selectable = openList.filter(isOpen);
    if (!selectable.length || ui.tasks.selectFilter !== f) clearTaskSelection();
    const selection = ui.tasks.selected;
    if (selection) {
      const visible = new Set(selectable.map(task => task.id));
      for (const id of selection) if (!visible.has(id)) selection.delete(id);
    }
    const totalEst = sum(selectable, x => x.est);
    const defaults = exam ? { exam: exam.id, subject: exam.subjectId } : project ? { project: project.id, subject: project.subjectId || '' } : subject ? { subject: subject.id } : f === 'today' ? { due: todayStr() } : {};

    return html`
    <div class="page-head task-heading">
      <div><h1 class="h1">${exam ? exam.title : t('Tasks')}</h1><div class="sub">${f === 'done' ? nt(list.length, 'task completed', 'tasks completed') : html`${nt(openList.filter(isOpen).length, 'open task', 'open tasks')}${totalEst ? html` · ${t('about {n} of work', { n: fmtDur(totalEst) })}` : ''}`}</div></div>
      ${selectable.length ? html`<button class="btn task-select ${selection ? 'soft' : ''}" data-act="task-select" aria-pressed="${String(!!selection)}">${icon(selection ? 'x' : 'tasks',16)}${selection ? 'Cancel' : 'Select'}</button>` : ''}
      <div class="row wrap task-view-controls">
        ${f === 'done' ? '' : html`<div class="seg" role="group" aria-label="Group list by">${[['date', 'Date'], ['subject', 'Subject'], ['priority', 'Priority']].map(([k, l]) => html`<button class="${ui.tasks.group === k && !board ? 'on' : ''}" aria-pressed="${String(ui.tasks.group === k && !board)}" data-act="task-group" data-g="${k}">${t(l)}</button>`)}</div>
        <div class="seg" role="group" aria-label="Task layout"><button class="${board ? '' : 'on'}" aria-pressed="${String(!board)}" data-act="task-layout" data-l="list" title="${t('List')}">${icon('list', 15)}</button><button class="${board ? 'on' : ''}" aria-pressed="${String(board)}" data-act="task-layout" data-l="board" title="${t('Board')}">${icon('board', 15)}</button></div>`}
      </div>
    </div>
    <div class="tasks-layout ${selection ? 'selecting' : ''}">
      ${tasksRail(f, day.tasks.length, unscheduled.length)}
      <div class="col" style="gap:16px;min-width:0">
        <div class="task-tools">
          <div class="row wrap">
            ${[['all','All'],['today','Today'],['overdue','Overdue'],['unscheduled','Unscheduled']].map(([key,name]) => html`<button class="chip ${f === key ? 'on' : ''}" aria-pressed="${String(f === key)}" data-act="task-filter" data-f="${key}">${name}</button>`)}
          </div>
          <div class="tool-other">
            <label class="tool-select">${icon('list',14)}${t('Filter')}<select aria-label="${t('Filter tasks')}" data-change="task-scope">
              ${options([...TASK_FILTERS.map(([k,l]) => [k,t(l)]), ...state.subjects.map(s => ['subject:'+s.id,s.name]), ...state.projects.filter(p => p.status !== 'archived').map(p => ['project:'+p.id,p.title]), ...state.exams.map(e => ['exam:'+e.id,e.title])], f)}</select></label>
            ${f !== 'done' ? html`<label class="tool-select">${icon('board',14)}${t('View')}<select aria-label="${t('Task view')}" data-change="task-view">${options([['date',t('List by date')],['subject',t('List by subject')],['priority',t('List by priority')],['board',t('Board')]], board ? 'board' : ui.tasks.group)}</select></label>` : ''}
            ${!['all','today','overdue','unscheduled'].includes(f) ? html`<button class="active-scope" data-act="task-filter" data-f="all" aria-label="${t('Clear filter: {name}',{name:title})}"><span class="trunc">${title}</span>${icon('x',13)}</button>` : ''}
          </div>
        </div>
        ${project ? projectHeader(project) : ''}
        ${f === 'done' ? '' : html`<div data-key="inline-task" ${selection ? raw('hidden') : ''}>
          <form class="quick" data-submit="inline-add" data-input="quick-parse" data-due="${defaults.due || ''}" data-subject="${defaults.subject || ''}" data-project="${defaults.project || ''}" data-exam="${defaults.exam || ''}">
            ${icon('plus', 18)}
            <input name="q" autocomplete="off" aria-label="Add a task" enterkeyhint="done" placeholder="${exam || project || subject ? t('Add a task to {name}…', { name: title }) : (innerWidth < 600 ? 'Add a task…' : t('Add a task — try “Essay draft fri 1h !!”'))}">
            <button type="submit" class="btn sm primary submit-task">Add task</button>
            <button type="button" class="btn sm ghost paste-list" data-act="paste-assignments" aria-label="Paste a list of assignments">${icon('list', 15)} Paste list</button>
          </form>
          <div class="parsed" id="inline-parsed" data-keep></div>
        </div>`}
        ${f === 'unscheduled' && list.length && !selection ? html`<p class="small muted work-empty-hint">${icon('calendar',16)}Choose a work day for tasks with no upcoming plan or study block.</p>` : ''}
        ${selection ? taskSelectionBar(selectable, selection) : !board ? findTimeButton(selectable, bookings) : ''}
        ${f === 'unscheduled' && !list.length ? html`<div class="card">${emptyState('calendar', 'All planned', 'Every open task has a work day or a study block.', html`<button class="btn sm" data-act="task-filter" data-f="all">All open tasks</button>`)}</div>`
          : board ? taskBoard(list, studyBlocks, bookings, selection) : groups.length ? groups.map(g => taskSection(g, { studyBlocks, bookings, selection, noProject: !!project, noSubject: !!subject || ui.tasks.group === 'subject' }))
          : completed.length ? '' : html`<div class="card">${emptyState(f === 'done' ? 'check' : 'tasks', f === 'overdue' ? t('Nothing overdue') : f === 'done' ? t('Nothing completed yet') : t('No tasks here'), f === 'overdue' ? t('You are on top of everything.') : f === 'done' ? t('Finished tasks will collect here.') : t('Type a task above — dates, durations and priority are understood automatically.'))}</div>`}
        ${completed.length && !board ? taskSection({ key: 'done', label: t('Completed'), items: completed }, { noProject: !!project }) : ''}
      </div>
    </div>`;
  },
};

/* ── task detail drawer (available from every view) ── */
function nextDueLabel(date) {
  return t('Next due {date}', { date: fmtDate(date, { weekday: 'long', day: 'numeric', month: 'short' }) });
}
function drawerStudyBlocks(task, blocks, today) {
  const now = nowMin();
  const next = blocks.find(b => b.date > today || toMin(b.end) > now) || blocks[blocks.length - 1];
  const expanded = ui.expandedBlockTask === task.id;
  return html`<div class="field">
    <span>${t('Study blocks')}</span>
    <div class="col" id="drawer-blocks">
      ${(expanded ? blocks : [next]).map(b => {
        const when = `${fmtDate(b.date, 'short')} · ${b.start}–${b.end}`;
        return html`<button type="button" class="btn" data-key="block-${b.id}" data-act="edit-event" data-id="${b.id}" aria-label="${t('Edit study block, {when}', { when })}">
          ${icon('clock', 15)}<span class="grow num">${when}</span>${icon('edit', 15)}</button>`;
      })}
    </div>
    <div class="row wrap">
      ${blocks.length > 1 ? html`<button class="btn sm ghost" data-act="drawer-toggle-blocks" aria-controls="drawer-blocks" aria-expanded="${String(expanded)}">${expanded ? t('Show less') : t('Show all {n} blocks', { n: blocks.length })}</button>` : ''}
      <button class="btn sm" data-act="schedule-task" data-id="${task.id}">${icon('plus', 14)}${t('Add another block')}</button>
    </div>
  </div>`;
}
function taskDrawer(task) {
  const logged = taskLogged(task.id);
  const origin = task.sourceNoteId && byId(state.notes,task.sourceNoteId);
  const nextDue = isOpen(task) && nextRepeatDate(task.due, task.repeat, task.repeatMonthDay);
  const today = todayStr();
  const blocks = isOpen(task) ? state.events.filter(b => b.taskId === task.id && !b.done && b.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.end.localeCompare(b.end)) : [];
  const seg = (field, opts, cur) => html`<div class="seg">${opts.map(([v, l, c]) => html`<button type="button" class="${String(cur) === String(v) ? 'on' : ''}" data-act="task-set" aria-pressed="${String(String(cur) === String(v))}" data-f="${field}" data-v="${v}" ${c ? raw(`style="--pc:${c}"`) : ''}>${c ? html`<i class="dot" style="--c:${c}"></i>` : ''}${t(l)}</button>`)}</div>`;
  const expanded = ui.taskOptionsId === task.id;
  const summary = [['', 'Low', 'Medium', 'High'][task.priority], task.est && fmtDur(task.est),
    task.repeat !== 'none' && REPEAT_LABEL[task.repeat], byId(state.projects, task.projectId)?.title].filter(Boolean).join(' · ');
  return html`<div class="drawer-scrim" data-act="close-task"></div>
  <aside class="drawer" role="dialog" aria-label="Task details" id="drawer" data-key="drawer-${task.id}">
    <div class="drawer-head">
      <button class="check p${task.priority} ${task.status === 'done' ? 'done' : ''}" data-act="toggle-task" data-id="${task.id}" aria-label="${isOpen(task) ? 'Complete task' : 'Reopen task'}">${icon('check', 13)}</button>
      <div class="grow drawer-subject"><select class="select" aria-label="${t('Subject')}" data-change="task-field" data-f="subjectId">${subjectOptions(task.subjectId)}</select></div>
      <button class="btn icon sm ghost" data-act="task-menu" aria-label="Task options" aria-haspopup="menu" data-id="${task.id}">${icon('more', 16)}</button>
      <button class="btn icon sm ghost" data-act="close-task" aria-label="${t('Close')}">${icon('x', 16)}</button>
    </div>
    <div class="drawer-body">
      <textarea class="input bare drawer-title" aria-label="Task title" rows="1" data-change="task-field" data-input="autogrow" data-f="title" placeholder="${t('Task title')}">${task.title}</textarea>
      ${seg('status', [['todo', 'To do'], ['doing', 'In progress'], ['done', 'Done']], task.status)}
      <div class="form-grid drawer-dates">
        <label class="field"><span>${t('Due date')}</span><input type="date" class="input" value="${task.due}" data-change="task-field" data-f="due"></label>
        <label class="field"><span>${t('Do it on')}</span><input type="date" class="input" value="${task.planned}" data-change="task-field" data-f="planned"></label>
      </div>
      <div class="row wrap drawer-presets" role="group" aria-label="${t('Due date')}">
        ${[[t('Today'), today], [t('Tomorrow'), addDays(today, 1)], ...(nextLessonDate(task.subjectId) ? [[t('Next class'), nextLessonDate(task.subjectId)]] : []), [t('Next week'), addDays(weekStart(today), 7)], [t('No date'), '']].map(([l, v]) => html`<button class="chip ${task.due === v ? 'on' : ''}" data-act="task-set" aria-pressed="${String(task.due === v)}" data-f="due" data-v="${v}">${l}</button>`)}
      </div>
      ${isOpen(task) ? taskGapButton(task, true) : ''}
      <label class="field"><span>${t('Notes & instructions')}</span><textarea class="input drawer-notes" rows="2" data-change="task-field" data-f="notes" placeholder="${t('Details, links, page numbers…')}">${task.notes}</textarea></label>
      ${isOpen(task) ? html`<button class="source-note" data-act="edit-queue" data-id="${task.id}">
        ${icon('queue',17)}<span class="grow">${focusQueue().some(x=>x.taskId===task.id)?'Edit study queue':'Add to study queue'}</span>${icon('right',15)}
      </button>`:''}
      ${origin ? html`<button type="button" class="source-note" data-act="source-note" data-id="${origin.id}">
        ${icon('note',17)}<span class="grow trunc">From ${noteName(origin)}</span>${icon('right',15)}
      </button>` : ''}
      ${subjectLinks(task.subjectId, 2)}
      <div class="field"><span>${t('Steps')}${task.steps.length ? ` · ${task.steps.filter(s => s.done).length}/${task.steps.length}` : ''}</span>
        <div>
          ${task.steps.map(st => html`<div class="step" data-key="st-${st.id}">
            <button class="check sq ${st.done ? 'done' : ''}" aria-label="${st.done ? 'Reopen' : 'Complete'} ${st.title}" data-act="toggle-step" data-s="${st.id}">${icon('check', 12)}</button>
            <input class="input bare ${st.done ? 'struck' : ''}" value="${st.title}" aria-label="Step title" data-change="step-title" data-s="${st.id}">
            <button class="btn icon sm ghost" aria-label="Delete step ${st.title}" data-act="del-step" data-s="${st.id}">${icon('x', 13)}</button>
          </div>`)}
          <form class="step" data-submit="add-step"><button type="submit" aria-label="${t('Add a step…')}" class="drawer-add-step">${icon('plus', 15)}</button><input aria-label="${t('Add a step…')}" class="input bare" name="title" placeholder="${t('Add a step…')}" autocomplete="off"></form>
        </div>
      </div>
      ${blocks.length ? drawerStudyBlocks(task, blocks, today) : ''}
      ${task.est || logged ? html`<div><div class="spread small muted"><span>${t('Focus logged')}</span><span class="num">${fmtDur(logged)}${task.est ? ` / ${fmtDur(task.est)}` : ''}</span></div>${task.est ? html`<div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, Math.round(logged / task.est * 100))}%"></i></div>` : ''}</div>` : ''}
      <button class="drawer-options" aria-label="More options for priority, project, estimate and repeat" data-act="drawer-options" aria-controls="drawer-fields" aria-expanded="${String(expanded)}">
        ${t('More options')}<span class="muted grow">${summary}</span>${icon('down', 16)}
      </button>
      <div id="drawer-fields" ${expanded ? '' : raw('hidden')}>
        <div class="field"><span>${t('Priority')}</span>${seg('priority', [[0, 'None'], [1, 'Low', '#3d8bff'], [2, 'Medium', '#f2a52f'], [3, 'High', '#ff5d5d']], task.priority)}</div>
        <label class="field"><span>${t('Project')}</span><select class="select" data-change="task-field" data-f="projectId"><option value="">${t('None')}</option>${state.projects.filter(p => p.status !== 'archived' || p.id === task.projectId).map(p => html`<option value="${p.id}" ${p.id === task.projectId ? raw('selected') : ''}>${p.title}</option>`)}</select></label>
        <div class="form-grid">
          <label class="field"><span>${t('Estimate (min)')}</span><input type="number" min="0" max="600" step="5" class="input" value="${task.est || ''}" placeholder="—" data-change="task-field" data-f="est"></label>
          <label class="field"><span>${t('Repeat')}</span><select class="select" data-change="task-field" data-f="repeat">${options(Object.entries(REPEAT_LABEL).map(([k, l]) => [k, t(l)]), task.repeat || 'none')}</select>
            ${nextDue ? html`<small class="muted" data-next-due>${nextDueLabel(nextDue)}</small>` : ''}</label>
        </div>
      </div>
    </div>
    <div class="drawer-foot">
      ${task.status === 'done' ? '' : html`<button class="btn primary grow" data-act="focus-task" data-id="${task.id}">${icon('play', 14)}${t('Start focus')}</button>
      ${blocks.length ? '' : html`<button class="btn" data-act="schedule-task" data-id="${task.id}">${icon('calendar', 15)}${t('Schedule|button')}</button>`}`}
      <button class="btn icon danger ${task.status === 'done' ? '' : ''}" data-act="del-task" data-id="${task.id}" title="${t('Delete')}">${icon('trash', 16)}</button>
    </div>
  </aside>`;
}

const mutTask = (fn, opts) => commit(s => { const task = byId(s.tasks, ui.taskOpen); if (task) fn(task, s); }, opts);
ACT['drawer-options'] = () => {
  setUI(u => { u.taskOptionsId = u.taskOptionsId === u.taskOpen ? '' : u.taskOpen; });
  if (ui.taskOptionsId) queueMicrotask(() => $('#drawer-fields')?.scrollIntoView({
    block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  }));
};
ACT['drawer-toggle-blocks'] = () => setUI(u => { u.expandedBlockTask = u.expandedBlockTask === u.taskOpen ? '' : u.taskOpen; });

ACT['open-task'] = (el, e) => { if (e.target.closest('input,textarea,select')) return; setUI(u => { u.taskOpen = u.taskOpen === el.dataset.id ? '' : el.dataset.id; }); };
// Flush native change events while mutTask can still identify the assignment.
function finishTaskEdit() {
  if (ui.taskOpen && document.activeElement?.closest('#drawer [data-change]')) document.activeElement.blur();
}
ACT['source-note'] = el => {
  ACT['close-task']();
  ui.classSheet = null;
  go('notes/' + encodeURIComponent(el.dataset.id));
};
ACT['close-task'] = () => {
  finishTaskEdit();
  setUI(u => { u.taskOpen = ''; });
};
window.addEventListener('pagehide', finishTaskEdit, true);
ACT['toggle-task'] = el => {
  const task = byId(state.tasks, el.dataset.id); if (!task) return;
  if (isOpen(task)) completeTask(task);
  else toggleTask(task.id, false);
};
function completeTask(task, notify = true) {
  if (!isOpen(task)) return;
  const nextDue = toggleTask(task.id, true);
  Sound.tick();
  const today = todayStr();
  const finishedDue = task.due && task.due <= today && !openTasks().some(x => x.due && x.due <= today);
  if (finishedDue) confetti();
  const message = nextDue ? nextDueLabel(nextDue) : finishedDue ? t('Everything due today is done. Nice.') : t('Task completed');
  if (notify) toastUndo(message);
  return message;
}
ON.change['task-scope'] = el => setTaskFilter(el.value);
ON.change['task-view'] = el => setUI(u => { u.tasks.layout = el.value === 'board' ? 'board' : 'list'; if (el.value !== 'board') u.tasks.group = el.value; });
ACT['task-filter'] = el => setTaskFilter(el.dataset.f);
function setTaskFilter(filter) {
  ui.tasks._arg = '';
  ui.tasks.filter = filter;
  if (filter === 'today' || filter === 'unscheduled') go('tasks/' + filter);
  else if (route.arg) go('tasks');
  else requestRender();
}
ACT['task-group'] = el => setUI(u => { u.tasks.group = el.dataset.g; u.tasks.layout = 'list'; });
ACT['task-layout'] = el => setUI(u => { u.tasks.layout = el.dataset.l; });
ACT['task-set'] = el => {
  const f = el.dataset.f; let v = el.dataset.v;
  if (f === 'priority') v = +v;
  if (f === 'status') { const task = byId(state.tasks, ui.taskOpen); if (v === 'done' && task.status !== 'done') { completeTask(task); return; } if (v !== 'done' && task.status === 'done') { commit(s => { const x = byId(s.tasks, task.id); applyTaskStatus(s,x.id,false); x.status = v; }); return; } }
  mutTask(task => setTaskField(task, f, v));
};
ON.change['task-field'] = el => {
  const f = el.dataset.f; let v = el.value;
  if (f === 'est') v = clamp(Math.round(+v || 0), 0, 600);
  if (f === 'title') { v = v.replace(/\n/g, ' ').trim(); if (!v) { requestRender(); return; } }
  mutTask(task => setTaskField(task, f, v));
};
ON.input.autogrow = el => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; };
ON.keydown = ON.keydown || {};
ACT['toggle-step'] = el => mutTask(task => { const st = byId(task.steps, el.dataset.s); if (st) st.done = !st.done; });
ACT['del-step'] = el => mutTask(task => { task.steps = task.steps.filter(s => s.id !== el.dataset.s); });
ON.change['step-title'] = el => mutTask(task => { const st = byId(task.steps, el.dataset.s); if (st && el.value.trim()) st.title = el.value.trim(); });
ON.submit['add-step'] = (form, e) => {
  e.preventDefault();
  const inp = form.querySelector('input'), title = inp.value.trim();
  inp.focus();
  if (!title) return;
  mutTask(task => { task.steps.push({ id: uid(), title, done: false }); });
  inp.value = '';
};
ACT['del-task'] = el => {
  const id = el.dataset.id;
  commit(s => { s.tasks = s.tasks.filter(x => x.id !== id); s.events.forEach(ev => { if (ev.taskId === id) ev.taskId = ''; }); });
  ui.taskOpen = '';
  toastUndo(t('Task deleted'));
};
ACT['task-menu'] = el => {
  const task = byId(state.tasks, el.dataset.id); if (!task) return;
  openMenu(el, [
    { icon: 'layers', label: t('Duplicate'), fn: () => { const copy = newTask({ ...task, id: uid(), title: task.title + ' ' + t('(copy)'), status: 'todo', doneAt: 0, createdAt: Date.now(), steps: task.steps.map(s => ({ ...s, id: uid(), done: false })) }); delete copy.sourceNoteId; delete copy.sourceNoteText; commit(s => { s.tasks.push(copy); }); ui.taskOpen = copy.id; } },
    { icon: 'calendar', label: t('Change deadline to tomorrow'), fn: () => mutTask(x => setTaskField(x, 'due', addDays(todayStr(), 1))) },
    { icon: 'cards', label: t('Log time manually'), fn: () => openLogModal({ taskId: task.id, subjectId: task.subjectId }) },
    '-',
    { icon: 'trash', label: t('Delete'), danger: true, fn: () => ACT['del-task'](el) },
  ]);
};
ACT['schedule-task'] = el => { const task = byId(state.tasks, el.dataset.id); if (task) openEventModal({ taskId: task.id, title: task.title, subjectId: task.subjectId, date: task.planned || (task.due && task.due >= todayStr() ? task.due : todayStr()), minutes: task.est || 45 }); };
ON.input['quick-parse'] = form => {
  const box = $('#inline-parsed'); if (!box) return;
  const v = form.querySelector('input').value;
  if (!v.trim()) { box.innerHTML = ''; return; }
  // Show what will be saved, and name a date the student did not type.
  const options = inlineDefaults(form), typed = parseQuick(v), p = quickTaskFields(v, options);
  box.innerHTML = parsedChips({ ...typed, subjectId: p.subjectId, due: typed.due || (p.subjectId && p.due) || '' },
    !typed.due && !!homeworkDue(typed, p.subjectId, options)).map(String).join('');
};
document.addEventListener('submit', e => { if (e.target.matches && e.target.matches('form.quick')) { const box = $('#inline-parsed'); if (box) setTimeout(() => { box.innerHTML = ''; }, 0); } });

function assignmentList(text, scope = {}) {
  const key = task => JSON.stringify([task.title.trim().toLowerCase(), task.due || '', task.subjectId || '',
    task.projectId || '', task.examId || '', task.repeat || 'none', task.est || 0, task.priority || 0]);
  const known = new Set(state.tasks.filter(isOpen).map(key));
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const source = line.replace(/^(?:[-*•]|\d+[.)])\s+/, '').replace(/^\[ \]\s*/, '');
    const task = parseQuick(source);
    task.subjectId ||= scope.subject || '';
    task.due ||= scope.due || homeworkDue(task, task.subjectId, { homework: !scope.project && !scope.exam });
    task.est ||= Number(scope.est) || 0;
    task.priority ||= Number(scope.priority) || 0;
    task.examId = scope.exam || '';
    task.projectId = scope.project || '';
    const id = key(task);
    const reason = !task.title ? 'Needs a title' : known.has(id) ? 'Duplicate' : '';
    known.add(id);
    return { task, line, reason };
  });
}

function openAssignmentList(scope, initial = '', onAdded) {
  const target = byId(state.exams, scope.exam) || byId(state.projects, scope.project) || subjectOf(scope.subject);
  let preview;
  function render(form) {
    preview = assignmentList(form.elements.text.value, scope);
    const count = preview.filter(row => !row.reason).length;
    const submit = form.querySelector('[data-add-assignments]');
    submit.disabled = !count;
    submit.textContent = count ? 'Add ' + nt(count, 'task', 'tasks') : 'Add tasks';
    form.querySelector('[data-batch-status]').textContent = preview.length ? nt(count, 'task', 'tasks') + ' ready to add' : '';
    form.querySelector('[data-batch-preview]').innerHTML = String(html`${preview.map(({task,line,reason}) => html`<li>
      <span class="batch-symbol">${icon(reason ? 'alert' : 'plus', 15)}</span><div class="grow"><strong>${task.title || line}</strong>
      <div class="row wrap small muted">${reason || parsedChips(task)}</div></div></li>`)}`);
  }
  openModal({
    title: target ? 'Paste tasks for ' + (target.name || target.title) : 'Paste assignments', cls: 'wide',
    body: html`<label class="field">One task per line<textarea class="input" name="text" rows="5" autofocus
      placeholder="Physics worksheet tomorrow 45m !!&#10;Read chapter 4 fri 20m">${initial}</textarea></label>
      <span class="small muted">Include a due day, subject or duration on each line. Edit the list to change the preview.</span>
      <strong class="small" role="status" data-batch-status></strong><ul class="batch-preview" data-batch-preview></ul>`,
    foot: html`<button class="btn ghost" type="button" data-close>Cancel</button><button class="btn primary" data-add-assignments>Add tasks</button>`,
    onMount: el => {
      const form = el.querySelector('form');
      form.elements.text.addEventListener('input', () => render(form));
      render(form);
    },
    onSubmit: (data, form) => {
      if ((scope.exam && !byId(state.exams,scope.exam)) || (scope.project && !byId(state.projects,scope.project)) ||
          (scope.subject && !subjectOf(scope.subject))) {
        toast('The destination has changed. Reopen the list in Tasks.'); return false;
      }
      const rows = assignmentList(data.text, scope);
      if (JSON.stringify(rows) !== JSON.stringify(preview)) { render(form); toast('The task list changed. Review the updated preview.'); return false; }
      const additions = rows.filter(r => !r.reason).map(r => newTask(r.task));
      if (!additions.length) return false;
      commit(s => { s.tasks.push(...additions); });
      toastUndo(nt(additions.length, 'task', 'tasks') + ' added');
      if (onAdded) onAdded();
    },
  });
}
ACT['paste-assignments'] = el => openAssignmentList(el.closest('form').dataset);
document.addEventListener('paste', e => {
  const input = e.target.closest?.('form[data-submit="inline-add"] input[name="q"]');
  if (!input || input.value.trim()) return;
  const text = e.clipboardData?.getData('text/plain') || '';
  if (text.trim().includes('\n')) { e.preventDefault(); openAssignmentList(input.form.dataset, text); }
});

/* ── projects ── */
function openProjectModal(p) {
  const isNew = !p;
  p = p || { title: '', subjectId: '', due: '', notes: '', color: '' };
  openModal({
    title: isNew ? t('New project') : t('Edit project'),
    body: html`
      <label class="field"><span>${t('Name')}</span><input class="input" name="title" value="${p.title}" required placeholder="${t('e.g. History research paper')}" autofocus></label>
      <div class="form-grid">
        <label class="field"><span>${t('Subject')}</span><select class="select" name="subjectId">${subjectOptions(p.subjectId)}</select></label>
        <label class="field"><span>${t('Deadline')}</span><input type="date" class="input" name="due" value="${p.due}"></label>
      </div>
      <label class="field"><span>${t('Description')}</span><textarea class="input" name="notes" rows="3">${p.notes}</textarea></label>`,
    foot: html`<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary">${isNew ? t('Create project') : t('Save')}</button>`,
    onSubmit: d => {
      if (!d.title.trim()) return false;
      if (isNew) {
        const np = { id: uid(), title: d.title.trim(), subjectId: d.subjectId, due: d.due, notes: d.notes, color: '', status: 'active', milestones: [], createdAt: Date.now() };
        commit(s => { s.projects.push(np); });
        ui.tasks.filter = 'project:' + np.id; go('tasks');
      } else commit(s => { Object.assign(byId(s.projects, p.id), { title: d.title.trim(), subjectId: d.subjectId, due: d.due, notes: d.notes }); });
    },
  });
}
ACT['new-project'] = () => openProjectModal();
ACT['project-menu'] = el => {
  const p = byId(state.projects, el.dataset.id); if (!p) return;
  openMenu(el, [
    { icon: 'edit', label: t('Edit'), fn: () => openProjectModal(p) },
    { icon: 'check', label: p.status === 'done' ? t('Reopen project') : t('Mark as completed'), fn: () => commit(s => { const x = byId(s.projects, p.id); x.status = x.status === 'done' ? 'active' : 'done'; }) },
    { icon: 'inbox', label: t('Archive'), fn: () => { commit(s => { byId(s.projects, p.id).status = 'archived'; }); ui.tasks.filter = 'all'; toastUndo(t('Project archived')); } },
    '-',
    { icon: 'trash', label: t('Delete project'), danger: true, fn: () => { commit(s => { s.projects = s.projects.filter(x => x.id !== p.id); s.tasks.forEach(x => { if (x.projectId === p.id) x.projectId = ''; }); s.notes.forEach(x => { if (x.projectId === p.id) x.projectId = ''; }); }); ui.tasks.filter = 'all'; toastUndo(t('Project deleted — its tasks were kept')); } },
  ]);
};
const mutProject = (id, fn) => commit(s => { const p = byId(s.projects, id); if (p) fn(p); });
ACT['toggle-milestone'] = el => mutProject(el.dataset.id, p => { const m = byId(p.milestones, el.dataset.m); if (m) m.done = !m.done; });
ACT['del-milestone'] = el => mutProject(el.dataset.id, p => { p.milestones = p.milestones.filter(m => m.id !== el.dataset.m); });
ON.change['milestone-title'] = el => mutProject(el.dataset.id, p => { const m = byId(p.milestones, el.dataset.m); if (m && el.value.trim()) m.title = el.value.trim(); });
ON.submit['add-milestone'] = (form, e) => { e.preventDefault(); const inp = form.querySelector('input'), v = inp.value.trim(); if (!v) return; mutProject(form.dataset.id, p => { p.milestones.push({ id: uid(), title: v, done: false }); }); inp.value = ''; };

/* ── board drag & drop ── */
let _dragTask = '';
document.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('.kan-card'); if (!c) return; _dragTask = c.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', _dragTask); c.classList.add('dragging'); });
document.addEventListener('dragend', e => { const c = e.target.closest && e.target.closest('.kan-card'); if (c) c.classList.remove('dragging'); $$('.kan-col.over').forEach(x => x.classList.remove('over')); _dragTask = ''; });
document.addEventListener('dragover', e => { const col = e.target.closest && e.target.closest('.kan-col'); if (!col || !_dragTask) return; e.preventDefault(); $$('.kan-col.over').forEach(x => x !== col && x.classList.remove('over')); col.classList.add('over'); });
document.addEventListener('drop', e => {
  const col = e.target.closest && e.target.closest('.kan-col'); if (!col || !_dragTask) return;
  e.preventDefault();
  const id = _dragTask, st = col.dataset.status, task = byId(state.tasks, id);
  col.classList.remove('over');
  if (!task || task.status === st) return;
  if (st === 'done') completeTask(task);
  else commit(s => { const x = byId(s.tasks, id); applyTaskStatus(s,x.id,false); x.status = st; });
});

/* ── manual time log ── */
function openLogModal(pre = {}, onLogged) {
  openModal({
    title: t('Log study time'), cls: 'narrow',
    body: html`
      <div class="form-grid">
        <label class="field"><span>${t('Minutes')}</span><input type="number" class="input" name="min" min="1" max="600" value="${pre.min || 30}" required autofocus></label>
        <label class="field"><span>${t('Date')}</span><input type="date" class="input" name="date" value="${pre.date || todayStr()}" max="${todayStr()}" required></label>
        <label class="field full"><span>${t('Subject')}</span><select class="select" name="subjectId">${subjectOptions(pre.subjectId)}</select></label>
      </div>`,
    foot: html`<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary">${t('Log time')}</button>`,
    onSubmit: (d, form) => {
      if (!form.reportValidity() || !isYmd(d.date) || d.date > todayStr()) return false;
      const min = Number(d.min);
      const at = pd(d.date); at.setHours(16, 0, 0, 0);
      commit(s => { s.sessions.push({ id: uid(), date: d.date, at: at.getTime(), min, subjectId: d.subjectId, taskId: pre.taskId || '', kind: 'manual', rating: 0 }); });
      toastUndo(t('{n} logged', { n: fmtDur(min) }));
      if (onLogged) { closeModal(); onLogged(); return false; }
    },
  });
}
ACT['log-time'] = () => openLogModal();
