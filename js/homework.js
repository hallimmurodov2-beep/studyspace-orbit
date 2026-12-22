'use strict';
/* ───────────── a day in the diary ─────────────
   One page: the day's lessons in order, what was set for each, and a blank line where nothing is written yet.
   Today and Week draw the same page, so a lesson looks and works the same everywhere. */

/* highlighted homework: "!!" or Medium and High in version 7, a stroke of the yellow marker here */
const isHot = x => (x.priority || 0) >= 2;
const packed = (date, id) => state.packing[date]?.[id] === true;

const Diary = (() => {
  /* everything that belongs on one day's page */
  function day(date) {
    /* something without a deadline that was only planned for today is a plan, not today's homework */
    const tasks = state.tasks.filter(x => x.due === date), tests = state.exams.filter(x => x.date === date);
    const marks = state.grades.filter(g => g.date === date);
    const bells = currentBells(), rows = [], seen = new Map();
    const lessons = [...lessonsOn(date), ...cancelledOn(date).map(l => ({ ...l, cancelled: true }))].sort((a, b) => a.start.localeCompare(b.start));
    for (const l of lessons) {
      const last = rows.at(-1), bell = bells.findIndex(b => b[0] === l.start) + 1, n = Math.max(bell, (last ? last.to : 0) + 1);
      /* a double lesson is one line in a diary */
      if (last && !l.cancelled && !last.cancelled && last.subjectId === l.subjectId && n === last.to + 1) { last.to = n; last.lessons.push(l); last.room = last.room || l.room; continue; }
      const again = !l.cancelled && seen.has(l.subjectId);
      const row = { key: l.id, n, to: n, subjectId: l.subjectId, room: l.room || '', was: l.was || '', cancelled: !!l.cancelled, again, lessons: [l], tasks: [], tests: [], marks: [] };
      if (!l.cancelled && !again) {
        seen.set(l.subjectId, row);
        if (l.subjectId) {
          row.tasks = tasks.filter(x => x.subjectId === l.subjectId); row.tests = tests.filter(x => x.subjectId === l.subjectId); row.marks = marks.filter(x => x.subjectId === l.subjectId);
          row.none = !row.tasks.length && !!state.noHomework[date + '|' + l.subjectId];
        }
      }
      rows.push(row);
    }
    const loose = x => !x.subjectId || !seen.has(x.subjectId), events = eventsOn(date);
    /* what the student wants to do that day although it is needed later */
    const plans = state.tasks.filter(x => x.planned === date && x.due !== date);
    return { date, rows, off: dayOff(date), tasks: tasks.filter(loose), tests: tests.filter(loose), marks: marks.filter(loose), events, plans, all: tasks };
  }

  const firstLine = x => (x.notes || '').split('\n').map(y => y.trim()).find(Boolean) || '';
  function about(x) {
    const steps = x.steps || [], bits = [];
    const block = state.events.find(e=>e.homeworkPlan && e.taskId===x.id && e.date===x.planned);
    if(block)bits.push((x.planned===todayStr()?'Today':relDay(x.planned))+' '+block.start+'–'+block.end);
    else if(x.planned && x.planned!==x.due)bits.push('Planned '+(x.planned===todayStr()?'today':relDay(x.planned)));
    if (x.est && isOpen(x) && !block) bits.push('about ' + fmtDur(x.est));
    if (steps.length) bits.push(`${steps.filter(y => y.done).length} of ${steps.length} steps done`);
    if (x.repeat && x.repeat !== 'none') bits.push(REPEAT_LABEL[x.repeat].toLowerCase());
    return bits.join(', ') || firstLine(x);
  }
  const name = id => subjName(id) || 'Lesson';

  /* one piece of homework on the page: tap the words to change them, tap the box when it is done */
  function line(x, { where = '' } = {}) {
    const done = !isOpen(x), more = about(x), label = (subjName(x.subjectId) ? subjName(x.subjectId) + ': ' : '') + x.title;
    return html`<div class="hw ${done ? 'done' : ''} ${isHot(x) && !done ? 'hot' : ''}" data-key="hw-${x.id}">
      <button type="button" class="hw-text" data-act="open-hw" data-id="${x.id}"><span>${isHot(x) && !done ? html`<mark>${x.title}</mark>` : x.title}</span>${where || more ? html`<small>${[where, more].filter(Boolean).join(', ')}</small>` : ''}</button>
      ${tickBox(done, { act: 'tick', id: x.id, label })}
    </div>`;
  }
  /* outside its lesson a test says which subject it is, unless its own name already does */
  function test(x, alone) {
    const s = alone === true ? subjName(x.subjectId) : '';
    return html`<a class="test" href="#/study/exam/${x.id}" data-key="exam-${x.id}"><mark>Test</mark><span>${s && !normName(x.title).includes(normName(s)) ? s + ', ' : ''}${x.title}</span></a>`;
  }

  function row(r, d, o) {
    const l = r.lessons[0], now = o.now != null && !r.cancelled && toMin(l.start) <= o.now && o.now < toMin(r.lessons.at(-1).end);
    const writable = d.date >= todayStr() && !r.cancelled && !r.again && !!r.subjectId && !(o.now != null && toMin(l.start) <= o.now);
    const s = subjectOf(r.subjectId), nothing = !r.tasks.length && !r.tests.length, blank = writable && !r.none && nothing;
    return html`<li class="lesson ${now ? 'now' : ''} ${r.cancelled ? 'off' : ''} ${(blank || r.none) && nothing && !r.was ? 'bare' : ''}" data-key="l-${r.key}">
      <span class="lesson-n"><span aria-hidden="true">${r.to > r.n ? r.n + '–' + r.to : r.n}</span>${o.times ? html`<small>${l.start}</small>` : ''}</span>
      <div class="lesson-name"><button type="button" data-act="lesson-menu" data-id="${r.key}" data-date="${d.date}" aria-haspopup="menu" style="--c:${s ? s.color : 'var(--box)'}"><i class="dot"></i>${name(r.subjectId)}</button>
        <span class="lesson-where">${now ? html`<b>now</b> ` : ''}${r.room ? html`<span class="sr-only">Room </span>${r.room}` : ''}</span></div>
      <div class="lesson-work">
        ${r.cancelled ? html`<p class="lesson-note">Cancelled this day</p>` : ''}
        ${r.was ? html`<p class="lesson-note">Instead of ${name(r.was)}</p>` : ''}
        ${r.tests.map(x => test(x))}
        ${r.tasks.map(x => line(x))}
        ${r.none ? html`<button type="button" class="hw-none" data-act="hw-none" data-subject="${r.subjectId}" data-date="${d.date}" aria-label="No homework for ${name(r.subjectId)}. Tap to change">No homework</button>` : ''}
        ${blank ? html`<div class="blank" data-key="blank"><button type="button" class="blank-line" data-act="write" data-subject="${r.subjectId}" data-date="${d.date}" aria-label="Write homework for ${name(r.subjectId)}"><span>Write<i> homework</i></span></button>
          <button type="button" class="blank-none" data-act="hw-none" data-subject="${r.subjectId}" data-date="${d.date}" aria-label="None, no homework for ${name(r.subjectId)}">None</button></div>` : ''}
      </div>
      ${o.marks && r.marks.length ? html`<div class="lesson-marks">${r.marks.map(g => recordedGradeBadge(g))}</div>` : ''}
    </li>`;
  }

  /* what to put in the bag beyond the usual books */
  const bring = date => {
    const ids = new Set([...lessonsOn(date).map(l => l.subjectId), ...state.exams.filter(e => e.date === date).map(e => e.subjectId)]);
    return state.bagItems.filter(x => x.date === date || (x.date === 'school' && ids.size) || (x.date === 'class' && ids.has(x.subjectId)));
  };

  /* o: { now: minutes when this is today, times: show start times, marks: show marks, extra: more rows, title } */
  function page(date, o = {}) {
    const d = day(date), extra = [...d.tasks.map(task => ({ task })), ...(o.extra || [])];
    const things = bring(date), isToday = date === todayStr();
    // A linked block appears on its homework row. Independently created
    // calendar events always have their own place on the diary.
    d.events=d.events.filter(e=>!e.homeworkPlan || !state.tasks.some(x=>x.id===e.taskId && x.planned===e.date));
    const unknown = !d.rows.length && !d.off && !state.settings.noTimetable && date >= weekStart(todayStr()) && Plan.unknownDay(dow(date));
    return html`<article class="sheet diary ${isToday ? 'today' : ''}" data-key="day-${date}" aria-label="${fmtDate(date, 'long')}">
      <header class="diary-head"><h2>${o.title || html`${fmtDate(date, 'wdlong')} <span>${fmtDate(date, { day: 'numeric', month: 'long' })}</span>`}</h2>
        <button type="button" class="btn icon quiet sm" data-act="day-menu" data-date="${date}" aria-haspopup="menu" aria-label="More for ${fmtDate(date, 'long')}">${icon('more', 20)}</button></header>
      ${d.off ? html`<p class="diary-off">${d.off.name || 'Day off'}. No lessons.</p>` : ''}
      ${unknown ? html`<p class="diary-ask"><button type="button" class="linkbtn" data-act="open-day" data-day="${dow(date)}">Add ${fmtDate(date, 'wdlong')}’s lessons</button></p>` : ''}
      ${d.rows.length ? html`<ol class="lessons">${d.rows.map(r => row(r, d, o))}</ol>` : ''}
      ${(o.events && d.events.length) || (o.plans && d.plans.length) ? html`<div class="also">${o.events ? d.events.map(event) : ''}${o.plans ? d.plans.map(x => line(x, { where: [subjName(x.subjectId), x.due ? 'for ' + relDayIn(x.due) : ''].filter(Boolean).join(', ') })) : ''}</div>` : ''}
      ${extra.length || d.tests.length ? html`<div class="also" data-key="also">${d.rows.length ? html`<h3>${isToday ? 'Also today' : 'Also for this day'}</h3>` : ''}
        ${d.tests.map(x => html`<div class="also-row">${test(x, true)}</div>`)}
        ${extra.map(({ task, where }) => line(task, { where: [subjName(task.subjectId), where].filter(Boolean).join(', ') }))}</div>` : ''}
      ${o.marks && d.marks.length ? html`<div class="also also-marks">${d.marks.map(g => html`<span>${name(g.subjectId)} ${recordedGradeBadge(g)}</span>`)}</div>` : ''}
      ${!unknown && !d.rows.length && !extra.length && !d.tests.length && !d.off && !(o.events && d.events.length) && !(o.plans && d.plans.length) ? html`<p class="diary-off">${o.empty || 'No lessons.'}</p>` : ''}
      ${things.length ? html`<div class="bring" data-key="bring"><button type="button" class="bring-name" data-act="bring" data-date="${date}" aria-label="${things.every(x => packed(date, x.id)) ? 'Packed' : 'Bring'}, edit the school bag">${icon('bag', 18)}<b>${things.every(x => packed(date, x.id)) ? 'Packed' : 'Bring'}</b></button>
        <span class="bring-things">${things.map(x => html`<button type="button" class="thing" role="checkbox" aria-checked="${String(packed(date, x.id))}" data-act="pack" data-id="${x.id}" data-date="${date}">${icon('check', 15)}${x.title}</button>`)}</span></div>` : ''}
    </article>`;
  }

  /* a plan with a time. One made for a homework can be ticked right there. */
  function event(e) {
    const x = byId(state.tasks, e.taskId), over = x ? !isOpen(x) : e.done, title = e.title || x?.title || subjName(e.subjectId) || 'Study';
    return html`<div class="also-event ${over ? 'done' : ''}" data-key="ev-${e.id}"><button type="button" data-act="open-event" data-id="${e.id}"><b>${e.start}</b><span>${title}${x ? html`<small>${[subjName(x.subjectId), x.due ? 'for ' + relDayIn(x.due) : ''].filter(Boolean).join(', ')}</small>` : ''}</span></button>
      ${x ? tickBox(over, { act: 'tick', id: x.id, label: x.title }) : ''}</div>`;
  }

  /* a homework in a plain list, outside a day's page */
  function listRow(x, { day: showDay = true } = {}) {
    const d = x.due;
    return line(x, { where: [subjName(x.subjectId), showDay && d ? relDay(d) : ''].filter(Boolean).join(', ') });
  }
  return { day, page, line, test, event, listRow, bring };
})();
ACT.pack = el => {
  const { id, date } = el.dataset;
  commit(s => { const day = s.packing[date] || (s.packing[date] = {}); if (day[id]) delete day[id]; else day[id] = true; if (!Object.keys(day).length) delete s.packing[date]; });
};

