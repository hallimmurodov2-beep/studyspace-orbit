'use strict';
/* The queue belongs to the device running the timer. Build it explicitly,
   credit actual minutes, and leave calendar reservations and deadlines alone. */
function focusQueue(s = state) {
  const tasks = new Map(s.tasks.filter(isOpen).map(t=>[t.id,t])), seen = new Set();
  const rows = Array.isArray(s.timer.queue) ? s.timer.queue : [];
  return rows.filter(row=>{
    if (!tasks.has(row?.taskId) || !Number.isInteger(row.minutes) || row.minutes<1 ||
        row.minutes>180 || seen.has(row.taskId)) return false;
    seen.add(row.taskId);
    return true;
  }).map(({taskId,minutes})=>({taskId,minutes}));
}
function creditQueue(s, minutes) {
  const tm = s.timer;
  if (!tm.queued || !minutes) return;
  tm.queue = focusQueue(s).map(row=>row.taskId===tm.taskId ?
    {...row,minutes:row.minutes-minutes} : row).filter(row=>row.minutes>0);
  tm.queued = false;
}
// Carry the next assignment through both automatic and manual breaks. Explicit
// changes to the duration or task leave the queue available for later.
function primeQueue(s) {
  const tm = s.timer;
  if (!tm.followQueue || (tm.mode==='focus' && tm.status!=='idle')) return;
  const row = focusQueue(s)[0];
  Object.assign(tm, {
    followQueue:!!row, taskId:row?.taskId || '',
    subjectId:row ? byId(s.tasks,row.taskId).subjectId || '' : '',
  });
  if (tm.mode==='focus') tm.total = row ? row.minutes*MIN : 0;
}
function nextInQueue() {
  const queue = focusQueue();
  if (!queue.length) { toast('Choose a task for your queue.'); return; }
  const {taskId, minutes} = queue[0];
  const block = plateBlocks(agendaOn(todayStr()), nowMin()).get(taskId);
  const blockId = block && toMin(block.start)<=nowMin() && nowMin()<toMin(block.end) ? block.id : '';
  Timer.requestFocus({taskId, minutes, flow:false, queued:true, blockId});
}
function queueHint(task) {
  const spent = sum(state.sessions,x=>x.taskId===task.id ? x.min : 0);
  return clamp(Math.min(state.settings.focusMin,task.est>spent ? task.est-spent : Infinity),1,180);
}
function queueBanner() {
  const rows = focusQueue();
  if (!rows.length) return '';
  const running = Timer.active() && Timer.isFocus() && state.timer.queued;
  const next = rows.find(r=>!running || r.taskId!==state.timer.taskId);
  const task = next && byId(state.tasks,next.taskId);
  return html`<section class="queue-banner" data-key="queue-banner">
    <button class="queue-label" data-act="edit-queue">
      ${icon('queue',20)}<span class="grow"><b>Study queue · ${nt(rows.length,'task','tasks')}</b>
      <small class="trunc">${task ? (running?'Next · ':'') + task.title + ' · '+fmtDur(next.minutes) : 'Last session in progress'}</small></span>${icon('edit',15)}
    </button>
    ${!running ? html`<button class="btn sm soft" data-act="start-queue">${icon('play',13)}${Timer.active()?'Switch':'Start'}</button>` : ''}
  </section>`;
}
function openQueue(addId) {
  const available = openTasks().slice().sort((a,b)=>taskScore(b)-taskScore(a));
  const byTask = new Map(available.map(t=>[t.id,t]));
  const before = JSON.stringify(focusQueue());
  const draft = focusQueue();
  const current = Timer.active() && Timer.isFocus() && state.timer.queued ? state.timer.taskId : '';
  function add(t) {
    if (t && !draft.some(r=>r.taskId===t.id)) draft.push({ taskId:t.id, minutes:queueHint(t) });
  }
  if (addId) add(byTask.get(addId));
  else if (!draft.length) todayAssignments().tasks.slice(0,3).forEach(add);
  openModal({
    title:'Study queue', cls:'queue-editor',
    body:html`<p class="muted small">Pick tasks in the order you want to study. Set minutes for each one. Your queue stays on this device.</p>
      <div data-queue-list></div>
      <div class="queue-heading"><h3 class="h3">Add a task</h3>
      <input type="search" aria-label="Find an open task" placeholder="Find a task…" class="input" data-queue-search></div>
      <div data-queue-options></div>`,
    foot:html`<span class="left queue-total" aria-live="polite"></span>
      <button type="submit" class="btn" value="save" data-queue-save>Save</button>
      <button type="submit" class="btn primary" value="start" data-queue-start>${icon('play',14)}Start</button>`,
    onMount: root => {
      const list = $('[data-queue-list]',root), options = $('[data-queue-options]',root);
      const find = $('[data-queue-search]',root);
      const save = $('[data-queue-save]',root), start = $('[data-queue-start]',root);
      function summarize() {
        const invalid = draft.some(x=>!Number.isInteger(x.minutes) || x.minutes<1 || x.minutes>180);
        $('.queue-total',root).textContent = invalid ? 'Use 1–180 min' : nt(draft.length,'task','tasks')+' · '+fmtDur(sum(draft,x=>x.minutes));
        save.disabled = invalid || (!draft.length && before==='[]');
        save.textContent = !draft.length && before!=='[]' ? 'Clear queue' : 'Save';
        start.disabled = invalid || !draft.length;
        start.hidden = Timer.active();
      }
      function choices() {
        const query = searchText(find.value.trim()), added = new Set(draft.map(x=>x.taskId));
        const matches = available.filter(t=>!added.has(t.id) && searchText([t.title,subjName(t.subjectId)].join(' ')).includes(query));
        options.innerHTML = matches.length ? matches.map(t=>html`<button type="button" data-queue-add="${t.id}">
          ${subjGlyph(t.subjectId,'sm')}<span class="grow">${t.title}<small>${[subjName(t.subjectId),t.due && 'Due '+relDay(t.due),fmtDur(queueHint(t))].filter(Boolean).join(' · ')}</small></span>${icon('plus',16)}
        </button>`).join('') : '<p class="small muted">'+(query?'No matching tasks.':available.length?'All open tasks added.':'Add an assignment in Tasks to get started.')+'</p>';
      }
      function draw() {
        list.innerHTML = draft.map((r,i)=>{
          const task = byTask.get(r.taskId), locked = r.taskId===current;
          const btn = (key,ic,desc,off) => html`<button type="button" class="btn icon sm ghost" aria-label="${desc} ${task.title}" data-move="${key}" ${off ? raw('disabled'):''}>${icon(ic,16)}</button>`;
          return html`<div class="queue-edit-row" data-index="${i}">
            <span class="queue-number">${i+1}</span><span class="grow">${task.title}
              <small>${locked?'In progress':subjName(task.subjectId)}</small></span>
            <label><input type="number" inputmode="numeric" min="1" max="180" value="${r.minutes}" required aria-label="Minutes for ${task.title}" ${locked ? raw('disabled'):''}> min</label>
            <span class="queue-moves">${btn('up','up','Move up',!i || locked || draft[i-1]?.taskId===current)}${btn('down','down','Move down',i===draft.length-1 || locked || draft[i+1]?.taskId===current)}${btn('remove','x','Remove',locked)}</span>
          </div>`;
        }).join('');
        choices(); summarize();
      }
      find.oninput = choices;
      find.onkeydown = e=>{if (e.key==='Enter') {e.preventDefault(); $('button',options)?.click();}};
      list.oninput = e=>{
        const row = draft[e.target.closest('[data-index]')?.dataset.index];
        if (row) {row.minutes=e.target.valueAsNumber; summarize();}
      };
      list.onclick = e=>{
        const button = e.target.closest('[data-move]'); if(!button) return;
        const i = +button.closest('[data-index]').dataset.index, key = button.dataset.move;
        const at = i+(key==='up'?-1:key==='down'?1:0);
        const [removed] = draft.splice(i,1);
        if (key!=='remove') draft.splice(at,0,removed);
        draw();
        const row = list.children[Math.min(at,draft.length-1)];
        (row && ($('[data-move="'+key+'"]:enabled',row)||$('button:enabled',row)) || find).focus({preventScroll:true});
      };
      options.onclick = e=>{
        const task = byTask.get(e.target.closest('[data-queue-add]')?.dataset.queueAdd);
        if (task) { add(task); find.value=''; draw(); $('input',list.lastElementChild).focus(); }
      };
      draw();
    },
    onSubmit: (_d,form,button) => {
      if (!form.reportValidity() || draft.some(r=>!Number.isInteger(r.minutes) || r.minutes<1 || r.minutes>180)) return false;
      if (JSON.stringify(focusQueue())!==before || draft.some(x=>!state.tasks.some(t=>t.id===x.taskId&&isOpen(t)))) {
        toast('Your tasks changed. Reopen the queue to refresh it.'); return false;
      }
      commit(s=>{s.timer.queue=draft;primeQueue(s);},{noUndo:true});
      if (button?.value==='start' && draft.length && !Timer.active()) nextInQueue();
      else toast(draft.length?'Study queue saved':'Study queue cleared');
    }
  });
}
ACT['edit-queue'] = el => openQueue(el.dataset.id);
ACT['start-queue'] = () => nextInQueue();
