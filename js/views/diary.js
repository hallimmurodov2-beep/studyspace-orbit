'use strict';
/* ───────────── Diary: the school week the way a paper diary shows it — lesson · homework · mark ───────────── */

const diaryWeek = () => weekStart(ui.diary.anchor || todayStr());

/* one day of the diary as data (also used by the tests) */
function diaryDayData(date) {
  const due = sortTasks(state.tasks.filter(x => x.due === date));
  const marks = state.grades.filter(g => g.date === date);
  const seen = new Set(), usedT = new Set(), usedG = new Set();
  const rows = lessonsOn(date).map(l => {
    const first = !seen.has(l.subjectId); seen.add(l.subjectId);            // a double lesson shows its homework once
    const hw = first ? due.filter(x => x.subjectId === l.subjectId) : [];
    const gs = first ? marks.filter(g => g.subjectId === l.subjectId) : [];
    hw.forEach(x => usedT.add(x.id)); gs.forEach(g => usedG.add(g.id));
    return { lesson: l, first, hw, marks: gs };
  });
  return { date, rows, other: due.filter(x => !usedT.has(x.id)), otherMarks: marks.filter(g => !usedG.has(g.id)), exams: state.exams.filter(e => e.date === date), off: dayOff(date), cancelled: cancelledOn(date) };
}

function diaryTask(x, action = 'toggle-task') {
  const done = x.status === 'done';
  return html`<div class="dy-task ${done ? 'done' : ''}" data-key="dyt-${x.id}">
    <button class="check sq p${x.priority} ${done ? 'done' : ''}" data-act="${action}" data-id="${x.id}" aria-label="${t(done ? 'Reopen {name}' : 'Complete {name}', { name: x.title })}">${icon('check', 11)}</button>
    <button class="dy-title" data-act="open-task" data-id="${x.id}">${x.title}</button>
  </div>`;
}
const diaryMark = g => html`<button class="dy-g" data-act="edit-grade" data-id="${g.id}" title="${g.title || ''}">${recordedGradeBadge(g)}</button>`;

