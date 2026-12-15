'use strict';
/* A lesson is a dated occurrence. Derive it from the timetable on every
   visit, so cancelled days, room changes and substitutions stay current. */
function schoolClock(date = todayStr(), now = nowMin()) {
  const lessons = lessonsOn(date);
  const current = lessons.find(l => toMin(l.start) <= now && now < toMin(l.end));
  const next = lessons.find(l => toMin(l.start) > now);
  const last = lessons.filter(l => toMin(l.end) <= now).at(-1);
  const wait = next ? toMin(next.start)-now : Infinity;
  const phase = current ? 'class' : !lessons.length ? 'free' : !next ? 'after' : last ? 'break' : 'before';
  const bell = current ? current.end : next?.start;
  const exam = state.exams.filter(e=>e.date===date && isTime(e.time) && toMin(e.time)>=now)
    .sort((a,b)=>a.time.localeCompare(b.time))[0];
  return {date,now,lessons,current,next,last,phase,wait,bell,exam};
}
function bellText(date, time) {
  const ms = pd(date).setHours(Math.floor(toMin(time)/60),toMin(time)%60,0,0)-Date.now();
  const sec = Math.max(0,Math.ceil(ms / 1000));
  return sec >= 3600 ? fmtDur(Math.ceil(sec/60)) : Math.floor(sec/60) + ':' + pad(sec%60);
}
function bellTime(date,time) {
  return html`<time class="bell-time num" data-bell="${time}" data-school-date="${date}" datetime="${date}T${time}">${bellText(date,time)}</time>`;
}
function schoolHeader() {
  const info = schoolClock(), l = info.current || info.next;
  const exam = approachingExam(info);
  if (exam) return html`<a class="day-link live" data-key="day-link" href="#/day/bells"
    aria-label="Exam at ${exam.time}${exam.room?', room '+exam.room:''}. Open school day">
    ${icon('exam',17)}<span class="trunc">Exam${exam.room?' · '+exam.room:''}</span>${bellTime(info.date,exam.time)}</a>`;
  const active = l && (info.current || info.wait<=75);
  const review = info.phase==='after' || (!l && info.now>=900);
  return html`<a class="day-link ${active?'live':''}" data-key="day-link" href="#/day/${review?'review':'bells'}"
    aria-label="${active ? (info.current ? 'In class, ' : 'Next class, ') + subjName(l.subjectId) + (l.room ? ', room '+l.room : '') + '. Open school day' : review ? 'Open day review' : 'Open school day'}">
    ${icon(active?'bell':review?'moon':'school',17)}
    ${active ? html`<span class="trunc">${subjName(l.subjectId)}${l.room?' · '+l.room:''}</span>${bellTime(info.date,info.bell)}` : html`<span>${review?'Day review':'School day'}</span>`}
  </a>`;
}
function approachingExam({current,exam,now,wait}) {
  if (current || !exam || toMin(exam.time)-now>Math.min(wait,45)) return null;
  return exam;
}
// During a lesson change, keep the next room ahead of the task recommendation.
function schoolSpotlight(info, slot) {
  if (Timer.active() || (slot.cur && slot.cur.kind!=='lesson')) return '';
  const {date,now,current,next,last,wait,bell,exam} = info;
  const untilExam = exam ? toMin(exam.time)-now : Infinity;
  if (approachingExam(info)) {
    return html`<div class="upnext stack lesson-now">
      <div class="bell-kicker">${icon('exam',17)}Exam at ${exam.time}</div>
      <h2 class="upnext-title">${exam.title}</h2>
      <div class="bell-details">${[subjName(exam.subjectId),exam.room && 'Room '+exam.room].filter(Boolean).join(' · ')} ${untilExam ? html`<span>Starts in ${bellTime(date,exam.time)}</span>` : 'Starts now'}</div>
      <div class="session-actions"><button class="btn primary" data-act="jump-exam" data-id="${exam.id}">Open exam ${icon('right',15)}</button></div>
    </div>`;
  }
  if (!current && (!next || wait > (last ? 60 : 45))) return '';
  const lesson = current || next;
  const prev = last && now-toMin(last.end)<=60 ? last : null;
  const pos = info.lessons.indexOf(lesson)+1;
  const subject = subjName(lesson.subjectId) || 'Class';
  const remaining = state.tasks.filter(x=>x.subjectId===lesson.subjectId && x.due===date && isOpen(x)).length;
  const progress = current ? 100 * (now-toMin(current.start))/(toMin(current.end)-toMin(current.start)) : 0;
  const bag = !last && !current && bagDay(date);
  return html`<div class="upnext stack lesson-now">
    <div class="bell-kicker">${icon('bell',16)}${lesson.exam ? 'Exam' : current ? 'In class' : last ? 'Break' : 'First class'}
      <span>${current?'Ends':'Starts'} in ${bellTime(date,bell)}</span></div>
    <button class="upnext-open" data-act="${lesson.exam?'jump-exam':'open-class'}" data-id="${lesson.exam?.id || lesson.id}" data-date="${date}"><span class="upnext-title">${lesson.exam?.title || subject}</span></button>
    <div class="bell-details">${lesson.room ? html`<b>Room ${lesson.room}</b>`:''}<span class="num">${lesson.start}–${lesson.end}</span>
      ${remaining ? html`<span>${remaining} due</span>`:''}</div>
    ${current ? html`<div class="periods" aria-label="Period ${pos} of ${info.lessons.length}">${info.lessons.map(l=>html`<i><i style="width:${l===current ? clamp(progress,0,100) : toMin(l.end)<=now ? 100 : 0}%"></i></i>`)}</div>` : ''}
    <div class="session-actions">
      <button class="btn primary ${current?'now-hw':''}" data-act="open-class" data-id="${lesson.id}" data-date="${date}">
        ${icon(current?'plus':'book',16)}${current?'Add homework':'Class details'}</button>
      ${current ? html`<button class="btn soft" data-act="lesson-note" data-id="${lesson.id}" data-date="${date}">${icon('note',15)}Class note</button>`
        : prev ? html`<button class="btn soft" data-act="open-class" data-id="${prev.id}" data-date="${date}">${icon('pen',15)}Last class</button>`
        : html`<button class="btn soft" data-act="go" data-to="bag/${date}">${icon('bag',15)}${bag ? 'Packed '+bag.done+'/'+bag.list.length : 'School bag'}</button>`}
    </div>
    ${current && next ? html`<button class="bell-follow" data-act="open-class" data-id="${next.id}" data-date="${date}">
      <span class="trunc">Next · ${next.start} ${subjName(next.subjectId)}${next.room?' in '+next.room:''}</span>${icon('right',14)}</button>` : ''}
  </div>`;
}