/* ── ticking ── */
ACT.tick = el => {
  const x = byId(state.tasks, el.dataset.id); if (!x) return;
  const done = isOpen(x), onPage = !!el.closest('.diary');
  if (done) animateTick(x.id);
  const next = toggleTask(x.id, done);
  if (done && next) toastUndo(`Done. It comes back for ${relDayIn(next)}.`);
  else if (done && !onPage) toastUndo('Done');
  if (navigator.vibrate && done) try { navigator.vibrate(8); } catch { /* not on this device */ }
};
ACT['hw-none'] = el => {
  const key = el.dataset.date + '|' + el.dataset.subject;
  commit(s => { if (s.noHomework[key]) delete s.noHomework[key]; else s.noHomework[key] = 1; });
};

/* ── menus ── */
ACT['lesson-menu'] = el => {
  const { id, date } = el.dataset, l = byId(state.lessons, id); if (!l) return;
  const shown = lessonsOn(date).find(x => x.id === id), cancelled = !shown, sid = shown ? shown.subjectId : l.subjectId, s = subjectOf(sid), past = date < todayStr();
  const same = lessonsOn(date).filter(x => x.subjectId === sid).map(x => x.id), ids = cancelled ? [id] : same;
  openMenu(el, [
    ...(!cancelled && !past ? [{ icon: 'pen', label: 'Write homework', fn: () => Capture.open({ subjectId: '', due: null, guess: sid, guessDue: date }) },
      { icon: 'exam', label: 'Add a test', fn: () => openExamModal(null, { subjectId: sid, date }) }] : []),
    ...(!cancelled && past ? [{ icon: 'star', label: 'Add a mark', fn: () => openGradeModal(null, { subjectId: sid, date }) }] : []),
    ...(s ? [{ icon: s.icon || 'book', label: 'Open ' + s.name, fn: () => go('study/subject/' + s.id) }] : []),
    '-',
    ...(cancelled || shown.was ? [{ icon: 'undo', label: 'Back to the usual lesson', fn: () => commit(st => ids.forEach(x => setLessonChange(st, date, x, null))) }] : []),
    ...(!cancelled ? [{ icon: 'swap', label: 'Different lesson this day', fn: () => openSwap(ids, date) },
      { icon: 'x', label: 'Cancelled this day', fn: () => { commit(st => ids.forEach(x => setLessonChange(st, date, x, ''))); toastUndo(`${s ? s.name : 'Lesson'} is cancelled on ${fmtDate(date, 'long')}`); } }] : []),
    { icon: 'edit', label: `Change every ${wdName(l.day, 'long')}`, fn: () => openDay(l.day) },
  ]);
};
function openSwap(ids, date) {
  const now = lessonsOn(date).find(l => l.id === ids[0]);
  openModal({
    title: 'Different lesson', cls: 'narrow',
    body: html`<p class="soft">Only on ${fmtDate(date, 'long')}. The usual timetable stays as it is.</p>
      <div class="pills" style="margin-top:14px">${state.subjects.filter(s => s.id !== now?.subjectId).map(s => html`<button class="pill" name="to" value="${s.id}" style="--c:${s.color}"><i class="dot"></i>${s.name}</button>`)}</div>`,
    onSubmit: (d, form, by) => { if (!by?.value) return false; commit(s => ids.forEach(x => setLessonChange(s, date, x, by.value))); },
  });
}
ACT['day-menu'] = el => {
  const { date } = el.dataset, past = date < todayStr(), off = dayOff(date), has = Diary.day(date);
  openMenu(el, [
    ...(has.all.length ? [{ icon: 'outbound', label: 'Share this homework', fn: () => shareText(homeworkText(date)) }] : []),
    ...(!past && missingOn(date).length ? [{ icon: 'chat', label: 'Ask the class what’s missing', fn: () => askClass(date) }] : []),
    { icon: 'exam', label: 'Add a test', fn: () => openExamModal(null, { date }) },
    { icon: 'bag', label: 'Something to bring', fn: () => openBring(date) },
    { icon: 'clock', label: 'A plan with a time', fn: () => openPlan({ date }) },
    '-',
    off ? { icon: 'undo', label: 'School is on after all', fn: () => { commit(s => setDayOff(s, date, false)); toastUndo('Back to a school day'); } }
      : { icon: 'moon', label: 'No school this day', fn: () => { commit(s => setDayOff(s, date, true)); toastUndo(`No school on ${fmtDate(date, 'long')}`); } },
    { icon: 'edit', label: `Change every ${fmtDate(date, 'wdlong')}`, fn: () => openDay(dow(date)) },
  ]);
};
/* lessons of a day with nothing written, not even "none" */
const missingOn = date => { const d = Diary.day(date); return d.rows.filter(r => !r.cancelled && !r.again && r.subjectId && !r.none && !r.tasks.length && !r.tests.length).map(r => r.subjectId); };

