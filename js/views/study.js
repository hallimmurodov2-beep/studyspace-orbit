'use strict';
/* Study is a single collection. A subject filters it, never duplicates it.
   Old unassigned notes, tests and links stay available without setup. */
const studyPath = (kind, id) => id ? 'study/' + kind + '/' + encodeURIComponent(id) : 'study';
const studyBack = (subjectId, label) => html`<a class="back" href="#/${studyPath('subject',subjectOf(subjectId)?.id)}">${icon('left',16)}${label || subjName(subjectId) || 'Study'}</a>`;
const studyDate = d => isYmd(d) ? fmtDate(d, {weekday:'short', day:'numeric', month:'short',
  ...(pd(d).getFullYear() === new Date().getFullYear() ? {} : {year:'numeric'})}) : 'No date';
function studyGlyph(id) {
  const subject = subjectOf(id);
  return html`<span class="sticker" style="--c:${subject?.color||'var(--box)'}">${icon(subject?.icon||'book',18)}</span>`;
}
const noteName = note => String(note?.title || '').trim() || String(note?.body || '').trim().split('\n')[0].slice(0,80) || 'Untitled note';
const studyMeta = parts => parts.filter(Boolean).join(', ');

/* One search for the planner and the subject library. Keep maths symbols and
   numbers. Search both faces but never a private timed-test draft. */
function studyFind(query,subjectId='',limit=12) {
  const fold = str => String(str||'').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim();
  const q = fold(query);
  if (!q) return [];
  const words = q.split(' '), results = [];
  const subjects = new Map(state.subjects.map(s=>[s.id,s.name]));
  const decks = new Map(state.decks.map(d=>[d.id,d]));
  const add = (kind,item,title,body,meta,href) => {
    const id = item.subjectId || '';
    if (subjectId && id!==subjectId || !href) return;
    const name = fold(title), subject = subjects.get(id) || '';
    const bodyText=fold(body), text = name+' '+bodyText+' '+fold(meta)+' '+fold(subject);
    if (!words.every(w=>text.includes(w))) return;
    const score=name===q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 :
      words.every(w=>name.includes(w)) ? 3 : kind==='Card' && words.includes(bodyText) ? 3 : text.includes(q) ? 4 : 5;
    const sub=studyMeta([subject,meta]);
    results.push({kind,title,sub,href,subjectId:id,score});
  };
  const routeFor = (type,id) => '#/'+studyPath(type,id);
  for (const n of state.notes) add('Note',n,noteName(n),n.body,'',routeFor('note',n.id));
  for (const e of state.exams) add('Test',e,e.title,[e.notes,...(e.topics||[]).flatMap(t=>[t.title,t.studyNote])].join(' '),
    studyDate(e.date),routeFor('exam',e.id));
  for (const d of state.decks) add('Deck',d,d.name,'','',routeFor('deck',d.id));
  for (const l of state.resources) {
    const url=studyURL(l.url);
    if (url) add('Link',l,l.title||new URL(url).hostname,url,new URL(url).hostname,url);
  }
  for (const c of state.cards) {
    const deck=decks.get(c.deckId);
    if(deck)add('Card',deck,c.front,c.back,deck.name,routeFor('card',c.id));
  }
  return results.sort((a,b)=>a.score-b.score).slice(0,limit).map(({score,...hit})=>hit);
}
function studyMatches(query,id) {
  const matches=studyFind(query,id,61);
  const glyph={Note:'note',Card:'cards',Test:'exam',Deck:'book',Link:'outbound'};
  return html`<p class="st-hint" role="status">${matches.length>60?'Showing the first 60 results. Add a word to narrow your search.':
    matches.length?nt(matches.length,'result','results'):'No matches. Check the spelling or try another word.'}</p>
    ${matches.length?html`<div class="sheet st-list">${matches.slice(0,60).map(r=>html`<div class="st-line st-item">
      <a class="st-title" href="${r.href}" ${r.kind==='Link'?raw('target="_blank" rel="noopener noreferrer"'):''}>
        ${icon(glyph[r.kind],18)}<span><b>${r.title}</b><small>${studyMeta([r.kind,r.sub])}</small></span></a></div>`)}</div>`:''}`;
}
ON.input['st-search']=el=>{
  const page=el.closest('.st-wrap'), results=$('.st-results',page);
  const searching=!!el.value.trim();
  $('.st-columns',page).hidden=searching;
  results.hidden=!searching;
  results.innerHTML=searching ? studyMatches(el.value,el.dataset.subject) : '';
};
function studyTimer(subjectId='',examId='') {
  if(!ACT['focus-start'])return '';
  return html`<button class="btn quiet" data-act="focus-start" data-subject="${subjectId}" data-exam="${examId}">${icon('timer',17)}Start timer</button>`;
}


function studySection(name, action, list, empty, more = '') {
  return html`<section class="block st-section" data-key="st-${name}">
    <div class="st-line"><h2>${name}</h2>${action}</div>
    ${list.length ? html`<div class="sheet st-list">${list}</div>` : html`<p class="st-hint">${empty}</p>`}
    ${more}
  </section>`;
}
function studyAdd(action, label, subject = '') {
  return html`<button class="linkbtn st-add" data-act="${action}" data-subject="${subject}">${icon('plus',16)}${label}</button>`;
}
function studyListRow(glyph, name, meta, path, end = '', key = '') {
  return html`<div class="st-line st-item" data-key="${key || path}">
    <a class="st-title" href="#/${path}">${glyph}<span><b>${name}</b>${meta ? html`<small>${meta}</small>` : ''}</span>
      ${!end?html`<span class="st-next">${icon('right',17)}</span>`:''}</a>${end}
  </div>`;
}
function studyDisclosure(key, label, rows) {
  if (!rows.length) return '';
  const open = ui.studyExpanded?.has(key);
  return html`<div class="st-extra"><button data-act="study-more" data-id="${key}" aria-expanded="${String(!!open)}">${icon(open?'up':'down',15)}${open?'Show less':label}</button>
    ${open ? html`<div class="sheet st-list">${rows}</div>` : ''}</div>`;
}
ACT['study-more'] = el => setUI(u => {
  const expanded = u.studyExpanded ||= new Set();
  const id = el.dataset.id;
  if (!expanded.delete(id)) expanded.add(id);
});

function examRow(exam, showSubject) {
  const day = isYmd(exam.date) ? pd(exam.date) : null;
  const prep = Plan.prep(exam);
  const when = day && diffDays(exam.date,todayStr());
  const info = studyMeta([showSubject && subjName(exam.subjectId), when===0?'Today':when===1?'Tomorrow':studyDate(exam.date),
    exam.time, exam.duration && fmtDur(exam.duration), exam.room && 'Room '+exam.room]);
  const date = day ? html`<span class="st-stamp"><small>${fmtDate(day,'mon')}</small>${day.getDate()}</span>` : icon('exam',22);
  return studyListRow(date,exam.title,info,studyPath('exam',exam.id),prep ? prep.done
    ? html`<span class="st-reviewed">${icon('check',16)}Reviewed</span>`
    : html`<button class="btn sm" data-act="study-prep" data-id="${exam.id}" aria-label="Practise ${exam.title}">Practise</button>` : '');
}

function nextCardReview(cards) {
  const next=cards.reduce((due,c)=>c.state!=='new' && c.due<due?c.due:due,Infinity);
  if(next<Infinity && next<=endOfToday()) {
    return 'Review at '+dfmt({hour:'2-digit',minute:'2-digit'}).format(new Date(next));
  }
  if(cards.some(c=>c.state==='new'))return 'More new cards tomorrow';
  if(next<Infinity){
    const date=ymd(new Date(next));
    return 'Review '+(diffDays(date,todayStr())===1?'tomorrow':relDay(date));
  }
  return 'Nothing due right now';
}
// One allowance for the whole day, even if several decks contain new cards.
function reviewableCards() {
  const live = new Set(state.decks.map(d=>d.id));
  return state.cards.filter(c=>live.has(c.deckId) && quizComplete(c));
}
function todaysReviewCount() {
  const {due,fresh}=deckStats(reviewableCards());
  return due+Math.min(fresh,newLeftToday());
}
// The first study session can start with a test, a list of terms or a page
// of notes. Real entries replace these examples immediately.
function firstStudy() {
  const start = (action, glyph, label, detail) => html`<button class="st-starter" type="button" data-act="${action}">
    <span class="sticker">${icon(glyph,19)}</span><span><b>${label}</b><small>${detail}</small></span>${icon('right',17)}
  </button>`;
  return html`<div class="page st-wrap st-begin" data-key="collection-start">
    <div class="page-head"><h1>Study</h1></div>
    <div class="st-begin-grid">
      <section class="sheet st-start-test">
        <svg viewBox="0 0 190 135" aria-hidden="true" fill="none">
          <ellipse cx="96" cy="121" rx="77" ry="6" fill="#303D93" opacity=".13"/>
          <g transform="rotate(-12 76 76)">
            <rect x="24" y="21" width="111" height="91" rx="8" fill="#5A73DB"/>
            <path d="M25 43H134V103Q134 111 126 111H32Q25 111 25 103Z" fill="#FFFFFF"/>
            <path d="M41 59H119M41 76H119M41 93H110M47 13V29M110 13V29" stroke="#A9BDF7" stroke-width="5" stroke-linecap="round"/>
            <circle cx="58" cy="72" r="15" stroke="#E98260" stroke-width="3"/>
          </g>
          <g transform="rotate(10 109 94)">
            <rect x="78" y="59" width="91" height="60" rx="6" fill="#F5B442"/>
            <rect x="72" y="54" width="91" height="60" rx="6" fill="#FFE39D"/>
            <path d="M86 72H130M86 84H148M86 96H119" stroke="#DC9044" stroke-width="4" stroke-linecap="round"/>
          </g>
          <path d="M147 14V34M137 24H157M166 39V50M161 44.5H171" stroke="#48AEA8" stroke-width="4" stroke-linecap="round"/>
        </svg>
        <h2>When’s your next test?</h2>
        <p>Choose a date and add the topics. Studyspace will bring them back for practice on the four evenings before your test.</p>
        <button class="btn primary" data-act="new-exam">${icon('plus',16)}Add test</button>
      </section>
      <section>
        <h2>Study materials</h2>
        <div class="sheet">
          ${start('new-note','note','New note','Turn definitions into flashcards or a checklist into homework.')}
          ${start('study-new-deck','cards','New flashcard deck','Paste a list of terms and quiz yourself.')}
          ${start('study-link','link','Save a study link','Keep a class website, article or video handy.')}
          ${start('new-subject','book','Add a subject','Group your tests, grades and notes.')}
        </div>
      </section>
    </div>
  </div>`;
}


