'use strict';
/* ───────────── Focus: timer, ambience, zen mode ───────────── */

function timerRing(size, stroke) {
  const r = (size - stroke) / 2 - 6, c = 2 * Math.PI * r, p = Timer.progress();
  const isBreak = state.timer.mode !== 'focus';
  // The scale stays static. Only the arc and hand update while timing.
  return html`<svg class="timer-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--dial-track)" stroke-width="${stroke}"/>
    <g fill="none">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r - 16}" stroke="var(--line-2)" pathLength="60" stroke-dasharray=".10 .90" stroke-width="4"/>
      <g transform="translate(${size / 2} ${size / 2})" stroke="var(--dial-mark)" stroke-width="2">
        ${Array.from({ length: 12 }, (_, i) => html`<path d="M ${r - 22} 0 h 8" transform="rotate(${i * 30})"/>`)}
      </g>
    </g>
    <circle data-timer-ring data-c="${c.toFixed(1)}" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${isBreak ? 'var(--ok)' : 'url(#orbitGrad)'}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" class="focus-progress" style="stroke-dashoffset:${(c * (1 - p)).toFixed(1)}"/>
    <g data-timer-dot style="transform-origin:50% 50%;transform:rotate(${(p * 360).toFixed(2)}deg)"><circle cx="${size / 2 + r}" cy="${size / 2}" r="${stroke / 2 + 3}" fill="#fff" stroke="${isBreak ? 'var(--ok)' : 'var(--accent)'}" stroke-width="3"/></g>
  </svg>`;
}

function focusControls() {
  const tm = state.timer, st = tm.status, isBreak = tm.mode !== 'focus';
  const label = st === 'running' ? 'Pause' : st === 'paused' ? 'Resume' : isBreak ? 'Start break' : tm.flow ? 'Start flow' : tm.followQueue ? 'Continue queue' : 'Start focus';
  return html`<div class="focus-controls">
    <button class="btn icon ghost ${st === 'idle' ? 'invisible' : ''}" ${st === 'idle' ? raw('disabled') : ''} data-act="timer-reset" title="${t('Discard')}">${icon('reset', 18)}</button>
    <button class="btn primary lg focus-play" data-act="timer-toggle">${icon(st === 'running' ? 'pause' : 'play', 17)}${t(label)}</button>
    <button class="btn icon ghost ${st === 'idle' ? 'invisible' : ''}" ${st === 'idle' ? raw('disabled') : ''} data-act="timer-finish" title="${isBreak ? t('Skip break') : t('Finish and log')}">${icon(isBreak ? 'skip' : 'check', 18)}</button>
  </div>`;
}

// Keep one actionable step in view in Zen. The assignment remains the source of truth.
function zenStep(task) {
  if (!task?.steps?.length || !isOpen(task)) return '';
  const pending = task.steps.filter(step => !step.done);
  const next = pending[0], previous = task.steps.find(step => step.id === ui.zenStep && step.done);
  return html`<div class="zen-step" aria-live="polite">
    ${next ? html`<button class="zen-next" data-key="zen-next-${next.id}" data-act="focus-step" data-id="${task.id}" data-step="${next.id}"
        aria-label="Complete step · ${next.title}">
      <i>${icon('check',16)}</i><span><small>${task.steps.length - pending.length} of ${task.steps.length} done</small>${next.title}</span>
    </button>` : html`<span class="zen-done">${icon('check',17)}All steps complete</span>`}
    ${previous ? html`<button class="btn sm ghost" data-act="focus-step" data-id="${task.id}" data-step="${previous.id}"
      aria-label="Undo step · ${previous.title}">${icon('undo',15)}${t('Undo')}</button>` : ''}
  </div>`;
}

/* The editor reuses Notebook's save, conflict and undo logic. Each assignment
   (or subject in open focus) keeps its own working page between sessions. */
function focusContext() {
  const task = byId(state.tasks, state.timer.taskId);
  const subjectId = task?.subjectId ?? state.timer.subjectId;
  const key = task ? 'task-' + task.id : subjectId ? 'subject-' + subjectId : 'general';
  const note = state.notes.find(n => n.focusKey === key);
  return { task, subjectId, key, note };
}

