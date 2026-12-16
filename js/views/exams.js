'use strict';
/* ───────────── Exams: countdowns, topic confidence, revision plans ───────────── */

const CONF = ['Not started', 'Shaky', 'Getting there', 'Solid'];

/* Keep one exam in view. The navigation doubles as a compact calendar. */
function examPicker(exams, selected) {
  return html`<nav class="exam-picker" aria-label="Upcoming exams">
    ${exams.map(e => {
      const ready = examReadiness(e);
      return html`<button type="button" data-act="choose-exam" data-id="${e.id}" data-key="pick-exam-${e.id}" aria-pressed="${String(e.id === selected.id)}" style="--c:${subjColor(e.subjectId)}">
        <span class="exam-disc">${subjGlyph(e.subjectId,'sm')}</span>
        <span class="grow"><b class="trunc">${e.title}</b><small>${fmtDate(e.date,'short')}${e.time ? ' · '+e.time : ''}</small></span>
        ${ready == null ? icon('right',15) : html`<span class="exam-percent num" aria-label="${ready}% ready">${ready}%</span>`}
      </button>`;
    })}
  </nav>`;
}

function examBanner(e) {
  const d = diffDays(e.date,todayStr()), r = examReadiness(e);
  const pending = rehearsalDrafts.get(e.id);
  return html`<header class="exam-banner">
    <div class="exam-info">
      <div class="exam-subject">${subjGlyph(e.subjectId,'sm')}${subjName(e.subjectId) || 'Exam'}<span>${daysAway(d)}</span></div>
      <h2 class="h2">${e.title}</h2>
      <div class="exam-when small">
        <span>${icon('calendar',15)}${fmtDate(e.date,'long')}</span>
        ${e.time ? html`<span>${icon('clock',15)}${e.time}</span>` : ''}
        ${e.room ? html`<span>${icon('pin',15)}Room ${e.room}</span>` : ''}
      </div>
    </div>
    <button type="button" class="exam-orbit" data-act="exam-confidence" data-id="${e.id}" title="See topic confidence" aria-label="${r == null ? 'Add topics' : r+'% readiness, see topic confidence'}">
      <svg viewBox="0 0 160 160" aria-hidden="true" fill="none">
        <circle cx="80" cy="80" r="77" stroke="#ffffff40" stroke-dasharray="1 4"/>
        <ellipse cx="80" cy="80" rx="100" ry="37" transform="rotate(-26 80 80)" stroke="#e3dffe6e"/>
        <circle cx="80" cy="80" r="63" fill="#28294d" stroke="#4b5184" stroke-width="8"/>
        <circle class="exam-arc" cx="80" cy="80" r="63" pathLength="100" stroke="#8af1dd" stroke-width="8" transform="rotate(-90 80 80)" stroke-linecap="round" stroke-dasharray="100 100" stroke-dashoffset="${100-(r || 0)}" opacity="${r ? 1 : 0}"/>
        <circle cx="-4" cy="119" r="5" fill="#fbc693"/><circle cx="166" cy="48" r="3" fill="#b0caff"/>
        <path fill="#ffeeae" d="M141 5 Q142 16 152 16 Q142 17 141 27 Q140 17 130 16 Q140 15 141 5"/>
      </svg>
      <b class="num">${r == null ? (d || 'Today') : r+'%'}</b><small>${r == null ? (d ? tn(d,'day left','days left') : 'Exam day') : 'Readiness'}${icon('right',11)}</small>
    </button>
    <button class="btn icon ghost" data-act="exam-menu" data-id="${e.id}" aria-label="More options for ${e.title}">${icon('more',18)}</button>
    <div class="exam-launch">
      ${e.topics.length ? html`<button class="btn" data-act="exam-recall" data-id="${e.id}">${icon('play',14)}Practise topics</button>`
        : html`<button class="btn" data-act="exam-add-first" data-id="${e.id}">${icon('plus',16)}Add topics</button>`}
      ${e.topics.length || pending ? html`<button class="btn" data-act="exam-mock" data-id="${e.id}">${icon('timer',16)}${pending ? (pending.review || pending.end <= Date.now() ? 'Review test' : 'Resume test') : 'Mock test'}</button>` : ''}
    </div>
  </header>
  ${e.notes ? html`<p class="exam-memo">${icon('pin',16)}${e.notes}</p>` : ''}`;
}

function examWork(e,linked) {
  const bookings = nextTaskBookings();
  const earliest = task => [task.due, task.planned, bookings.get(task.id)?.date].filter(Boolean).sort()[0] || '9999';
  const todo = sortTasks(linked.filter(isOpen)).sort((a,b)=>earliest(a).localeCompare(earliest(b)));
  return html`<section class="exam-work">
    <div class="spread">
      <h3 class="h3">Revision plan</h3>
      ${e.topics.length || linked.length ? html`<button class="btn sm soft" data-act="exam-plan" data-id="${e.id}">${icon('sparkles',15)}${linked.length ? 'Update plan' : 'Build plan'}</button>` : ''}
    </div>
    ${linked.length ? html`<a class="small exam-tasks" href="#/tasks/exam/${encodeURIComponent(e.id)}">${linked.length-todo.length} of ${linked.length} completed ${icon('right',15)}</a>
      <div class="tasklist">${todo.slice(0,3).map(x=>taskRow(x,{noSubject:true,bookings}))}</div>
      ${todo.length>3 ? html`<a class="linkbtn" href="#/tasks/exam/${encodeURIComponent(e.id)}">All ${todo.length} open tasks</a>` : ''}
    ` : html`<p class="small muted">${e.topics.length ? 'Turn topics into tasks, starting with the ones that need more practice.' : 'Add topics to plan your revision.'}</p>`}
  </section>`;
}