/* the share sheet on a phone, the clipboard on a computer */
async function shareText(text) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into your class chat.'); }
  catch { openModal({ title: 'Copy this', cls: 'narrow', body: html`<textarea class="input" rows="7" readonly autofocus>${text}</textarea>` }); }
}
function askClass(date) {
  const names = missingOn(date).map(subjName), list = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0];
  shareText(`What’s the homework for ${list} on ${fmtDate(date, 'long')}?`);
}
ACT['ask-class'] = el => askClass(el.dataset.date);

/* ── something to bring ── */
function normalizeBag(data) {
  const validItem = item => item && typeof item.id === 'string' && item.id && typeof item.title === 'string' && item.title.trim();
  data.resources = data.resources.filter(validItem);
  data.bagItems = data.bagItems.filter(x => validItem(x) && (isYmd(x.date) || x.date === 'school' || (x.date === 'class' && x.subjectId)));
  for (const [day, checks] of Object.entries(data.packing)) {
    if (!isYmd(day) || !checks || typeof checks !== 'object' || Array.isArray(checks)) delete data.packing[day];
  }
}
ACT.bring = el => openBring(el.dataset.date);
function openBring(date) {
  const subjects = [...new Set(lessonsOn(date).map(l => l.subjectId))].map(subjectOf).filter(Boolean);
  const when = x => (x.date === 'class' ? `Every ${subjName(x.subjectId)} lesson` : x.date === 'school' ? 'Every school day' : 'Only this day');
  openModal({
    title: 'Bring to school', cls: 'narrow',
    body: html`${Diary.bring(date).length ? html`<ul class="rows bring-list">${Diary.bring(date).map(x => html`<li class="row"><span class="row-main"><span class="row-title">${x.title}</span><span class="row-sub">${when(x)}</span></span><button type="button" class="btn icon quiet sm" data-drop="${x.id}" aria-label="Remove ${x.title}">${icon('x', 18)}</button></li>`)}</ul>` : ''}
      <label class="field"><span>What</span><input class="input" name="title" maxlength="120" placeholder="Sports kit" autofocus></label>
      <label class="field"><span>When</span><select class="select" name="when"><option value="${date}">Only ${fmtDate(date, 'long')}</option>${subjects.map(s => html`<option value="s:${s.id}">Every ${s.name} lesson</option>`)}<option value="school">Every school day</option></select></label>`,
    foot: html`<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Add</button>`,
    onMount: (scrim, entry) => scrim.addEventListener('click', e => {
      const b = e.target.closest('[data-drop]'); if (!b) return;
      commit(s => { s.bagItems = s.bagItems.filter(x => x.id !== b.dataset.drop); }); closeModal(entry); toastUndo('Removed');
    }),
    onSubmit: d => {
      const title = d.title.trim(); if (!title) return false;
      const sub = d.when.startsWith('s:') ? d.when.slice(2) : '';
      commit(s => { s.bagItems.push({ id: uid(), title, subjectId: sub, date: sub ? 'class' : d.when }); });
    },
  });
}