function diaryDay(d) {
  const { date } = d, today = todayStr();
  const tasks = [...d.rows.flatMap(r => r.hw), ...d.other], done = tasks.filter(x => x.status === 'done').length;
  const adding = (subjectId) => ui.diary.add === date + '|' + subjectId;
  const hwCell = (subjectId, list, canAdd, lessonId = '') => {
    const next = lessonId && nextLessonDate(subjectId, date);
    const assigned = lessonId ? state.tasks.filter(x => x.assignedOn === date && x.assignedLessonId === lessonId && x.due !== date) : [];
    return html`<div class="dy-hw ${list.length ? 'has' : ''}">
      ${list.map(task => diaryTask(task))}
      ${assigned.map(x => html`<div class="dy-assigned">${diaryTask(x)}<small>${x.due ? t('Due {d}', {d:fmtDate(x.due,'short')}) : t('No due date')}</small></div>`)}
      ${adding(subjectId) && canAdd ? html`<form class="dy-form" data-keep data-key="hw-${date}-${lessonId}" data-submit="diary-hw" data-keydown="diary-hw-key" data-subject="${subjectId}" data-date="${date}" data-lesson="${lessonId}" data-default-due="${next || date}">
        <input name="q" data-input="diary-parse-date" aria-label="${t('Homework')}" required autocomplete="off" placeholder="${t('Homework…')}">
        <label>${next ? t('Next {name} class · {date}', {name:subjName(subjectId), date:fmtDate(next,'short')}) : t('Due date')}<input type="date" required aria-label="${t('Due date')}" name="due" value="${next || date}"></label>
        <div class="row"><button class="btn sm primary">${t('Save')}</button><button type="button" class="btn sm ghost" data-act="diary-cancel">${t('Cancel')}</button></div></form>`
        : canAdd ? html`<button class="dy-add ${list.length ? '' : 'wide'}" data-act="diary-add" data-subject="${subjectId}" data-date="${date}" title="Add homework" aria-label="Add homework · ${subjName(subjectId)} · ${fmtDate(date)}">${icon('plus', 14)}${list.length ? '' : html`<span>Homework</span>`}</button>` : ''}
    </div>`;
  };
  return html`<section class="card dy-day ${date === today ? 'today' : ''} ${date < today ? 'past' : ''} ${d.off ? 'off' : ''}" data-key="dy-${date}" data-date="${date}">
    <header class="dy-head">
      <b>${wdName(dow(date), 'long')}</b><span class="muted num">${fmtDate(date, 'short')}</span>
      ${date === today ? html`<span class="chip accent">${t('Today')}</span>` : ''}
      <span class="grow"></span>
      ${tasks.length ? html`<span class="dy-count tiny ${done === tasks.length ? 'dy-alldone' : 'faint'} num" title="Homework · ${done} of ${tasks.length} done">${icon(done === tasks.length ? 'check' : 'tasks', 13)}${done}/${tasks.length}</span>` : ''}
      <button class="btn icon sm ghost dy-menu no-print" data-act="diary-day-menu" data-date="${date}" aria-label="${t('Day options')}">${icon('more', 15)}</button>
    </header>
    ${d.exams.length ? html`<div class="dy-exams">${d.exams.map(e => html`<button class="chip warn" data-act="jump-exam" data-id="${e.id}" title="${e.title}">${icon('exam', 12)}<span class="trunc">${e.title}</span></button>`)}</div>` : ''}
    ${d.rows.length ? d.rows.map((r, i) => { const l = r.lesson, s = subjectOf(l.subjectId);
      const live = date === today && toMin(l.start) <= nowMin() && nowMin() < toMin(l.end);
      return html`
      <div class="dy-row" ${live ? raw('aria-current="time"') : ''} style="--c:${s ? s.color : 'var(--accent)'}" data-key="dyr-${date}-${l.id}">
        <span class="dy-n num">${i + 1}</span>
        <button class="dy-subj" data-act="open-class" data-id="${l.id}" data-date="${date}" title="${l.start}–${l.end}${l.room ? ' · ' + l.room : ''}">${s ? subjectLabel(s.id) : t('Class')}<small class="num">${l.was ? html`<i class="dy-swap" title="${t('instead of {name}', { name: subjName(l.was) })}">${icon('swap', 10)}</i>` : ''}${l.start}${live ? ' · Now' : ''}</small></button>
        ${hwCell(l.subjectId, r.hw, r.first, l.id)}
        <div class="dy-mark">${r.marks.map(diaryMark)}${r.first && !r.marks.length && date <= today ? html`<button class="dy-add" data-act="diary-grade" data-subject="${l.subjectId}" data-date="${date}" title="Add grade" aria-label="Add grade · ${subjName(l.subjectId)} · ${fmtDate(date)}">${icon('star', 14)}</button>` : ''}</div>
      </div>`; }) : d.off ? html`<div class="dy-empty off">${icon('sun', 15)}<span><b>${t('No school')}</b>${d.off.name ? html` · ${d.off.name}` : ''}</span></div>` : html`<div class="dy-empty">${t('No classes')}</div>`}
    ${d.cancelled.length ? html`<div class="dy-cancelled" data-key="dyc-${date}"><span class="trunc">${t('Cancelled: {list}', { list: d.cancelled.map(l => subjName(l.subjectId) || t('Class')).join(', ') })}</span><button class="linkbtn no-print" data-act="diary-restore" data-date="${date}">${t('Restore')}</button></div>` : ''}
    ${d.other.length || d.otherMarks.length || adding('') ? html`
      <div class="dy-row other" data-key="dyo-${date}">
        <span class="dy-n">${icon('inbox', 13)}</span>
        <span class="dy-subj plain"><span class="trunc">${d.other.length ? t('Also due') : t('Other marks')}</span></span>
        ${hwCell('', d.other, false)}
        <div class="dy-mark">${d.otherMarks.map(diaryMark)}</div>
      </div>` : ''}
  </section>`;
}