function examMaterials(e) {
  const id = e.subjectId;
  if (!id || !subjectOf(id)) return '';
  const notes = state.notes.filter(n=>n.subjectId===id).sort(noteOrder).slice(0,3);
  const decks = state.decks.filter(d=>d.subjectId===id);
  const links = subjectLinks(id,3);
  return html`<section class="card exam-materials">
    <div class="spread"><h3 class="h3">${subjName(id)} materials</h3>
      <button class="btn sm ghost" data-act="new-note" data-subject="${id}" aria-label="New ${subjName(id)} note">${icon('pen',14)}New note</button></div>
    ${decks.map(d=>html`<div class="exam-material">
      <a href="#/cards/${encodeURIComponent(d.id)}">${icon('cards',17)}<span class="trunc">${d.name}</span></a>
      ${state.cards.some(c=>c.deckId===d.id && quizComplete(c)) ? html`<button class="btn sm soft" data-act="quiz-start" data-deck="${d.id}" aria-label="Quiz on ${d.name}">${icon('zap',14)}Quiz</button>` : ''}</div>`)}
    ${notes.map(n=>html`<div class="exam-material"><a href="#/${noteRoute(n.id)}">${icon('note',17)}<span class="trunc">${noteName(n)}</span>${icon('right',14)}</a></div>`)}
    ${links}
    ${!decks.length && !notes.length && !links ? html`<p class="small muted">Notes, flashcards and links for this subject appear here.</p>` : ''}
    <a class="exam-all" href="#/subjects/${encodeURIComponent(id)}">Open subject ${icon('arrow',14)}</a>
  </section>`;
}

ACT['choose-exam'] = el => {
  ui.exams.selected = el.dataset.id;
  ui.exams.jumpId = el.dataset.id;
  requestRender();
};
ACT['exam-add-first'] = el => {
  ui.exams.collapsed?.delete(el.dataset.id);
  requestRender();
  requestAnimationFrame(()=>document.querySelector('.current-exam [name=title]')?.focus());
};
const examDraftTopics = new Map();
ON.input['new-topic'] = el => examDraftTopics.set(el.dataset.id,el.value);


// A test belongs to one browser tab. Keep written answers out of planner
// backups, device sync and grade history. Expire old drafts after one day.
const testTabKey = STORE_KEY + '.mock-tests';
const rehearsalDrafts = new Map();
function saveMockDrafts() {
  if (PREVIEW) return;
  try {
    if (!rehearsalDrafts.size) sessionStorage.removeItem(testTabKey);
    else sessionStorage.setItem(testTabKey, JSON.stringify([...rehearsalDrafts]));
  } catch {
    try { sessionStorage.removeItem(testTabKey); } catch {}
    if (!saveMockDrafts.warned) {
      toast('This tab can’t save a draft. Finish your test before reloading.');
      saveMockDrafts.warned=true;
    }
  }
}
function restoreMockDrafts() {
  if (PREVIEW) return;
  try {
    if (SANDBOX && new URLSearchParams(location.search).has('fresh')) {
      sessionStorage.removeItem(testTabKey);
      return;
    }
    const rows=JSON.parse(sessionStorage.getItem(testTabKey) || '[]');
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      if (!Array.isArray(row)) continue;
      const [id,paper]=row;
      if (!byId(state.exams,id) || !Number.isFinite(paper?.end) || paper.end < Date.now()-DAY ||
          !Array.isArray(paper.items) || !paper.items.length || paper.items.length>20 ||
          !paper.items.every(item=>item && ['id','answer','title','reference','original'].every(k=>typeof item[k]==='string'))) continue;
      rehearsalDrafts.set(id,paper);
      ui.exams.selected = id;
    }
    if (rows.length!==rehearsalDrafts.size) saveMockDrafts();
  } catch { /* Private windows can still keep an in-memory paper. */ }
}