function focusDesk(tasks) {
  const { task, subjectId, key, note } = focusContext();
  const steps = task?.steps || [], done = steps.filter(step => step.done).length;
  const choices = task && !isOpen(task) ? [task, ...tasks] : tasks;
  const tm = state.timer;
  const hint = !task && !Timer.active() && Timer.isFocus() && !tm.followQueue && tasks.find(x => !subjectId || x.subjectId === subjectId);
  const duration = tm.flow ? t('Flow') : fmtDur(tm.total / MIN || state.settings.focusMin);
  const logged = task ? sum(state.sessions.filter(x => x.taskId === task.id), x => x.min) : 0;
  const editor = document.activeElement;
  if (editor?.dataset.input === 'focus-pad' && editor.dataset.context === key && editor.dataset.id !== (note?.id || '')) {
    editor.value = note?.body || '';
  } else refreshNoteField(note);
  return html`
    <section class="card pad focus-opts desk-work">
      <div class="spread">
        <h2 class="h2">Working on</h2>
        ${task ? html`<button class="btn sm ghost" data-act="open-task" data-id="${task.id}">Task details ${icon('right', 14)}</button>` : ''}
      </div>
      <div class="focus-target">
        <label class="field">
          <select class="select" aria-label="Working on" data-change="timer-task"><option value="" ${!task ? raw('selected') : ''}>${t('Open focus')}</option>${choices.map(x => html`<option value="${x.id}" ${x.id === task?.id ? raw('selected') : ''}>${x.title}${subjName(x.subjectId) ? ' · ' + subjName(x.subjectId) : ''}</option>`)}</select>
        </label>
        ${!task ? html`<label class="field"><select class="select" aria-label="Subject" data-change="timer-subject">${subjectOptions(subjectId, 'Any subject')}</select></label>` : ''}
      </div>
      ${hint ? html`<div class="desk-launch">
        <button class="desk-suggest" data-act="focus-pick" data-id="${hint.id}" title="Select this task">
          ${subjGlyph(hint.subjectId,'sm')}<span class="grow"><small>Suggested task</small><b>${hint.title}</b></span>
        </button>
        <button class="btn sm soft" data-act="focus-launch" data-id="${hint.id}" title="Start ${duration}" aria-label="Start ${duration} · ${hint.title}">${icon('play',14)}${duration}</button>
      </div>` : ''}
      ${task ? html`<div data-key="focus-steps-${task.id}" class="desk-steps">
        <div class="row wrap desk-meta">${subjChip(subjectId)}${dueChip(task, true)}
          ${logged || task.est ? html`<span>${icon('clock',14)}${logged ? fmtDur(logged) + ' logged' : fmtDur(task.est) + ' estimate'}</span>` : ''}
        </div>
        ${task.notes ? html`<div class="desk-brief md" tabindex="0" role="region" aria-label="Task instructions">${md(task.notes)}</div>` : ''}
        <div class="spread desk-counter"><h3 class="h3">Steps</h3>
          ${steps.length ? html`<span class="num" role="status">${done} of ${steps.length}</span>` : ''}
        </div>
        ${steps.length ? html`<div class="bar"><i style="width:${100*done/steps.length}%"></i></div>
          <div class="desk-list">${steps.map(step => html`<button type="button" data-key="step-${step.id}" class="desk-step"
            data-act="focus-step" data-id="${task.id}" data-step="${step.id}" role="checkbox" aria-checked="${String(!!step.done)}">
            <i>${step.done ? icon('check',13) : ''}</i><span>${step.title}</span></button>`)}</div>` : ''}
        <form data-submit="focus-add-step" class="desk-add" data-id="${task.id}">
          <input name="title" placeholder="Add a step…" aria-label="New step" maxlength="300" autocomplete="off" required>
          <button class="btn sm icon ghost" aria-label="Add step">${icon('plus',17)}</button>
        </form>
      </div>` : ''}
      ${subjectId && typeof subjectLinks === 'function' ? subjectLinks(subjectId, 2) : ''}
    </section>
    <section class="card pad desk-paper" data-key="scratchpad-${key}">
      <div class="spread">
        <h2 class="h2">Scratchpad</h2>
        ${note ? html`<div class="row">
          <button class="btn sm ghost" data-act="focus-new-page" data-id="${note.id}" title="Keep this note and start a blank page">${icon('plus',15)}New page</button>
          <a href="#/${noteRoute(note.id)}" class="btn sm soft">${icon('note',15)}Open</a>
        </div>` : ''}
      </div>
      <textarea data-input="focus-pad" data-keydown="focus-pad" data-key="pad-${key}" data-context="${key}"
        data-id="${note?.id || ''}" data-field="body" rows="5" aria-label="Scratchpad"
        placeholder="Write down a formula, an idea or a question…">${note?.body || ''}</textarea>
      <div class="desk-save small muted">${icon('note',15)}<span data-pad-status>${PREVIEW ? 'Sample page' : !storageOK ? 'Not saved on this device' : note ? 'In Notebook' : 'Saves to Notebook as you type'}</span>${note ? html`<span class="trunc">${noteName(note)}</span>` : ''}</div>
    </section>`;
}