function diaryHomeworkWeek(days, tasks) {
  const open = tasks.filter(isOpen);
  const grouped = groupBy(sortTasks(open), task => task.due);
  const selected = days.includes(ui.diary.day) ? ui.diary.day : '';
  const dates = selected ? [selected] : days.filter(d => grouped.has(d));
  const selectedDays = ['', ...days];
  return html`<section class="card pad diary-homework">
    <div class="card-head"><h2 class="h2">Homework to finish</h2>
      <label class="dy-jump no-print">Go to date<input type="date" class="input" aria-label="Go to date" data-change="diary-jump" value="${selected}"></label>
    </div>
    <div class="dy-week-strip no-print" role="group" aria-label="Open homework by due date">
      ${selectedDays.map(date => {
        const count = date ? (grouped.get(date) || []).length : open.length;
        const label = date ? fmtDate(date, 'long') : 'Whole week';
        return html`<button type="button" data-key="filter-${date || 'week'}" data-act="diary-homework-day" data-date="${date}"
          aria-pressed="${String(date === selected)}" aria-label="${label} · ${nt(count, 'open task', 'open tasks')}">
          <span>${date ? wdName(dow(date),'short') : 'Week'}</span><b>${count}</b></button>`;
      })}
    </div>
    ${dates.map(date => {
      const list = grouped.get(date) || [];
      return html`<section class="dy-work-day" data-key="homework-${date}" data-work-date="${date}">
        <div class="dy-work-head"><h3>${fmtDate(date, 'long')}</h3>
          <div class="row no-print"><button class="btn sm ghost" data-act="diary-show-day" data-date="${date}">View day</button>
            <button class="btn sm" data-act="diary-add-due" data-date="${date}" aria-label="Add homework due ${fmtDate(date, 'long')}">${icon('plus',13)} Add homework</button></div>
        </div>
        ${list.length ? list.map(task => html`<div class="dy-work-row" data-key="work-${task.id}">
          ${diaryTask(task, 'diary-complete')}<div class="dy-work-meta">${subjChip(task.subjectId)}${task.est ? html`<span>${fmtDur(task.est)}</span>` : ''}</div>
        </div>`) : html`<p class="small muted">No open homework due this day.</p>`}
      </section>`;
    })}
    ${dates.length ? '' : html`<p class="small muted dy-week-empty">No open homework due this week. Choose a day to add an assignment.</p>`}
  </section>`;
}

