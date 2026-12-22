'use strict';
/* ───────────── Week: the diary, opened flat ─────────────
   A laptop shows the whole spread, a phone one page with the days above it. */

const Week = (() => {
  const wide = () => innerWidth >= 860;
  /* on a Sunday the week that matters is the one about to start */
  const start = () => { const t = todayStr(); return dow(t) === 7 && !lessonsOn(t).length ? Plan.targetDay(t) : t; };
  const chosen = arg => (validCalendarDate(arg) ? arg : start());
  const days = mon => [0, 1, 2, 3, 4, 5, 6].map(n => addDays(mon, n));

  function name(mon) {
    const n = Math.round(diffDays(mon, weekStart(todayStr())) / 7);
    return n === 0 ? 'This week' : n === 1 ? 'Next week' : n === -1 ? 'Last week' : '';
  }
  function range(mon) {
    const end = addDays(mon, 6), a = pd(mon), b = pd(end), same = a.getMonth() === b.getMonth(), year = b.getFullYear() !== new Date().getFullYear() ? ' ' + b.getFullYear() : '';
    return `${same ? a.getDate() : fmtDate(mon, { day: 'numeric', month: 'long' })} to ${fmtDate(end, { day: 'numeric', month: 'long' })}${year}`;
  }
  const to = d => 'week/' + d;
  const page = date => Diary.page(date, { now: date === todayStr() ? nowMin() : null, times: true, marks: true, events: true, plans: true });

  function strip(mon, date) {
    return html`<nav class="day-strip" aria-label="Days">${days(mon).map(d => {
      const open = state.tasks.filter(x => isOpen(x) && (x.due === d || x.planned === d)).length, tests = state.exams.filter(x => x.date === d).length;
      return html`<a href="#/${to(d)}" data-key="s-${d}" class="${d === todayStr() ? 'is-today' : ''} ${tests ? 'has-test' : ''}" ${d === date ? raw('aria-current="date"') : ''}>
        <span>${fmtDate(d, 'wd')}</span><b>${pd(d).getDate()}</b><i>${open || ''}</i><span class="sr-only">${open?' open, ':''}${fmtDate(d,{month:'long',year:'numeric'})}${tests?', '+nt(tests,'test','tests'):''}</span></a>`; })}</nav>`;
  }

  const navigation=(mode,date)=>html`<nav class="wk-switch seg" aria-label="Planner views">
    ${[['week','Week',to(date)],['month','Month','week/month/'+date],['all','Homework','week/all'],['review','Review','week/review/'+date]].map(([key,label,href])=>
      html`<a href="#/${href}" ${key===mode?raw('aria-current="page"'):''}>${label}</a>`)}
  </nav>`;
  const printButton=()=>html`<button type="button" class="btn sm wk-print" data-act="wk-print">${icon('print',16)}Print</button>`;
  ACT['wk-print']=()=>window.print();

  function monthShift(date,shift){
    const d=pd(date),day=d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth()+shift+1,0);
    d.setDate(Math.min(day,d.getDate()));
    return ymd(d);
  }
  function arrows(mode,date){
    const monthly=mode==='month';
    const url=d=>'#/week/'+(mode==='week'?'':mode+'/')+d;
    const move=i=>url(monthly?monthShift(date,i):addDays(date,i*7));
    const now=todayStr();
    const same=monthly?now.slice(0,7)===date.slice(0,7):weekStart(now)===weekStart(date);
    const label=monthly?'Month':'Week';
    return html`<div class="actions wk-arrows">
      ${same && mode==='week'?printButton():!same?html`<a class="btn sm wk-today" href="${url(now)}">Today</a>`:''}
      <a class="btn icon" href="${move(-1)}" aria-label="${label} before">${icon('left',20)}</a>
      <a class="btn icon" href="${move(1)}" aria-label="${label} after">${icon('right',20)}</a>
    </div>`;
  }

  function month(date) {
    const first=date.slice(0,8)+'01',last=addDays(monthShift(first,1),-1),monday=weekStart(first);
    const n=Math.ceil((diffDays(last,monday)+1)/7)*7;
    const due=groupBy(state.tasks.filter(isOpen),t=>t.due);
    const tests=groupBy(state.exams,x=>x.date);
    const plans=groupBy(state.events.filter(x=>!x.done && !x.homeworkPlan),x=>x.date);
    const work=groupBy(state.tasks.filter(x=>isOpen(x) && x.planned && x.planned!==x.due),x=>x.planned);
    const name=fmtDate(date,{month:'long',year:'numeric'});
    const cell=d=>{
      const count=(due.get(d)||[]).length, exams=tests.get(d)||[], off=dayOff(d);
      const planned=(plans.get(d)||[]).length+(work.get(d)||[]).length;
      const today=d===todayStr(), current=d===date;
      const caption=studyMeta([fmtDate(d,'long'),off?.name,exams.map(e=>e.title).join(', '),count && count+' due',planned && planned+' planned']);
      return html`<a href="#/week/month/${d}" data-act="wk-open-day" class="wk-cell ${d<first||d>last?'outside':''} ${today?'is-today':''} ${off?'day-off':''}"
        data-key="month-${d}" ${current?raw('aria-current="date"'):''} title="${caption}">
        <b>${pd(d).getDate()}</b><span class="sr-only">${fmtDate(d,{weekday:'long',month:'long',year:'numeric'})}${today?', today':''}</span>
        <span class="wk-symbols">
          ${exams.length?html`<span class="wk-test"><i></i><span>${exams.length>1?nt(exams.length,'test','tests'):exams[0].title}</span></span>`:''}
          ${count?html`<span class="wk-due">${count}<span> due</span></span>`:''}
          ${planned?html`<span class="wk-plan"><i></i><span>${planned} planned</span></span>`:''}
          ${off?html`<span class="wk-off">${off.name||'Day off'}</span>`:''}
        </span>
      </a>`;
    };
    return html`<div class="page-head week-head"><div><h1>${name}</h1></div>${arrows('month',date)}</div>
      <div class="wk-overview">
        <div>
          <div class="sheet wk-month">
            ${[1,2,3,4,5,6,7].map(i=>html`<span class="wk-day">${wdName(i,'short')}</span>`)}
            ${Array.from({length:n},(_,i)=>cell(addDays(monday,i)))}
          </div>
          <p class="wk-key"><span class="wk-due"><b>1</b> Due</span><span class="wk-test"><i></i>Test</span>
            <span class="wk-plan"><i></i>Plan</span><span class="wk-break"><i></i>Day off</span></p>
        </div>
        <div class="wk-selected">
          <button type="button" class="linkbtn wk-back" data-act="wk-back">${icon('left',16)}Back to ${fmtDate(date,{month:'long'})}</button>
          ${page(date)}
          <div class="wk-add"><button type="button" class="linkbtn" data-act="write" data-date="${date}">${icon('plus',16)}Homework</button>
            <button type="button" class="linkbtn" data-date="${date}" data-act="new-exam">${icon('plus',16)}Test</button>
            <button type="button" class="linkbtn" data-act="wk-event" data-date="${date}">${icon('plus',16)}Plan</button></div>
        </div>
      </div>`;
  }
  ACT['wk-event']=el=>openPlan({date:el.dataset.date});
  // Scroll only in response to selecting a date. Moving through months,
  // editing work and background clock ticks must leave the calendar steady.
  let requestedDay = '';
  ACT['wk-open-day'] = (el,event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    requestedDay = el.hash.slice('#/week/'.length);
    if (el.hash === location.hash) after(route.arg);
  };
  ACT['wk-back'] = () => {
    const day = $('.wk-cell[aria-current]');
    day?.focus({ preventScroll:true });
    $('.week-head')?.scrollIntoView({ block:'start' });
  };
  function after(arg) {
    if (arg !== requestedDay || !requestedDay) return;
    requestedDay = '';
    const month = arg.startsWith('month/');
    const card = $('.diary[data-key="day-' + arg.split('/').pop() + '"]');
    if (!card) return;
    const target = month && innerWidth < 1000 ? $('.wk-selected') : card;
    target.tabIndex = -1;
    target.focus({ preventScroll:true });
    if (!month && wide()) card.classList.add('wk-chosen');
    const rect = target.getBoundingClientRect();
    if (rect.top < (wide()?86:10) || rect.top+Math.min(rect.height,340) > innerHeight-(wide()?15:80)) {
      target.scrollIntoView({block:'start'});
    }
  }

  function review(date) {
    const mon=weekStart(date), sun=addDays(mon,6);
    const inWeek=d=>d && d>=mon && d<=sun;
    const due=state.tasks.filter(x=>inWeek(x.due));
    const done=due.filter(t=>!isOpen(t));
    const onTime=done.filter(t=>t.doneAt && ymd(new Date(t.doneAt))<=t.due);
    const finished=state.tasks.filter(t=>!isOpen(t) && t.doneAt && inWeek(ymd(new Date(t.doneAt))));
    const sessions=state.sessions.filter(x=>inWeek(x.date));
    const daily=Array.from({length:7},(_,i)=>{
      const d=addDays(mon,i);
      return {date:d,min:sum(sessions.filter(x=>x.date===d),x=>x.min)};
    });
    const max=Math.max(1,...daily.map(x=>x.min));
    const total=sum(daily,x=>x.min);
    const classes=[...groupBy(sessions,x=>x.subjectId||'')].map(([id,rows])=>({id,min:sum(rows,x=>x.min)})).sort((a,b)=>b.min-a.min);
    const grades=state.grades.filter(x=>inWeek(x.date)).sort((a,b)=>b.date.localeCompare(a.date));
    const reviewed=Object.entries(state.reviewLog).filter(([d])=>inWeek(d)).reduce((a,[,n])=>a+Number(n||0),0);
    const practice=state.exams.reduce((a,e)=>a+(e.prep||[]).filter(inWeek).length,0);
    const pending=due.filter(isOpen).sort((a,b)=>a.due.localeCompare(b.due));
    return html`<div class="page-head week-head"><div><h1>Weekly review</h1><p class="sub">${range(mon)}</p></div>${arrows('review',date)}</div>
      <div class="split wk-review">
        <div>
          <section class="block"><div class="block-head"><h2>Study time</h2><a class="link" href="#/focus">Study timer</a></div>
            <div class="sheet wk-time">
              <p><strong>${total?fmtDur(total):'No time logged'}</strong>${total?' in '+nt(sessions.length,'session','sessions'):''}</p>
              <div class="wk-bars">${daily.map(x=>html`<a href="#/week/${x.date}" data-act="wk-open-day" aria-label="${fmtDate(x.date,'wd')} ${x.min} min, open day">
                <span>${x.min?x.min+'m':''}</span><i style="height:${Math.round(100*x.min/max)}px"></i><b>${fmtDate(x.date,'wd')}</b>
              </a>`)}</div>
              ${classes.length?html`<ul class="wk-breakdown">${classes.map(x=>html`<li><i class="dot" style="--c:${subjColor(x.id)}"></i>
                <span>${subjName(x.id)||'General study'}</span><b>${fmtDur(x.min)}</b></li>`)}</ul>`:
                html`<p class="small soft">Start the timer or add time by hand to see which subjects took the most time.</p>`}
            </div>
          </section>
          ${grades.length?html`<section class="block"><div class="block-head"><h2>Grades this week</h2><a class="link" href="#/grades">All grades</a></div>${grHistory(grades,true)}</section>`:''}
        </div>
        <aside>
          <section class="block"><div class="block-head"><h2>Homework</h2><a class="link" href="#/week/all">All homework</a></div>
            <div class="sheet wk-summary">
              <p><strong>${finished.length}</strong> finished this week</p>
              ${due.length?html`<p>${done.length} of ${due.length} due this week finished${done.length && done.every(t=>t.doneAt)?', '+onTime.length+' on time':''}.</p>`:
                html`<p class="soft">No deadlines this week.</p>`}
              ${pending.length?html`<div class="list">${pending.map(t=>Diary.listRow(t))}</div>`:''}
            </div>
          </section>
          <section class="block"><div class="block-head"><h2>Practice</h2><a class="link" href="#/study">Study</a></div>
            <div class="sheet wk-summary"><p>${nt(reviewed,'card review','card reviews')}</p><p>${nt(practice,'test practice session','test practice sessions')}</p></div>
          </section>
        </aside>
      </div>`;
  }

  // Selecting a list is deliberately different from marking work complete.
  // Filters are local to the current list, and hidden rows are never edited.
  const initialList=()=>({query:'',status:'open',subject:'',selected:null});
  let filter=initialList();
  const listItems=()=>{
    const terms=normName(filter.query).split(' ').filter(Boolean);
    const today=todayStr();
    return state.tasks.filter(t=>{
      if(filter.subject && (filter.subject==='none' ? subjectOf(t.subjectId) : filter.subject!==t.subjectId))return false;
      if(filter.status!=='all'){
        if(isOpen(t)===(filter.status==='done'))return false;
        if(filter.status==='marked' && !isHot(t))return false;
        if(filter.status==='late' && !(t.due && t.due<today))return false;
        if(filter.status==='planned' && !t.planned)return false;
        if(filter.status==='soon' && !(t.due && t.due>=today && t.due<=addDays(today,6)))return false;
        if(filter.status==='undated' && t.due)return false;
      }
      if(terms.length){
        const name=normName([t.title,subjName(t.subjectId),t.notes,...(t.steps||[]).map(x=>x.title)].join(' '));
        if(!terms.every(w=>name.includes(w)))return false;
      }
      return true;
    }).sort((a,b)=>Number(isOpen(b))-Number(isOpen(a)) || (isOpen(a)?
      (Plan.taskDate(a)||'9999').localeCompare(Plan.taskDate(b)||'9999') || Number(isHot(b))-Number(isHot(a)) :
      (b.doneAt||0)-(a.doneAt||0)));
  };
  function all() {
    const items=listItems(), {query,status,subject,selected}=filter;
    const marked=items.filter(x=>selected?.has(x.id));
    const count=marked.length;
    const allDone=count && marked.every(t=>!isOpen(t));
    const checked=items.length && count===items.length;
    const modes=[['open','Open'],['soon','Next 7 days'],['marked','Highlighted'],['planned','Planned'],['late','Late'],['undated','No date'],['done','Done'],['all','Everything']];
    const subjects=[['','All subjects'],...state.subjects.map(s=>[s.id,s.name]),['none','No subject']];
    return html`<div class="page-head week-head"><div><h1>All homework</h1></div>
      <div class="actions">${!selected?html`<button type="button" class="btn primary" data-act="write">${icon('plus',16)}Write</button>`:''}</div>
    </div>
    <div class="wk-assign" data-key="all-homework">
      <div class="wk-filters">
        <input type="search" aria-label="Search homework" placeholder="Search homework" autocomplete="off" class="input" value="${query}" data-input="wk-search">
        <select class="select" aria-label="Homework status" data-change="wk-filter" name="status">${options(modes,status)}</select>
        <select class="select" aria-label="Homework subject" data-change="wk-filter" name="subject">${options(subjects,subject)}</select>
      </div>
      <div class="wk-list-control">
        <p class="soft small" role="status">${selected?count+' of '+items.length+' selected':nt(items.length,'task','tasks')}</p>
        ${selected?html`<button type="button" class="linkbtn" data-act="wk-every">${checked?'Clear selection':'Select all'}</button>`:''}
        ${items.length || selected?html`<button type="button" class="linkbtn" data-act="wk-select">${selected?'Cancel':'Select'}</button>`:''}
      </div>
      ${count ? html`<div class="wk-bulk">
        <button type="button" class="btn sm primary" data-act="wk-complete">${allDone?'Reopen':'Mark done'}</button>
        <button type="button" class="btn sm" data-act="wk-move">Move</button>
        <button type="button" class="btn sm danger" data-act="wk-delete">Delete</button>
      </div>`:''}
      ${items.length?html`<div class="sheet list wk-list">
        ${items.map(t=>selected ? html`<label class="wk-select" data-key="select-${t.id}">
          <input type="checkbox" data-change="wk-pick" data-id="${t.id}" ${selected.has(t.id)?raw('checked'):''}>
          <span>${t.title}<small>${studyMeta([subjName(t.subjectId),t.due?relDay(t.due):'No date',!isOpen(t)&&'Done'])}</small></span>
        </label>`:Diary.listRow(t))}
      </div>`:html`<div class="sheet pad"><h2>${state.tasks.length?'No homework matches':'No homework yet'}</h2>
        ${!state.tasks.length?html`<p class="soft">Use Write to add an assignment. A due date is optional.</p>`:
        html`<button type="button" class="linkbtn" data-act="wk-reset">Show all homework</button>`}</div>`}
    </div>`;
  }
  const selectedRows=()=>listItems().filter(t=>filter.selected?.has(t.id));
  ON.input['wk-search']=el=>{filter.query=el.value;filter.selected=null;requestRender();};
  ON.change['wk-filter']=el=>{filter[el.name]=el.value;filter.selected=null;requestRender();};
  ON.change['wk-pick']=el=>{
    if(!filter.selected)return;
    if(el.checked)filter.selected.add(el.dataset.id);else filter.selected.delete(el.dataset.id);
    requestRender();
  };
  ACT['wk-select']=()=>{filter.selected=filter.selected?null:new Set();requestRender();};
  ACT['wk-every']=()=>{
    const rows=listItems();
    filter.selected=selectedRows().length===rows.length?new Set():new Set(rows.map(t=>t.id));
    requestRender();
  };
  ACT['wk-reset']=()=>{filter=initialList();filter.status='all';requestRender();};
  ACT['wk-complete']=()=>{
    const rows=selectedRows(),done=rows.some(isOpen);
    const change=rows.filter(t=>isOpen(t)===done);
    if(change.length)commit(s=>{for(const x of change)applyTaskStatus(s,x.id,done);});
    filter.selected=null;
    toastUndo(nt(change.length,'task','tasks')+(done?' completed':' reopened'));
  };
  ACT['wk-delete']=()=>{
    const rows=selectedRows(),count=nt(rows.length,'task','tasks'),before=JSON.stringify(rows);
    if(!rows.length)return;
    confirmModal('Delete '+count+'?','Their linked study times will also be removed. Any source notes stay in Study.','Delete',()=>{
      if(JSON.stringify(selectedRows())!==before){toast('The list changed. Review your selection.');return;}
      commit(s=>removeHomework(s,new Set(rows.map(t=>t.id))));
      filter.selected=null;toastUndo(count+' deleted');
    });
  };
  ACT['wk-move']=()=>{
    const rows=selectedRows(),count=nt(rows.length,'task','tasks'),before=JSON.stringify(rows);
    if(!rows.length)return;
    openModal({
      title:'Move '+count,cls:'narrow',
      body:html`<label class="field"><span>What changes?</span><select name="kind" class="select">
          <option value="due">Due date</option><option value="planned">Study day</option></select></label>
        <label class="field"><span>New date</span><input class="input" type="date" name="date" required></label>
        <label class="check"><input type="checkbox" name="remove">Remove the date</label>
        <p class="small soft wk-help" data-move-help></p>`,
      foot:html`<button type="button" class="btn quiet" data-close>Cancel</button><button type="submit" class="btn primary">Move</button>`,
      onMount:root=>{
        const f=$('form',root),fields=f.elements;
        f.onchange=()=>{
          fields.date.disabled=fields.remove.checked;
          $('[data-move-help]',root).textContent=fields.kind.value==='due'?'Your study plans stay in place.':
            'This changes the day you plan to work. Each moved task loses its old time slot. Deadlines stay in place.';
        };
        f.onchange();
      },
      onSubmit:(d,f)=>{
        if(!f.reportValidity())return false;
        if(JSON.stringify(selectedRows())!==before){toast('The list changed. Review your selection.');return;}
        const date=d.remove?'':d.date;
        commit(s=>{
          for(const t of rows){
            const current=byId(s.tasks,t.id);if(!current)continue;
            if(d.kind==='due'){
              setTaskField(current,'due',date);
              if(date)delete s.noHomework[date+'|'+t.subjectId];
            }else if(t.planned!==date)changeHomeworkPlan(s,current,date);
          }
        });
        filter.selected=null;
        toastUndo(date?count+' moved to '+fmtDate(date,'long'):'Date removed from '+count);
      }
    });
  };

  const weekPages=mon=>html`<div class="spread">${days(mon).map(page)}</div>`;
  function render(arg=''){
    const parts=arg.split('/');
    const mode=['month','all','review'].includes(parts[0])?parts[0]:'week';
    const date=mode==='week'?chosen(arg):validCalendarDate(parts[1])?parts[1]:todayStr();
    if(mode!=='all')filter=initialList();
    let main;
    if(mode==='month')main=month(date);
    else if(mode==='review')main=review(date);
    else if(mode==='all')main=all();
    else {
      const mon=weekStart(date),title=name(mon);
      main=html`<div class="page-head week-head"><div><h1>${title||range(mon)}</h1>
         ${title?html`<p class="sub">${range(mon)}</p>`:''}</div>${arrows('week',date)}</div>
         ${wide()?weekPages(mon):html`<div class="wk-on-screen">${strip(mon,date)}<div class="one-day">${page(date)}</div></div>`}
         <div class="wk-end">
           <button type="button" class="linkbtn" data-act="wk-print">${icon('print',16)}Print this week</button>
           <button type="button" class="linkbtn" data-act="export-ics">${icon('download',16)}Export calendar</button>
         </div>`;
    }
    return html`<div class="wk-page" data-key="wk-${mode}">${navigation(mode,date)}${main}</div>`;
  }

  // Print all days even if the phone screen shows just one. Only add the
  // extra pages for the print session, so interactive rows stay unique.
  addEventListener('beforeprint',()=>{
    if(route.view!=='week' || !$('.wk-on-screen') || $('.wk-printing'))return;
    const preview=document.createElement('div');preview.className='wk-printing';
    preview.innerHTML=weekPages(weekStart(chosen(route.arg)));
    $('.wk-on-screen').after(preview);
  });
  addEventListener('afterprint',()=>$('.wk-printing')?.remove());
  function reset(){filter=initialList();}

  /* turning the page with a finger */
  let x0 = 0, y0 = 0, on = false;
  document.addEventListener('touchstart', e => { on = route.view === 'week' && !wide() && e.touches.length === 1 && !!e.target.closest('.one-day') && !modalStack.length; if (on) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true });
  document.addEventListener('touchend', e => {
    if (!on) return; on = false;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    let d = addDays(chosen(route.arg), dx < 0 ? 1 : -1);

    go(to(d));
  }, { passive: true });
  let was = wide(); addEventListener('resize', () => { if (was !== wide()) { was = wide(); if (route.view === 'week') requestRender(); } });
  return { render, after, range, name, reset, monthShift };
})();
VIEWS.week = { title: 'Week', render: arg => Week.render(arg), after: arg => Week.after(arg) };