ACT['focus-pick'] = el => {
  const task = byId(state.tasks, el.dataset.id);
  if (!task || Timer.active()) return;
  commit(s => { s.timer.followQueue=false; s.timer.taskId = task.id; s.timer.subjectId = task.subjectId; }, { noUndo:true });
  queueMicrotask(() => $('[data-change="timer-task"]')?.focus({ preventScroll:true }));
};
ACT['focus-launch'] = el => {
  const task = byId(state.tasks, el.dataset.id), tm = state.timer;
  if (!task || !isOpen(task) || Timer.active() || !Timer.isFocus() || tm.followQueue) return;
  Timer.start({ taskId:task.id, minutes:tm.total / MIN });
  queueMicrotask(() => {
    $('.focus-stage .focus-play')?.focus({ preventScroll:true });
    $('.focus-stage')?.scrollIntoView({ block:'nearest' });
  });
};
ACT['focus-step'] = el => {
  const task = byId(state.tasks, el.dataset.id);
  const step = task && byId(task.steps, el.dataset.step);
  if (!step || task.id !== state.timer.taskId) return;
  if (ui.zen) ui.zenStep = step.done ? '' : step.id;
  commit(() => { step.done = !step.done; });
};
ON.submit['focus-add-step'] = (form,e) => {
  e.preventDefault();
  const task = byId(state.tasks, form.dataset.id);
  const input = form.elements.namedItem('title'), title = input.value.trim();
  if (!task || task.id !== state.timer.taskId || !title) return;
  commit(() => task.steps.push({ id:uid(), title, done:false }));
  input.value = '';
  input.focus();
};
ON.input['focus-pad'] = el => {
  const { task, subjectId, key, note } = focusContext();
  if (el.dataset.context !== key || (!note && !el.value.trim())) return;
  const draft = note ? null : {
    id:uid(), focusKey:key, title: (task?.title || subjName(subjectId) || 'Focus').slice(0,155) + ' · ' + fmtDate(todayStr(),'short'),
    projectId:task?.projectId || '', subjectId:subjectId || '', body:'', pinned:false
  };
  const id = note?.id || draft.id;
  el.dataset.id = id;
  changeNote(id, { body:el.value }, 'body', draft);
};
ON.keydown['focus-pad'] = (el,e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (_saveTimer) saveNow();
    if (!PREVIEW && storageOK && el.dataset.id) toast(t('Note saved'));
  }
};
ACT['focus-new-page'] = el => {
  const { note } = focusContext();
  if (!note || note.id !== el.dataset.id) return;
  commit(() => { delete note.focusKey; });
  toast('Page kept in Notebook', { action:'Open', onAction:() => go(noteRoute(note.id)) });
  queueMicrotask(() => $('[data-input="focus-pad"]')?.focus({ preventScroll:true }));
};

