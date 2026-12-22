'use strict';
/* ───────────── the study timer ─────────────
   It counts from timestamps, so it stays right through reloads, sleep and background tabs.
   Nobody has to build a queue: what is left for the next school day is the queue. */

const Focus = (() => {
  const LENGTHS = [15, 25, 45, 60];
  const SOUNDS = [['off', 'No sound'], ['rain', 'Rain'], ['waves', 'Waves'], ['brown', 'Deep noise'], ['white', 'White noise']];
  const tm = () => state.timer;
  const active = () => tm().status !== 'idle', running = () => tm().status === 'running', onBreak = () => active() && tm().mode !== 'focus';
  const elapsed = () => Math.max(0, tm().acc + (running() ? Date.now() - tm().segStart : 0));
  const left = () => Math.max(0, tm().total - elapsed());
  let pick = null;                                           // what is chosen while nothing is running
  let word = '';                                             // the last thing that happened, said once on the page
  let lock = null;                                           // keeps a phone's screen on while the page is open

  /* what is open for the next school day, highlighted work first */
  function queue(plan = Plan.today()) {
    const rows = plan.groups.filter(g => ['today', 'next', 'planned'].includes(g.id)).flatMap(g => g.rows);
    return rows.filter(r => r.kind === 'task').map(r => r.task).map((x, i) => [x, i]).sort((a, b) => isHot(b[0]) - isHot(a[0]) || a[1] - b[1]).map(x => x[0]);
  }
  // Offer the same next assignment as Today when opening the timer early.
  // Automatic handoff during a session stays inside the day's actual queue.
  function suggestions(plan = Plan.today()) {
    const tasks = queue(plan);
    if (tasks.length || plan.left) return tasks;
    const ahead = plan.groups.find(g => ['later','undated','late'].includes(g.id));
    return ahead ? ahead.rows.slice(0,3).map(r => r.task) : [];
  }
  const subjectNow = () => byId(state.tasks, tm().taskId)?.subjectId ?? tm().subjectId ?? '';
  const nameNow = () => subjName(subjectNow()) || byId(state.tasks, tm().taskId)?.title || 'Studying';

  /* minutes since the last switch go to whatever was being studied */
  function credit(s, upTo) {
    // Round the running total once. Rounding each subject independently
    // adds or loses minutes each time someone changes tasks.
    const x = s.timer, from = x.logged || 0;
    if (!x.flow && x.total) upTo = Math.min(upTo, x.total);
    const min = Math.max(0, Math.round(upTo / MIN) - Math.round(from / MIN)), at = (x.startedAt || Date.now()) + from;
    if (x.mode === 'focus' && min >= 1) s.sessions.push({ id: x.segmentId || uid(), date: ymd(new Date(at)), at, min, subjectId: byId(s.tasks, x.taskId)?.subjectId ?? x.subjectId ?? '', taskId: x.taskId || '', blockId: x.blockId || '', kind: 'focus', rating: 0 });
    x.logged = upTo;
    return x.mode === 'focus' ? min : 0;
  }
  const quiet = { noUndo: true };
  const IDLE = { status: 'idle', segmentId:'', mode: 'focus', acc: 0, total: 0, logged: 0, segStart: 0, blockId: '', queued: false, followQueue: false };

  function paperRunning() {
    const paper=typeof activeMockTest==='function' && activeMockTest();
    if(!paper)return false;
    openExamMock(byId(state.exams,paper.id));
    return true;
  }
  function start({ taskId = '', subjectId = '', minutes = 0, flow = null } = {}) {
    if (paperRunning()) return;
    const task = byId(state.tasks, taskId);
    if (active() && !onBreak()) { if (taskId !== tm().taskId || (!taskId && subjectId !== tm().subjectId)) change(taskId, subjectId); if (!running()) resume(); go('focus'); return; }
    const up = flow ?? !!tm().flow, len = minutes || state.settings.focusMin || 25;
    commit(s => Object.assign(s.timer, IDLE, { status: 'running', segmentId:uid(), flow: up, total: up ? 0 : len * MIN, segStart: Date.now(), startedAt: Date.now(), taskId: task ? task.id : '', subjectId: task ? task.subjectId : subjectId }), quiet);
    word = ''; pick = null; audio(); stayAwake(); go('focus');
  }
  function pause() { if (!running()) return; commit(s => { s.timer.acc = elapsed(); s.timer.status = 'paused'; }, quiet); audio(); stayAwake(); }
  function resume() { if (tm().status !== 'paused' || paperRunning()) return; commit(s => { s.timer.segStart = Date.now(); s.timer.status = 'running'; }, quiet); audio(); stayAwake(); }
  const toggle = () => (running() ? pause() : active() ? resume() : start(pick || {}));
  function more(min) { if (!active() || tm().flow) return; commit(s => { s.timer.total = Math.max(elapsed() + MIN, s.timer.total + min * MIN); }, quiet); paint(); }
  /* the clock keeps running, the minutes so far are saved for the work that is being left */
  function change(taskId, subjectId = '') {
    const was = nameNow(), task = byId(state.tasks, taskId); let min = 0;
    commit(s => { min = credit(s, elapsed()); Object.assign(s.timer, { segmentId:uid(), taskId: task ? task.id : '', subjectId: task ? task.subjectId : subjectId }); }, quiet);
    word = min ? `${min} min on ${was} saved.` : '';
  }
  function finish() {
    if (!active()) return;
    if (onBreak()) { commit(s => Object.assign(s.timer, IDLE), quiet); audio(); stayAwake(); return; }
    const was = nameNow(); let min = 0;
    commit(s => { min = credit(s, elapsed()); Object.assign(s.timer, IDLE); }, quiet);
    word = min ? `${min} min on ${was} saved.` : 'Less than a minute, so nothing was saved.';
    audio(); stayAwake(); paint();
  }
  function complete(silent) {
    const was = nameNow(), total = tm().total, whole = Math.round(total / MIN), long = ((tm().cycle || 0) + 1) % (state.settings.longEvery || 4) === 0;
    commit(s => { credit(s, total); Object.assign(s.timer, IDLE, { cycle: (s.timer.cycle || 0) + 1 }); }, quiet);
    saveNow();
    word = `${whole} min on ${was} saved.`;
    if (silent) { audio(); return; }
    Sound.chime(); tell('Time for a break', `${whole} minutes on ${was}.`);
    if (state.settings.autoBreak) commit(s => Object.assign(s.timer, { mode: long ? 'long' : 'short', status: 'running', flow: false, total: (long ? state.settings.longMin : state.settings.shortMin) * MIN, segStart: Date.now(), startedAt: Date.now() }), quiet);
    audio(); stayAwake(); paint();
    if (route.view !== 'focus') toast(`${whole} min on ${was} saved. Time for a break.`, { action: 'Open', onAction: () => go('focus') });
  }
  function breakOver(silent) {
    commit(s => Object.assign(s.timer, IDLE), quiet); word = ''; audio(); stayAwake(); paint();
    if (silent) return;
    const next = queue()[0], open = byId(state.tasks, tm().taskId), x = open && isOpen(open) ? open : next;
    Sound.soft(); tell('Break is over', x ? `Next: ${subjName(x.subjectId) || x.title}.` : 'Ready when you are.');
    if (route.view !== 'focus') toast('Break is over.', { action: x ? 'Start ' + (subjName(x.subjectId) || 'the next one') : 'Open', onAction: () => (x ? start({ taskId: x.id }) : go('focus')), ms: 9000 });
  }
  function tick() {
    if(!active())return;
    if (running() && !tm().flow && tm().total && elapsed() >= tm().total) { if (onBreak()) breakOver(); else complete(); return; }
    paint();
  }
  /* once at the start: a session that ran out while the app was closed still counts */
  function recover() {
    if (running() && typeof activeMockTest==='function' && activeMockTest()) pause();
    if (!running()) { if (active()) paint(); return; }
    if (tm().flow) { if (elapsed() > 5 * 60 * MIN) { commit(s => Object.assign(s.timer, IDLE), quiet); toast('The timer was left running for hours, so that time was not counted.'); } return; }
    if (elapsed() < tm().total) return;
    if (onBreak()) breakOver(true); else { const n = nameNow(), m = Math.round(tm().total / MIN); complete(true); toast(`Your last session finished while you were away. ${m} min on ${n} saved.`); }
  }

  /* ── what it looks and sounds like ── */
  function audio() { if (running() && tm().mode === 'focus' && state.settings.ambience !== 'off') Sound.play(state.settings.ambience, state.settings.volume); else Sound.stop(); }
  async function stayAwake() {
    try {
      if (running() && route.view === 'focus' && !document.hidden) lock = lock && !lock.released ? lock : await navigator.wakeLock?.request('screen');
      else if (lock) { const l = lock; lock = null; await l.release(); }
    } catch { /* not allowed on this device, the timer does not need it */ }
  }
  function tell(title, body) { try { if (state.settings.notify && document.hidden && 'Notification' in window && Notification.permission === 'granted') { const n = new Notification(title, { body, icon: 'icons/icon-192.png', tag: 'studyspace-timer' }); n.onclick = () => { window.focus(); go('focus'); n.close(); }; } } catch { /* shown on the page anyway */ } }
  function clock() {
    const s = Math.round((active() ? (tm().flow && !onBreak() ? elapsed() : left()) : (tm().flow ? 0 : (state.settings.focusMin || 25) * MIN)) / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s % 60);
  }
  const progress = () => (!active() ? 0 : tm().flow && !onBreak() ? (elapsed() % (60 * MIN)) / (60 * MIN) : clamp(elapsed() / (tm().total || 1), 0, 1));

  /* the paper bird crosses the page while the time passes */
  const WAY = 'M22 88 C 130 96 150 26 282 34 S 452 104 578 26';
  const sky = () => html`<svg class="fc-sky" viewBox="0 0 600 124" aria-hidden="true"><path class="fc-way" d="${WAY}"/><path class="fc-done" d="${WAY}" pathLength="100"/><g class="fc-bird"><svg class="bird" x="-31" y="-26" width="62" height="45" viewBox="0 8 58 42">${raw(BIRD_SHAPES)}</svg></g></svg>`;
  function paint() {
    const text = clock(), on = active();
    if(lock && route.view!=='focus')stayAwake();
    for (const el of $$('[data-clock]')) if (el.textContent !== text) el.textContent = text;
    const pill = $('#timer-pill');
    if (pill) { pill.hidden = !on || route.view === 'focus'; pill.classList.toggle('paused', on && !running()); pill.classList.toggle('rest', onBreak()); pill.setAttribute('aria-label', text+', '+(onBreak()?'break':running()?nameNow():'paused')+', open the timer'); }
    const way = $('.fc-way');
    if (way) {
      const p = progress(), len = way.getTotalLength(), a = way.getPointAtLength(len * p), b = way.getPointAtLength(Math.min(len, len * p + 6)), z = way.getPointAtLength(Math.max(0, len * p - 6));
      $('.fc-done').style.strokeDasharray = `${(p * 100).toFixed(2)} 200`;
      $('.fc-bird').setAttribute('transform', `translate(${a.x.toFixed(1)} ${a.y.toFixed(1)}) rotate(${(Math.atan2(b.y - z.y, b.x - z.x) * 40).toFixed(1)})`);
    }
    if (on) document.title = `${text} ${onBreak() ? 'Break' : nameNow()} – Studyspace`;
  }

  /* ── the page ── */
  const back = html`<a class="back" href="#/today">${icon('left', 16)}Today</a>`;
  function job(x) {
    const links = linksIn(x.title + '\n' + (x.notes || ''));
    return html`<section class="sheet fc-job" data-key="job-${x.id}">
      <div class="hw ${isOpen(x) ? '' : 'done'}"><div class="fc-what"><p class="fc-sub" style="--c:${subjColor(x.subjectId)}"><i class="dot"></i>${subjName(x.subjectId) || 'Homework'}${Plan.taskDate(x) ? html`<span>${relDay(Plan.taskDate(x))}</span>` : ''}</p><h2>${x.title}</h2></div>${tickBox(!isOpen(x), { act: 'focus-tick', id: x.id, label: x.title })}</div>
      ${x.notes ? html`<div class="fc-notes">${x.notes}</div>` : ''}
      ${links.length ? html`<p class="hw-links">${links.map(u => html`<a href="${u}" target="_blank" rel="noopener noreferrer">${icon('link', 16)}<span class="trunc">${u.replace(/^https?:\/\/(www\.)?/, '')}</span></a>`)}</p>` : ''}
      ${(x.steps || []).length ? html`<ul class="fc-steps">${x.steps.map(s => html`<li class="hw ${s.done ? 'done' : ''}" data-key="st-${s.id}"><span class="hw-text"><span>${s.title}</span></span>${tickBox(s.done, { act: 'focus-step', id: s.id, label: s.title })}</li>`)}</ul>` : ''}
      <button type="button" class="linkbtn fc-edit" data-act="open-hw" data-id="${x.id}">${x.notes || (x.steps || []).length ? 'Change' : 'Add details or steps'}</button></section>`;
  }
  /* One working note per assignment, subject or untitled session. Use the
     same keys as earlier Studyspace notes, so open work follows an upgrade. */
  function padContext() {
    const task = byId(state.tasks, tm().taskId), subjectId = subjectNow();
    const key = task ? 'task-' + task.id : subjectId ? 'subject-' + subjectId : 'general';
    return { task, subjectId, key, note: state.notes.find(n => n.focusKey === key) };
  }
  function workingPad() {
    const { task, key, note } = padContext();
    return html`<details class="sheet fold fc-pad" data-key="workpad-${key}">
      <summary>${icon('note',18)}${task?'Homework notes':'Study notes'}</summary>
      <div>
        <textarea class="input" data-input="focus-pad" data-context="${key}" rows="5"
          aria-label="Study notes" placeholder="Jot down a question, work through a problem or write what you remember.">${note?.body || ''}</textarea>
        <div class="fc-pad-actions">
          ${note ? html`<a class="link" href="#/${studyPath('note',note.id)}">Open in Study ${icon('right',15)}</a>
            <button class="linkbtn" type="button" data-act="focus-new-page">New page</button>` :
            html`<span class="small soft">Your writing saves as a note in Study.</span>`}
        </div>
      </div></details>`;
  }
  const padEdits = new WeakMap();
  document.addEventListener('focusin', e => {
    const el = e.target;
    if (el.dataset?.input === 'focus-pad') {
      const { note } = padContext();
      padEdits.set(el, { id:note?.id, body:el.value, last:0 });
    }
  });
  ON.input['focus-pad'] = el => {
    const { task, key, subjectId, note } = padContext();
    if (el.dataset.context !== key || (!note && !el.value.trim())) return;
    const previous = padEdits.get(el), now = Date.now();
    const collision = previous && (previous.id !== note?.id || previous.body !== (note?.body || ''));
    const activeNote = !collision && note;
    const title = (task?.title || subjName(subjectId) || 'Study notes').slice(0,145) + ' · ' + fmtDate(todayStr());
    const out = activeNote || {id:uid(), title:collision?title+' (copy)':title, body:'', pinned:false, subjectId, focusKey:key};
    commit(s => {
      if (collision && note) delete note.focusKey;
      if (!activeNote) s.notes.push(out);
      const before = out.body;
      out.body = el.value; out.updatedAt = now;
      updateNoteTasks(s, out, before);
    }, {noUndo:!!activeNote && !!previous && now - previous.last < 1500});
    padEdits.set(el, { id:out.id, body:out.body, last:now });
    if (collision) toast('This note changed elsewhere. Your edits are in a copy.');
  };
  ACT['focus-new-page'] = () => {
    const {note} = padContext();
    if (!note) return;
    commit(() => { delete note.focusKey; });
    toastUndo('The previous page is saved in Study.');
    requestAnimationFrame(() => $('.fc-pad textarea')?.focus());
  };

  const nextList = (list, title) => (list.length ? html`<section class="block" data-key="fc-next"><div class="block-head"><h2>${title}</h2></div><div class="sheet rows">${list.map(x => html`<button type="button" class="row" data-act="focus-start" data-task="${x.id}" data-key="n-${x.id}" style="--c:${subjColor(x.subjectId)}"><span class="row-main"><span class="row-title"><i class="dot"></i> ${subjName(x.subjectId) || x.title}</span><span class="row-sub">${[subjName(x.subjectId) ? x.title : '', x.est ? 'about ' + fmtDur(x.est) : ''].filter(Boolean).join(', ')}</span></span>${icon('play', 18)}</button>`)}</div></section>` : '');
  const sounds = () => html`<div class="fc-sound"><div class="pills" role="group" aria-label="Sound while you study">${SOUNDS.map(([k, n]) => html`<button type="button" class="pill" data-act="focus-sound" data-k="${k}" aria-pressed="${String(state.settings.ambience === k)}">${n}</button>`)}</div>
      ${state.settings.ambience !== 'off' ? html`<label class="fc-volume">${icon('volume', 18)}<input type="range" min="0.05" max="1" step="0.05" value="${state.settings.volume}" data-input="focus-volume" aria-label="Volume"></label>` : ''}</div>`;
  function spent() {
    const today = todayStr(), list = sessionsOn(today).slice().sort((a, b) => b.at - a.at), week = focusMinRange(weekStart(today), today);
    return html`<section class="block" data-key="fc-spent"><div class="block-head"><h2>${list.length ? fmtDur(sum(list, x => x.min)) + ' today' : 'Study time'}</h2><button type="button" class="linkbtn" data-act="focus-log">Add by hand</button></div>
      ${state.settings.dailyGoal ? html`<div class="fc-goal"><p class="small soft">${sum(list,x=>x.min)} of ${state.settings.dailyGoal} minutes today</p>
        <progress max="${state.settings.dailyGoal}" value="${sum(list,x=>x.min)}" aria-label="Daily study goal"></progress></div>`:''}
      ${list.length ? html`<div class="sheet rows">${list.map(x => html`<div class="row" data-key="s-${x.id}" style="--c:${subjColor(x.subjectId)}"><span class="row-main"><span class="row-title"><i class="dot"></i> ${subjName(x.subjectId) || 'Studying'}</span><span class="row-sub">${byId(state.tasks, x.taskId)?.title || ''}</span></span><span class="row-end"><span class="soft num">${fmtDur(x.min)}</span><button type="button" class="btn icon quiet sm" data-act="focus-drop" data-id="${x.id}" aria-label="Remove ${fmtDur(x.min)} ${subjName(x.subjectId)}">${icon('x', 16)}</button></span></div>`)}</div>` : html`<p class="soft">Nothing yet today. Every session you finish is added up here, by subject.</p>`}
      ${week ? html`<p class="fc-week"><a class="link" href="#/week/review">${fmtDur(week)} this week</a></p>` : ''}</section>`;
  }

  function idle() {
    if(pick?.taskId && !state.tasks.some(x=>x.id===pick.taskId && isOpen(x)))pick=null;
    if(pick?.subjectId && !subjectOf(pick.subjectId))pick=null;
    const list = suggestions(), chosen = byId(state.tasks, pick?.taskId) || (pick ? null : list[0]), sid = pick && !pick.taskId ? pick.subjectId : '';
    const len = tm().flow ? 0 : state.settings.focusMin, custom = len && !LENGTHS.includes(len);
    const primary=chosen && !list.slice(0,3).includes(chosen)?[chosen,...list.filter(t=>t!==chosen)]:list;
    const display=primary.slice(0,3);
    const all=state.tasks.filter(isOpen).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
    const button=html`<button type="button" class="btn primary fc-go" data-act="focus-go">${icon('play',18)}
      ${len?'Start '+len+' min':'Start counting'}${chosen && subjName(chosen.subjectId)?' of '+subjName(chosen.subjectId):sid?' of '+subjName(sid):''}</button>`;
    return html`${back}<div class="page-head"><div><h1>Study timer</h1>${word ? html`<p class="sub" role="status">${word}</p>` : ''}</div></div>
      <div class="split"><div class="fc-setup">
        ${button}
        <section class="block"><div class="block-head"><h2>${all.length || state.subjects.length?'What are you working on?':'Start a study session'}</h2></div>
          ${!all.length && !state.subjects.length?html`<p class="soft">Choose a timer or count up. You can use the timer without adding homework first.</p>`:''}
          ${display.length ? html`<div class="sheet rows fc-pick" role="group" aria-label="Homework">${display.map(x => html`<button type="button" class="row" data-act="focus-pick" data-task="${x.id}" aria-pressed="${String(x === chosen)}" data-key="p-${x.id}" style="--c:${subjColor(x.subjectId)}"><span class="row-main"><span class="row-title"><i class="dot"></i> ${subjName(x.subjectId) || x.title}</span><span class="row-sub">${[subjName(x.subjectId) ? x.title : '', Plan.taskDate(x) ? relDayIn(Plan.taskDate(x)) : ''].filter(Boolean).join(', ')}</span></span><i class="fc-radio"></i></button>`)}</div>` : ''}
          ${all.length>display.length?html`<label class="field fc-more"><span class="sr-only">Choose any homework</span>
            <select class="select" data-change="focus-any">${options([['','Choose other homework…'],...all.map(x=>[x.id,studyMeta([subjName(x.subjectId),x.title])])],'')}</select></label>`:''}
          ${state.subjects.length?html`<details class="fold fc-choose" ${sid || !all.length?raw('open'):''}>
            <summary>${sid?subjName(sid):display.length?'Or choose a subject':'Choose a subject'}</summary>
            <div class="pills">${state.subjects.map(s=>html`<button type="button" class="pill" style="--c:${s.color}" data-act="focus-pick" data-subject="${s.id}" aria-pressed="${String(sid===s.id)}"><i class="dot"></i>${s.shortName||s.name}</button>`)}</div></details>`:''}
          ${display.length?html`<button type="button" class="linkbtn fc-free" data-act="focus-free" aria-pressed="${String(!!pick && !pick.taskId && !sid)}">${!chosen && !sid?'General study selected':'Study without an assignment'}</button>`:''}
        </section>
        <section class="block"><div class="block-head"><h2>How long?</h2></div>
          <div class="pills" role="group" aria-label="Length">${LENGTHS.map(n => html`<button type="button" class="pill" data-act="focus-length" data-n="${n}" aria-pressed="${String(len === n)}">${n === 60 ? '1 hour' : n + ' min'}</button>`)}<button type="button" class="pill" data-act="focus-length" data-n="0" aria-pressed="${String(!len)}">Count up</button><button type="button" class="pill add" data-act="focus-own">${custom ? len + ' min' : 'Other'}</button></div></section>
        <section class="block"><div class="block-head"><h2>Sound</h2></div>${sounds()}</section>
      </div><aside>${spent()}
        <section class="block fc-prefs"><label class="check"><span class="switch"><input type="checkbox" ${state.settings.autoBreak ? raw('checked') : ''} data-change="focus-pref" data-k="autoBreak"><i></i></span><span>Break of ${state.settings.shortMin} minutes after each session</span></label>
          <label class="check"><span class="switch"><input type="checkbox" ${state.settings.sound ? raw('checked') : ''} data-change="focus-pref" data-k="sound"><i></i></span><span>Ring when the time is up</span></label>
          ${'Notification' in window ? html`<label class="check"><span class="switch"><input type="checkbox" ${state.settings.notify && Notification.permission === 'granted' ? raw('checked') : ''} data-change="focus-pref" data-k="notify"><i></i></span><span>Notify me in other tabs</span></label>` : ''}</section></aside></div>`;
  }
  function live() {
    const rest = onBreak(), x = byId(state.tasks, tm().taskId), list = queue().filter(y => y !== x), done = x && !isOpen(x);
    return html`<div class="fc-live ${rest ? 'rest' : ''} ${running() ? '' : 'paused'}">
      ${back}
      <div class="fc-face"><h1 class="sr-only">${rest ? 'Break' : 'Studying ' + nameNow()}</h1>
        ${sky()}
        <div class="fc-clock num" data-clock role="timer" aria-label="Time">${clock()}</div>
        <p class="fc-word" role="status">${rest ? `Break. ${word}` : !running() ? 'Paused' : word || (x ? '' : nameNow())}</p>
        <div class="fc-ctl"><button type="button" class="btn primary" data-act="focus-toggle">${icon(running() ? 'pause' : 'play', 18)}${running() ? 'Pause' : 'Go on'}</button>
          ${tm().flow && !rest ? '' : html`<button type="button" class="btn" data-act="focus-more">5 min more</button>`}
          <button type="button" class="btn quiet" data-act="focus-finish">${rest ? 'Skip the break' : 'Finish'}</button></div></div>
      ${x ? job(x) : ''}
      ${rest ? '' : workingPad()}
      ${nextList(list.slice(0, 6), done || rest ? 'Next' : 'After this')}
      ${rest ? '' : html`<section class="block" data-key="fc-sounds">${sounds()}</section>`}</div>`;
  }
  function render() {
    if (active()) return live();
    return idle();
  }
  function after() { paint(); stayAwake(); }

  /* a finished homework hands the running clock to the next one */
  ACT['focus-tick'] = el => {
    const x = byId(state.tasks, el.dataset.id); if (!x) return;
    if (!isOpen(x)) { toggleTask(x.id, false); return; }
    animateTick(x.id); toggleTask(x.id, true);
    setTimeout(() => {
      if (!active() || onBreak() || tm().taskId !== x.id || isOpen(byId(state.tasks, x.id) || x)) return;
      const next=queue()[0];
      if (next) { change(next.id); word = `${subjName(x.subjectId) || 'That one'} is done. Now ${subjName(next.subjectId) || 'the next one'}.`; requestRender(); }
      else { finish(); word = `Assignment complete. ${word}`; Sound.chime(); requestRender(); }
    }, 900);
  };
  ACT['focus-step'] = el => { const x = byId(state.tasks, tm().taskId); if (!x || !byId(x.steps || [], el.dataset.id)) return; animateTick(el.dataset.id); commit(s => { const st = byId(byId(s.tasks, x.id).steps, el.dataset.id); st.done = !st.done; }); };
  ACT['focus-start'] = el => { const { task = '', subject = '', exam = '' } = el.dataset; start({ taskId: task, subjectId: subject || byId(state.exams, exam)?.subjectId || '' }); };
  ACT['focus-go'] = () => { const first = suggestions()[0]; start(pick || (first ? { taskId: first.id } : {})); };
  ON.change['focus-any']=el=>{if(el.value){pick={taskId:el.value};el.value='';requestRender();}};
  ACT['focus-free']=()=>{pick={subjectId:''};requestRender();};
  ACT['focus-pick'] = el => { const { task = '', subject = '' } = el.dataset; pick = task ? { taskId: task } : pick?.subjectId === subject ? null : { subjectId: subject }; requestRender(); };
  ACT['focus-length'] = el => { const n = +el.dataset.n; commit(s => { s.timer.flow = !n; if (n) s.settings.focusMin = n; }, quiet); };
  ACT['focus-own'] = () => openModal({
    title: 'How long?', cls: 'narrow',
    body: html`<div class="fields"><label class="field"><span>Study, minutes</span><input class="input num" type="number" name="focus" min="1" max="240" value="${state.settings.focusMin}" required autofocus></label><label class="field"><span>Break, minutes</span><input class="input num" type="number" name="short" min="1" max="60" value="${state.settings.shortMin}" required></label></div>
      <div class="fields"><label class="field"><span>Long break, minutes</span><input class="input num" type="number" name="long" min="1" max="120" value="${state.settings.longMin}" required></label><label class="field"><span>Long break after</span><input class="input num" type="number" name="every" min="2" max="12" value="${state.settings.longEvery}" required><small>sessions</small></label></div>`,
    foot: html`<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Save</button>`,
    onSubmit: (d,f) => { if(!f.reportValidity())return false;commit(s => { Object.assign(s.settings, { focusMin: clamp(Math.round(+d.focus) || 25, 1, 240), shortMin: clamp(Math.round(+d.short) || 5, 1, 60), longMin: clamp(Math.round(+d.long) || 15, 1, 120), longEvery: clamp(Math.round(+d.every) || 4, 2, 12) }); s.timer.flow = false; }, quiet); },
  });
  ACT['focus-toggle'] = toggle;
  ACT['focus-more'] = () => more(5);
  ACT['focus-finish'] = finish;
  ACT['focus-sound'] = el => { commit(s => { s.settings.ambience = el.dataset.k; }, quiet); if (running() && tm().mode === 'focus') audio(); else if (el.dataset.k !== 'off') { Sound.play(el.dataset.k, state.settings.volume); setTimeout(audio, 2600); } else Sound.stop(); };
  ON.input['focus-volume'] = el => { state.settings.volume = +el.value; Sound.setVolume(+el.value); clearTimeout(el._t); el._t = setTimeout(() => commit(s => { s.settings.volume = +el.value; }, quiet), 300); };
  ON.change['focus-pref'] = async el => {
    const { k } = el.dataset; let v = el.checked;
    if (k === 'notify' && v && Notification.permission !== 'granted') { v = await Notification.requestPermission().catch(() => 'denied') === 'granted'; if (!v) toast('Notifications are blocked in this browser’s settings.'); }
    commit(s => { s.settings[k] = v; }, quiet);
  };
  ACT['focus-drop'] = el => { commit(s => { s.sessions = s.sessions.filter(x => x.id !== el.dataset.id); }); toastUndo('Time removed'); };
  ACT['focus-log'] = () => openModal({
    title: 'Add study time', cls: 'narrow',
    body: html`<label class="field"><span>Subject</span><select class="select" name="subjectId">${subjectOptions(pick?.subjectId || '', 'No subject')}</select></label>
      <div class="fields"><label class="field"><span>Minutes</span><input class="input num" type="number" name="min" min="1" max="720" value="30" required autofocus></label><label class="field"><span>Day</span><input class="input" type="date" name="date" value="${todayStr()}" max="${todayStr()}" required></label></div>`,
    foot: html`<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Add</button>`,
    onSubmit: (d,f) => { if(!f.reportValidity())return false;const min = Math.round(+d.min); if (!(min >= 1 && min <= 720) || !isYmd(d.date) || d.date > todayStr()) return false; commit(s => { s.sessions.push({ id: uid(), date: d.date, at: d.date === todayStr() ? Date.now() : pd(d.date).getTime(), min, subjectId: d.subjectId, taskId: '', blockId: '', kind: 'focus', rating: 0 }); }); toastUndo(`${fmtDur(min)} added`); },
  });

  setInterval(tick, 500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); stayAwake(); } });
  const reset=()=>{pick=null;word='';Sound.stop();if(lock){const held=lock;lock=null;held.release().catch(()=>{});}};
  return { reset, active, running, onBreak, start, pause, resume, toggle, finish, recover, queue, suggestions, paint, clock, nameNow, render, after };
})();
VIEWS.focus = { title: 'Study timer', render: () => Focus.render(), after: () => Focus.after() };