function examCard(e) {
  const today = todayStr(), d = diffDays(e.date, today), r = examReadiness(e), c = subjColor(e.subjectId);
  const past = d < 0, collapsed = ui.exams.collapsed?.has(e.id) || false;
  const solid = e.topics.filter(topic => topic.conf === 3).length;
  const linked = state.tasks.filter(x => x.examId === e.id);
  return html`<section class="card exam ${past ? 'past' : ''}" data-key="exam-${e.id}" style="--c:${c}">
    ${past ? html`<div class="exam-main">
      <div class="countdown big"><b class="num">${icon('check', 26)}</b><span>Done</span></div>
      <div class="grow exam-description">
        <div class="row wrap" style="gap:8px"><h2 class="h2">${e.title}</h2>${subjChip(e.subjectId)}</div>
        <div class="exam-when small muted"><span>${icon('calendar', 14)}<span class="hide-m">${fmtDate(e.date, 'long')}</span><span class="only-m">${fmtDate(e.date, 'short')}</span></span>
          ${e.time ? html`<span>${icon('clock', 14)}${e.time}</span>` : ''}
          ${e.room ? html`<span>${icon('pin', 14)}${e.room}</span>` : ''}</div>
        ${e.notes ? html`<div class="small faint" style="margin-top:4px;white-space:pre-wrap">${e.notes}</div>` : ''}
      </div>
      ${r != null ? html`<div class="exam-readiness">
        <div class="row"><span class="small muted grow">${t('Readiness')}</span><b class="num">${r}%</b></div>
        <div class="bar"><i style="width:${r}%"></i></div>
      </div>` : ''}
      <button class="btn icon sm ghost" data-act="exam-menu" data-id="${e.id}" aria-label="${t('More options for {title}', {title: e.title})}">${icon('more', 16)}</button>
    </div>` : examBanner(e)}
    <div class="exam-topics">
      <button class="topics-toggle" data-act="toggle-topics" data-id="${e.id}" aria-expanded="${String(!collapsed)}">
        ${icon('down', 16)}<span class="h3">${t('Topics')}</span>
        ${e.topics.length ? html`<span class="small muted">${t('{n} of {total} solid', { n: solid, total: e.topics.length })}</span>` : ''}
      </button>
      <div class="topic-list" ${collapsed ? raw('hidden') : ''}>
      ${e.topics.map(tp => html`<div class="topic" data-key="tp-${tp.id}">
        <input class="input bare" value="${tp.title}" title="${tp.title}" data-change="topic-title" data-id="${e.id}" data-t="${tp.id}" aria-label="${t('Topic')}">
        <button class="conf c${tp.conf || 0}" data-act="topic-conf" data-id="${e.id}" data-t="${tp.id}" aria-label="${t('Rate confidence for {topic}, currently {level}', {topic: tp.title, level: CONF[tp.conf || 0]})}" title="${t('Change confidence · {level}', {level: CONF[tp.conf || 0]})}">
          <i></i><i></i><i></i><span>${t(CONF[tp.conf || 0])}</span>
        </button>
        <button class="btn icon sm ghost topic-note ${tp.studyNote ? 'has-note' : ''}" data-act="topic-note" data-id="${e.id}" data-t="${tp.id}" aria-label="${t('Study note for {topic}', { topic: tp.title })}" title="${t('Study note')}">${icon('book', 15)}</button>
        <button class="btn icon sm ghost" data-act="del-topic" data-id="${e.id}" data-t="${tp.id}" aria-label="${t('Remove topic {topic}', {topic: tp.title})}">${icon('x', 13)}</button>
      </div>`)}
      <form class="topic" data-submit="add-topic" data-id="${e.id}">${icon('plus', 15, 'faint')}<input class="input bare" name="title" value="${examDraftTopics.get(e.id) || ''}" data-input="new-topic" data-id="${e.id}" aria-label="${t('New topic')}" placeholder="${t('Add a topic to revise…')}" autocomplete="off" data-keep>
        <button class="btn sm soft">${t('Add topic')}</button>
      </form>
      </div>
    </div>
    ${past ? html`<div class="exam-foot"><span class="small muted grow">${t('How did it go?')}</span>
        ${rehearsalDrafts.has(e.id) ? html`<button class="btn sm" data-act="exam-mock" data-id="${e.id}">Resume test</button>` : ''}
        <button class="btn sm soft" data-act="exam-result" data-id="${e.id}">${icon('star', 14)}${t('Record the result')}</button></div>`
      : examWork(e,linked)}
  </section>`;
}

function showExam(id) {
  const exam = byId(state.exams, id);
  if (!exam) return;
  if (exam.date < todayStr()) ui.exams.past = true;
  else ui.exams.selected = id;
  ui.exams.jumpId = id;
  go('exams');
}

VIEWS.exams = {
  after() {
    const id = ui.exams.jumpId;
    if (!id) return;
    delete ui.exams.jumpId;
    const title = document.querySelector('[data-key="exam-' + CSS.escape(id) + '"] h2');
    if (!title) return;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    const selected = $('.exam-picker [aria-pressed=true]');
    if (selected) selected.scrollIntoView({block:'nearest',inline:'nearest'});
    const bounds = title.getBoundingClientRect();
    if (bounds.top < 80 || bounds.bottom > innerHeight-90) title.scrollIntoView({ block: 'center' });
  },
  title: 'Exams', icon: 'exam',
  render() {
    const today = todayStr();
    const up = upcomingExams().sort((a,b) => a.date.localeCompare(b.date) || (a.time || '24:00').localeCompare(b.time || '24:00'));
    const selected = byId(up,ui.exams.selected) || up[0];
    const past = state.exams.filter(e => e.date < today).sort((a, b) => b.date.localeCompare(a.date));
    return html`
    <div class="page-head exam-heading">
      <div><h1 class="h1">${t('Exams')}</h1>${up.length ? html`<div class="sub">${nt(up.length, 'upcoming exam', 'upcoming exams')} · ${t('Next {when}', { when: daysAway(diffDays(up[0].date, today)) })}</div>` : ''}</div>
      ${up.length ? html`<button class="btn primary" data-act="new-exam">${icon('plus', 16)}${t('New exam')}</button>` : ''}
    </div>
    ${up.length ? html`<div class="exam-workspace">
      ${examPicker(up, selected)}
      <div class="current-exam">${examCard(selected)}${examMaterials(selected)}</div>
    </div>`
      : html`<div class="card learning-empty">${emptyState('exam', t('Plan your next exam'), t('Choose a date and add topics to practise. Studyspace can schedule your revision before the exam.'), html`<button class="btn primary" data-act="new-exam">${icon('plus', 16)}${t('New exam')}</button>`)}</div>`}
    ${past.length ? html`<button class="group-head" data-act="toggle-past" style="margin-top:26px;width:100%"><span>${t('Past exams')}</span><small>${past.length} ${icon(ui.exams.past ? 'up' : 'down', 13, 'inl')}</small></button>
      ${ui.exams.past ? html`<div class="col" style="gap:16px">${past.map(examCard)}</div>` : ''}` : ''}`;
  },
};