VIEWS.diary = {
  title: 'Diary', icon: 'diary',
  render() {
    const ws = diaryWeek(), today = todayStr();
    const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const tasks = state.tasks.filter(x => x.due >= ws && x.due <= days[6]);
    const done = tasks.filter(x => x.status === 'done').length;
    const homework = ui.diary.mode === 'homework';
    const data = homework ? [] : days.map(diaryDayData).filter((d, i) =>
      i < 5 || d.rows.length || d.other.length || d.otherMarks.length || d.exams.length || d.off || d.cancelled.length || d.date === ui.diary.day);
    const marks = state.grades.filter(g => g.date >= ws && g.date <= addDays(ws, 6));
    const avg = marks.length ? sum(marks, normGrade) / marks.length : null;
    const thisWeek = ws === weekStart(today), tr = termOf(ws) || termOf(addDays(ws, 6));
    return html`
    <div class="diary-controls">
    <div class="page-head">
      <div><h1 class="h1">${t('Diary')}</h1><div class="sub">${thisWeek ? t('This week') : `${fmtDate(ws, 'short')} – ${fmtDate(addDays(ws, 6), 'short')}`}${tr ? html` · ${t(tr.name)}` : ''} · ${tasks.length ? t('homework {a} of {b} done', { a: done, b: tasks.length }) : t('no homework written down')}${avg != null ? html` · ${nt(marks.length, 'grade', 'grades')}, ${t('average')} <b class="num">${fmtGrade(avg)}</b>` : ''}</div></div>
      <div class="row wrap no-print date-controls">
        <button class="btn icon" data-act="diary-nav" data-d="-1" aria-label="${t('Previous')}">${icon('left', 16)}</button>
        <button class="btn" data-act="diary-nav" data-d="0">${t('Today')}</button>
        <button class="btn icon" data-act="diary-nav" data-d="1" aria-label="${t('Next')}">${icon('right', 16)}</button>
        <button class="btn hide-m" data-act="diary-print">${icon('download', 16)}${t('Print')}</button>
      </div>
    </div>
    <div class="dy-toolbar no-print">
      <div class="dy-view-switch seg" role="group" aria-label="Diary view">
        <button class="${homework ? '' : 'on'}" aria-pressed="${String(!homework)}" data-act="diary-mode" data-mode="timetable">${icon('diary',14)} Timetable</button>
        <button class="${homework ? 'on' : ''}" aria-pressed="${String(homework)}" data-act="diary-mode" data-mode="homework">${icon('tasks',14)} Homework</button>
      </div>
      ${homework || !data.some(d => d.rows.length || d.other.length || d.otherMarks.length || d.exams.length || d.off || d.cancelled.length) ? '' : html`
        <div class="dy-shortcuts" role="group" aria-label="Jump to day">
          ${days.map(d => html`<button data-act="diary-show-day" data-date="${d}" class="${d === today ? 'today' : ''}" aria-label="Jump to ${fmtDate(d,'long')}" aria-current="${d === today ? 'date' : 'false'}">
            <span>${fmtDate(d, 'wd')}</span><b class="num">${pd(d).getDate()}</b>
          </button>`)}
        </div>`}
    </div>
    </div>
    ${homework ? diaryHomeworkWeek(days, tasks) : html`
    ${!state.lessons.length ? html`<div class="card" style="margin-bottom:16px">${emptyState('diary', t('Add your timetable first'), t('The diary lists each day’s classes with a place for the homework and the mark, like the paper one.'), html`<div class="row wrap" style="justify-content:center"><button class="btn primary" data-act="paste-timetable">${icon('list', 16)}${t('Paste timetable')}</button><a class="btn" href="#/settings/timetable">${t('Set up timetable')}</a></div>`)}</div>` : ''}
    ${state.lessons.length || tasks.length || marks.length || data.some(d => d.date === ui.diary.day || d.exams.length || d.off || d.cancelled.length) ? html`<div class="diary">${data.map(diaryDay)}</div>
    <div class="hint no-print" style="margin-top:12px">${t('Tap a subject for class details, + to add homework or the star to record a grade.')}</div>` : ''}`}`;
  },
  after() {
    if (ui.diary.scrollDay) {
      const date = ui.diary.scrollDay;
      delete ui.diary.scrollDay;
      const day = $(`.dy-day[data-date="${date}"]`);
      if (day) {
        day.tabIndex = -1;
        day.focus({ preventScroll: true });
        day.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      }
    }
  },
};