const focusPresets = [15,25,30,45,60];
function focusDurations(tm) {
  const minutes = tm.total / MIN || state.settings.focusMin;
  return html`<div class="focus-lengths" role="group" aria-label="Length for this session">
    ${focusPresets.map(n => html`<button class="num" aria-pressed="${String(minutes === n)}" data-act="timer-len" data-n="${n}" aria-label="${n} minutes">${n}m</button>`)}
    <button data-act="timer-custom" aria-label="Custom session length, ${minutes} minutes" title="Custom length" aria-pressed="${String(!focusPresets.includes(minutes))}">${icon('edit',14)}${focusPresets.includes(minutes) ? 'Custom' : minutes + 'm'}</button>
  </div>`;
}
function pickFocusMinutes(minutes) {
  if (Timer.active() || !Timer.isFocus() || state.timer.flow || !Number.isInteger(minutes) || minutes < 1 || minutes > 180) return;
  commit(s => { s.timer.followQueue=false; s.timer.total = minutes * MIN; }, { noUndo:true });
}
ACT['timer-custom'] = () => {
  openModal({
    title:'Session length', cls:'narrow',
    body:html`<label class="field"><span>Minutes</span>
      <input name="minutes" class="input" type="number" min="1" max="180" step="1" required autofocus value="${state.timer.total / MIN || state.settings.focusMin}"></label>
      <p class="small muted">Your usual ${state.settings.focusMin}-minute timer returns after this session.</p>`,
    foot:html`<button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Set length</button>`,
    onSubmit: (d, form) => {
      if (!form.reportValidity()) return false;
      pickFocusMinutes(+d.minutes);
    },
  });
};