function studyCollection(subject) {
  if(!subject && !['subjects','notes','decks','resources','exams','projects'].some(k=>state[k].length))return firstStudy();
  const id = subject?.id || '', today = todayStr();
  const match = x => !id || x.subjectId === id;
  const tests = state.exams.filter(match).sort((a,b) => String(a.date).localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
  const future = tests.filter(x => !x.date || x.date >= today);
  const past = tests.filter(x => x.date && x.date < today).reverse();
  const decks = state.decks.filter(match);
  const notes = state.notes.filter(match).sort((a,b)=> Number(!!b.pinned)-Number(!!a.pinned) || b.updatedAt-a.updatedAt);
  const links = state.resources.filter(match);
  const projects = state.projects.filter(x=>id ? x.subjectId===id : !subjectOf(x.subjectId));
  const cardMap = groupBy(state.cards,c=>c.deckId);
  const deckRows = decks.map(deck => {
    const cards = cardMap.get(deck.id) || [];
    const stats = deckStats(cards), due = stats.due + Math.min(newLeftToday(),stats.fresh);
    return studyListRow(studyGlyph(deck.subjectId),deck.name,
      studyMeta([nt(cards.length,'card','cards'), due ? due+' to review' : cards.length ? nextCardReview(cards) : '']),
      studyPath('deck',deck.id), due ? html`<button class="btn sm" data-act="study-review" data-id="${deck.id}" aria-label="Review ${deck.name}">Review</button>` : '');
  });
  const noteRows = notes.map(n=>studyListRow(icon(n.pinned?'pin':'note',18),noteName(n),
    studyMeta([!id && subjName(n.subjectId), n.updatedAt && fmtDate(new Date(n.updatedAt))]),studyPath('note',n.id)));
  const subjects = state.subjects.slice().sort((a,b)=> Number(!!b.pinned)-Number(!!a.pinned) || a.name.localeCompare(b.name));
  const subjectRows = subjects.map(s=>studyListRow(studyGlyph(s.id), s.name,'',studyPath('subject',s.id)));
  const cardLimit = id ? decks.length : 4;
  const noteLimit = id ? notes.length : 3;
  const searching = tests.length + decks.length + notes.length + links.length >= 6 ||
    decks.some(d=>cardMap.get(d.id)?.length>=6);
  const papers = tests.filter(e=>rehearsalDrafts.has(e.id));
  const ready = !id && decks.length>1 ? todaysReviewCount() : 0;
  const deckActions = html`<div class="st-actions">
    ${ready ? html`<button class="btn sm" data-act="review-all">Review all (${ready})</button>` : ''}
    ${studyAdd('study-new-deck','New deck',id)}
  </div>`;
  const materials = html`${studySection('Flashcards',deckActions,deckRows.slice(0,cardLimit),
    'Write a question and answer, or paste a whole list to practise.',
    studyDisclosure(id+'decks','All '+decks.length+' decks',deckRows.slice(cardLimit)))}
    ${studySection('Notes',studyAdd('new-note','New note',id),noteRows.slice(0,noteLimit),
      'Keep class notes here. You can turn definitions into flashcards.',
      studyDisclosure(id+'notes','All '+notes.length+' notes',noteRows.slice(noteLimit)))}
    ${studySection('Study links',studyAdd('study-link','Add link',id),links.map(linkRow),
      'Save a class website, document or video for next time.')}
    ${projects.length ? studyDisclosure(id+'projects','Saved project notes',projects.map(projectSummary)) : ''}`;
  return html`<div class="page st-wrap ${id?'st-subject':''}" data-key="collection-${id}">
    ${id ? studyBack() : ''}
    <div class="page-head st-heading">
      <div><h1 class="h1">${subject?.name || 'Study'}</h1>
        ${subject && (subject.teacher || subject.room) ? html`<p class="sub">${studyMeta([subject.teacher,subject.room && 'Room '+subject.room])}</p>` : ''}</div>
      ${id ? html`<button class="btn" data-act="edit-subject" data-id="${id}">${icon('edit',15)} Edit subject</button>` :
        subjects.length ? html`<select class="select st-jump" aria-label="Open a subject" data-change="st-jump">${subjectOptions('','All subjects')}</select>` : ''}
    </div>
    ${papers.map(e=>html`<div class="st-session st-resume"><div><b>${e.title}</b>
      <p>${rehearsalDrafts.get(e.id).end>Date.now() && !rehearsalDrafts.get(e.id).review?
        'Timed practice is still running.':'Your answers are ready to check.'}</p></div>${paperButton(e)}</div>`)}
    ${searching || id ? html`<div class="st-line st-tools">
      ${searching ? html`<label class="st-search">${icon('search',18)}<input class="input" type="search" placeholder="Search study materials"
        data-input="st-search" data-subject="${id}" aria-label="Search study materials" autocomplete="off"></label>`:''}
      ${id ? studyTimer(id):''}
    </div><div class="st-results" hidden></div>`:''}
    <div class="split st-columns">
      <div>
        ${studySection('Upcoming tests',html`<button class="btn primary" data-act="new-exam" data-subject="${id}">${icon('plus',16)}Add test</button>`,
          future.slice(0,4).map(e=>examRow(e,!id)),'Add a test date to get a short practice session on each of the four evenings before it.',
          html`${studyDisclosure(id+'future','All '+future.length+' upcoming tests',future.slice(4).map(e=>examRow(e,!id)))}
          ${studyDisclosure(id+'past','Past tests ('+past.length+')',past.map(e=>examRow(e,!id)))}`)}
        ${materials}
      </div>
      <aside class="st-side">
        ${id ? subjectAside(subject) :
          studySection('Subjects',studyAdd('edit-subject','Add'),subjectRows,'Add a subject to keep its tests, cards and notes together.')}
      </aside>
    </div>
  </div>`;
}
ON.change['st-jump']=el=>{ if(el.value)go(studyPath('subject',el.value)); };
function subjectAside(subject) {
  const open = state.tasks.filter(x=>isOpen(x) && x.subjectId===subject.id);
  const upcoming = nextLessonDate(subject.id);
  const term = currentTerm(), result = term && termResult(subject.id,term);
  return html`<section class="block st-section">
    <div class="st-line"><h2>Class</h2>${studyGlyph(subject.id)}</div>
    <div class="sheet st-list">
      ${upcoming ? studyListRow(icon('calendar',18),studyDate(upcoming),'Next lesson','week/'+upcoming) : ''}
      ${studyListRow(icon('tasks',18),nt(open.length,'open assignment','open assignments'),'','today')}
      ${studyListRow(icon('star',18),result==null ? 'View grades' : 'Grade '+fmtGrade(result)+' / '+state.settings.gradeScale,term?.name,'grades/'+encodeURIComponent(subject.id))}
    </div>
  </section>`;
}
function projectSummary(p) {
  return html`<article class="st-project"><h3>${p.title}</h3>${p.notes?md(p.notes):''}
    ${(p.milestones||[]).map(m=>html`<p>${icon(m.done?'check':'flag',14)}${m.title}</p>`)}</article>`;
}
let studyRefresh, studyJumpTarget;
VIEWS.study = {
  title:'Study', icon:'book',
  render(arg = '') {
    restoreMockDrafts();
    const [kind, ...parts] = arg.split('/');
    const id = parts.join('/');
    const record = {card:state.cards,subject:state.subjects,exam:state.exams,deck:state.decks,note:state.notes}[kind];
    const item = Array.isArray(record) && byId(record,id);
    if (kind==='note' && writing?.id===id && !item && writing.newPage) return studyNote(writing.draft);
    if (kind!=='note' || writing?.id!==id) writing=null;
    if (!item) return studyCollection();
    if (kind==='exam') return studyExam(item);
    if (kind==='card') {
      const deck=byId(state.decks,item.deckId);
      return deck?studyDeck(deck,item.id):studyCollection();
    }
    if (kind==='deck') return studyDeck(item);
    if (kind==='note') return studyNote(item);
    return studyCollection(item);
  },
  after(arg='') {
    clearTimeout(studyRefresh);
    if(arg.startsWith('note/') || arg.startsWith('exam/'))return;
    const target=$('.st-current-card');
    if(target && studyJumpTarget!==target) {
      studyJumpTarget=target;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'center'});
    }
    const input=$('.st-search input');
    if(input?.value)ON.input['st-search'](input);
    const now=Date.now();
    const due=state.cards.reduce((next,card)=>
      card.state==='learn' && card.due>now && card.due<next ? card.due : next,Infinity);
    if(due<=endOfToday())studyRefresh=setTimeout(()=>{
      if(route.view==='study')requestRender();
    },due-now+50);
  }
};

/* Forms check the version originally shown. A background sync must not silently
   replace newer writing with a stale dialog's contents. */