function openExamModal(exam, pre = {}) {
  const e = exam || { title: '', subjectId: pre.subjectId || '', date: pre.date || addDays(todayStr(), 7), time: '', room: '', notes: '' };
  openModal({
    title: exam ? t('Edit exam') : t('New exam'),
    body: html`
      <label class="field"><span>${t('Title')}</span><input class="input" name="title" value="${e.title}" required placeholder="${t('e.g. Quadratic equations test')}" autofocus></label>
      <div class="form-grid">
        <label class="field"><span>${t('Subject')}</span><select class="select" name="subjectId">${subjectOptions(e.subjectId)}</select></label>
        <label class="field"><span>${t('Date')}</span><input type="date" class="input" name="date" value="${e.date}" required></label>
        <label class="field"><span>${t('Time (optional)')}</span><input type="time" class="input" name="time" value="${e.time || ''}"></label>
        <label class="field"><span>${t('Room (optional)')}</span><input class="input" name="room" value="${e.room || ''}"></label>
      </div>
      ${exam ? '' : html`<label class="field"><span>${t('Topics — one per line')}</span><textarea class="input" name="topics" rows="4" placeholder="${t('Factoring\nQuadratic formula\nWord problems')}"></textarea></label>`}
      <label class="field"><span>${t('Notes')}</span><textarea class="input" name="notes" rows="2">${e.notes || ''}</textarea></label>`,
    foot: html`<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary">${exam ? t('Save') : t('Add exam')}</button>`,
    onSubmit: d => {
      if (!d.title.trim() || !isYmd(d.date)) return false;
      const data = { title: d.title.trim(), subjectId: d.subjectId, date: d.date, time: isTime(d.time) ? d.time : '', room: d.room.trim(), notes: d.notes };
      if (exam) {
        if (!byId(state.exams,exam.id)) { toast('This exam was removed.'); return; }
        commit(s => { Object.assign(byId(s.exams, exam.id), data); });
        if (route.view === 'exams') showExam(exam.id);
      }
      else {
        const topics = (d.topics || '').split('\n').map(x => x.trim()).filter(Boolean).map(title => ({ id: uid(), title, conf: 0 }));
        const id = uid();
        commit(s => { s.exams.push({ id, ...data, topics }); });
        showExam(id);
      }
    },
  });
}

/* A preview contains stable values only. Allocate task IDs when the student applies it. */
function buildRevisionPlan(exam, today = todayStr()) {
  const days = diffDays(exam.date, today);
  const linked = state.tasks.filter(task => task.examId === exam.id);
  const byTopic = groupBy(linked, task => task.topicId);
  const linkedIds = new Set(linked.map(task => task.id));
  const changes = [];
  const lateBlocks = state.events.filter(block => !block.done && linkedIds.has(block.taskId) &&
    (block.date > exam.date || (block.date === exam.date && exam.time && block.end > exam.time)))
    .map(({ id, title, date, start, end, taskId }) => ({ id, title: title || byId(linked, taskId).title, date, start, end }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));

  function propose(topicId, due, title, est, priority) {
    const tasks = byTopic.get(topicId);
    if (!tasks) {
      changes.push({ topicId, due, title, est, priority });
      return;
    }
    for (const task of tasks) {
      if (isOpen(task) && task.due !== due && task.revisionExamDate !== exam.date)
        changes.push({ topicId, taskId: task.id, title: task.title, from: task.due || '', due });
    }
  }
  if (days >= 0) {
    const topics = exam.topics.filter(topic => {
      const prior = byTopic.get(topic.id);
      return prior ? prior.some(isOpen) : (topic.conf || 0) < 3;
    }).sort((a, b) => (a.conf || 0) - (b.conf || 0));
    const lastDay = Math.max(0, days - 1);
    topics.forEach((topic, i) => {
      if (!byTopic.has(topic.id) && topic.skipRevisionDate === exam.date) return;
      const offset = Math.round((i + 1) * lastDay / (topics.length + 1));
      propose(topic.id, addDays(today, offset), `${t('Revise')}: ${topic.title}`, 30, topic.conf ? 1 : 2);
    });
    if (byTopic.has('review') || (days >= 2 && exam.topics.length > 0 && exam.skipReviewDate !== exam.date))
      propose('review', addDays(today, lastDay), `${t('Full review')}: ${exam.title}`, 45, 3);
  }
  return { examId: exam.id, title: exam.title, date: exam.date, time: exam.time || '', subjectId: exam.subjectId, changes, lateBlocks };
}

function applyRevisionPlan(plan, selected) {
  commit(s => {
    const exam = byId(s.exams, plan.examId);
    plan.changes.forEach((change, i) => {
      const { taskId, topicId, title, due, est, priority } = change;
      if (taskId) {
        const task = byId(s.tasks, taskId);
        if (selected.has(i)) task.due = due;
        task.revisionExamDate = exam.date;
      } else if (selected.has(i)) {
        s.tasks.push(newTask({ topicId, examId: exam.id, subjectId: exam.subjectId, title, due, est, priority, revisionExamDate: exam.date }));
      } else if (topicId === 'review') {
        exam.skipReviewDate = exam.date;
      } else {
        byId(exam.topics, topicId).skipRevisionDate = exam.date;
      }
    });
  });
}