VIEWS.focus = {
  title: 'Focus', icon: 'timer',
  render() {
    const tm = state.timer, s = state.settings, st = tm.status, today = todayStr();
    const isBreak = tm.mode !== 'focus';
    const task = byId(state.tasks, tm.taskId);
    const block = st !== 'idle' && linkedFocusBlock(tm);
    const sessions = sessionsOn(today).slice().sort((a, b) => b.at - a.at);
    const focus = focusMinOn(today), goal = s.dailyGoal;
    const modeKey = tm.mode === 'focus' ? (tm.flow ? 'flow' : 'focus') : tm.mode;
    const longClock = tm.flow || (tm.total || Timer.modeMinutes(tm.mode) * MIN) >= 60 * MIN;
    const endTime = st === 'running' && !tm.flow ? fmtDate(new Date(Date.now() + Timer.remaining()), { hour: '2-digit', minute: '2-digit' }) : '';
    const modes = [['focus', 'Focus', 'timer'], ['short', 'Short break', 'coffee'], ['long', 'Long break', 'coffee'], ['flow', 'Flow', 'infinity']];
    const tasks = openTasks().slice().sort((a, b) => taskScore(b) - taskScore(a));
    const label = isBreak ? (st === 'idle' ? t('Take a real break') : t('Step away from the screen')) : task?.title || subjName(tm.subjectId) || (st === 'idle' ? t('Ready when you are') : t('Deep work'));
    const cyclePos = (tm.cycle || 0) % s.longEvery;
    const backdrop = currentScene() === 'quiet' ? 'quiet' : 'reading-room';
    const dial = (zen = false) => html`<div class="timer-wrap">
      ${timerRing(320, 4)}
      <div class="timer-center">
        <div class="eyebrow">${st === 'paused' ? t('Paused') : isBreak ? t('Break') : tm.flow ? t('Flow') : t('Focus')}</div>
        <div class="timer-clock num ${zen ? 'zen-clock' : ''} ${longClock ? 'wide' : ''}" data-clock role="timer">${Timer.clock()}</div>
        <div class="timer-label ${zen ? 'zen-label' : 'trunc'}" title="${label}">${label}</div>
        <div class="cycle" title="${t('Sessions until a long break')}">${Array.from({ length: s.longEvery }, (_, i) => html`<i class="${i < cyclePos ? 'on' : ''}"></i>`)}</div>
      </div>
    </div>`;

    return html`
    <div class="page-head focus-heading">
      <div><h1 class="h1">${t('Focus')}</h1><div class="sub">${fmtDur(focus)} of ${fmtDur(goal)} today · ${nt(sessions.length, 'session','sessions')}</div></div>
      <div class="row wrap"><button class="btn" data-act="edit-queue">${icon('queue',16)}Study queue</button><button class="btn" data-act="zen">${icon('expand', 16)}${t('Zen mode')}</button></div>
    </div>
    <div class="focus-layout">
      <div class="col focus-console">
      <section class="card focus-stage focus-sky ${isBreak ? 'break' : ''} ${st}" data-sky="${backdrop}">
        <div class="seg" role="group" aria-label="${t('Timer mode')}">${modes.map(([k, l, ic]) => html`<button class="${modeKey === k ? 'on' : ''}" aria-pressed="${String(modeKey === k)}" data-act="timer-mode" data-m="${k}" ${st !== 'idle' ? raw('disabled') : ''}>${icon(ic, 14)}${t(l)}</button>`)}</div>
        ${dial()}
        ${focusControls()}
        ${st === 'idle' && !isBreak && !tm.flow ? focusDurations(tm) : html`
          <div class="focus-caption small muted">
            ${endTime ? html`<span class="row num">${icon('clock', 15)}${t('Ends at {time}', {time: endTime})}</span>` : ''}
            ${tm.flow ? html`<span>Flow counts up until you finish.</span>` : ''}
            ${block ? html`<span>${t('Study block')} · ${focusBlockTime(block)}</span>` : ''}
          </div>`}
      </section>
      ${queueBanner()}
      <section class="card pad focus-opts desk-sound">
          <div class="field"><span>${t('Ambience')}</span>
            <div class="row wrap" style="gap:6px">
              ${Sound.AMBIENCES.map(([k, l]) => html`<button class="chip ${s.ambience === k ? 'on' : ''}" aria-pressed="${String(s.ambience === k)}" data-act="ambience" data-k="${k}">${t(l)}</button>`)}
              ${s.ambience !== 'off' ? html`<input type="range" class="range" min="0.05" max="1" step="0.05" value="${s.volume}" data-input="volume" aria-label="${t('Volume')}">` : ''}
            </div>
            ${s.ambience !== 'off' && st !== 'running' ? html`<div class="tiny faint">${t('Plays while a focus session is running.')}</div>` : ''}
          </div>
      </section>
      </div>
      <div class="col focus-summary">
        ${focusDesk(tasks)}
      </div>
    </div>
    <div class="focus-layout desk-history">
        <section class="card pad">
          <div class="row" style="gap:18px">
            ${ring(focus / goal, 84, 8, 'url(#orbitGrad)', html`<b class="num">${Math.min(999, Math.round(focus / goal * 100))}%</b>`)}
            <div class="grow"><div class="eyebrow">${t('Today')}</div><div class="big-num" style="font-size:28px">${fmtDur(focus)}</div><div class="small muted">${t('of your {n} goal', { n: fmtDur(goal) })}</div></div>
          </div>
          <div class="statline"><div><b class="num">${sessions.length}</b><span>${tn(sessions.length, 'session', 'sessions')}</span></div><div><b class="num">${streak()}</b><span>${t('day streak')}</span></div><div><b class="num">${fmtDur(focusMinRange(weekStart(today), today))}</b><span>${t('this week')}</span></div></div>
        </section>
        <section class="card pad">
          <div class="card-head"><h2 class="h2">${t('Today’s sessions')}</h2><button class="btn sm ghost" data-act="log-time">${icon('plus', 14)}${t('Log manually')}</button></div>
          ${sessions.length ? html`<div class="col" style="gap:2px">${sessions.map(x => { const tk = byId(state.tasks, x.taskId); const d = new Date(x.at); return html`
            <div class="sess" data-key="s-${x.id}">
              <span class="num faint small">${pad(d.getHours())}:${pad(d.getMinutes())}</span>
              <i class="dot" style="--c:${subjColor(x.subjectId)}"></i>
              <span class="grow trunc">${tk ? tk.title : subjName(x.subjectId) || t('Open focus')}</span>
              ${x.rating ? html`<span class="tiny faint">${t(['', 'Tough', 'Okay', 'Great'][x.rating])}</span>` : ''}
              <b class="num small">${fmtDur(x.min)}</b>
              <button class="btn icon sm ghost" data-act="del-session" data-id="${x.id}" title="${t('Remove')}">${icon('x', 13)}</button>
            </div>`; })}</div>`
            : html`<div class="small muted">${t('Your first completed session will appear here.')}</div>`}
        </section>
    </div>
    ${ui.zen ? html`<div class="zen focus-sky ${isBreak ? 'break' : ''} ${st}" data-sky="${backdrop}" role="dialog" aria-modal="true" aria-label="${t('Zen mode')}" data-keydown="zen">
      <button class="btn ghost zen-exit" data-act="zen">${icon('shrink', 16)}${t('Exit')}</button>
      <div class="zen-body">
        ${dial(true)}
        ${focusControls()}
        ${isBreak ? '' : zenStep(task)}
      </div>
    </div>` : ''}`;
  },
  after() {
    if (ui.zen && !modalStack.length && !document.activeElement?.closest('.zen')) {
      $('.zen .focus-play')?.focus({ preventScroll: true });
    }
  },
};