function studySave(list, original, edits) {
  const current = original && byId(state[list], original.id);
  if (original && JSON.stringify(original) !== JSON.stringify(current)) {
    toast('This item changed on another device. Copy your edits and reopen it.',{kind:'danger'});
    return false;
  }
  if (edits.subjectId && !subjectOf(edits.subjectId)) {
    toast('Choose a current subject.',{kind:'danger'});
    return false;
  }
  const id = original?.id || edits.id || uid();
  commit(s => { if (current) Object.assign(current, edits); else s[list].push({id, ...edits}); });
  return id;
}
function studyDelete(list,id,label) {
  const item = byId(state[list],id);
  if (!item) return;
  const destination = studyPath('subject',subjectOf(item.subjectId)?.id);
  const onDetail = route.view==='study' && route.arg?.endsWith('/'+id);
  commit(s=>{
    s[list]=s[list].filter(x=>x.id!==id);
    if (list==='exams') for (const t of s.tasks) if(t.examId===id) t.examId='';
    if (list==='decks') s.cards=s.cards.filter(c=>c.deckId!==id);
    if (list==='notes') for (const t of s.tasks) if(t.sourceNoteId===id) {
      delete t.sourceNoteId; delete t.sourceNoteText;
    }
  });
  if(list==='exams' && rehearsalDrafts.delete(id))saveMockDrafts();
  if (onDetail) go(destination);
  toastUndo(label+' deleted');
}
function studyButtons(item, save = 'Save') {
  return html`${item ? html`<button type="button" class="btn danger left" data-remove>Delete</button>`:''}
    <button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">${save}</button>`;
}
function studyForm(root,entry,item,list,label) {
  if (item) root.querySelector('[data-remove]').onclick=()=>{
    if (JSON.stringify(byId(state[list],item.id))!==JSON.stringify(item)) {
      toast('This item changed. Reopen it before deleting.',{kind:'danger'});return;
    }
    closeModal(entry); studyDelete(list,item.id,label);
  };
  const f=root.querySelector('form');
  f.oninput=e=>e.target.setCustomValidity?.('');
  return f;
}
function studyRequired(f,name,message) {
  const field=f.elements[name];
  field.setCustomValidity(field.value.trim()?'':message);
  return field.reportValidity();
}

/* Tests. The first screen asks for a name and a date. Topics are optional.
   Keep old confidence ratings, notes and ids when editing a test. */
function openExamModal(exam = null, defaults = {}) {
  const original=exam && structuredClone(exam);
  const value=exam || defaults;
  openModal({
    title:exam?'Edit test':'Add test',cls:'st-form',
    body:html`<label class="field"><span>Test name</span><input class="input" name="title" autofocus required value="${value.title||''}" placeholder="e.g. Forces and motion"></label>
      <div class="fields">
        <label class="field"><span>Date</span><input class="input" type="date" name="date" max="9999-12-31" required value="${value.date||''}"></label>
        <label class="field"><span>Subject</span><select class="select" name="subjectId">${subjectOptions(value.subjectId)}</select></label>
      </div>
      ${exam ? '' : html`<label class="field"><span>Topics <small>optional, one per line</small></span>
        <textarea class="input" rows="3" name="topics" placeholder="Newton’s first law&#10;Acceleration"></textarea></label>`}
      <details class="fold" ${value.time||value.duration||value.room||value.notes ? raw('open'):''}><summary>Time, room and notes</summary>
        <div class="fields"><label class="field"><span>Time</span><input type="time" name="time" class="input" value="${value.time||''}"></label>
          <label class="field"><span>Minutes</span><input class="input" type="number" min="1" max="1440" inputmode="numeric" name="duration" value="${value.duration||''}"></label>
          <label class="field"><span>Room</span><input class="input" name="room" value="${value.room||''}"></label></div>
        <label class="field"><span>Notes</span><textarea class="input" rows="3" name="notes">${value.notes||''}</textarea></label>
      </details>`,
    foot:studyButtons(exam,exam?'Save changes':'Add test'),
    onMount:(root,entry)=>studyForm(root,entry,original,'exams','Test'),
    onSubmit:(d,f)=>{
      if(!studyRequired(f,'title','Enter a test name.') || !f.reportValidity()) return false;
      const fields={title:d.title.trim(),date:d.date,subjectId:d.subjectId,time:d.time,duration:+d.duration||0,room:d.room.trim(),notes:d.notes};
      if(!exam) fields.topics=[...new Set(d.topics.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))].map(title=>({id:uid(),title,conf:0}));
      const id=studySave('exams',original,fields);
      if(!id) return false;
      toastUndo((exam?'Test updated':'Test added')+' for '+studyDate(d.date));
      if(!exam && route.view==='study') go(studyPath('exam',id));
    }
  });
}
ACT['new-exam']=el=>openExamModal(null,{subjectId:el.dataset.subject,date:el.dataset.date});
ACT['edit-exam']=el=>{const e=byId(state.exams,el.dataset.id); if(e) openExamModal(e);};
ACT['jump-exam']=el=>go(studyPath('exam',el.dataset.id));

function studyExam(exam) {
  const prep = Plan.prep(exam);
  const past=exam.date && exam.date<todayStr();
  const topics=exam.topics||[];
  const context=studyMeta([subjName(exam.subjectId),studyDate(exam.date),exam.time,exam.duration && fmtDur(exam.duration),exam.room && 'Room '+exam.room]);
  const prompts=practiceTopics(exam,prep);
  const session=prep ? 'Session '+prep.step+' of '+prep.steps : '';
  const resources = exam.subjectId && subjectOf(exam.subjectId);
  return html`<div class="page st-wrap st-detail" data-key="exam-${exam.id}">
    ${studyBack()}
    <div class="page-head st-heading"><div><h1 class="h1">${exam.title}</h1><p class="sub">${context}</p></div>
      <button class="btn" data-act="edit-exam" data-id="${exam.id}">${icon('edit',15)}Edit test</button></div>
    ${!past ? html`<div class="st-session">
      <div><h2>${prep?.done?'Today’s practice is done':prep ? session:exam.date===todayStr()?'Review before class':'Practise early'}</h2>
        <p>${prep?.done?'You can review the topics again at any time.':topics.length ?
          nt(prompts.length,'topic','topics')+' to recall, starting with the ones you know least well.' :
          'Try explaining the main ideas from memory, then check your notes.'}</p></div>
      <div class="st-actions">
        <button class="btn primary" data-act="study-prep" data-id="${exam.id}">${icon('play',15)}${prep?.done?'Practise again':'Start practice'}</button>
        ${paperButton(exam)}
        ${studyTimer(exam.subjectId,exam.id)}
      </div>
    </div>`:html`<div class="st-session"><h2>How did it go?</h2>${paperButton(exam)}<button class="btn" data-act="study-result" data-id="${exam.id}">${icon('plus',15)}Add grade</button></div>`}
    ${exam.notes?html`<div class="sheet st-paper">${md(exam.notes)}</div>`:''}
    <section class="block st-section">
      <div class="st-line"><h2>Topics</h2><button class="linkbtn st-add" data-act="study-topic" data-id="${exam.id}">${icon('plus',16)}Add topic</button></div>
      ${topics.length ? html`<div class="sheet st-list">${topics.map(topic=>html`<button class="st-item st-line st-topic" data-act="study-topic" data-id="${exam.id}" data-topic="${topic.id}">
        <span>${topic.title}</span>
        <small>${['New','Try again','Getting there','Confident'][topic.conf||0]}</small>${icon('edit',15)}</button>`)}</div>`
        :html`<p class="st-hint">Add a question and a model answer to test yourself.</p>`}
    </section>
    ${resources ? studyListRow(studyGlyph(resources.id),resources.name,'Notes, cards and links',studyPath('subject',resources.id)) : ''}
  </div>`;
}
ACT['study-result']=el=>{
  const exam=byId(state.exams,el.dataset.id);
  if(exam) openGradeModal(null,{subjectId:exam.subjectId,title:exam.title,kind:'test',date:exam.date});
};
ACT['study-topic']=el=>{
  const exam=byId(state.exams,el.dataset.id);
  if(!exam) return;
  const original=structuredClone(exam), topics=original.topics||[];
  const topic=byId(topics,el.dataset.topic);
  const apply=edited=>studySave('exams',original,{topics:edited});
  openModal({
    title:topic?'Edit topic':'Add topic',cls:'st-form',
    body:html`<label class="field"><span>Topic or question</span><input name="title" autofocus class="input" value="${topic?.title||''}" placeholder="What is inertia?" required></label>
      <label class="field"><span>Answer or notes <small>optional</small></span><textarea name="studyNote" class="input" rows="4">${topic?.studyNote||''}</textarea></label>`,
    foot:studyButtons(topic,topic?'Save':'Add topic'),
    onMount:(root,entry)=>{
      root.querySelector('form').oninput=e=>e.target.setCustomValidity('');
      if(topic) root.querySelector('[data-remove]').onclick=()=>{
        if(apply(topics.filter(t=>t!==topic))) { closeModal(entry);toastUndo('Topic deleted'); }
      };
    },
    onSubmit:(d,f)=>{
      if(!studyRequired(f,'title','Write a topic or a question.')) return false;
      const item={...(topic||{id:uid(),conf:0}),title:d.title.trim(),studyNote:d.studyNote};
      return !!apply(topic?topics.map(t=>t===topic?item:t):[...topics,item]);
    }
  });
};

/* Spread the weakest topics across evenings. A topic recalled this week
   stays behind unattempted ones until the final review. */
