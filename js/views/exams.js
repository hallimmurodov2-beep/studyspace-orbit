'use strict';
/* ───────────── Exams: countdowns, topic confidence, revision plans ───────────── */

const CONF = ['Not started', 'Shaky', 'Getting there', 'Solid'];

function examCard(e) {
  const today = todayStr(), d = diffDays(e.date, today), r = examReadiness(e), c = subjColor(e.subjectId);
  const past = d < 0, collapsed = ui.exams.collapsed?.has(e.id) || false;
  const solid = e.topics.filter(topic => topic.conf === 3).length;
  const linked = state.tasks.filter(x => x.examId === e.id);
  const openLinked = linked.filter(isOpen).length;
  return html`<section class="card exam ${past ? 'past' : ''}" data-key="exam-${e.id}" style="--c:${c}">
    <div class="exam-main">
      <div class="countdown big ${!past && d <= 3 ? 'hot' : ''}"><b class="num">${past ? icon('check', 26) : d}</b><span>${past ? t('done') : d === 0 ? t('today') : tn(d, 'day', 'days')}</span></div>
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
    </div>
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
      <form class="topic" data-submit="add-topic" data-id="${e.id}">${icon('plus', 15, 'faint')}<input class="input bare" name="title" aria-label="${t('New topic')}" placeholder="${t('Add a topic to revise…')}" autocomplete="off" data-keep>
        <button class="btn sm soft">${t('Add topic')}</button>
      </form>
      </div>
    </div>
    ${past ? html`<div class="exam-foot"><span class="small muted grow">${t('How did it go?')}</span><button class="btn sm soft" data-act="exam-result" data-id="${e.id}">${icon('star', 14)}${t('Record the result')}</button></div>`
      : html`<div class="exam-foot">
        ${linked.length ? html`<a class="small grow exam-tasks" href="#/tasks/exam/${encodeURIComponent(e.id)}">${icon('tasks', 15)}${t('{a} · {b} open', { a: nt(linked.length,'revision task','revision tasks'), b: openLinked })}${icon('right', 14)}</a>`
          : html`<span class="small muted grow">${!e.topics.length ? t('Add topics to start practising and build a revision plan.')
            : collapsed ? nt(e.topics.length, 'topic', 'topics') : t('Tap the bars to rate your confidence.')}</span>`}
        ${e.topics.length ? html`<button class="btn sm primary" data-act="exam-recall" data-id="${e.id}">${icon('play', 13)}${t('Practise topics')}</button>` : ''}
        ${e.topics.length || linked.length ? html`<button class="btn sm" data-act="exam-plan" data-id="${e.id}">${icon('sparkles', 14)}${linked.length ? t('Update plan') : t('Build revision plan')}</button>` : ''}
      </div>`}
  </section>`;
}

function showExam(id) {
  const exam = byId(state.exams, id);
  if (!exam) return;
  if (exam.date < todayStr()) ui.exams.past = true;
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
    title.scrollIntoView({ block: 'center' });
  },
  title: 'Exams', icon: 'exam',
  render() {
    const today = todayStr();
    const up = upcomingExams();
    const past = state.exams.filter(e => e.date < today).sort((a, b) => b.date.localeCompare(a.date));
    return html`
    <div class="page-head exam-heading">
      <div><h1 class="h1">${t('Exams')}</h1>${up.length ? html`<div class="sub">${nt(up.length, 'upcoming exam', 'upcoming exams')} · ${t('Next {when}', { when: daysAway(diffDays(up[0].date, today)) })}</div>` : ''}</div>
      ${up.length ? html`<button class="btn primary" data-act="new-exam">${icon('plus', 16)}${t('New exam')}</button>` : ''}
    </div>
    ${up.length ? html`<div class="col" style="gap:16px">${up.map(examCard)}</div>`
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
      if (exam) commit(s => { Object.assign(byId(s.exams, exam.id), data); });
      else {
        const topics = (d.topics || '').split('\n').map(x => x.trim()).filter(Boolean).map(title => ({ id: uid(), title, conf: 0 }));
        commit(s => { s.exams.push({ id: uid(), ...data, topics }); });
        if (route.view !== 'exams') go('exams');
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
        ui.cal.month = false;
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
    { icon: 'trash', label: t('Delete exam'), danger: true, fn: () => { commit(s => { s.exams = s.exams.filter(x => x.id !== exam.id); s.tasks.forEach(x => { if (x.examId === exam.id) x.examId = ''; }); }); toastUndo(t('Exam deleted')); } },
  ]);
};
ACT['exam-result'] = el => { const exam = byId(state.exams, el.dataset.id); if (exam) openGradeModal(null, { subjectId: exam.subjectId, title: exam.title, kind: 'exam', date: exam.date, weight: 2 }); };
const mutExam = (id, fn) => commit(s => { const e = byId(s.exams, id); if (e) fn(e); });
ACT['topic-conf'] = el => mutExam(el.dataset.id, e => { const tp = byId(e.topics, el.dataset.t); if (tp) tp.conf = ((tp.conf || 0) + 1) % 4; });
ACT['del-topic'] = el => mutExam(el.dataset.id, e => { e.topics = e.topics.filter(x => x.id !== el.dataset.t); });
ON.change['topic-title'] = el => mutExam(el.dataset.id, e => { const tp = byId(e.topics, el.dataset.t); if (tp && el.value.trim()) tp.title = el.value.trim(); });
ON.submit['add-topic'] = (form, ev) => { ev.preventDefault(); const inp = form.querySelector('input'), v = inp.value.trim(); if (!v) return; mutExam(form.dataset.id, e => { e.topics.push({ id: uid(), title: v, conf: 0 }); }); inp.value = ''; };