ACT['timer-toggle'] = () => Timer.toggle();
ACT['timer-reset'] = () => { Timer.reset(); };
ACT['timer-finish'] = () => Timer.finish();
ACT['timer-mode'] = el => { const m = el.dataset.m; if (m === 'flow') Timer.setMode('focus', true); else Timer.setMode(m, false); };
ACT['timer-len'] = el => pickFocusMinutes(+el.dataset.n);
ACT.zen = () => {
  setUI(u => { u.zen = !u.zen; u.zenStep = ''; });
  if (!ui.zen) queueMicrotask(() => $('.page-head [data-act="zen"]')?.focus({ preventScroll: true }));
};
ON.keydown.zen = (el, e) => {
  if (e.key !== 'Tab') return;
  const controls = $$('button:not(.invisible)', el);
  if (e.shiftKey && e.target === controls[0]) { e.preventDefault(); controls.at(-1).focus(); }
  if (!e.shiftKey && e.target === controls.at(-1)) { e.preventDefault(); controls[0].focus(); }
};
ACT.ambience = el => { commit(s => { s.settings.ambience = el.dataset.k; }, { noUndo: true }); Timer.syncAudio(); if (state.timer.status !== 'running' && el.dataset.k !== 'off') { Sound.play(el.dataset.k, state.settings.volume); clearTimeout(ACT.ambience._t); ACT.ambience._t = setTimeout(() => { if (state.timer.status !== 'running' || state.timer.mode !== 'focus') Sound.stop(); }, 3500); } };
ON.input.volume = el => { state.settings.volume = +el.value; Sound.setVolume(+el.value); scheduleSave(); };
ON.change['timer-task'] = el => {
  if (Timer.active()) {
    const taskId = el.value;
    el.value = state.timer.taskId;
    Timer.requestFocus({ taskId, subjectId: byId(state.tasks, taskId)?.subjectId || '' });
    return;
  }
  commit(s => { const task = byId(s.tasks, el.value); s.timer.followQueue=false; s.timer.taskId = task ? task.id : ''; if (task) s.timer.subjectId = task.subjectId; }, { noUndo: true });
};
ON.change['timer-subject'] = el => {
  if (Timer.active()) {
    const subjectId = el.value;
    el.value = state.timer.subjectId;
    Timer.requestFocus({ taskId: '', subjectId });
    return;
  }
  commit(s => { s.timer.followQueue=false; s.timer.subjectId = el.value; }, { noUndo: true });
};
ACT['del-session'] = el => { commit(s => { s.sessions = s.sessions.filter(x => x.id !== el.dataset.id); }); toastUndo(t('Session removed')); };