function practiceTopics(exam,prep) {
  const topics=[...(exam.topics||[])];
  const first=prep && pd(addDays(exam.date,-4)).setHours(0,0,0,0);
  const tried=t=>!!(first && t.recalledAt>=first);
  topics.sort((a,b)=>Number(tried(a))-Number(tried(b)) || (a.conf||0)-(b.conf||0) || (a.recalledAt||0)-(b.recalledAt||0));
  if(!prep || prep.done || prep.daysLeft===1) return topics;
  const left=topics.filter(t=>!tried(t)).length || topics.length;
  return topics.slice(0,Math.ceil(left/prep.daysLeft));
}
ACT['study-prep']=el=>{
  const original=byId(state.exams,el.dataset.id);
  if(!original)return;
  const exam=structuredClone(original);
  const date=todayStr(), prep=Plan.prep(exam,date);
  const topics=practiceTopics(exam,prep);
  let prompts=topics.length?topics:[{title:exam.title,studyNote:exam.notes}];
  let index=0, reveal=false, retry=false;
  // The student's free writing only exists inside the current question.
  // Leave the dialog at any point and only completed self-ratings survive.
  const answers=new Map();
  function saveRound(finished) {
    const current=byId(state.exams,exam.id);
    if(!current || exam.date!==current.date || JSON.stringify(current.topics)!==JSON.stringify(exam.topics)) {
      toast('This test changed. Open it to review the latest topics.');return false;
    }
    if(answers.size || (finished && prep && !prep.done)) {
      commit(s=>{
        for(const [id,conf] of answers) {
          const match=byId(current.topics||[],id);
          if(match)Object.assign(match,{conf,recalledAt:Date.now()});
        }
        if(finished && prep)Plan.setPrep(s,exam.id,date,true);
      });
      exam.topics=structuredClone(current.topics);
      answers.clear();
      return true;
    }
    return false;
  }
  openModal({
    title:prep?'Practice '+prep.step+' of '+prep.steps:'Test practice', cls:'st-practice',
    body:html`<div class="st-round"></div>`,
    onClose:()=>{if(answers.size)saveRound(false);},
    onMount:(root,entry)=>{
      const box=root.querySelector('.st-round');
      const paint=(draft='')=>{
        const topic=prompts[index];
        box.innerHTML=html`<div class="st-question" role="status">
          <span>${retry?'Retry':'Topic'} ${index+1} of ${prompts.length}</span>
          <h2 tabindex="-1" autofocus>${topic.title}</h2>
          ${reveal ? html`${draft.trim()?html`<div class="st-own"><span class="small soft">Your answer</span><p>${draft}</p></div>`:''}
            <div class="st-answer">${topic.studyNote?html`<span class="small soft">From your notes</span>${md(topic.studyNote)}`:'Check your notes. What did you miss?'}</div>` :
          html`<p>${topics.length?'Explain it in your own words without looking.':'Recall three key ideas, then check them against your class notes.'}</p>
            <textarea rows="3" class="input" data-recall aria-label="Your answer, optional" placeholder="Say it aloud or write it here" autocomplete="off"></textarea>
            <small class="soft">This answer won’t be saved.</small>`}
        </div>
        <div class="st-answers">${reveal ? topics.length ?
          [['1','Try again'],['2','Almost'],['3','Got it']].map(([n,label])=>html`<button type="button" class="btn ${n==='3'?'primary':''}" data-rating="${n}">${label}</button>`) :
          html`<button type="button" class="btn primary" data-rating="0">Finish practice</button>`
          : html`<button type="button" class="btn primary" data-reveal>${topic.studyNote?'Show notes':'Check your recall'}</button>`}</div>`;
        box.parentElement.scrollTop=0;
        box.querySelector(reveal?'button':'h2').focus({preventScroll:true});
      };
      box.onclick=event=>{
        if(event.target.closest('[data-reveal]')){
          reveal=true;paint(box.querySelector('[data-recall]').value);return;
        }
        if(event.target.closest('[data-retry]')){
          index=0;retry=true;reveal=false;paint();return;
        }
        const button=event.target.closest('[data-rating]');
        if(!button||!reveal)return;
        if(topics.length)answers.set(prompts[index].id,+button.dataset.rating);
        if(++index<prompts.length){reveal=false;paint();return;}
        const missed=prompts.filter(t=>answers.get(t.id)===1);
        const changed=saveRound(true);
        if(!changed && answers.size){answers.clear();closeModal(entry);return;}
        if(missed.length && !retry) {
          prompts=missed;
          box.innerHTML=html`<div class="st-question" role="status"><h2 tabindex="-1">Practice complete</h2>
            <p>${nt(missed.length,'topic','topics')} to try again</p></div>
            <div class="st-answers"><button type="button" class="btn" data-close>Done</button>
            <button type="button" class="btn primary" data-retry>Try again</button></div>`;
          box.querySelector('h2').focus();return;
        }
        closeModal(entry);
        const msg=missed.length ? nt(missed.length,'topic','topics')+' to revisit':'Practice complete';
        if(changed)toastUndo(msg);else toast(msg);
      };
      paint();
    }
  });
};
const testTabKey = STORE_KEY + '.mock-tests';
const rehearsalDrafts = new Map();
let loadedPapers=false;
function clearStudyDrafts() {
  rehearsalDrafts.clear();
  writing=null; loadedPapers=false;
  ui.studyExpanded=null;
  try {sessionStorage.removeItem(testTabKey);} catch {}
}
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
  if (loadedPapers || PREVIEW) return;
  loadedPapers=true;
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
      if (!byId(state.exams,id) || !Number.isFinite(paper?.end) || paper.end > Date.now()+180*MIN || paper.end < Date.now()-DAY ||
          !Array.isArray(paper.items) || !paper.items.length || paper.items.length>20 ||
          !paper.items.every(item=>item && ['id','answer','title','reference','original'].every(k=>typeof item[k]==='string'))) continue;
      rehearsalDrafts.set(id,paper);
    }
    if (rows.length!==rehearsalDrafts.size) saveMockDrafts();
  } catch { /* Private windows can still keep an in-memory paper. */ }
}

function activeMockTest() {
  restoreMockDrafts();
  for(const [id,paper] of rehearsalDrafts) {
    const exam=byId(state.exams,id);
    if(exam && !paper.review && paper.end>Date.now())return {id,title:exam.title,end:paper.end};
  }
  return null;
}

/* A mock test withholds all reference notes until hand-in. A closed paper can
   be reopened in this tab. Only explicit self-ratings ever enter the planner. */