function openRevisionPlan(exam, refreshed = false, unchecked = new Set()) {
  const plan = buildRevisionPlan(exam);
  const { changes, lateBlocks } = plan;
  const entry = openModal({
    title: t('Revision plan'), cls: 'revision-preview',
    body: html`<h3 class="h3">${exam.title}</h3><p class="small muted">${fmtDate(exam.date, 'long')}${exam.time ? ' · ' + exam.time : ''}</p>
      ${refreshed ? html`<p class="plan-notice" role="status">${t('Your plan changed. Review the new dates before applying.')}</p>` : ''}
      ${changes.length ? [false, true].map(moving => {
        const rows = changes.flatMap((change, i) => {
          if (!!change.taskId !== moving) return [];
          const skipped = unchecked.has(JSON.stringify(change));
          return html`<label class="revision-choice">
            <input type="checkbox" name="${moving ? 'keep' : 'change'}" value="${i}" ${(moving ? skipped : !skipped) ? raw('checked') : ''}>
            <span><strong>${change.title}</strong><small>${moving ? t('{old} → {next}', {old: change.from ? fmtDate(change.from,'full') : t('No date'), next:fmtDate(change.due,'full')}) : t('Due {d}', {d:fmtDate(change.due,'full')})}</small>
            ${moving ? html`<small>${t('Keep current date')}</small>` : ''}</span></label>`;
        });
        return rows.length ? html`<section><h3 class="revision-heading">${t(moving ? 'Date changes' : 'New tasks')}</h3><div class="revision-choices">${rows}</div></section>` : '';
      }) : html`<p class="small">${t('Your revision tasks are up to date.')}</p>`}
      ${lateBlocks.length ? html`<section class="revision-bookings"><h3 class="h3">${t('Study blocks to move')}</h3>
        <p class="small muted">${t('These bookings extend past the exam. You can move them in Calendar.')}</p>
        ${lateBlocks.map(block => html`<div><b>${block.title}</b><span class="small muted">${fmtDate(block.date, 'full')} · ${block.start}–${block.end}</span>
          <button type="button" class="btn sm" data-calendar-date="${block.date}">${t('Open Calendar')}</button></div>`)}</section>` : ''}`,
    foot: html`<button type="button" class="btn ghost" data-close>${t(changes.length ? 'Cancel' : 'Close')}</button>
      ${changes.length ? html`<button class="btn primary" data-revision-apply>${t('Apply plan')}</button>
        <button class="btn" name="schedule">${t('Apply & auto-plan')}</button>` : ''}`,
    onMount: (scrim, modal) => {
      scrim.addEventListener('click', event => {
        const button = event.target.closest('[data-calendar-date]');
        if (!button) return;
        closeModal(modal);
        ui.cal.deadlines = ui.cal.agenda = ui.cal.month = false;
        ui.cal.anchor = button.dataset.calendarDate;
        go('calendar');
      });
    },
    onSubmit: (_, form, submitter) => {
      const live = byId(state.exams, exam.id);
      if (!live || live.date < todayStr()) { toast(t('This exam is no longer upcoming.')); return; }
      const values = new FormData(form);
      const keptDates = new Set(values.getAll('keep').map(Number));
      const selected = new Set(values.getAll('change').map(Number));
      changes.forEach((change, i) => { if (change.taskId && !keptDates.has(i)) selected.add(i); });
      if (JSON.stringify(buildRevisionPlan(live)) !== JSON.stringify(plan)) {
        closeModal(entry);
        const kept = changes.flatMap((change, i) => selected.has(i) ? [] : [JSON.stringify(change)]);
        openRevisionPlan(live, true, new Set(kept));
        return false;
      }
      if (changes.length) {
        applyRevisionPlan(plan, selected);
        toastUndo(t('Revision plan saved'));
        if (submitter?.name === 'schedule') {
          closeModal(entry);
          go('calendar');
          openAutoPlan();
          return false;
        }
      }
    },
  });
}
/* Give untouched topics a turn before repeating today's practice. Within each group
   the lowest confidence comes first, then the least recently practised topic. */
function recallTopics(exam, today = todayStr()) {
  const doneToday = tp => tp.recalledAt && ymd(new Date(tp.recalledAt)) === today ? 1 : 0;
  return exam.topics.filter(tp => tp.id && String(tp.title || '').trim()).sort((a, b) =>
    doneToday(a) - doneToday(b) || (a.conf || 0) - (b.conf || 0) || (a.recalledAt || 0) - (b.recalledAt || 0)
  ).slice(0, 5);
}

function openTopicNote(exam, topic) {
  let original = topic.studyNote || '';
  openModal({
    title: t('Study note'),
    body: html`<label class="field"><span>${topic.title}</span>
      <textarea class="input" name="note" rows="5" autofocus placeholder="Add the key points or a worked example…">${original}</textarea></label>
      <p class="small muted">This note appears after you try recalling the topic.</p><div data-note-conflict role="status"></div>`,
    foot: html`<button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Save note</button>`,
    onSubmit: (data, form) => {
      const live = byId(byId(state.exams, exam.id)?.topics || [], topic.id);
      if (!live) { toast(t('This topic was removed.')); return; }
      if ((live.studyNote || '') !== original) {
        original = live.studyNote || '';
        $('[data-note-conflict]', form).innerHTML = html`<p class="plan-notice">The saved note changed. Review it below before replacing it.</p><p class="recall-text">${original || 'Empty note'}</p>`;
        return false;
      }
      const note = data.note.trim();
      if (note !== original) { commit(() => { live.studyNote = note; }); toastUndo(t('Study note saved')); }
    },
  });
}