function schoolTimeline(info) {
  const {date,lessons,current,next,now} = info;
  const exams = state.exams.filter(e=>e.date===date);
  const off = dayOff(date);
  return html`<section class="card pad periods-card">
    <div class="card-head"><h2 class="h2">Lessons</h2><a class="btn sm ghost" href="#/calendar/${date}">Open calendar${icon('right',15)}</a></div>
    ${exams.map(e=>html`<button class="day-deadline" data-act="jump-exam" data-id="${e.id}">${icon('exam',17)}<span>${e.title}</span><small>${[e.time||'Exam',e.room && 'Room '+e.room].filter(Boolean).join(' · ')}</small></button>`)}
    ${!lessons.length ? html`<div class="day-clear"><b>${off?.name || 'No classes today'}</b>
      ${state.lessons.length ? html`<a class="linkbtn" href="#/bag">See the next school day</a>` : html`<a class="linkbtn" href="#/settings/timetable">Set up your timetable</a>`}</div>`:''}
    ${lessons.map((l,i)=>{
      const name = subjName(l.subjectId) || 'Class', past = toMin(l.end)<=now, live = l===current, soon = l===next&&!current;
      const gap = i>0 ? toMin(l.start)-toMin(lessons[i-1].end) : 0;
      const due = state.tasks.filter(x=>x.due===date && x.subjectId===l.subjectId && isOpen(x));
      return html`${gap>0 ? html`<div class="class-gap ${soon?'current-gap':''}">${fmtDur(gap)} break${soon?html`<span>${bellTime(date,l.start)} left</span>`:''}</div>`:''}
      <div class="lesson-line ${live||soon?'marked':''} ${past?'past':''}" data-key="period-${l.id}" style="--c:${subjColor(l.subjectId)}">
        <button type="button" data-act="open-class" data-id="${l.id}" data-date="${date}">
          <span class="period-time num">${l.start}<small>${l.end}</small></span>
          ${subjGlyph(l.subjectId,'sm')}
          <span class="grow"><b>${name}</b><small>${[l.room && 'Room '+l.room,l.was && 'Replaces '+subjName(l.was),due.length && due.length+' due'].filter(Boolean).join(' · ')}</small></span>
          ${live||soon ? html`<span class="period-live">${live?'Now':'Next'}</span>` : icon('right',15)}
        </button>
        <button type="button" class="btn icon ghost" data-act="lesson-note" data-id="${l.id}" data-date="${date}" title="Class note" aria-label="Open ${name} note for ${l.start}">${icon('pen',16)}</button>
      </div>`;
    })}
  </section>`;
}