function paperButton(exam) {
  const paper=rehearsalDrafts.get(exam.id);
  if(!paper && !exam.topics?.length)return '';
  return html`<button class="btn" data-act="exam-mock" data-id="${exam.id}">${icon('timer',17)}${paper?
    paper.review || paper.end<=Date.now() ? 'Review answers':'Resume test':'Timed test'}</button>`;
}
function openExamMock(exam) {
  let paper = rehearsalDrafts.get(exam.id), tick;
  const liveExam = () => byId(state.exams,exam.id);
  const stamp = item => JSON.stringify([item.title, item.studyNote || '', item.conf || 0, item.recalledAt || 0]);
  const snapshot = () => (liveExam()?.topics || []).filter(tp=>tp.id && tp.title.trim())
    .sort((a,b)=>(a.conf||0)-(b.conf||0) || (a.recalledAt||0)-(b.recalledAt||0));
  const available = snapshot();
  if (!paper && !available.length) { toast('Add a topic first.'); return; }
  const active=activeMockTest();
  if(!paper && active && active.id!==exam.id) {
    toast('Finish timed practice for “'+active.title+'” first.');
    go(studyPath('exam',active.id));
    return;
  }
  const initial = Math.min(5,available.length);
  openModal({
    title:'Timed practice', cls:'st-paper-test wide',
    body:html`<h3 class="h3">${exam.title}</h3>
      <p class="small muted">Explain each topic from memory. You’ll see your study notes and rate your answers after you hand in the test or time runs out.</p>
      ${typeof Focus!=='undefined' && Focus.running()?html`<p class="small">Starting this test will pause your study timer.</p>`:''}
      <div class="fields">
        <label class="field"><span>Topics</span>
          <select class="select" name="count">${options([...new Set([1,3,5,10,Math.min(20,available.length)].filter(n=>n<=available.length))].map(n=>[n,n+' of '+available.length]), initial)}
            <option value="custom">Choose topics…</option></select>
        </label>
        <label class="field"><span>Minutes</span><input class="input" type="number" name="minutes" required min="1" max="180" step="1" value="${exam.duration>0 && exam.duration<=180?exam.duration:initial*2}" autofocus></label>
      </div>
      <fieldset class="st-pick" hidden><legend>Select up to 20 topics</legend>
        ${available.map((topic,i)=>html`<label class="check"><input type="checkbox" name="topic" value="${topic.id}" ${i<initial?raw('checked'):''}>${topic.title}</label>`)}
        <p class="small soft" data-count role="status"></p>
      </fieldset>
      <p class="small muted"><span data-auto>We’ll shuffle the topics you know least well. </span>${PREVIEW?'Reloading the sample clears your answers.':'You can resume in this tab after reloading. Finish to clear your written answers.'}</p>`,
    foot:html`<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary" data-mock-start>Start test</button>`,
    onClose:()=>{ clearInterval(tick); requestRender(); },
    onMount:(scrim,entry)=>{
      const form = $('form',scrim), body = $('.modal-body',form), foot = $('.modal-foot',form);
      const choose=()=>{
        const custom=form.elements.count.value==='custom';
        const n=$$('[name=topic]:checked',form).length;
        $('fieldset',form).hidden=!custom;
        $('[data-auto]',form).hidden=custom;
        $('[data-count]',form).textContent=n+' selected';
        $('[data-mock-start]',form).disabled=custom && (!n || n>20);
      };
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
            <div class="st-answer"><b class="small">${x.reference ? 'Study note' : 'Check with your textbook or class notes'}</b>
              ${x.reference ? html`<p class="st-reference">${x.reference}</p>` : ''}</div>
            <label class="field"><span>How much could you recall?</span>
              <select class="select" data-mock-rate="${i}">${options([['','Keep current rating'],[1,'Very little'],[2,'With a hint'],[3,'From memory']],x.rating)}</select></label>
          </section>`)}
          <p class="small muted">Written answers disappear when you finish. Only your ratings and practice day are recorded.</p>`;
        foot.innerHTML = html`<button type="button" class="btn quiet" data-close>Review later</button>
          <button class="btn primary" data-mock-save>Finish</button>`;
        updateButton();
        focusTop();
      }
      function updateButton() {
        const n = paper.items.filter(x=>x.rating).length;
        $('[data-mock-save]',foot).textContent = n ? 'Save '+nt(n,'rating','ratings') : 'Finish';
      }
      function updateClock() {
        const left = Math.ceil((paper.end-Date.now())/1000);
        if (left<=0) { review(); return; }
        const timer = $('[data-mock-clock]',foot);
        timer.textContent = Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
        timer.classList.toggle('urgent',left<=30);
      }
      function writePaper() {
        if(typeof Focus!=='undefined' && Focus.active())Focus.pause();
        body.innerHTML = html`<div class="mock-intro"><h3 class="h3" tabindex="-1" autofocus>${exam.title}</h3>
          <p class="small muted">Explain each topic and give an example. The timer keeps running if you close this window. ${PREVIEW?'Reloading the sample clears your answers.':'Resume in this tab until you finish.'}</p></div>
          ${paper.items.map((x,i)=>html`<label class="field mock-entry"><span>${i+1}. ${x.title}</span>
            <textarea class="input" data-mock-answer="${i}" rows="3" placeholder="Write an explanation…" autocomplete="off">${x.answer}</textarea></label>`)}`;
        foot.innerHTML = html`<div class="grow"><b class="num" role="timer" aria-label="Time remaining" data-mock-clock></b><small class="muted" data-mock-progress>${status()}</small></div><button class="btn primary" data-mock-hand-in>Hand in</button>`;
        tick = setInterval(updateClock, 500);
        updateClock();
        focusTop();
      }
      body.addEventListener('input',event=>{
        if (!event.target.matches('[data-mock-answer]') || paper?.review) return;
        if (Date.now() >= paper.end) { review(); return; }
        paper.items[+event.target.dataset.mockAnswer].answer = event.target.value; saveMockDrafts();
        $('[data-mock-progress]',foot).textContent = status();
      });
      body.addEventListener('change',event=>{
        if (!paper){choose();return;}
        if (!event.target.matches('[data-mock-rate]')) return;
        paper.items[+event.target.dataset.mockRate].rating = event.target.value; saveMockDrafts();
        updateButton();
      });
      form.addEventListener('submit',event=>{
        event.preventDefault();
        if (!paper) {
          if (!form.reportValidity()) return;
          const picked=new Set(new FormData(form).getAll('topic'));
          const topics=form.elements.count.value==='custom'?
            snapshot().filter(t=>picked.has(t.id)):snapshot().slice(0,+form.elements.count.value);
          if(topics.length>20)return;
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
          const prep=liveExam() && Plan.prep(liveExam());
          const completed=prep && !prep.done && count()>0;
          if(changes.length || completed) commit(st=>{
            for(const [tp,conf] of changes)Object.assign(tp,{conf,recalledAt:Date.now()});
            if(completed) Plan.setPrep(st,exam.id,prep.date,true);
          });
          rehearsalDrafts.delete(exam.id); saveMockDrafts();
          closeModal(entry);
          const skipped = rated.length - changes.length;
          const msg = skipped ? nt(skipped,'changed topic','changed topics')+' skipped' : 'Confidence updated';
          if (changes.length || completed) toastUndo(changes.length ? msg : 'Timed practice complete');
          else toast(skipped ? msg : 'Timed practice complete');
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

/* Quiz rounds use a snapshot of the deck. Only spaced review changes card dates. */
function quizAnswerKey(text) {
  return text.normalize('NFC').trim().toLowerCase().replace(/[’‘]/g, "'")
    .replace(/[−–—]/g, '-').replace(/\s+/g, ' ').replace(/\s*([-+*/=·×])\s*/g, '$1');
}

/* A prompt can have several valid answers, including answers on filtered-out cards.
   Show each prompt once, accept any valid answer and never offer two in one question. */
function quizPool(cards, visible = cards, reverse = false) {
  const prompt = reverse ? 'back' : 'front', answer = reverse ? 'front' : 'back';
  const promptKey = card => quizPromptKey(card[prompt]);
  const questions = new Map(), answers = new Map();
  for (const card of visible) {
    const key = promptKey(card);
    if (!questions.has(key)) questions.set(key, { cardId:card.id, stamp:quizStamp(card), prompt: card[prompt].trim(), answer: card[answer].trim(), valid: new Map() });
  }
  for (const card of cards) {
    const value = card[answer].trim(), key = quizAnswerKey(value);
    if (!answers.has(key)) answers.set(key, value);
    questions.get(promptKey(card))?.valid.set(key, value);
  }
  const items = [...questions.values()];
  return { items, answers, canChoose: items.length > 0 && items.every(q => q.valid.size < answers.size) };
}
/* Per-round history stores references and outcomes only. Never write a student's
   typed response, card text or answer key to the history. */
function normalizeQuizLog(log) {
  if (!Array.isArray(log)) return [];
  const recent = log.filter(r => r && typeof r.id === 'string' && r.id && typeof r.deckId === 'string' &&
    r.deckId && Number.isFinite(r.at) && r.at > 0 && r.at < 8640000000000000 && Array.isArray(r.answers))
    .sort((a,b) => b.at - a.at).slice(0, 100);
  const out = [], seen = new Set();
  let remaining = 4096;
  for (const r of recent) {
    if (seen.has(r.id)) continue;
    const answers = r.answers.slice(-remaining).filter(a => a && typeof a.ok === 'boolean' &&
      typeof a.cardId === 'string' && a.cardId && typeof a.stamp === 'string' && /^[a-z0-9]{1,7}$/.test(a.stamp))
      .map(({cardId, stamp, ok}) => ({cardId, stamp, ok}));
    if (!answers.length) continue;
    seen.add(r.id);
    const answered = Number.isSafeInteger(r.answered) && r.answered >= answers.length ? r.answered : answers.length;
    const correct = Number.isSafeInteger(r.correct) && r.correct >= 0 && r.correct <= answered ? r.correct : answers.filter(a=>a.ok).length;
    out.push({
      id:r.id, deckId:r.deckId, at:r.at, mode:r.mode === 'choice' ? 'choice' : 'type',
      reverse:!!r.reverse, retry:!!r.retry, answered, correct, answers,
      total:Number.isSafeInteger(r.total) && r.total >= answered ? r.total : answered,
    });
    remaining -= answers.length;
    if (!remaining) break;
  }
  return out;
}

function quizHistory(deckId = '') {
  const decks = new Set(state.decks.map(d => d.id));
  return (state.quizLog || []).filter(r => decks.has(r.deckId) && (!deckId || deckId === r.deckId));
}

function quizStamp(card) {
  // Detect edits to either side of a card. Scheduling metadata is irrelevant.
  const text = JSON.stringify([card.front,card.back]);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
function quizPromptKey(value) { return value.normalize('NFC').trim().replace(/\s+/g, ' '); }
function quizComplete(c) { return typeof c.front === 'string' && c.front.trim() && typeof c.back === 'string' && c.back.trim(); }

/* A deck has two distinct uses. Review follows the student's existing spaced
   schedule. A typed quiz is always available and never moves a review date. */
/* Each card's latest answer wins. Old misses disappear when a student fixes
   them, edits the card or removes it from the deck. No answers are stored. */
function quizMisses(deckId, cards) {
  const latest = new Map();
  for (const round of quizHistory(deckId)) {
    for (const answer of round.answers) {
      if (!latest.has(answer.cardId)) latest.set(answer.cardId, answer);
    }
  }
  return cards.filter(card => {
    const attempt = latest.get(card.id);
    return attempt && !attempt.ok && quizComplete(card) && attempt.stamp === quizStamp(card);
  });
}

ACT['study-quiz-options'] = el => {
  const id = el.dataset.id, cards = deckCards(id).filter(quizComplete);
  if (!cards.length) { toast('Write both sides of at least one card first.'); return; }
  const missed = quizMisses(id, cards);
  openModal({
    title:'Quiz options', cls:'st-form',
    body:html`<label class="field"><span>Cards</span>
      <select class="select" name="pool">
        <option value="all">Whole deck (${cards.length})</option>
        ${missed.length ? html`<option value="missed">Still learning (${missed.length} missed)</option>` : ''}
      </select></label>
      <label class="field"><span>Show first</span>
        <select class="select" name="side"><option value="front">Front of card</option><option value="back">Back of card</option></select>
      </label>
      <label class="field"><span>Answer by</span>
        <select class="select" name="mode"><option value="type">Typing an answer</option><option value="choice">Multiple choice</option></select>
      </label>
      ${cards.length > 5 ? html`<label class="field"><span>Questions</span>
        <select class="select" name="count"><option value="0">All</option>${[5,10,20].filter(n => n < cards.length).map(n=>html`<option value="${n}">Up to ${n}, at random</option>`)}</select>
      </label>`:''}
      <p class="small soft" data-quiz-hint aria-live="polite"></p>`,
    foot:html`<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Start quiz</button>`,
    onMount:root=>{
      const form=$('form',root);
      const update=()=>{
        const fields=form.elements;
        const pool=quizPool(cards,fields.pool.value==='all'?cards:missed,fields.side.value==='back');
        const mode=fields.mode;
        mode.options[1].disabled=!pool.canChoose;
        if (!pool.canChoose) mode.value='type';
        const n=Math.min(+fields.count?.value||Infinity,pool.items.length);
        $('[data-quiz-hint]',root).textContent=nt(n,'question','questions')+'. '+
          (pool.canChoose?'Your review dates stay the same.':'Multiple choice needs different answers to choose from.');
      };
      form.addEventListener('change',update);update();
    },
    onSubmit:d=>queueMicrotask(()=>cardPractice(id,true,{
      reverse:d.side==='back', mode:d.mode, count:Number(d.count)||0, missedOnly:d.pool==='missed'
    }))
  });
};


function studyDeck(deck,selected='') {
  const cards=deckCards(deck.id);
  const due=dueCount(deck.id);
  const last=quizHistory(deck.id)[0], missed=last ? quizMisses(deck.id,cards) : [];
  return html`<div class="page st-wrap st-detail" data-key="deck-${deck.id}">
    ${studyBack()}
    <div class="page-head st-heading"><div><h1 class="h1">${deck.name}</h1>
      <p class="sub">${studyMeta([subjName(deck.subjectId),nt(cards.length,'card','cards')])}</p></div>
      <button class="btn" data-act="study-edit-deck" data-id="${deck.id}">${icon('edit',15)}Edit deck</button>
    </div>
    ${cards.length ? html`<div class="st-session">
      <div><h2>${due ? nt(due,'card','cards')+' to review':nextCardReview(cards)}</h2>
        <p>${last ? 'Last quiz on '+fmtDate(new Date(last.at))+', '+last.correct+' of '+last.answered+' correct':'Test yourself anytime without changing review dates.'}</p>
        ${missed.length ? html`<button class="linkbtn st-revisit" data-act="study-missed" data-id="${deck.id}">Retry ${missed.length} missed ${icon('right',15)}</button>` : ''}
      </div>
      <div class="st-actions">${due ? html`<button class="btn primary" data-act="study-review" data-id="${deck.id}">Review</button>`:''}
        <button class="btn ${due?'':'primary'}" data-act="study-quiz" data-id="${deck.id}">Quiz me</button>
        <button type="button" class="btn icon" data-act="study-quiz-options" data-id="${deck.id}" aria-label="Quiz options" title="Quiz options">${icon('settings',19)}</button>
        ${studyTimer(deck.subjectId)}
      </div>
    </div>`:''}
    <section class="block st-section">
      <div class="st-line"><h2>Cards</h2><div class="st-actions">
        <button class="btn sm" data-act="study-paste" data-id="${deck.id}">Paste list</button>
        <button class="btn sm ${cards.length?'':'primary'}" data-act="study-card" data-id="${deck.id}">${icon('plus',15)}Add card</button>
      </div></div>
      ${cards.length ? html`<div class="sheet st-list">${cards.map(c=>html`<button class="st-item st-line st-card${c.id===selected?' st-current-card':''}" data-key="card-${c.id}" data-act="study-card" data-id="${deck.id}" data-card="${c.id}">
        <b>${c.front}</b><span>${c.back}</span>${icon('edit',15)}</button>`)}</div>`
        :html`<p class="st-hint">Add a question and answer, or paste a list of definitions.</p>`}
    </section>
  </div>`;
}
function cardPasteField(optional) {
  return html`<label class="field"><span>${optional?'Paste cards (optional)':'One question and answer per line'}</span>
    <textarea class="input" name="pairs" rows="${optional?3:6}" ${optional?'':raw('autofocus')} placeholder="Inertia :: Resistance to a change in motion&#10;Force :: Mass × acceleration"></textarea>
    <small role="status" data-pair-info>Separate each pair with a tab or two colons.</small>
  </label>`;
}
function cardPastePreview(root) {
  const area=$('[name=pairs]',root);
  if(!area)return;
  area.oninput=()=>{
    area.setCustomValidity('');
    const total=area.value.split('\n').filter(line=>line.trim()).length;
    const n=parseCardLines(area.value).filter(p=>p.front&&p.back).length;
    $('[data-pair-info]',root).textContent=total ? nt(n,'card','cards')+' recognised'+
      (total>n?' · Check '+nt(total-n,'line','lines'):'') : 'Separate each pair with a tab or two colons.';
  };
}
function pastedPairs(form) {
  const box=form.elements.pairs;
  const lines=box.value.split('\n').filter(line=>line.trim());
  const pairs=parseCardLines(box.value).filter(p=>p.front&&p.back);
  if (!pairs.length || pairs.length!==lines.length) {
    box.setCustomValidity('Use Question :: Answer on every non-empty line.');
    form.reportValidity(); return null;
  }
  return pairs;
}


function editDeck(deck,subjectId='',pairs=[]) {
  const original=deck && structuredClone(deck);
  const count=deck && deckCards(deck.id).length;
  openModal({
    title:deck?'Edit deck':'New flashcard deck',cls:'st-form',
    body:html`<label class="field"><span>Deck name</span><input name="name" class="input" autofocus required value="${deck?.name||''}" placeholder="e.g. Physics formulas"></label>
      <label class="field"><span>Subject</span><select name="subjectId" class="select">${subjectOptions(deck?.subjectId || subjectId)}</select></label>
      ${!deck && !pairs.length ? cardPasteField(true):''}
      ${pairs.length?html`<p class="st-hint">${nt(pairs.length,'card','cards')} from your note</p>
        <div class="st-pairs">${pairs.map(p=>html`<p><b>${p.front}</b> ${p.back}</p>`)}</div>`:''}
      ${count?html`<p class="st-hint">Deleting this deck also removes its ${nt(count,'card','cards')}.</p>`:''}`,
    foot:studyButtons(deck,deck?'Save changes':'Create deck'),
    onMount:(root,entry)=>{studyForm(root,entry,original,'decks','Deck');cardPastePreview(root);},
    onSubmit:(d,f)=>{
      if(!studyRequired(f,'name','Give the deck a name.'))return false;
      const name=d.name.trim();
      let id;
      const items=d.pairs?.trim() ? pastedPairs(f) : pairs;
      if(!items)return false;
      if(items.length) {
        if(d.subjectId && !subjectOf(d.subjectId)) { toast('Choose a current subject.');return false; }
        id=uid();
        commit(s=>{
          s.decks.push({id,name,subjectId:d.subjectId});
          for(const p of items) s.cards.push(newCard({...p,deckId:id}));
        });
      } else id=studySave('decks',original,{name,subjectId:d.subjectId});
      if(!id) return false;
      go(studyPath('deck',id));
    }
  });
}
ACT['study-new-deck']=el=>editDeck(null,el.dataset.subject);
ACT['study-edit-deck']=el=>{const deck=byId(state.decks,el.dataset.id); if(deck)editDeck(deck);};
ACT['study-card']=el=>{
  const deckId=el.dataset.id, card=byId(state.cards,el.dataset.card);
  const original=card && structuredClone(card);
  openModal({
    title:card?'Edit card':'Add card',cls:'st-form',
    body:html`<label class="field"><span>Question</span><textarea name="front" rows="2" autofocus class="input" required>${card?.front||''}</textarea></label>
      <label class="field"><span>Answer</span><textarea name="back" rows="3" class="input" required>${card?.back||''}</textarea></label>`,
    foot:studyButtons(card,card?'Save changes':'Add card'),
    onMount:(root,entry)=>studyForm(root,entry,original,'cards','Card'),
    onSubmit:(d,f)=>{
      if(!studyRequired(f,'front','Write a question.') || !studyRequired(f,'back','Write the answer.')) return false;
      if(!byId(state.decks,deckId)) {toast('This deck has been deleted.');return false;}
      const fields={front:d.front.trim(),back:d.back.trim(),deckId};
      if(!studySave('cards',original,card?fields:newCard(fields)))return false;
      toastUndo(card?'Card updated':'Card added');
    }
  });
};
ACT['study-paste']=el=>{
  const id=el.dataset.id;
  openModal({
    title:'Paste flashcards',cls:'st-form',
    body:cardPasteField(false), foot:studyButtons(null,'Add cards'),
    onMount:cardPastePreview,
    onSubmit:(d,f)=>{
      const pairs=pastedPairs(f);
      if(!pairs)return false;
      if(!byId(state.decks,id)) { toast('This deck has been deleted.');return false; }
      commit(s=>{for(const p of pairs)s.cards.push(newCard({...p,deckId:id}));});
      toastUndo(nt(pairs.length,'card','cards')+' added');
    }
  });
};

function cardPractice(deckId,quiz,{ reverse=false,mode="type",count=0,missedOnly=false }={}) {
  const mixed=!deckId && !quiz;
  const deck=mixed ? {name:'Daily review'} : byId(state.decks,deckId);
  if(!deck)return;
  const cards=mixed ? reviewableCards() : deckCards(deckId).filter(quizComplete);
  const due=new Map(cards.map(c=>[c.id,c]));
  const pool=quiz && quizPool(cards,missedOnly?quizMisses(deckId,cards):cards,reverse);
  const choice=quiz && mode==='choice' && pool.canChoose;
  let round=quiz?shuffle(pool.items).slice(0,count||undefined):studyQueue(deckId,cards).map(id=>due.get(id)).filter(Boolean).map(c=>({
    cardId:c.id,deckId:c.deckId,stamp:quizStamp(c),last:c.last,prompt:c.front,answer:c.back
  }));
  if(!round.length) {toast('No cards to review.');return;}
  let index=0, missed=[], revealed=false, retry=false;
  const optionsFor = q => {
    const other=[...pool.answers].filter(([key])=>!q.valid.has(key)).map(([,text])=>text);
    return shuffle([q.answer,...shuffle(other).slice(0,3)]);
  };
  let log;
  const start=()=>{log={id:uid(),deckId,mode:choice?'choice':'type',reverse,total:round.length,answered:0,correct:0,retry:retry||missedOnly,answers:[]};};
  start();
  openModal({
    title:deck.name,cls:'st-practice',
    body:html`<div class="st-round"></div>`,
    onMount:(root,entry)=>{
      const box=root.querySelector('.st-round');
      function show(mark, text='') {
        if(index===round.length) {
          box.innerHTML=html`<div class="st-question" role="status">
            <h2 tabindex="-1">${quiz ? 'Quiz complete':'Review complete'}</h2>
            <p>${round.length-missed.length} of ${round.length} ${quiz?'correct':'recalled'}</p></div>
            <div class="st-answers">${missed.length ? html`<button type="button" class="btn" data-retry>Retry ${missed.length} missed</button>`:''}
              <button type="button" class="btn primary" data-close>Done</button></div>`;
          box.querySelector('h2').focus();return;
        }
        const q=round[index];
        const grades=[['0','Again'],['1','Hard'],['2','Good'],['3','Easy']];
        box.innerHTML=html`<div class="st-question" role="status">
          <span>${retry?'Retry':quiz?'Quiz':mixed?byId(state.decks,q.deckId)?.name||'Review':'Review'}, card ${index+1} of ${round.length}</span>
          <progress value="${index+1}" max="${round.length}" aria-label="Card number"></progress>
          <h2 tabindex="-1">${q.prompt}</h2>
          ${revealed ? html`${quiz ? html`<p>${mark?'Correct':text?'Your answer was “'+text+'”':'Skipped'}</p>`:''}
            <div class="st-answer">${quiz ? [...q.valid.values()].join(' / ') : q.answer}</div>` :
            choice ? html`<div class="st-choices">${optionsFor(q).map(answer=>html`<button type="button" class="btn" data-choice>${answer}</button>`)}</div>` :
            quiz?html`<input class="input" name="answer" aria-label="Your answer" placeholder="Your answer" autocomplete="off" autocorrect="off" spellcheck="false">`:''}
        </div>
        <div class="st-answers">${!revealed ? html`<button type="button" class="btn ${choice?'quiet':'primary'}" data-reveal>${choice?'Skip':quiz?'Check answer':'Show answer'}</button>` :
          quiz ? html`<button type="button" class="btn primary" data-next>${index===round.length-1?'Finish':'Next question'}</button>` :
          grades.map(([n,label])=>html`<button type="button" class="btn ${n==='2'?'primary':''}" data-grade="${n}">${label}
            ${!retry?html`<small>${srsLabel(due.get(q.cardId),+n)}</small>`:''}</button>`)}
        </div>`;
        box.querySelector(choice && !revealed?'h2':'input,button').focus();
      }
      function check(selected) {
        if(revealed || index>=round.length)return;
        revealed=true;
        if(!quiz){show();return;}
        const text=selected??box.querySelector('[name=answer]')?.value??'';
        const q=round[index],ok=q.valid.has(quizAnswerKey(text));
        if(!ok)missed.push(q);
        log={...log,at:Date.now(),answered:index+1,correct:log.correct+Number(ok),
          answers:[...log.answers,{cardId:q.cardId,stamp:q.stamp,ok}]};
        if(byId(state.decks,deckId)) commit(s=>{
          s.quizLog=normalizeQuizLog([log,...s.quizLog.filter(r=>r.id!==log.id)]);
        },{noUndo:true});
        show(ok,text);
      }
      box.onkeydown=e=>{
        if(e.key==='Enter' && !e.isComposing && e.target.name==='answer') {e.preventDefault();check();}
      };
      box.onclick=e=>{
        const b=e.target.closest('button');
        if(!b)return;
        if(b.hasAttribute('data-retry')) {
          retry=true;round=missed;index=0;missed=[];revealed=false;start();show();return;
        }
        if(b.hasAttribute('data-choice')) {check(b.textContent);return;}
        if(b.hasAttribute('data-reveal')) {check();return;}
        if(!revealed || index>=round.length)return;
        if(b.hasAttribute('data-grade')) {
          const grade=+b.dataset.grade,q=round[index],c=byId(state.cards,q.cardId);
          if(!c || c.deckId!==q.deckId || quizStamp(c)!==q.stamp || c.last!==q.last) {
            closeModal(entry);toast('This card changed. Restart the review to pick up the latest version.');return;
          }
          if(grade===0)missed.push(q);
          if(!retry)commit(s=>{
            const date=todayStr();
            if(c.state==='new')s.newLog[date]=(s.newLog[date]||0)+1;
            s.reviewLog[date]=(s.reviewLog[date]||0)+1;
            Object.assign(c,srsOutcome(c,grade));
            q.last=c.last;
          },{noUndo:true});
        } else if(!b.hasAttribute('data-next')) return;
        index++;revealed=false;show();
      };
      show();
    }
  });
}
ACT['study-review']=el=>cardPractice(el.dataset.id,false);
ACT['review-all']=()=>cardPractice('',false);
ACT['study-quiz']=el=>cardPractice(el.dataset.id,true);
ACT['study-missed']=el=>cardPractice(el.dataset.id,true,{missedOnly:true});

// The task stores the source wording, never a fragile line number. Moving a line
// preserves its link. Changing the wording leaves the original task intact.
function noteChecklist(body) {
  const checks = [];
  let code = false;
  String(body || '').split('\n').forEach((line, i) => {
    if (line.trim().startsWith('```')) { code = !code; return; }
    if (code) return;
    const match = line.match(/^(\s*[-*]\s+\[)( |x)\]\s+(.*)/i);
    if (match) checks.push({ line:i, offset:match[1].length, done:match[2] !== ' ', text:match[3].trim() });
  });
  return checks;
}
function noteCheckBody(body, checks, done) {
  const lines = body.split('\n');
  for (const {line,offset} of checks) {
    const original = lines[line];
    lines[line] = original.slice(0,offset) + (done ? 'x' : ' ') + original.slice(offset+1);
  }
  return lines.join('\n');
}
// A single undo restores the note and the assignment together.
function syncNoteChecks(s, task) {
  const note = byId(s.notes,task.sourceNoteId);
  if (!note || !task.sourceNoteText) return;
  const done = !isOpen(task);
  const matches = noteChecklist(note.body).filter(c => c.text === task.sourceNoteText && c.done !== done);
  if (!matches.length) return;
  note.body = noteCheckBody(note.body,matches,done);
  note.updatedAt = Date.now();
}
// Follow deliberate checkbox edits in Markdown too. Never infer completion from
// a removed or renamed line, a code sample or a checkbox being typed from scratch.
function updateNoteTasks(s, note, before) {
  const linked = s.tasks.filter(task=>task.sourceNoteId===note.id);
  if (!linked.length) return;
  const previous = noteChecklist(before), current = noteChecklist(note.body);
  for (const task of linked) {
    const matches = row => row.text === task.sourceNoteText;
    const old = previous.filter(matches), rows = current.filter(matches);
    if (!rows.length || rows.length !== old.length) continue;
    const changed = rows.find((c,i)=>c.done !== old[i].done);
    if (changed && changed.done === isOpen(task)) applyTaskStatus(s,task.id,changed.done);
  }
}

/* Only explicit pairs outside code fences. Keep mathematical equals signs intact. */
function noteDefinitions(body = '') {
  const pairs = [];
  const plain = s => s.trim().replace(/(\*\*|~~|`)(.+?)\1/g, '$2');
  let code = false;
  for (const line of body.split('\n')) {
    if (line.trim().startsWith('```')) { code = !code; continue; }
    if (code || /^\s*(?:#|>|[-*]\s+\[)/.test(line)) continue;
    const text = line.trim().replace(/^[-*]\s+/, '');
    const match = text.match(/^(.+?)(?:::|\t+)(.+)$/) || text.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (!match) continue;
    const front = plain(match[1]), back = plain(match[2]);
    if (front && back) pairs.push({ front, back });
  }
  return pairs;
}
function studyURL(input) {
  const raw = String(input || '').trim();
  if (!raw || raw.length > 4096 || /[\u0000-\u001f\u007f]/.test(raw)) return '';
  try {
    const url = new URL(/^[\w+.-]+:/.test(raw) ? raw : 'https://' + raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.')) return '';
    return url.href;
  } catch { return ''; }
}

function linkRow(link) {
  const url=studyURL(link.url);
  return html`<div class="st-item st-line" data-key="url-${link.id}">
    ${url?html`<a href="${url}" target="_blank" rel="noopener noreferrer" class="st-title">${icon('outbound',17)}
      <span><b>${link.title}</b><small>${studyMeta([subjName(link.subjectId), new URL(url).hostname])}</small></span></a>`
      :html`<span>${link.title} (check address)</span>`}
    <button class="btn icon quiet" data-act="study-link" data-id="${link.id}" aria-label="Edit link ${link.title}">${icon('edit',16)}</button></div>`;
}
ACT['study-link']=el=>{
  const link=byId(state.resources,el.dataset.id);
  const original=link && structuredClone(link);
  openModal({
    title:link?'Edit link':'Add link',cls:'st-form',
    body:html`<label class="field"><span>Web address</span><input class="input" name="url" inputmode="url" autocapitalize="none" autocomplete="off" value="${link?.url||''}" placeholder="https://" required autofocus></label>
      <label class="field"><span>Title <small>optional</small></span><input name="title" class="input" value="${link?.title||''}"></label>
      <label class="field"><span>Subject</span><select class="select" name="subjectId">${subjectOptions(link?.subjectId || el.dataset.subject)}</select></label>`,
    foot:studyButtons(link,link?'Save changes':'Add link'),
    onMount:(root,entry)=>studyForm(root,entry,original,'resources','Link'),
    onSubmit:(d,f)=>{
      const url=studyURL(d.url);
      if(!url) {f.url.setCustomValidity('Enter a website address, such as https://example.com.');f.reportValidity();return false;}
      return !!studySave('resources',original,{url,title:d.title.trim()||new URL(url).hostname,subjectId:d.subjectId});
    }
  });
};

/* A new page is only saved once it has some writing on it. One undo covers a
   continuous edit, while every input still goes through normal persistence. */
let writing = null;
function studyNote(note) {
  const editing=writing?.id===note.id;
  const checks=noteChecklist(note.body);
  const {pending,linked}=editing?{pending:[],linked:[]}:noteFollowups(note);
  let n=0;
  const content=editing ? '' : raw(md(note.body).s.replace(/<li class="todo (?:done)?">([\s\S]*?)<\/li>/g,(match,text)=>{
    const row=checks[n++];
    if(!row) return match;
    const attrs={act:"st-note-check",id:note.id+"/"+row.line,label:row.text||"Checklist item"};
    return html`<li class="st-check ${row.done?'done':''}"><span>${raw(text)}</span>${tickBox(row.done,attrs)}</li>`.s;
  }));
  return html`<div class="page st-wrap st-detail" data-key="note-${note.id}">
    ${studyBack()}
    <div class="page-head st-heading">
      ${editing ? html`<div><h1 class="h1">${writing.newPage?'New note':'Edit note'}</h1></div>` :
      html`<div><h1 class="h1">${note.title||'Untitled note'}</h1><p class="sub">${subjName(note.subjectId)}</p></div>`}
      <div class="st-actions">
        ${!editing ? html`<button class="btn icon quiet" data-act="st-note-menu" data-id="${note.id}" aria-haspopup="menu" aria-label="Note options">${icon('more',20)}</button>`:''}
        <button class="btn primary" data-act="st-note-edit" data-id="${note.id}">${editing?'Done':'Edit note'}</button>
      </div>
    </div>
    ${editing ? html`<div class="st-note-edit" data-key="edit-${note.id}">
      <div class="st-line"><label class="field"><span>Title</span><input class="input" name="title" placeholder="Note title" value="${note.title}" data-input="st-write" data-id="${note.id}"></label>
        <label class="field"><span>Subject</span><select class="select" name="subjectId" data-change="st-write" data-id="${note.id}">${subjectOptions(note.subjectId)}</select></label></div>
      <div class="st-actions st-format" role="group" aria-label="Insert into note">
        <button class="btn quiet sm" data-act="st-insert" data-mode="check">${icon('tasks',16)} Checklist</button>
        <button class="btn quiet sm" data-act="st-insert" data-mode="definition">${icon('cards',16)} Definition</button>
        <button class="btn quiet sm" data-act="st-insert" data-mode="heading">Heading</button>
        <button class="btn quiet sm" data-act="st-insert" data-mode="strong"><strong>Bold</strong></button>
      </div>
      <textarea class="input" name="body" rows="12" aria-label="Note text" placeholder="Write your notes…" data-input="st-write" data-id="${note.id}">${note.body}</textarea>
      <p class="st-hint">Your changes save as you type. Write “Term :: Definition” on separate lines to make flashcards.</p>
    </div>`:html`<article class="sheet st-paper st-written">${content}</article>
      <div class="st-actions st-note-tools">
        ${pending.length || linked.length ? html`<button class="btn" data-act="st-note-plan" data-id="${note.id}">${icon('tasks',17)}${pending.length?'Plan checklist':'Linked homework'}</button>`:''}
        ${noteDefinitions(note.body).length?html`<button class="btn" data-act="st-note-cards" data-id="${note.id}">${icon('cards',17)} Make flashcards</button>`:''}
        ${studyTimer(note.subjectId)}
      </div>`}
  </div>`;
}
function startWriting(note,isNew) {
  writing={id:note.id,newPage:isNew,original:JSON.stringify(note),draft:structuredClone(note),last:0};
  if(isNew)go(studyPath('note',note.id));else requestRender();
  requestAnimationFrame(()=>document.querySelector('.st-note-edit [name="'+(isNew?'title':'body')+'"]')?.focus({preventScroll:true}));
}
ACT['new-note']=el=>startWriting({id:uid(),subjectId:el.dataset.subject||'',title:'',body:'',pinned:false,updatedAt:Date.now()},true);
ACT['st-note-edit']=el=>{
  const note=byId(state.notes,el.dataset.id);
  if(writing?.id===el.dataset.id) {
    writing=null;
    if(!note) go('study');else requestRender();
  } else if(note) startWriting(note,false);
};
ON.input['st-write']=ON.change['st-write']=el=>{
  if(writing?.id!==el.dataset.id)return;
  const current=byId(state.notes,writing.id);
  if((!current && !writing.newPage) || (current && writing.original!==JSON.stringify(current))) {
    // The user may have typed at the exact instant another tab saved.
    // Keep both versions, never replace the other tab's work.
    const copy={...writing.draft,[el.name]:el.value,id:uid(),updatedAt:Date.now()};
    copy.title=noteName(copy)+' (copy)';
    delete copy.focusKey; delete copy.lessonKey;
    commit(s=>s.notes.push(copy));
    startWriting(copy,true);
    writing.newPage=false;
    toast('This note changed elsewhere. Your edits are in a copy.');
    return;
  }
  const previous=writing.draft.body;
  const next={...writing.draft,[el.name]:el.value,updatedAt:Date.now()};
  if(!current && !next.title.trim() && !next.body.trim()) {writing.draft=next;return;}
  commit(s=>{
    if(current) Object.assign(current,next);else s.notes.push(next);
    if(el.name==='body')updateNoteTasks(s,current||next,previous);
  },{noUndo:!!current && !!writing.last && next.updatedAt-writing.last<1500});
  writing.newPage=false;
  writing.last=next.updatedAt;
  writing.draft={...(current||next)};
  writing.original=JSON.stringify(current||next);
};
ACT['st-note-check']=el=>{
  const key=el.dataset.id, at=key.lastIndexOf('/');
  const note=byId(state.notes,key.slice(0,at));
  if(!note)return;
  const row=noteChecklist(note.body).find(r=>r.line===+key.slice(at+1));
  if(row && !row.done) animateTick(key);
  if(row) commit(s=>{
    const old=note.body;
    note.body=noteCheckBody(old,[row],!row.done);
    note.updatedAt=Date.now();
    updateNoteTasks(s,note,old);
  });
};
ACT['st-note-cards']=el=>{
  const n=byId(state.notes,el.dataset.id);
  if(n) editDeck(null,n.subjectId,noteDefinitions(n.body));
};
ACT['st-note-menu']=el=>{
  const n=byId(state.notes,el.dataset.id);
  if(!n)return;
  openMenu(el,[
    {icon:'pin',label:n.pinned?'Unpin':'Pin note',fn:()=>commit(()=>{n.pinned=!n.pinned;})},
    {icon:'trash',label:'Delete note',danger:true,fn:()=>studyDelete('notes',n.id,'Note')}
  ]);
};

/* Turning a checklist into homework is explicit. Duplicate wording within a
   note shares one task. Other notes and unlinked homework keep their identity. */
function noteFollowups(note) {
  const linked=state.tasks.filter(t=>t.sourceNoteId===note.id);
  const assigned=new Set(linked.map(t=>t.sourceNoteText));
  const pending=[...new Set(noteChecklist(note.body)
    .filter(c=>c.text && !c.done && !assigned.has(c.text)).map(c=>c.text))];
  return {linked,pending};
}
ACT['st-note-plan']=el=>{
  const note=byId(state.notes,el.dataset.id);
  if(!note)return;
  const {linked,pending}=noteFollowups(note);
  const source=[note.subjectId,note.projectId,note.body];
  const today=todayStr(), tomorrow=addDays(today,1);
  const after=isYmd(note.lessonDate) && note.lessonDate>today?note.lessonDate:today;
  const next=nextLessonDate(note.subjectId,after);
  const days=[[today,'Today']];
  if(next!==tomorrow)days.push([tomorrow,'Tomorrow']);
  if(next)days.push([next,'Next class, '+fmtDate(next,{weekday:'short',day:'numeric',month:'short'})]);
  days.push(['','No date']);
  const existing = due=>new Set(state.tasks
    .filter(t=>(t.due||'')===due && (t.subjectId||'')===(note.subjectId||'') && isOpen(t))
    .map(t=>t.title.trim()));
  openModal({
    title:pending.length?'Plan checklist':'Linked homework',cls:'st-form st-plan',
    body:html`<div class="st-line"><b>${noteName(note)}</b>${studyGlyph(note.subjectId)}</div>
      ${pending.length ? html`<label class="field"><span>Due date <small>optional</small></span>
        <input type="date" name="due" value="${next}" class="input"></label>
        <div class="st-actions">${days.map(([d,label])=>html`<button type="button" class="pill" data-date="${d}">${label}</button>`)}</div>
        <fieldset class="st-pick"><legend>Choose homework</legend>
          ${pending.map((line,i)=>html`<label class="check"><input name="item" type="checkbox" value="${i}" checked>
            <span>${line}<small hidden></small></span></label>`)}
        </fieldset>
        <p class="small muted">Checking off an item here or in Today updates both. Repeated lines share one task.</p>`:''}
      ${linked.length ? html`<section class="st-linked">
        <h3 class="h3">Already in your planner</h3>
        ${linked.map(t=>html`<button type="button" class="st-line" data-linked="${t.id}">
          ${icon(isOpen(t)?'tasks':'check',17)}<span>${t.title}<small>${isOpen(t)?studyDate(t.due):'Done'}</small></span>${icon('right',16)}</button>`)}
      </section>`:''}`,
    foot:html`<span class="left small muted" role="status" data-count></span>
      <button type="button" class="btn quiet" data-close>${pending.length?'Cancel':'Done'}</button>
      ${pending.length?html`<button class="btn primary" type="submit">Add homework</button>`:''}`,
    onMount:(root,entry)=>{
      for(const btn of $$('[data-linked]',root))btn.onclick=()=>{
        closeModal(entry);openHomework(btn.dataset.linked);
      };
      if(!pending.length)return;
      const due=$('[name=due]',root);
      const update=()=>{
        const taken=existing(due.value);
        let count=0;
        for(const input of $$('[name=item]',root)) {
          const duplicate=taken.has(pending[input.value]);
          input.disabled=duplicate;
          const message=$('small',input.parentElement);
          message.hidden=!duplicate;
          message.textContent=duplicate?due.value?'Already planned for this date':'Already in undated homework':'';
          if(input.checked && !duplicate)count++;
        }
        for(const btn of $$('[data-date]',root))btn.setAttribute('aria-pressed',String(due.value===btn.dataset.date));
        $('[data-count]',root).textContent=count+' selected';
        $('[type=submit]',root).disabled=!count;
      };
      for(const btn of $$('[data-date]',root))btn.onclick=()=>{due.value=btn.dataset.date;update();};
      root.addEventListener('change',update);
      update();
    },
    onSubmit:(data,form)=>{
      if(!pending.length)return;
      const current=byId(state.notes,note.id);
      if(!current || [current.subjectId,current.projectId,current.body].some((v,i)=>v!==source[i])) {
        toast('The note changed. Close and reopen the checklist.');return false;
      }
      if(!form.reportValidity())return false;
      if(data.due && (!isYmd(data.due) || ymd(pd(data.due))!==data.due)){
        toast('Choose a valid date or select No date.');return false;
      }
      const available=new Set(noteFollowups(current).pending),taken=existing(data.due);
      const chosen=$$('[name=item]:checked:enabled',form).map(input=>pending[input.value]);
      if(!chosen.length || chosen.some(line=>!available.has(line) || taken.has(line))) {
        toast('Homework changed. Close and reopen the checklist.');return false;
      }
      const rows=chosen.map(line=>newTask({title:line,subjectId:current.subjectId||'',projectId:current.projectId||'',
        due:data.due,sourceNoteId:current.id,sourceNoteText:line}));
      commit(s=>s.tasks.push(...rows));
      toastUndo(nt(rows.length,'task','tasks')+' added'+(data.due?' for '+fmtDate(data.due):' without a date'));
    }
  });
};

/* Format selected lines or insert a new line. Everything goes through the
   ordinary input event, including linked checkboxes, backups and undo. */
ACT['st-insert']=el=>{
  const area=$('.st-note-edit textarea');
  if(!area || !writing)return;
  const {selectionStart:start,selectionEnd:end,value}=area;
  const first=value.lastIndexOf('\n',start-1)+1;
  const mode=el.dataset.mode;
  let left=start,right=end,insert='',before=0,after=0;
  if(mode==='definition'){
    const term=value.slice(start,end).trim();
    const prefix=start!==first?'\n':'';
    insert=prefix+(term||'Term')+' :: Definition';
    if(end<value.length && value[end]!=='\n')insert+='\n';
    before=term?prefix.length+term.length+4:prefix.length;
    after=before+(term?'Definition':'Term').length;
  } else if(mode==='strong'){
    const text=value.slice(start,end)||'Important';
    insert='**'+text+'**';
    before=2;after=before+text.length;
  } else {
    left=first;
    const prefix=mode==='heading'?'# ':'- [ ] ';
    const lines=value.slice(first,end).split('\n');
    const unstyle=lines.every(s=>s.startsWith(prefix));
    insert=lines.map(s=>unstyle?s.slice(prefix.length):prefix+s.replace(/^(?:#{1,3} |[-*] (?:\[[ xX]\] )?)/,'')).join('\n');
    before=after=insert.length;
  }
  area.focus({preventScroll:true});
  area.setRangeText(insert,left,right,'end');
  area.setSelectionRange(left+before,left+after);
  area.dispatchEvent(new Event('input',{bubbles:true}));
};