/* ── the homework itself ── */
const linksIn = text => [...new Set(String(text).match(/https?:\/\/[^\s<>()"']+/g) || [])].map(x => x.replace(/[.,;:!?]+$/, '')).slice(0, 6);
/* The assignment owns its optional study time. Independent calendar plans
   and previously scheduled blocks keep their dates when a deadline moves. */
const homeworkBlock=(s,id)=>s.events.find(e=>e.taskId===id && e.homeworkPlan===true);
function changeHomeworkPlan(s,task,date,start='',duration=45) {
  const block=homeworkBlock(s,task.id);
  task.planned=date||'';
  if(!date || !start) {
    if(block)s.events=s.events.filter(e=>e!==block);
    return;
  }
  const event={date,start,end:fromMin(toMin(start)+duration),title:task.title,taskId:task.id,
    subjectId:task.subjectId||'',auto:false,done:!isOpen(task),homeworkPlan:true};
  if(block)Object.assign(block,event);
  else s.events.push({id:uid(),...event});
}
function removeHomework(s,ids) {
  s.tasks=s.tasks.filter(x=>!ids.has(x.id));
  s.events=s.events.filter(e=>!ids.has(e.taskId) || !e.homeworkPlan);
  for(const e of s.events)if(ids.has(e.taskId))e.taskId='';
  if(ids.has(s.timer.taskId))s.timer.taskId='';
}
function deleteHomework(id) {
  commit(s=>removeHomework(s,new Set([id])));
  toastUndo('Homework deleted');
}
function timeConflict(date,start,end,except='') {
  if(!isYmd(date) || !isTime(start) || !isTime(end) || end<=start)return '';
  const overlap=Plan.commitments(date,except).filter(e=>e.start<end && start<e.end);
  return overlap.length?'Overlaps '+overlap.map(e=>e.title+' ('+e.start+'–'+e.end+')').join(', ')+'.':'';
}
function openHomework(id) {
  const record=byId(state.tasks,id);if(!record)return;
  const x=structuredClone(record), due=x.due||'', block=structuredClone(homeworkBlock(state,id));
  const source=byId(state.notes,x.sourceNoteId);
  const links=linksIn(x.title+'\n'+(x.notes||''));
  const existingLength=block?toMin(block.end)-toMin(block.start):0;
  const estimate=x.est||existingLength||'';
  let steps=(x.steps||[]).map(s=>({...s}));
  const stepList=()=>html`${steps.map(s=>html`<li><span class="grow">${s.title}</span>${tickBox(s.done,{id:s.id,label:s.title})}
    <button type="button" class="btn icon quiet sm" data-step-del="${s.id}" aria-label="Remove ${s.title}">${icon('x',16)}</button></li>`)}`;
  const days=sid=>{const a=nextLessonDate(sid,todayStr()),b=a && nextLessonDate(sid,a);return [a,b].filter(Boolean);};
  const pills=(sid,val)=>html`${days(sid).map(d=>html`<button type="button" class="pill" data-day="${d}" aria-pressed="${String(d===val)}">${relDay(d)}</button>`)}
    <button type="button" class="pill" data-day="" aria-pressed="${String(!val)}">No date</button>`;
  openModal({
    title:'Homework',cls:'hw-editor',
    body:html`<label class="field"><span>What to do</span><textarea class="input" name="title" required rows="2" maxlength="2000">${x.title}</textarea></label>
      ${source?html`<a class="link hw-source" href="#/${studyPath('note',source.id)}">${icon('note',16)}From note “${noteName(source)}”</a>`:''}
      ${links.length?html`<p class="hw-links">${links.map(u=>html`<a href="${u}" target="_blank" rel="noopener noreferrer">${icon('link',16)}<span class="trunc">${u.replace(/^https?:\/\/(www\.)?/,'')}</span></a>`)}</p>`:''}
      <div class="fields">
        <label class="field"><span>Subject</span><select class="select" name="subjectId">${subjectOptions(x.subjectId,'No subject')}</select></label>
        <label class="field"><span>Needed for</span><input type="date" class="input" name="due" value="${due}"></label>
      </div>
      <div class="pills" id="hw-days">${pills(x.subjectId,due)}</div>
      <div class="hw-options">
        <label class="check"><input type="checkbox" name="hot" ${isHot(x)?raw('checked'):''}><span>Highlight</span></label>
        ${isOpen(x)?html`<button class="btn sm" type="button" data-start-work>${icon('timer',16)}Save &amp; start timer</button>`:''}
      </div>
      <fieldset class="hw-plan">
        <legend>Study plan <small>optional</small></legend>
        <div class="fields">
          <label class="field"><span>Do it on</span><input class="input" type="date" name="planned" value="${x.planned||''}"></label>
          <label class="field"><span>Minutes</span><input class="input" type="number" min="1" max="1440" name="est" inputmode="numeric" placeholder="${Plan.usual(x.subjectId)||'Estimate'}" value="${estimate}"></label>
        </div>
        <div class="pills" data-plan-days></div>
        <div data-time-fields>
          <label class="field"><span>Start time <small>optional</small></span><input type="time" class="input num" name="start" value="${block?.start||''}"></label>
          <div class="pills" data-slots></div>
          <p class="small soft" data-time-info></p>
        </div>
        <p class="small hw-alert" data-clash role="status"></p>
      </fieldset>
      <label class="field"><span>Details</span><textarea class="input" name="notes" rows="3" placeholder="Page numbers, a link, what the teacher said">${x.notes||''}</textarea></label>
      <div class="field"><span>Steps</span><ul class="steps" id="hw-steps">${stepList()}</ul>
        <input class="input" id="hw-step" maxlength="200" placeholder="Add a step and press Enter" aria-label="Add a step" enterkeyhint="done"></div>
      <label class="field"><span>Repeats</span><select class="select" name="repeat">${options(Object.entries(REPEAT_LABEL),x.repeat||'none')}</select></label>
      <p role="alert" class="small hw-alert" data-save-warning></p>`,
    foot:html`<button type="button" class="btn danger left" data-del>Delete</button><button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary" data-save>Save</button>`,
    onMount:(scrim,entry)=>{
      const f=$('form',scrim), fields=f.elements, list=$('#hw-steps',scrim), step=$('#hw-step',scrim);
      const redraw=()=>{
        const subject=fields.subjectId.value, deadline=fields.due.value, day=fields.planned.value, start=fields.start.value;
        const duration=+fields.est.value || Plan.usual(subject) || 45, end=start?fromMin(toMin(start)+duration):'';
        morph($('#hw-days',f),pills(subject,deadline));
        const choices=[[todayStr(),'Today'],[addDays(todayStr(),1),'Tomorrow'],['','No plan']];
        morph($('[data-plan-days]',f),html`${choices.map(([d,label])=>html`<button class="pill" type="button" data-plan-day="${d}" aria-pressed="${String(day===d)}">${label}</button>`)}`);
        $('[data-time-fields]',f).hidden=!day;
        const slots=day?Plan.freeTimes(day,duration,new Date(),block?.id):[];
        morph($('[data-slots]',f),html`${slots.map(v=>html`<button class="pill" type="button" data-slot="${v}" aria-pressed="${String(start===v)}">${v}</button>`)}
          ${start?html`<button class="pill" type="button" data-slot="">No time</button>`:''}`);
        const overflow=day && start && toMin(start)+duration>1439;
        $('[data-time-info]',f).textContent=!day?'':start ? overflow?'':'Ends at '+end+' ('+fmtDur(duration)+').' :
          slots.length?'Suggested times avoid lessons and plans.':'Leave the time empty to plan just the day.';
        const clash=day && start && !overflow?timeConflict(day,start,end,block?.id):'';
        $('[data-clash]',f).textContent=[deadline && day>deadline?'This is after the due date.':'',overflow?'Choose an earlier time so you can finish before midnight.':clash].filter(Boolean).join(' ');
        $('[data-save]',f).textContent=clash || (deadline && day>deadline)?'Save anyway':'Save';
        fields.start.setCustomValidity(overflow?'This session runs past midnight.':'');
      };
      const steps2=()=>morph(list,stepList());
      fields.title.setSelectionRange(x.title.length,x.title.length);
      const add=()=>{const v=step.value.trim();if(v){steps.push({id:uid(),title:v,done:false});step.value='';steps2();}};
      step.addEventListener('keydown',e=>{if(e.key==='Enter' && !e.isComposing){e.preventDefault();if(step.value.trim())add();else f.requestSubmit();}});
      f.addStep=add;
      f.addEventListener('input',e=>{if(['planned','due','est','start','subjectId'].includes(e.target.name))redraw();});
      f.addEventListener('change',redraw);
      scrim.addEventListener('click',e=>{
        const btn=e.target.closest('button');
        if(!btn)return;
        const a=btn.dataset;
        if('day' in a){fields.due.value=a.day;redraw();}
        else if('planDay' in a){fields.planned.value=a.planDay;if(!a.planDay)fields.start.value='';redraw();}
        else if('slot' in a){fields.start.value=a.slot;redraw();}
        else if(btn.matches('#hw-steps .tick')){const s=byId(steps,a.id);s.done=!s.done;steps2();}
        else if('stepDel' in a){steps=steps.filter(s=>s.id!==a.stepDel);steps2();}
        else if('del' in a){closeModal(entry);deleteHomework(id);}
        else if('startWork' in a){f.startWork=true;f.requestSubmit();f.startWork=false;}
      });
      redraw();
    },
    onSubmit:(d,form)=>{
      if(!form.reportValidity())return false;
      const title=d.title.trim();if(!title){form.elements.title.focus();return false;}
      form.addStep();
      const current=byId(state.tasks,id);
      const fail=msg=>{const el=$('[data-save-warning]',form);el.textContent=msg;el.scrollIntoView({block:'nearest'});return false;};
      if(!current)return fail('This assignment was deleted on another device. Copy your changes before closing.');
      const edits={};
      if(title!==x.title)edits.title=title;
      if(d.subjectId!==x.subjectId)edits.subjectId=d.subjectId;
      if(d.due!==due)edits.due=d.due;
      if(d.planned!==(x.planned||''))edits.planned=d.planned;
      if(!!d.hot!==isHot(x))edits.priority=d.hot?3:0;
      if(+d.est!==+estimate)edits.est=+d.est;
      if(d.notes.trim()!==(x.notes||'').trim())edits.notes=d.notes.trim();
      if(d.repeat!==(x.repeat||'none'))edits.repeat=d.repeat;
      if(JSON.stringify(steps)!==JSON.stringify(x.steps||[]))edits.steps=steps;
      const planChanged='planned' in edits || 'est' in edits || d.start!==(block?.start||'');
      if(Object.keys(edits).some(k=>JSON.stringify(current[k])!==JSON.stringify(x[k])) ||
        (planChanged && (JSON.stringify(homeworkBlock(state,id))!==JSON.stringify(block) || current.planned!==x.planned))) {
        return fail('This homework changed elsewhere. Copy your edits and reopen it to see the changes.');
      }
      if(Object.keys(edits).length || planChanged)commit(s=>{
        const y=byId(s.tasks,id);
        for(const [key,value] of Object.entries(edits))setTaskField(y,key,value);
        if(planChanged)changeHomeworkPlan(s,y,d.planned,d.start,+d.est||Plan.usual(y.subjectId)||45);
        else {
          const linked=homeworkBlock(s,id);
          if(linked)Object.assign(linked,{title:y.title,subjectId:y.subjectId});
        }
        if(y.due)delete s.noHomework[y.due+'|'+y.subjectId];
      });
      if(form.startWork){
        setTimeout(()=>{if(byId(state.tasks,id))Focus.start({taskId:id});},0);
      }else if('due' in edits || 'planned' in edits || 'subjectId' in edits)flash(['hw-'+id]);
    }
  });
}
ACT['open-hw']=el=>openHomework(el.dataset.id);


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
        <div class="muted">${fmtDate(draft.date, 'long')} – ${draft.start}–${draft.end}</div>
      </div>
      <p class="small muted">Only this title, date and time will open in the Mac app. Review the copy there before saving. Changes in either app stay separate.</p>`,
    foot: html`<button type="button" class="btn ghost" data-close>Cancel</button>
      <button class="btn primary">${icon('calendar', 16)}Open Calendar</button>`,
    onSubmit: () => { location.href = 'coolycalendar://study?' + new URLSearchParams(draft); },
  });
}

/* ── a plan with a time: training, a tutor, a study block kept from version 7 ── */
ACT['open-event'] = el => { const e = byId(state.events, el.dataset.id); if (e) openPlan(e); };
function openPlan(e, from = '') {
  if(e.homeworkPlan && byId(state.tasks,e.taskId)){openHomework(e.taskId);return;}
  const old = e.id && byId(state.events, e.id), start = e.start || '16:00', end = e.end || fromMin(toMin(start) + 60);
  openModal({
    title: from ? 'Add this plan?' : old ? 'Plan' : 'New plan', cls: 'narrow',
    body: html`${from ? html`<p class="soft" style="margin-bottom:14px">${from}</p>` : ''}
      <label class="field"><span>What</span><input class="input" name="title" maxlength="200" value="${e.title || (e.subjectId ? subjName(e.subjectId) : '')}" placeholder="Football training" ${old ? '' : raw('autofocus')}></label>
      <label class="field"><span>Day</span><input type="date" class="input" name="date" value="${e.date}" required></label>
      <div class="fields"><label class="field"><span>From</span><input type="time" class="input num" name="start" value="${start}" required></label><label class="field"><span>To</span><input type="time" class="input num" name="end" value="${end}" required></label></div>
      ${old && /Mac/.test(navigator.platform) && !(navigator.maxTouchPoints>1)?html`<button type="button" class="btn sm" data-cooly>${icon('calendar',16)}Open in coolyUI Calendar</button>`:''}
      <p class="small hw-alert" role="status" data-overlap></p>
      <p class="danger-t small" id="plan-err" role="alert"></p>`,
    foot: html`${old ? html`<button type="button" class="btn danger left" data-del>Delete</button>` : ''}<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Save</button>`,
    onMount:(scrim,entry)=>{
      const form=$('form',scrim);
      const check=()=>{
        const {date,start,end}=form.elements;
        const clash=timeConflict(date.value,start.value,end.value,old?.id);
        $('[data-overlap]',form).textContent=clash;
        $('.modal-foot .primary',form).textContent=clash?'Save anyway':'Save';
      };
      form.addEventListener('input',check);check();
      scrim.addEventListener('click',ev=>{
        if(ev.target.closest('[data-cooly]'))shareCalendarDraft(form);
        else if(ev.target.closest('[data-del]')){
          commit(s=>{s.events=s.events.filter(x=>x.id!==old.id);});
          closeModal(entry);toastUndo('Plan deleted');
        }
      });
    },
    onSubmit: (d, form) => {
      const say = x => { form.querySelector('#plan-err').textContent = x; return false; };
      if (!d.title.trim()) return say('Give the plan a name.');
      if (!isYmd(d.date) || !isTime(d.start) || !isTime(d.end)) return say('Choose a day and both times.');
      if (d.end <= d.start) return say('It has to end after it starts.');
      const data = { title: d.title.trim(), date: d.date, start: d.start, end: d.end };
      commit(s => { const x = old && byId(s.events, old.id); if (x) Object.assign(x, data, { auto: false }); else s.events.push({ id: uid(), subjectId: '', taskId: '', done: false, auto: false, ...data }); });
      if (!old) toastUndo(`Added to ${fmtDate(d.date, 'long')}`);
    },
  });
}
/* #/calendar/cooly?date=…&start=…&end=…&title=… : a plan handed over by coolyUI Calendar. Nothing is saved before the student says so. */
function openSharedPlan(query) {
  const draft=readCalendarDraft(query);
  if(!draft){toast('That calendar link could not be read.',{kind:'danger'});return;}
  openPlan(draft,'From coolyUI Calendar. Check it before you save it here.');
}