function reviewWork(today = todayStr(), now = nowMin()) {
  const tomorrow = addDays(today,1), bookings = nextTaskBookings(today,now);
  const {tasks} = todayAssignments(today,agendaOn(today),now);
  const ids = new Set(tasks.map(t=>t.id));
  const list = openTasks().filter(t => ids.has(t.id) || t.due===tomorrow || t.planned===tomorrow ||
    (t.planned && t.planned<today && !bookings.has(t.id)) || bookings.get(t.id)?.date===tomorrow);
  const planned = t => t.planned>today || bookings.get(t.id)?.date>today;
  return { pending:sortTasks(list.filter(t=>!planned(t))), scheduled:sortTasks(list.filter(planned)), bookings };
}
function reviewRow(task, bookings, today, scheduled) {
  const tomorrow = addDays(today,1), booking = bookings.get(task.id);
  const pastDue = task.due && task.due < tomorrow;
  return html`<div class="review-row" data-key="review-${task.id}">
    <button type="button" class="check p${task.priority}" data-act="toggle-task" data-id="${task.id}" aria-label="Complete ${task.title}">${icon('check',13)}</button>
    <button class="grow review-title" data-act="open-task" data-id="${task.id}">
      <b>${task.title}</b>
      <span>${task.subjectId?subjChip(task.subjectId):''}${task.due ? html`<small class="${pastDue?'late':''}">Due ${relDay(task.due).toLowerCase()}</small>`:''}
        ${booking ? html`<small>${icon('clock',12)}${relDay(booking.date)} ${booking.start}</small>`
          : ''}${task.planned && task.planned!==booking?.date ? html`<small>${task.planned<today?'Missed plan':'Work'} · ${relDay(task.planned)}</small>`:''}</span>
    </button>
    ${scheduled || booking ? html`<button class="btn sm ghost" data-act="plan-tasks" data-id="${task.id}" aria-label="Change work day for ${task.title}">${icon('calendar',16)}Plan</button>`
      : html`<button class="btn sm soft" data-act="review-later" data-id="${task.id}" data-date="${today}" aria-label="Work on ${task.title} tomorrow">Tomorrow</button>`}
  </div>`;
}

