'use strict';
/* Planner-wide search. Nothing is sent or remembered, even on a shared device.
   The results use the same handlers and routes as the visible pages. */
const PlannerSearch = (() => {
  const places = [
    ['Today','today','tasks','Due now and next lessons'],
    ['Week','week','calendar','Lessons and deadlines'],
    ['Month','week/month','calendar','Calendar and plans'],
    ['All homework','week/all','list','Search, filter and move tasks'],
    ['Weekly review','week/review','star','Progress, time and grades'],
    ['Study timer','focus','timer','Start a focus session or log time'],
    ['Study','study','cards','Flashcards, tests, notes and links'],
    ['Grades','grades','star','Marks, goals and report card'],
    ['Timetable','settings/timetable','calendar','Change lessons and bell times'],
    ['Subjects','settings/subjects','book','Edit classes, rooms and teachers'],
    ['School year','settings/year','flag','Holidays, terms and grading scale'],
    ['Appearance and reminders','settings/look','settings','Paper, pen, themes and reminders'],
    ['Your planner','settings/data','download','Backup, sync, import or export'],
    ['EduPage','edupage','swap','School marks and homework']
  ];
  const norm=str=>String(str??'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ');
  const when=d=>isYmd(d)?fmtDate(d,'long'):'';
  const page=([title,route,glyph,sub])=>({kind:'Page',title,sub,href:'#/'+route,glyph});
  const icons={Homework:'tasks',Subject:'book',Grade:'star',Lesson:'calendar',Plan:'calendar',Test:'exam',
    Deck:'cards',Card:'cards',Note:'note',Link:'outbound'};
  function search(input) {
    const query=norm(input);
    if(!query)return places.slice(2,6).map(page);
    const words=query.split(' '),hits=[];
    const add=(record,body='',tiebreak=0)=>{
      const title=norm(record.title), rest=norm([record.sub,record.kind,body].filter(Boolean).join(' '));
      const text=title+' '+rest;
      if(!words.every(w=>text.includes(w)))return;
      const score=title===query?0:title.startsWith(query)?1:title.includes(query)?2:
        words.every(w=>title.includes(w))?3:rest.includes(query)?4:5;
      hits.push({...record,rank:score+tiebreak});
    };
    for(const t of state.tasks) {
      const sub=studyMeta([subjName(t.subjectId),!isOpen(t)&&'Done',when(t.due) || (t.planned?'Planned '+when(t.planned):'No date')]);
      add({kind:'Homework',title:t.title,sub,open:()=>openHomework(t.id)},[t.notes,...(t.steps||[]).map(x=>x.title)].join(' '),isOpen(t)?0:0.5);
    }
    for(const s of state.subjects) {
      const sub=studyMeta([s.teacher,s.room && 'Room '+s.room]);
      add({kind:'Subject',title:s.name,sub,href:'#/'+studyPath('subject',s.id)},s.shortName);
    }
    for(const l of state.lessons) {
      const subject=subjectOf(l.subjectId);
      const sub=studyMeta([wdName(l.day,'long'),l.start,l.room && 'Room '+l.room,subject?.teacher]);
      // Open the next actual occurrence when a holiday or a substitution intervenes.
      const route=()=>{
        const today=todayStr();
        let date=addDays(today,(l.day-dow(today)+7)%7);
        for(let n=0;n<54;n++,date=addDays(date,7)){
          if(lessonsOn(date).some(x=>x.id===l.id && x.subjectId===l.subjectId)){go('week/'+date);return;}
        }
        go('settings/timetable');
      };
      add({kind:'Lesson',title:subject?.name||'Lesson',sub,open:route},l.end,.65);
    }
    for(const e of state.events)add({kind:'Plan',title:e.title||'Study',sub:studyMeta([subjName(e.subjectId),when(e.date),e.start]),
      open:()=>openPlan(e)},e.notes,.15);
    for(const g of state.grades) {
      const mark=g.eduMark || (g.value!=null?grNum(g.value)+' / '+(g.max||state.settings.gradeScale):'');
      const sub=studyMeta([subjName(g.subjectId),mark,when(g.date)]);
      add({kind:'Grade',title:grTitle(g),sub,open:()=>openGradeModal(g)},g.comment||g.notes,.3);
    }
    // Study matches may come from a note body, model answer or card back,
    // deliberately absent from the compact result text.
    for(const hit of studyFind(input)){
      const title=norm(hit.title);
      const rank=title===query?0:title.startsWith(query)?1:title.includes(query)?2:3.9;
      hits.push({...hit,rank});
    }
    for(const p of places)add(page(p),'',.05);
    return hits.sort((a,b)=>a.rank-b.rank);
  }
  function show() {
    if(modalStack.length)return;
    closeMenu();Capture.close();
    openModal({
      title:'Search',cls:'find-dialog',
      body:html`<input type="search" aria-label="Search your planner" class="input" autocomplete="off" autofocus
        placeholder="Search homework, notes, cards…" data-find>
        <p role="status" aria-live="polite" class="small soft" data-find-count></p>
        <div class="find-rows"></div>`,
      onMount:(root,entry)=>{
        const box=$('[data-find]',root), list=$('.find-rows',root), count=$('[data-find-count]',root);
        let hits=[];
        function paint(){
          const q=box.value.trim(), all=search(q);
          hits=all.slice(0,40);
          count.textContent=!q?'Quick links':all.length>40?'First 40 results. Add another word to narrow the list.':
            all.length?nt(all.length,'match','matches'):'No matches. Check the spelling or try another word.';
          list.innerHTML=html`${hits.map((x,i)=>{
            const inner=html`${icon(x.glyph||icons[x.kind]||'search',18)}
              <span class="row-main"><span class="row-title">${x.title}</span><span class="row-sub">${studyMeta([x.kind!=='Page'&&x.kind,x.sub])}</span></span>
              ${icon(x.kind==='Link'?'outbound':'right',16)}`;
            return x.href?html`<a class="row" data-result="${i}" href="${x.href}" ${x.kind==='Link'?raw('target="_blank" rel="noopener noreferrer"'):''}>${inner}</a>`:
              html`<button type="button" class="row" data-result="${i}">${inner}</button>`;
          })}`;
          list.scrollTop=0;
        }
        box.oninput=paint;
        list.onclick=e=>{
          const button=e.target.closest('[data-result]');
          if(!button)return;
          const row=hits[Number(button.dataset.result)];
          closeModal(entry);
          if(row.open)row.open();
        };
        root.addEventListener('keydown',e=>{
          if(e.isComposing || e.altKey || e.ctrlKey || e.metaKey)return;
          if(e.key==='Enter' && e.target===box){
            e.preventDefault();
            if(box.value.trim())$('[data-result]',list)?.click();
          }else if(e.key==='ArrowDown' || e.key==='ArrowUp'){
            const current=e.target.closest('[data-result]');
            if(e.target!==box && !current)return;
            e.preventDefault();
            const index=current?Number(current.dataset.result):-1;
            const next=e.key==='ArrowDown'?index+1:index===-1?hits.length-1:index-1;
            ($('[data-result="'+next+'"]',list) || box).focus();
          }
        });
        paint();
      }
    });
  }
  return {show,search};
})();
ACT.find=PlannerSearch.show;
ACT.shortcuts=()=>openModal({
  title:'Keyboard shortcuts',cls:'narrow',
  body:html`<dl class="shortcuts">${[
    ['⌘ K / Ctrl K','Search your planner'],['N','Write homework'],['1 – 4','Today, Week, Study or Grades'],
    ['⌘ Z / Ctrl Z','Undo the last change'],['Esc','Close a menu or dialog'],['?','Show these shortcuts']
  ].map(([key,msg])=>html`<div><dt><kbd>${key}</kbd></dt><dd>${msg}</dd></div>`)}</dl>`,
  foot:html`<button type="button" class="btn primary" data-close>Done</button>`
});