ACT['diary-mode'] = el => setUI(u => { u.diary.mode = el.dataset.mode; u.diary.add = ''; });
ACT['diary-homework-day'] = el => setUI(u => { u.diary.day = el.dataset.date; });
ACT['diary-complete'] = el => {
  const task = byId(state.tasks, el.dataset.id);
  if (!task || !isOpen(task)) return;
  const buttons = $$('[data-act="diary-complete"]'), index = buttons.indexOf(el);
  const returnFocus = el === document.activeElement;
  completeTask(task);
  if (returnFocus) queueMicrotask(() => {
    const remaining = $$('[data-act="diary-complete"]');
    (remaining[Math.min(index, remaining.length - 1)] || $('.dy-week-strip [aria-pressed="true"]'))?.focus({ preventScroll: true });
  });
};
ACT['diary-add-due'] = el => openQuickAdd('', { due: el.dataset.date });
ACT['diary-show-day'] = el => setUI(u => {
  u.diary.mode = 'timetable'; u.diary.day = el.dataset.date; u.diary.scrollDay = el.dataset.date;
});
ON.change['diary-jump'] = el => {
  const date = el.value;
  if (!date) { setUI(u => { u.diary.day = ''; }); return; }
  if (isYmd(date)) setUI(u => { u.diary.day = date; u.diary.anchor = date; });
};
ACT['diary-nav'] = el => {
  const shift = +el.dataset.d * 7;
  setUI(u => {
    const selected = u.diary.day;
    u.diary.anchor = shift ? addDays(diaryWeek(), shift) : '';
    u.diary.day = shift ? (selected ? addDays(selected, shift) : '') : todayStr();
    if (!shift && u.diary.mode !== 'homework') u.diary.scrollDay = todayStr();
    u.diary.add = '';
  });
};
ACT['diary-print'] = () => window.print();
ACT['diary-day-menu'] = el => {
  const date = el.dataset.date, off = dayOff(date), changed = !!state.changes[date];
  openMenu(el, [
    off ? { icon: 'book', label: t('School day again'), fn: () => { commit(s => setDayOff(s, date, false)); toastUndo(t('{d} is a school day again', { d: fmtDate(date, 'short') })); } }
      : { icon: 'sun', label: t('No school this day'), fn: () => openDayOff(date) },
    ...(changed && !off ? [{ icon: 'undo', label: t('Back to the usual timetable'), fn: () => { commit(s => { delete s.changes[date]; }); toastUndo(t('Usual timetable restored')); } }] : []),
    '-',
    { icon: 'bag', label: t('Packing list'), fn: () => go('bag/' + date) },
    { icon: 'plus', label: t('Add homework due this day'), fn: () => openQuickAdd('', { due: date }) },
    { icon: 'chat', label: t('Share this day’s homework'), fn: () => shareHomework(date) },
    { icon: 'star', label: t('Add a grade'), fn: () => openGradeModal(null, { date: date <= todayStr() ? date : todayStr() }) },
  ]);
};
ACT['diary-restore'] = el => { commit(s => { const ch = s.changes[el.dataset.date]; if (!ch) return; for (const k of Object.keys(ch)) if (ch[k] === '') delete ch[k]; if (!Object.keys(ch).length) delete s.changes[el.dataset.date]; }); toastUndo(t('Classes restored')); };
/* a day (or a run of days) without school: a holiday, a break, a closed school */
function openDayOff(date) {
  function preview(form) {
    const { start, end, move } = form.elements, a = start.value, b = end.value;
    const summary = $('[data-days-summary]', form);
    start.setCustomValidity(validCalendarDate(a) ? '' : t('Choose a valid start date.'));
    end.setCustomValidity(!validCalendarDate(b) ? t('Choose a valid end date.') : b < a ? t('The end date must be on or after the start date.') : '');
    if (!start.validity.valid || !end.validity.valid) {
      summary.textContent = start.validationMessage || end.validationMessage;
      move.closest('label').hidden = move.disabled = true;
      return null;
    }
    // Classes after the range stay unchanged, including any longer breaks.
    const due = openTasks().filter(task => task.due >= a && task.due <= b);
    const destinations = new Map(), moves = [];
    for (const task of due) {
      if (!task.subjectId) continue;
      if (!destinations.has(task.subjectId)) destinations.set(task.subjectId, nextLessonDate(task.subjectId, b));
      const next = destinations.get(task.subjectId);
      if (validCalendarDate(next)) moves.push({ task, next });
    }
    const unchanged = due.length - moves.length;
    summary.textContent = nt(diffDays(b, a) + 1, 'day off', 'days off') + ' · ' + nt(due.length, 'open task due', 'open tasks due') + '.'
      + (unchanged ? ` ${unchanged} will keep ${tn(unchanged, 'its date', 'their dates')} because no next class was found.` : '')
      + (state.daysOff.some(x => x.start <= b && x.end >= a) ? ' Only overlapping days will be replaced.' : '');
    move.closest('label').hidden = move.disabled = !moves.length;
    $('[data-days-move]', form).textContent = moves.length === 1 ? 'Move 1 task to its next class' : `Move ${moves.length} tasks to each subject’s next class`;
    return moves;
  }
  openModal({
    title: t('No school'), cls: 'narrow day-off-editor',
    body: html`
      <label class="field"><span>${t('What is it? (optional)')}</span><input class="input" name="name" maxlength="40" placeholder="${t('e.g. Constitution Day, Winter break')}" autofocus></label>
      <div class="form-grid">
        <label class="field"><span>${t('From')}</span><input type="date" class="input" name="start" value="${date}" required></label>
        <label class="field"><span>${t('To')}</span><input type="date" class="input" name="end" value="${date}" required></label>
      </div>
      <p class="small muted" role="status" data-days-summary></p>
      <label class="row small" style="cursor:pointer;gap:10px" hidden><span class="switch"><input type="checkbox" name="move" checked><i></i></span><span data-days-move></span></label>`,
    foot: html`<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary">${t('Save days off')}</button>`,
    onMount: scrim => {
      const form = $('form', scrim);
      form.addEventListener('input', e => { if (e.target.type === 'date') preview(form); });
      preview(form);
    },
    onSubmit: (d, form) => {
      const moves = preview(form);
      if (!form.reportValidity() || !moves) return false;
      const { start, end } = d;
      commit(s => {
        s.daysOff = s.daysOff.flatMap(x => {
          if (x.end < start || x.start > end) return [x];
          const rest = [];
          if (x.start < start) rest.push({ ...x, end: addDays(start, -1) });
          if (x.end > end) rest.push({ ...x, id: rest.length ? uid() : x.id, start: addDays(end, 1) });
          return rest;
        });
        s.daysOff.push({ id: uid(), name: d.name.trim().slice(0, 40), start, end });
        if (d.move) for (const { task, next } of moves) setTaskField(task, 'due', next);
      });
      toastUndo(start === end ? t('{d}: no school', { d: fmtDate(start, 'short') }) : t('No school {a} – {b}', { a: fmtDate(start, 'short'), b: fmtDate(end, 'short') }));
    },
  });
}
ACT['diary-add'] = el => {
  setUI(u => { u.diary.add = el.dataset.date + '|' + el.dataset.subject; });
  setTimeout(() => { const i = $('.dy-form input'); if (i) i.focus(); }, 30);
};
ON.input['diary-parse-date'] = input => {
  const form = input.form, parsed = parseQuick(input.value).due || '';
  if (parsed !== (form.dataset.parsedDue || '')) {
    form.elements.due.value = parsed || form.dataset.defaultDue;
    form.dataset.parsedDue = parsed;
  }
};
ACT['diary-cancel'] = () => setUI(u => { u.diary.add = ''; });
ACT['diary-grade'] = el => openGradeModal(null, { subjectId: el.dataset.subject, date: el.dataset.date });
ON.submit['diary-hw'] = (form, e) => {
  e.preventDefault();
  const p = parseQuick(form.querySelector('input').value);
  if (!p.title) { setUI(u => { u.diary.add = ''; }); return; }
  const due = form.elements.due.value;
  if (!isYmd(due)) return;
  ui.diary.add = '';
  commit(s => { s.tasks.push(newTask({ title: p.title, subjectId: form.dataset.subject || p.subjectId || '', due, assignedOn: form.dataset.date, assignedLessonId: form.dataset.lesson, est: p.est, priority: p.priority, repeat: p.repeat })); });
  toastUndo(t('Homework added'));
};
ON.keydown['diary-hw-key'] = (form, e) => { if (e.key === 'Escape') { e.stopPropagation(); setUI(u => { u.diary.add = ''; }); } };

/* one day's homework as text for the class chat: the share sheet on a phone, the clipboard elsewhere */
async function shareHomework(date) {
  const text = homeworkText(date);
  if (!text) { toast(t('No homework on {d} to share.', { d: fmtDate(date, 'short') })); return; }
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast(t('Copied — paste it into your class chat')); }
  catch (e) { openModal({ title: t('Share homework'), cls: 'narrow', body: html`<textarea class="input" rows="7" readonly>${text}</textarea><div class="hint">${t('Select it and copy.')}</div>` }); }
}
ACT['share-day'] = el => shareHomework(el.dataset.date);