function openExamRecall(exam, queue = recallTopics(exam).map(tp => tp.id)) {
  if (!queue.length) { toast(t('Add a topic to start practising.')); return; }
  const results = [];
  const liveExam = () => byId(state.exams, exam.id);
  openModal({
    title: t('Topic practice'), cls: 'exam-recall',
    body: '', foot: html`<span></span>`,
    onMount: (scrim, modal) => {
      const body = $('.modal-body', scrim), foot = $('.modal-foot', scrim);
      $('.modal', scrim).setAttribute('aria-label', t('Topic practice'));
      let cursor = 0, shown, revealed = false, draft = '';
      const current = () => byId(liveExam()?.topics || [], queue[cursor]);
      const snapshot = tp => [tp.title, tp.conf || 0, tp.studyNote || '', tp.recalledAt || 0];
      const focusHeading = () => { body.scrollTop = 0; $('.recall-heading', body).focus({ preventScroll: true }); };

      function showTopic() {
        let tp = current();
        while (!tp && cursor < queue.length) { cursor++; tp = current(); }
        if (!liveExam()) { closeModal(modal); toast(t('This exam was removed.')); return; }
        if (!tp) { showResults(); return; }
        shown = snapshot(tp);
        revealed = false;
        body.innerHTML = html`<div class="recall-progress"><span>${liveExam().title}</span><b>Topic ${cursor + 1} of ${queue.length}</b></div>
          <progress class="recall-meter" value="${cursor}" max="${queue.length}" aria-label="Topics reviewed"></progress>
          <div class="recall-prompt"><h3 class="recall-heading" tabindex="-1" autofocus>${tp.title}</h3>
          <p>Explain this topic from memory and give an example.</p></div>
          <label class="field"><span>Your answer <small class="muted">(optional scratchpad)</small></span>
          <textarea class="input" name="recallAnswer" rows="3" placeholder="Write here or answer aloud…">${draft}</textarea></label>
          <div class="recall-reference" hidden></div>`;
        foot.innerHTML = html`<button type="button" class="btn ghost" data-close>End practice</button>
          <button type="button" class="btn primary" data-check-recall>Check recall</button>`;
        focusHeading();
      }

      function showResults() {
        const weak = results.filter(r => r.conf < 3);
        body.innerHTML = html`<div class="recall-prompt"><span class="small muted">${liveExam().title}</span>
          <h3 class="recall-heading" tabindex="-1" autofocus>${nt(results.length, 'topic', 'topics')} reviewed</h3>
          <p>${results.length ? t('Your confidence ratings are saved.') : t('The topics in this round have been removed.')}</p></div>
          <ul class="recall-results">${results.map(r => html`<li><span>${r.title}</span><strong>${CONF[r.conf]}</strong></li>`)}</ul>`;
        foot.innerHTML = html`<button type="button" class="btn ghost" data-close>Done</button>
          ${weak.length ? html`<button type="button" class="btn" data-retry-recall>Retry ${nt(weak.length, 'topic', 'topics')}</button>` : ''}
          <button type="button" class="btn primary" data-recall-plan>Review revision plan</button>`;
        focusHeading();
      }

      scrim.addEventListener('click', e => {
        const button = e.target.closest('button');
        if (!button) return;
        if (button.hasAttribute('data-recall-plan') || button.hasAttribute('data-retry-recall')) {
          const live = liveExam();
          closeModal(modal);
          if (!live) { toast(t('This exam was removed.')); return; }
          if (button.hasAttribute('data-recall-plan')) openRevisionPlan(live);
          else openExamRecall(live, results.filter(r => r.conf < 3).map(r => r.id));
          return;
        }
        const check = button.hasAttribute('data-check-recall'), rate = button.hasAttribute('data-rate-recall');
        if (!check && !rate) return;
        const tp = current();
        draft = $('[name=recallAnswer]', body).value;
        if (!tp || JSON.stringify(snapshot(tp)) !== JSON.stringify(shown)) {
          if (!tp) draft = '';
          showTopic(); toast(t('This topic changed. Review the latest version.')); return;
        }
        if (check) {
          revealed = true;
          $('[name=recallAnswer]', body).readOnly = true;
          const reference = $('.recall-reference', body);
          reference.hidden = false;
          reference.innerHTML = tp.studyNote
            ? html`<h4 tabindex="-1">Your study note</h4><p class="recall-text">${tp.studyNote}</p>`
            : html`<h4 tabindex="-1">Check your recall</h4><p>Compare your answer with your textbook or class notes.</p>`;
          foot.innerHTML = html`<div class="recall-grades"><span class="small muted">How much could you recall?</span><div>
            <button type="button" class="btn" data-rate-recall="1">Very little</button>
            <button type="button" class="btn" data-rate-recall="2">With a hint</button>
            <button type="button" class="btn primary" data-rate-recall="3">From memory</button></div></div>`;
          $('h4', reference).focus();
        } else if (revealed) {
          const conf = Number(button.dataset.rateRecall);
          if (![1, 2, 3].includes(conf)) return;
          commit(() => { tp.conf = conf; tp.recalledAt = Date.now(); });
          results.push({ id: tp.id, title: tp.title, conf });
          cursor++; draft = ''; showTopic();
        }
      });
      showTopic();
    },
  });
}

