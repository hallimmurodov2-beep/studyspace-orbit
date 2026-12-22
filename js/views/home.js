'use strict';
/* ───────────── Today: what to do before the next lessons ───────────── */

const Home = (() => {
  const low = x => x.charAt(0).toLowerCase() + x.slice(1);
  /* "tomorrow", "Monday", "11 January" */
  const dayName = (d, today = todayStr()) => { const n = diffDays(d, today); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 && n < 7 ? fmtDate(d, 'wdlong') : fmtDate(d, { day: 'numeric', month: 'long' }); };
  const join = list => (list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list.at(-1) : list[0] || '');

  /* Every open homework has exactly one place here. The tests hold this function to that. */
  function model(now = new Date()) {
    const p = Plan.today(now), rows = id => p.groups.filter(g => g.id === id).flatMap(g => g.rows);
    const classes = lessonsOn(p.date), school = p.phase === 'before' || p.phase === 'school';
    const over = id => { const l = classes.filter(x => x.subjectId === id); return l.length > 0 && l.every(x => toMin(x.end) <= p.minutes); };
    const due = rows('today').filter(r => r.kind === 'task'), next = rows('next');
    /* its lesson is behind us: done but not ticked, or too late. Either way it does not push tomorrow down. */
    const passed = school ? [] : due.filter(r => over(r.task.subjectId));
    const still = school ? [] : due.filter(r => !passed.includes(r));
    const testsNow = school ? [] : state.exams.filter(e => e.date === p.date && !over(e.subjectId));       // an olympiad on a Saturday has no lesson
    const target = Diary.day(p.target), today = school ? Diary.day(p.date) : null;
    const missing = target.rows.filter(r => !r.cancelled && !r.again && r.subjectId && !r.none && !r.tasks.length && !r.tests.length);
    return {
      ...p, school, due, still, testsNow, passed, next, missing, page: target, todayPage: today,
      early: next.filter(r => r.date !== p.target),                                    // due before the next school day, e.g. on Saturday
      prep: state.exams.map(e => Plan.prep(e, p.date)).filter(Boolean).sort((a, b) => a.daysLeft - b.daysLeft),
      planned: rows('planned'), later: p.groups.filter(g => g.id === 'later'), undated: rows('undated'), late: rows('late'),
      unwritten: unwritten(p, classes), dayName: dayName(p.target, p.date),
      written: target.all.length + target.tests.length, tests: state.exams.filter(e => e.date === p.target),
    };
  }

  /* lessons that ended today and have no homework for next time, not even "none" */
  function unwritten(p, classes) {
    const out = [];
    for (const id of new Set(classes.map(l => l.subjectId))) {
      if (!subjectOf(id) || classes.some(l => l.subjectId === id && toMin(l.end) > p.minutes)) continue;
      const next = nextLessonDate(id, p.date); if (!next || state.noHomework[next + '|' + id]) continue;
      const known = state.tasks.some(x => x.subjectId === id && (Plan.taskDate(x) === next || ymd(new Date(x.createdAt || 0)) === p.date)) || state.exams.some(e => e.subjectId === id && e.date === next);
      if (!known) out.push({ id, next });
    }
    return out;
  }

  /* the headline is the answer, the line under it the one thing worth adding */
  function headline(m) {
    const { lesson } = m, room = l => (l.room ? ` in room ${l.room}` : '');
    const tests = m.tests.length ? `${join(m.tests.map(e => subjName(e.subjectId) || e.title))} test ${m.dayName}.` : '';
    if (m.school) {
      const open = m.due.length, nag = open ? `${open} left for today.` : '';
      const l = lesson.current || lesson.next, name = l ? subjName(l.subjectId) || 'Lesson' : '';
      if (m.phase === 'before' && open) return [`${open} left for today`, l ? `First lesson at ${l.start}, ${name}${room(l)}.` : ''];
      if (lesson.current) return [`Now: ${name}`, [`Until ${l.end}${l.room ? `, room ${l.room}` : ''}.`, lesson.next ? `Then ${subjName(lesson.next.subjectId) || 'a lesson'}${room(lesson.next)}.` : 'Last lesson today.', nag].filter(Boolean).join(' ')];
      if (l) return [`${name} at ${l.start}`, [l.room ? `Room ${l.room}.` : '', m.phase === 'before' ? 'Your first lesson.' : '', nag || (m.todayPage.all.length ? 'Homework for today is done.' : '')].filter(Boolean).join(' ')];
    }
    if (m.testsNow.length && !m.still.length) return [`${join(m.testsNow.map(e => (subjName(e.subjectId) ? subjName(e.subjectId) + ' test' : e.title)))} today`, [m.next.length ? `${m.next.length} left for ${m.dayName}.` : '', tests].filter(Boolean).join(' ') || 'Good luck.'];
    const left = m.next.length, today = m.still.length, off = dayOff(m.date) || dayOff(addDays(m.date, 1)), holiday = off && diffDays(m.target, m.date) > 3 ? `${off.name || 'Holiday'}. School starts again on ${fmtDate(m.target, 'long')}.` : '';
    const and = today ? `${today} more due today.` : '';
    const lessons = m.page.rows.length, first = m.page.rows.find(r => !r.cancelled);
    const gaps = m.missing.length && m.missing.length < lessons ? `Nothing written for ${join(m.missing.slice(0, 4).map(r => subjName(r.subjectId)))}${m.missing.length > 4 ? ` and ${m.missing.length - 4} more` : ''}.` : '';
    if (m.early.length) return ['Due '+dayName(m.early[0].date,m.date),[tests,holiday].filter(Boolean).join(' ')||'Before your next school day.'];
    if (left) return [`${left} left for ${m.dayName}`, [and, tests, holiday].filter(Boolean).join(' ') || (first ? `Lessons start at ${first.lessons[0].start}.` : '')];
    if (today) return [`${today} left for today`, [tests, m.written ? `${cap(m.dayName)} is done.` : ''].filter(Boolean).join(' ')];
    if(m.planned.length)return [m.planned.length+' planned for today',tests || holiday];
    const practice=m.prep.find(x=>!x.done);
    if(practice)return [practice.exam.title+' '+dayName(practice.exam.date,m.date),
      'Practise today, session '+practice.step+' of '+practice.steps+'.'];
    if(m.later.length){
      const d=m.later[0].date;
      return ['Next up on '+dayName(d,m.date),holiday || (lessons?'Your next lessons are '+m.dayName+'.':'')];
    }
    if(m.undated.length)return [nt(m.undated.length,'task','tasks')+' without a date','Choose a due date when you know it.'];
    if(m.late.length)return [nt(m.late.length,'overdue assignment','overdue assignments'),
      tests || 'Tick off finished work or open an assignment to plan when to do it.'];
    if (!lessons && !m.written) return [`Nothing due ${m.target > addDays(m.date, 1) ? 'for ' : ''}${m.dayName}`, holiday || 'Write homework down as soon as you hear it. It waits here on the right day.'];
    if (!m.written && m.missing.length) return [`Nothing written for ${m.dayName}`, tests || holiday || 'Tap a lesson and write what was set, or tap None.'];
    if (gaps) return [`All ticked for ${m.dayName}`, [tests, gaps].filter(Boolean).join(' ')];
    return [`Ready for ${m.dayName}`, [tests, holiday || (first ? `First lesson at ${first.lessons[0].start}, ${subjName(first.subjectId) || 'lesson'}${room(first)}.` : 'Everything you wrote down is done.')].filter(Boolean).join(' ')];
  }
  const isReady = m => !m.school && !m.next.length && !m.still.length && !m.testsNow.length && !m.planned.length && !m.missing.length && !m.later.length && !m.undated.length && !m.late.length && (m.written > 0 || (m.page.rows.length > 0 && m.page.rows.some(r => r.none))) && !m.prep.some(r => !r.done);

  const BIRD = raw('<svg class="bird" viewBox="0 8 58 42" aria-hidden="true">' + BIRD_SHAPES + '</svg>');
  let wasReady = null;                                      // null until the first look, so the bird only flies for the last tick
  function fly() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = document.createElement('div'); el.className = 'flight'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = String(BIRD);
    document.body.append(el); setTimeout(() => el.remove(), 2600);
  }

  const strip = m => html`<section class="unwritten" data-key="unwritten" aria-label="Homework from today’s lessons">
      <p><b>What did they set today?</b> Tap a lesson to write it down.</p>
      <div class="pills">${m.unwritten.map(({ id, next }) => { const s = subjectOf(id); return html`<button type="button" class="pill" style="--c:${s.color}" data-act="write" data-subject="${id}" data-date="${next}" data-key="u-${id}"><i class="dot"></i>${s.shortName || s.name}</button>`; })}
      <button type="button" class="pill add" data-act="none-today">${m.unwritten.length > 1 ? 'Nothing else' : 'Nothing'}</button></div>
    </section>`;
  ACT['none-today'] = () => { const { unwritten: u } = model(); commit(s => { for (const x of u) s.noHomework[x.next + '|' + x.id] = 1; }); toastUndo('Marked as no homework'); };

  const prepRow = r => {
    const name = subjName(r.exam.subjectId), label = `Practise for ${name ? 'the ' + name + ' test' : r.exam.title}`;
    return html`<div class="hw ${r.done ? 'done' : ''}" data-key="prep-${r.exam.id}">
      <button type="button" class="hw-text" data-act="study-prep" data-id="${r.exam.id}"><span>${label}</span><small>${r.daysLeft === 1 ? 'The test is tomorrow' : `Day ${Math.min(r.step, r.steps)} of ${r.steps}, test on ${fmtDate(r.exam.date, 'wdlong')}`}</small></button>
      ${tickBox(r.done, { act: 'tick-prep', id: r.exam.id, label })}</div>`;
  };
  ACT['tick-prep'] = el => { const x = byId(state.exams, el.dataset.id); if (!x) return; const p = Plan.prep(x); if (!p) return; if (!p.done) animateTick(x.id); commit(s => Plan.setPrep(s, x.id, todayStr(), !p.done)); };

  const listOf = (rows, o) => html`<div class="sheet list">${rows.map(r => Diary.listRow(r.task, o))}</div>`;
  const sheet = (key, title, body, act = '') => html`<section class="block" data-key="${key}"><div class="block-head"><h2>${title}</h2>${act}</div>${body}</section>`;

  function studyWork() {
    restoreMockDrafts();
    const paper=state.exams.find(x=>rehearsalDrafts.has(x.id));
    const count=todaysReviewCount();
    const note=state.notes.filter(n=>n.body || n.title).sort((a,b)=>b.updatedAt-a.updatedAt)[0];
    if(!paper && !count && !note)return '';
    return sheet('revisit','Continue studying',html`<div class="sheet rows home-revisit">
      ${paper ? html`<div class="row">${icon('exam',19)}<span class="row-title">${paper.title}</span>${paperButton(paper)}</div>`:''}
      ${count ? html`<button type="button" class="row" data-act="review-all">
        ${icon('cards',20)}<span class="row-title">Review ${nt(count,'flashcard','flashcards')}</span>${icon('right',16)}
      </button>`:''}
      ${note ? html`<a class="row" href="#/${studyPath('note',note.id)}">
        ${icon('note',19)}<span class="row-main"><span class="row-title">${noteName(note)}</span>
          <span class="row-sub">${studyMeta(['Last note',subjName(note.subjectId)])}</span></span>${icon('right',16)}
      </a>`:''}
    </div>`,html`<a class="link" href="#/study">Study</a>`);
  }


  function aside(m) {
    const soon = upcomingExams().filter(e => diffDays(e.date, m.date) <= 21 && e.date !== m.date).slice(0, 4);
    const onPage = new Set([...m.page.all, ...(m.todayPage ? m.todayPage.all : [])].map(x => x.id));
    const done = m.finished.filter(r => r.kind === 'task' && !onPage.has(r.task.id));
    return html`
      ${soon.length ? sheet('tests', 'Tests', html`<div class="sheet rows">${soon.map(e => html`<a class="row" href="#/study/exam/${e.id}" data-key="t-${e.id}"><span class="row-main"><span class="row-title">${subjName(e.subjectId) || e.title}</span><span class="row-sub">${subjName(e.subjectId) ? e.title : ''}</span></span><span class="row-end soft">${relDay(e.date)}</span></a>`)}</div>`, html`<a class="link" href="#/study">Study</a>`) : ''}
      ${m.later.length ? sheet('later', 'Later', html`<div class="sheet list">${m.later.map(g => html`<h3 class="list-day" data-key="ld-${g.date}">${diffDays(g.date, m.date) < 7 ? relDay(g.date) : fmtDate(g.date, 'long')}</h3>${g.rows.map(r => Diary.listRow(r.task, { day: false }))}`)}</div>`) : ''}
      ${m.undated.length ? sheet('undated', 'No date', listOf(m.undated)) : ''}
      ${m.late.length ? html`<details class="fold sheet" data-key="late"><summary>Late <span class="count">${m.late.length}</span></summary>
        <div class="list">${m.late.map(r => Diary.listRow(r.task))}</div><button type="button" class="btn quiet sm" data-act="clear-late">Tick them all off</button></details>` : ''}
      ${done.length ? html`<details class="fold sheet" data-key="done"><summary>Done today <span class="count">${done.length}</span></summary><div class="list">${done.map(r => Diary.listRow(r.task))}</div></details>` : ''}`;
  }
  const tickAll = rows => { commit(s => { for (const r of rows) applyTaskStatus(s, r.task.id, true); }); toastUndo(`${rows.length} ticked off`); };
  ACT['clear-late'] = () => tickAll(model().late);
  ACT['clear-passed'] = () => tickAll(model().passed);

  /* the days that are still empty in the timetable */
  function moreDays(ask) {
    const days = Builder.unset().filter(d => d !== ask?.day); if (!state.lessons.length || !days.length || state.settings.noTimetable) return '';
    const from = dow(todayStr()), order = days.sort((a, b) => ((a - from + 6) % 7) - ((b - from + 6) % 7));
    return html`<section class="more-days" data-key="more-days"><p><b>Add your other days</b> so homework finds its lesson.</p>
      <div class="pills">${[...order, ...(state.lessons.some(l => l.day === 6) ? [] : [6])].map(d => html`<button type="button" class="pill add" data-act="open-day" data-day="${d}">${wdName(d, 'long')}</button>`)}</div></section>`;
  }
  /* The first page uses the real writing line. No sample assignments, setup
     gate or second input whose contents could get out of step with the first. */
  const firstArt = html`<svg class="first-art" viewBox="0 0 332 226" aria-hidden="true">
    <ellipse cx="173" cy="208" rx="136" ry="8" fill="var(--box)" opacity=".24"/>
    <path d="M30 134c-24-36 5-84 49-64 29 13-3 39-19 23-20-21 20-56 63-44" fill="none" stroke="var(--box)" stroke-linecap="round" stroke-width="2.6" stroke-dasharray="5 9"/>
    <g transform="translate(28 165)">
      <path fill="#263B9E" d="M30 0h216v41H30C-3 41-3 0 30 0Z"/>
      <path fill="#FBFCFF" d="M174 6h68v29h-68q-13-13 0-29"/>
      <path d="M239 15h-65m59 9h-61" stroke="#C0CDEF" stroke-width="2"/>
      <path fill="#EF8067" d="M201 15h15v37l-7.5-7-7.5 7Z"/>
      <path d="M39 10v21m7-21v21m80-21v21" fill="none" stroke="#99B6FF" stroke-width="3" opacity=".8"/>
      <path d="M65 21h40" stroke="#F4F6FF" stroke-width="4" stroke-linecap="round"/>
    </g>
    <g transform="translate(85 133) rotate(2 124 20)">
      <path d="M1 0h197c21 0 21 32 0 32H1Z" fill="#F3A744"/>
      <path d="M5 5h113q-7 10 0 22H5Z" fill="#FFF7DD"/>
      <path d="M6 14h87M23 21h92" stroke="#F3C47C" stroke-width="2"/>
      <rect x="137" y="8" width="49" height="16" rx="3" fill="#FFE5A1"/>
      <path d="M148 16h27" stroke="#A56517" stroke-width="2.5" stroke-linecap="round"/>
    </g>
    <g transform="translate(38 102) rotate(-4 139 25)">
      <path d="M24 0h197v35H24C0 35 0 0 24 0Z" fill="#308C8D"/>
      <path d="M149 5h69v25h-69q-12-12 0-25" fill="#F6FDFF"/>
      <path d="M215 14h-68m61 9h-48" stroke="#B5D9DC" stroke-width="2"/>
      <path d="M34 8v19m8-19v19m75-19v19" stroke="#9FDDCB" stroke-width="3"/>
      <circle cx="78" cy="18" r="6" fill="#D8F3E8"/>
    </g>
    <g transform="translate(103 -10) scale(2.28)" class="bird">${raw(BIRD_SHAPES)}</g>
    <path d="M263 28v19m-9.5-9.5h19M290 61v11m-5.5-5.5h11M109 75v12m-6-6h12" stroke="#E5A03D" stroke-width="3.5" stroke-linecap="round"/>
    <circle cx="278" cy="19" r="3" fill="#67BBAB"/>
  </svg>`;
  const firstDay = (m,ask) => {
    const timetable=ask?html`<button class="btn" type="button" data-act="open-day" data-day="${ask.day}">Add ${wdName(ask.day,'long')}’s lessons</button>`:
      html`<a class="btn" href="#/settings/timetable">Open timetable</a>`;
    return html`<div class="first-day" data-key="first-day">
      <div class="sheet first-sheet">
        <div class="first-copy">
          <p class="date">${fmtDate(m.date,'long')}</p>
          <h1>What’s for homework?</h1>
          <p class="sub">Write one assignment or paste a list from your class chat. Check the dates before you save.</p>
          <div class="first-capture" data-key="first-capture" data-keep></div>
          <div class="first-links">
            <a class="linkbtn" href="#/focus">${icon('timer',17)}Study timer</a>
            <a class="linkbtn" href="?preview#/today" target="_blank" rel="noopener">Explore a sample week ${icon('outbound',15)}</a>
          </div>
        </div>
        ${firstArt}
      </div>
      <div class="first-options">
        <section>
          <h2>Set up your timetable</h2>
          <p>With lessons in place, Studyspace can suggest the next class when you write homework.</p>
          <div class="first-actions">${timetable}<button class="linkbtn" type="button" data-act="paste-timetable">Paste my timetable</button></div>
        </section>
        <section>
          <h2>Bring your work over</h2>
          <div class="sheet rows first-doors">
            <button type="button" class="row" data-act="sync-join">${icon('swap',18)}<span>Connect another device</span>${icon('right',17)}</button>
            <button type="button" class="row" data-act="import">${icon('download',18)}<span>Open a saved copy</span>${icon('right',17)}</button>
            ${findLegacyLocal()?html`<button type="button" class="row" data-act="import-legacy">${icon('book',18)}<span>Import an older planner</span>${icon('right',17)}</button>`:''}
            <a class="row" href="#/edupage">${icon('school',18)}<span>Import from EduPage</span>${icon('right',17)}</a>
          </div>
        </section>
      </div>
    </div>`;
  };


  function render() {
    const m = model(), ask = Builder.ask(), blank = !state.lessons.length && !state.tasks.length && !state.exams.length;
    const untouched=blank && !state.settings.noTimetable &&
      !['events','bagItems','decks','notes','resources','subjects','sessions','grades','projects'].some(key=>state[key].length);
    if(untouched)return firstDay(m,ask);
    const revisit=studyWork();
    const imminent = m.next.length || m.still.length || m.school || m.testsNow.length || m.planned.length || m.prep.some(r=>!r.done);
    // A saved assignment comes before an optional, empty timetable on every screen size.
    const ahead = !imminent && (m.later.length || m.undated.length);
    const catchUp = !imminent && !ahead ? m.late : [];
    const studyFirst = !imminent && !ahead && !catchUp.length;
    const featured = ahead && m.later[0];
    const loose = ahead && !featured ? m.undated : [];
    const others = {...m, later:featured?m.later.slice(1):m.later, undated:loose.length?[]:m.undated,
      late:catchUp.length ? [] : m.late};
    const queue=Focus.suggestions(m), estimates=queue.map(Plan.minutesFor), total=estimates.reduce((v,n)=>v+n,0);
    const duration=total ? 'About '+fmtDur(total)+(estimates.some(n=>!n)?' for '+estimates.filter(Boolean).length+' of '+estimates.length:''):'';
    const plannedForNow=eventsOn(m.date).filter(e=>!e.done && (!e.homeworkPlan || !byId(state.tasks,e.taskId)) && (!e.end || toMin(e.end)>m.minutes));
    const showPlans=m.planned.length || (!m.school && plannedForNow.length);
    const timer=html`<div class="home-timer">
      ${duration?html`<span>${duration}</span>`:''}
      <a class="btn ${queue.length && !Focus.active()?'primary':''}" href="#/focus">${icon('timer',18)}${Focus.active()?'Open timer':queue.length?'Start studying':'Study timer'}</a>
    </div>`;
    const ready = isReady(m) && !ask, [title, sub] = headline(m);
    if (ready && wasReady === false) setTimeout(fly, 420);
    wasReady = ready;
    const target = Diary.page(m.target, { extra: m.early.map(r => ({ task: r.task, where: relDay(r.date) })), times: true, events: true });
    return html`<div class="page-head home-head ${ready ? 'ready' : ''}"><div>
        <p class="date">${fmtDate(m.date, 'long')}</p><h1>${title}</h1>${sub ? html`<p class="sub">${sub}</p>` : ''}</div>${ready ? html`<div class="perch">${BIRD}</div>` : timer}</div>
      <div class="split"><div>
        ${studyFirst ? revisit : ''}
        ${featured ? sheet('later',fmtDate(featured.date,'long'),listOf(featured.rows,{day:false}),
          html`<a class="link" data-act="wk-open-day" href="#/week/${featured.date}">Open day</a>`) : ''}
        ${loose.length ? sheet('undated','No date',listOf(loose)) : ''}
        ${catchUp.length ? sheet('late','Past due',html`${listOf(catchUp.slice(0,3))}
          ${catchUp.length>3 ? html`<details class="fold sheet" data-key="older"><summary>Older assignments <span class="count">${catchUp.length-3}</span></summary>
            <div class="list">${catchUp.slice(3).map(r=>Diary.listRow(r.task))}</div></details>` : ''}`,
          catchUp.length>1 ? html`<button type="button" class="linkbtn" data-act="clear-late">Tick all ${catchUp.length}</button>` : '') : ''}
        ${m.unwritten.length && !m.school && !m.next.length && !m.still.length && !showPlans ? strip(m) : ''}
        ${m.school ? html`<div class="block" data-key="p-today">${Diary.page(m.date, { now: m.minutes, times: true, events: true })}</div>` : ''}
        ${m.still.length || m.testsNow.length ? sheet('still', 'Still due today', html`<div class="sheet list">${m.testsNow.map(e => Diary.test(e, true))}${m.still.map(r => Diary.listRow(r.task, { day: false }))}</div>`) : ''}
        ${showPlans ? sheet('planned','Planned for today',html`<div class="sheet list">
          ${m.school?'':plannedForNow.map(Diary.event)}
          ${m.planned.map(r=>Diary.listRow(r.task))}</div>`) : ''}
        ${m.prep.length && !m.next.length && !m.school ? sheet('prep','Test practice',html`<div class="sheet list">${m.prep.map(prepRow)}</div>`) : ''}
        <div class="block" data-key="p-next">${target}
          ${!m.school && m.missing.length && m.missing.length <= 6 && (m.written || m.phase === 'free' || m.phase === 'after') ? html`<button type="button" class="linkbtn under" data-act="ask-class" data-date="${m.target}">Ask the class what’s missing</button>` : ''}</div>
        ${m.unwritten.length && (m.school || m.next.length || m.still.length || showPlans) ? strip(m) : ''}
        ${m.prep.length && (m.next.length || m.school) ? sheet('prep', m.school ? 'After school' : 'Test practice', html`<div class="sheet list">${m.prep.map(prepRow)}</div>`) : ''}
        ${m.passed.length ? sheet('passed', 'From today, not ticked', listOf(m.passed, { day: false }), html`<button type="button" class="linkbtn" data-act="clear-passed">Tick all</button>`) : ''}
        ${moreDays(ask)}
      </div><aside>${ready ? timer : ''}${studyFirst ? '' : revisit}${aside(others)}</aside></div>`;
  }
  return { model, headline, isReady, render, dayName, unwritten };
})();
VIEWS.today = { title: 'Today', render: () => Home.render() };