function reviewChecklist(info) {
  const {date,now} = info, {pending,scheduled,bookings} = reviewWork(date,now);
  return html`<section class="card pad review-work">
    <div class="card-head"><h2 class="h2">Unfinished work</h2><a href="#/tasks" class="btn sm ghost">All tasks ${icon('right',15)}</a></div>
    ${pending.length ? html`<p class="small muted">Check off finished tasks or choose tomorrow as your work day. Deadlines stay the same.</p>` :
      html`<p class="review-clear">${icon('check',16)}Everything due through tomorrow is finished or planned.</p>`}
    ${pending.map(t=>reviewRow(t,bookings,date,false))}
    ${scheduled.length ? html`<h3 class="h3">Already planned</h3>${scheduled.map(t=>reviewRow(t,bookings,date,true))}`:''}
  </section>`;
}
ACT['review-later'] = el => {
  const date = el.dataset.date, task = byId(state.tasks,el.dataset.id);
  if (!task || date!==todayStr() || !isOpen(task) || task.planned>date || nextTaskBookings().has(task.id)) {
    requestRender(); toast('Your plan changed. Check the new dates.'); return;
  }
  const signature = JSON.stringify(task);
  const plan = () => {
    const current = byId(state.tasks,task.id);
    if (todayStr()!==date || JSON.stringify(current)!==signature || nextTaskBookings().has(task.id)) {
      toast('Your plan changed. Check the new dates.'); return;
    }
    commit(()=>setTaskField(current,'planned',addDays(date,1)));
    toastUndo('Work planned for tomorrow');
  };
  if (task.due && task.due<=date) {
    confirmModal('Plan work after the deadline?', '“'+task.title+'” is due '+fmtDate(task.due,'short')+'. It will stay overdue until you complete it.', 'Work tomorrow', plan);
  } else plan();
};
function reviewPrep(date) {
  const data = bagDay(date);
  return html`<section class="card pad review-pack">
    <div class="card-head"><h2 class="h2">${date===todayStr()?'Today’s bag':date===addDays(todayStr(),1)?'Tomorrow’s bag':'School bag'}</h2><a href="#/bag/${date}" class="btn sm ghost">Open bag${icon('right',15)}</a></div>
    <p class="small muted">${[fmtDate(date,'short'),data.lessons[0] && 'First class at '+data.lessons[0].start, data.list.length && data.done+' of '+data.list.length+' packed'].filter(Boolean).join(' · ')}</p>
    ${data.exams.map(e=>html`<button class="day-deadline" data-act="jump-exam" data-id="${e.id}">${icon('exam',16)}<span>${e.title}</span><small>${[e.time||'Exam',e.room && 'Room '+e.room].filter(Boolean).join(' · ')}</small></button>`)}
    ${data.list.length ? data.list.map(x=>html`<button class="review-item" data-id="${x.id}" data-act="bag-check" data-date="${date}" role="checkbox" aria-checked="${String(x.done)}">
      <i class="check sq ${x.done?'done':''}">${icon('check',12)}</i><span class="grow">${x.title}</span>${x.subjectId ? subjChip(x.subjectId):''}
      </button>`) : html`<button class="btn soft" data-act="bag-edit" data-date="${date}">${icon('plus',14)}Add a packing item</button>`}
  </section>`;
}
function reviewNotes(date) {
  const notes = state.notes.filter(n=>n.updatedAt && ymd(new Date(n.updatedAt))===date).sort((a,b)=>b.updatedAt-a.updatedAt);
  return html`<section class="card pad review-notes">
    <div class="card-head"><h2 class="h2">Today’s notes</h2><button class="btn sm ghost" data-act="new-note">${icon('plus',15)}New note</button></div>
    ${notes.length ? notes.map(n=>html`<a href="#/notes/${encodeURIComponent(n.id)}" class="shelf-note">${icon('note',16)}<span class="grow trunc">${noteName(n)}</span>${icon('right',15)}</a>`)
      : html`<p class="small muted">Your class notes and Focus scratchpads will appear here.</p>`}
  </section>`;
}
VIEWS.day = {
  title:'My day',icon:'bell',
  render(arg) {
    const info = schoolClock(), {date,now,current,next} = info;
    const review = arg==='review', bagDate = review ? schoolBagDate(date,1440) : schoolBagDate(date,now);
    const soon = approachingExam(info), period = soon || current || next;
    const done = state.tasks.filter(x=>x.status==='done' && x.doneAt && ymd(new Date(x.doneAt))===date);
    return html`<div class="page-head daily-heading"><div>
      <h1 class="h1">My day</h1><div class="sub">${fmtDate(date,'long')}</div></div>
      <div class="seg" role="group" aria-label="Day view">${[['bells','bell','School day'],['review','moon','Day review']].map(([key,ic,label])=>html`<button class="${(key==='review')===review?'on':''}" data-act="go" data-to="day/${key}" aria-pressed="${String((key==='review')===review)}">${icon(ic,16)}${label}</button>`)}</div>
    </div>
    <div class="daily-layout" data-key="day-${arg}">
      <div class="col">
        ${review ? html`<div class="daily-results">
          <div>${icon('tasks',20)}<b>${done.length}</b>Tasks done</div>
          <div>${icon('timer',20)}<b>${fmtDur(focusMinOn(date))}</b>In focus</div>
          <div>${icon('cards',20)}<b>${state.reviewLog[date]||0}</b>Cards reviewed</div>
        </div>${reviewChecklist(info)}
        ${done.length? html`<details class="card pad finished-review"><summary>Completed today (${done.length})</summary><div class="tasklist">${done.map(t=>taskRow(t))}</div></details>`:''}` :
        html`${period ? html`<div class="day-countdown"><div class="grow"><div>${soon||period.exam?'Exam':current?'In class':'Coming up'}${period.room?' · Room '+period.room:''}</div>
          <h2>${soon?.title || period.exam?.title || subjName(period.subjectId)}</h2></div><div>${current?'Ends':'Starts'} in<b>${bellTime(date,soon?.time || info.bell)}</b></div></div>`:''}
          ${schoolTimeline(info)}`}
      </div>
      <div class="col">${reviewPrep(bagDate)}${reviewNotes(date)}</div>
    </div>`;
  }
};