// The ring reflects self-ratings. Keep this separate from a predicted mark.
ACT['exam-confidence'] = el => {
  const exam = byId(state.exams, el.dataset.id);
  if (!exam) return;
  if (!exam.topics.length) { ACT['exam-add-first'](el); return; }
  const queue = recallTopics({topics:exam.topics.filter(tp=>tp.conf !== 3)});
  openModal({
    title:'Topic confidence',
    body:html`<div class="confidence-detail">
      <h3 class="h2">${exam.title}</h3>
      <p class="small muted">${examReadiness(exam)}% readiness is your average confidence across all topics. Each topic contributes up to three points.</p>
      ${CONF.map((name,level)=>{
        const count = exam.topics.filter(tp=>(tp.conf || 0) === level).length;
        return html`<div class="confidence-line"><span>${name}</span>
          <div class="bar"><i style="width:${count/exam.topics.length*100}%"></i></div>
          <b class="num">${count}</b></div>`;
      })}
      ${queue.length ? html`<p class="small muted">This round skips topics you marked Solid. It starts with <b>${queue[0].title}</b>.</p>` : html`<p class="small muted">Every topic is marked Solid. Try a mock test to check your recall.</p>`}
    </div>`,
    foot:html`<button class="btn primary" type="button" data-try-topics>${icon('play',14)}${queue.length ? 'Practise '+nt(queue.length,'topic','topics') : 'Mock test'}</button>`,
    onMount:(root,entry) => {
      root.querySelector('[data-try-topics]').onclick = () => {
        closeModal(entry);
        const live = byId(state.exams, exam.id);
        if (!live) return;
        if (queue.length) openExamRecall(live,queue.map(tp=>tp.id));
        else ACT['exam-mock'](el);
      };
    },
  });
};
ACT['exam-recall'] = el => { const exam = byId(state.exams, el.dataset.id); if (exam) openExamRecall(exam); };
ACT['topic-note'] = el => {
  const exam = byId(state.exams, el.dataset.id), topic = byId(exam?.topics || [], el.dataset.t);
  if (topic) openTopicNote(exam, topic);
};
ACT['new-exam'] = () => openExamModal();
ACT['toggle-past'] = () => setUI(u => { u.exams.past = !u.exams.past; });
ACT['toggle-topics'] = el => setUI(u => {
  const collapsed = u.exams.collapsed ||= new Set();
  const id = el.dataset.id;
  if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id);
});
ACT['exam-plan'] = el => {
  const exam = byId(state.exams, el.dataset.id); if (!exam) return;
  openRevisionPlan(exam);
};
ACT['exam-menu'] = el => {
  const exam = byId(state.exams, el.dataset.id); if (!exam) return;
  openMenu(el, [
    { icon: 'edit', label: t('Edit'), fn: () => openExamModal(exam) },
    { icon: 'tasks', label: t('Show revision tasks'), fn: () => go('tasks/exam/' + encodeURIComponent(exam.id)) },
    '-',
    { icon: 'trash', label: t('Delete exam'), danger: true, fn: () => { commit(s => { s.exams = s.exams.filter(x => x.id !== exam.id); rehearsalDrafts.delete(exam.id); saveMockDrafts(); examDraftTopics.delete(exam.id); s.tasks.forEach(x => { if (x.examId === exam.id) x.examId = ''; }); }); toastUndo(t('Exam deleted')); } },
  ]);
};
ACT['exam-result'] = el => { const exam = byId(state.exams, el.dataset.id); if (exam) openGradeModal(null, { subjectId: exam.subjectId, title: exam.title, kind: 'exam', date: exam.date, weight: 2 }); };
const mutExam = (id, fn) => commit(s => { const e = byId(s.exams, id); if (e) fn(e); });
ACT['topic-conf'] = el => mutExam(el.dataset.id, e => { const tp = byId(e.topics, el.dataset.t); if (tp) tp.conf = ((tp.conf || 0) + 1) % 4; });
ACT['del-topic'] = el => {
  mutExam(el.dataset.id, e => { e.topics = e.topics.filter(x => x.id !== el.dataset.t); });
  toastUndo('Topic removed');
};
ON.change['topic-title'] = el => mutExam(el.dataset.id, e => { const tp = byId(e.topics, el.dataset.t); if (tp && el.value.trim()) tp.title = el.value.trim(); });
ON.submit['add-topic'] = (form, ev) => { ev.preventDefault(); const inp = form.querySelector('input'), v = inp.value.trim(); if (!v) return; mutExam(form.dataset.id, e => { e.topics.push({ id: uid(), title: v, conf: 0 }); }); examDraftTopics.delete(form.dataset.id); inp.value = ''; };

/* A mock test withholds all reference notes until hand-in. A closed paper can
   be reopened in this tab. Only explicit self-ratings ever enter the planner. */
function openExamMock(exam) {
  let paper = rehearsalDrafts.get(exam.id), tick;
  const liveExam = () => byId(state.exams,exam.id);
  const stamp = item => JSON.stringify([item.title, item.studyNote || '', item.conf || 0, item.recalledAt || 0]);
  const snapshot = () => (liveExam()?.topics || []).filter(tp=>tp.id && tp.title.trim())
    .sort((a,b)=>(a.conf||0)-(b.conf||0) || (a.recalledAt||0)-(b.recalledAt||0)).slice(0,20);
  const available = snapshot();
  if (!paper && !available.length) { toast('Add a topic first.'); return; }
  const initial = Math.min(5,available.length);
  openModal({
    title:'Mock test', cls:'exam-mock',
    body:html`<h3 class="h3">${exam.title}</h3>
      <p class="small muted">Explain each topic from memory. You’ll see your study notes and rate your answers after you hand in the test or time runs out.</p>
      <div class="form-grid">
        <label class="field"><span>Topics</span>
          <select class="select" name="count">${options([...new Set([1,3,5,10,available.length].filter(n=>n<=available.length))].map(n=>[n,n+' of '+available.length]), initial)}</select>
        </label>
        <label class="field"><span>Minutes</span><input class="input" type="number" name="minutes" required min="1" max="180" step="1" value="${initial*2}" autofocus></label>
      </div>
      <p class="small muted">${exam.topics.length>20 ? 'The 20 topics with the lowest confidence are available. ' : ''}We’ll choose the least confident topics and shuffle them. ${PREVIEW?'Reloading the sample clears your answers.':'You can resume in this tab after reloading. Finish to clear your written answers.'}</p>`,
    foot:html`<button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary" data-mock-start>Start test</button>`,
    onClose:()=>{ clearInterval(tick); requestRender(); },
    onMount:(scrim,entry)=>{
      const form = $('form',scrim), body = $('.modal-body',form), foot = $('.modal-foot',form);
      const focusTop = () => { body.scrollTop = 0; $('[tabindex="-1"]',body)?.focus({preventScroll:true}); };
      const count = () => paper.items.filter(x=>x.answer.trim()).length;
      const status = () => count()+' of '+paper.items.length+' answered';
      function review() {
        clearInterval(tick);
        paper.review = true; saveMockDrafts();
        const expired = paper.end <= Date.now();
        body.innerHTML = html`<section class="mock-intro"><h3 class="h3" tabindex="-1" autofocus>${expired ? 'Time’s up' : 'Review your answers'}</h3>
          <p class="small muted">${status()}. Save ratings to update your confidence. Leave a rating blank to keep it unchanged.</p></section>
          ${paper.items.map((x,i)=>html`<section class="mock-entry">
            <h3 class="h3">${i+1}. ${x.title}</h3>
            <p>${x.answer.trim() || 'No written answer'}</p>
            <div class="recall-reference"><h4>${x.reference ? 'Study note' : 'Check with your textbook or class notes'}</h4>
              ${x.reference ? html`<p class="recall-text">${x.reference}</p>` : ''}</div>
            <label class="field"><span>How much could you recall?</span>
              <select class="select" data-mock-rate="${i}">${options([['','Keep current rating'],[1,'Very little'],[2,'With a hint'],[3,'From memory']],x.rating)}</select></label>
          </section>`)}
          <p class="small muted">Written answers disappear when you finish. This practice won’t add a grade.</p>`;
        foot.innerHTML = html`<button type="button" class="btn ghost" data-close>Review later</button>
          <button class="btn primary" data-mock-save>Finish</button>`;
        updateButton();
        focusTop();
      }
      function updateButton() {
        const n = paper.items.filter(x=>x.rating).length;
        $('[data-mock-save]',foot).textContent = n ? 'Save '+nt(n,'rating','ratings') : 'Finish without ratings';
      }
      function updateClock() {
        const left = Math.ceil((paper.end-Date.now())/1000);
        if (left<=0) { review(); return; }
        const timer = $('[data-mock-clock]',foot);
        timer.textContent = Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
        timer.classList.toggle('urgent',left<=30);
      }
      function writePaper() {
        body.innerHTML = html`<div class="mock-intro"><h3 class="h3" tabindex="-1" autofocus>${exam.title}</h3>
          <p class="small muted">Explain each topic and give an example. The timer continues if you close this window. Reloading clears your answers.</p></div>
          ${paper.items.map((x,i)=>html`<label class="field mock-entry"><span>${i+1}. ${x.title}</span>
            <textarea class="input" data-mock-answer="${i}" rows="3" placeholder="Write an explanation…" autocomplete="off">${x.answer}</textarea></label>`)}`;
        foot.innerHTML = html`<div class="grow"><b class="num" role="timer" aria-label="Time remaining" data-mock-clock></b><small class="muted" data-mock-progress>${status()}</small></div><button class="btn primary" data-mock-hand-in>Hand in</button>`;
        tick = setInterval(updateClock, 500);
        updateClock();
        focusTop();
      }
      body.addEventListener('input',event=>{
        if (!event.target.matches('[data-mock-answer]')) return;
        if (Date.now() >= paper.end) { review(); return; }
        paper.items[+event.target.dataset.mockAnswer].answer = event.target.value; saveMockDrafts();
        $('[data-mock-progress]',foot).textContent = status();
      });
      body.addEventListener('change',event=>{
        if (!event.target.matches('[data-mock-rate]')) return;
        paper.items[+event.target.dataset.mockRate].rating = event.target.value; saveMockDrafts();
        updateButton();
      });
      form.addEventListener('submit',event=>{
        event.preventDefault();
        if (!paper) {
          if (!form.reportValidity()) return;
          const topics = snapshot().slice(0,+form.elements.count.value);
          if (!topics.length) { closeModal(entry); toast('Topics were removed.'); return; }
          paper = {end:Date.now() + Number(form.elements.minutes.value)*MIN,
            items:shuffle(topics).map(tp=>({id:tp.id, title:tp.title, reference:tp.studyNote || '', original:stamp(tp), answer:'', rating:''}))};
          rehearsalDrafts.set(exam.id,paper); saveMockDrafts();
          writePaper();
        } else if (!paper.review) review();
        else {
          const rated = paper.items.filter(x=>['1','2','3'].includes(x.rating));
          const changes = [];
          for (const x of rated) {
            const tp = byId(liveExam()?.topics || [],x.id);
            if (tp && stamp(tp)===x.original) changes.push([tp,Number(x.rating)]);
          }
          if (changes.length) commit(()=>{for(const [tp,conf] of changes){tp.conf=conf;tp.recalledAt=Date.now();}});
          rehearsalDrafts.delete(exam.id); saveMockDrafts();
          closeModal(entry);
          const skipped = rated.length - changes.length;
          const msg = skipped ? nt(skipped,'changed topic','changed topics')+' skipped' : 'Confidence updated';
          if (changes.length) toastUndo(msg);
          else toast(skipped ? msg : 'Mock test finished');
        }
      });
      if (paper) {
        if (paper.review || Date.now()>=paper.end) review();
        else writePaper();
      }
    }
  });
}
ACT['exam-mock'] = el => { const exam = byId(state.exams,el.dataset.id); if (exam) openExamMock(exam); };
