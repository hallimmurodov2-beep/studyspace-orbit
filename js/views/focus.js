'use strict';
/* ───────────── Focus: timer, ambience, zen mode ───────────── */

function timerRing(size, stroke) {
  const r = (size - stroke) / 2 - 6, c = 2 * Math.PI * r, p = Timer.progress();
  const isBreak = state.timer.mode !== 'focus';
  // Draw both scales with dashed circles so ticking only updates the arc and the hand.
  return html`<svg class="timer-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--dial-track)" stroke-width="${stroke}"/>
    <g fill="none">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r - 16}" stroke="var(--line-2)" pathLength="60" stroke-dasharray=".10 .90" stroke-width="4"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r - 18}" stroke="var(--dial-mark)" pathLength="60" stroke-dasharray=".15 4.85" stroke-width="8"/>
    </g>
    <circle data-timer-ring data-c="${c.toFixed(1)}" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${isBreak ? 'var(--ok)' : 'url(#orbitGrad)'}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" style="stroke-dashoffset:${(c * (1 - p)).toFixed(1)}"/>
    <g data-timer-dot style="transform-origin:50% 50%;transform:rotate(${(p * 360).toFixed(2)}deg)"><circle cx="${size / 2 + r}" cy="${size / 2}" r="${stroke / 2 + 3}" fill="#fff" stroke="${isBreak ? 'var(--ok)' : 'var(--accent)'}" stroke-width="3"/></g>
  </svg>`;
}

function focusControls() {
  const tm = state.timer, st = tm.status, isBreak = tm.mode !== 'focus';
  const label = st === 'running' ? 'Pause' : st === 'paused' ? 'Resume' : isBreak ? 'Start break' : tm.flow ? 'Start flow' : 'Start focus';
  return html`<div class="focus-controls">
    <button class="btn icon ghost ${st === 'idle' ? 'invisible' : ''}" data-act="timer-reset" title="${t('Discard')}">${icon('reset', 18)}</button>
    <button class="btn primary lg focus-play" data-act="timer-toggle">${icon(st === 'running' ? 'pause' : 'play', 17)}${t(label)}</button>
    <button class="btn icon ghost ${st === 'idle' ? 'invisible' : ''}" data-act="timer-finish" title="${isBreak ? t('Skip break') : t('Finish and log')}">${icon(isBreak ? 'skip' : 'check', 18)}</button>
  </div>`;
}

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

    return html`
    <div class="page-head">
      <div><h1 class="h1">${t('Focus')}</h1><div class="sub">${t('Set a timer or use Flow to count up.')}</div></div>
      <div class="row"><button class="btn" data-act="zen">${icon('expand', 16)}${t('Zen mode')}</button></div>
    </div>
    <div class="focus-layout">
      <section class="card focus-stage ${isBreak ? 'break' : ''} ${st}">
        <div class="seg" role="group" aria-label="${t('Timer mode')}">${modes.map(([k, l, ic]) => html`<button class="${modeKey === k ? 'on' : ''}" aria-pressed="${String(modeKey === k)}" data-act="timer-mode" data-m="${k}" ${st !== 'idle' ? raw('disabled') : ''}>${icon(ic, 14)}${t(l)}</button>`)}</div>
        <div class="timer-wrap">
          ${timerRing(320, 9)}
          <div class="timer-center">
            <div class="eyebrow">${st === 'paused' ? t('Paused') : isBreak ? t('Break') : tm.flow ? t('Flow') : t('Focus')}</div>
            <div class="timer-clock num ${longClock ? 'wide' : ''}" data-clock role="timer">${Timer.clock()}</div>
            <div class="timer-label trunc" title="${label}">${label}</div>
            <div class="cycle" title="${t('Sessions until a long break')}">${Array.from({ length: s.longEvery }, (_, i) => html`<i class="${i < cyclePos ? 'on' : ''}"></i>`)}</div>
          </div>
        </div>
        ${focusControls()}
        ${endTime ? html`<div class="small muted row num">${icon('clock', 15)}${t('Ends at {time}', {time: endTime})}</div>` : ''}
        ${block ? html`<div class="small muted">${t('Study block')} · ${focusBlockTime(block)}</div>` : ''}
        ${st === 'idle' && !isBreak && !tm.flow ? html`<div class="focus-lengths" role="group" aria-label="${t('Session length in minutes')}">${[15, 25, 30, 45, 50, 60, 90].map(n => html`<button class="num" aria-pressed="${String(s.focusMin === n)}" data-act="timer-len" data-n="${n}" aria-label="${n} ${t('minutes')}">${n}<span>m</span></button>`)}</div>` : ''}
      </section>
      <div class="col focus-summary">
        <section class="card pad focus-opts">
          <h2 class="h2">${t('Session settings')}</h2>
          <div class="focus-target">
            <label class="field"><span>${t('Working on')}</span>
              <select class="select" data-change="timer-task"><option value="" ${!task ? raw('selected') : ''}>${t('Open focus')}</option>${tasks.map(x => html`<option value="${x.id}" ${x.id === tm.taskId ? raw('selected') : ''}>${x.title}${x.subjectId && subjectOf(x.subjectId) ? ` · ${subjName(x.subjectId)}` : ''}</option>`)}</select>
            </label>
            ${!task ? html`<label class="field"><span>${t('Subject')}</span><select class="select" data-change="timer-subject">${subjectOptions(tm.subjectId, t('Not set'))}</select></label>` : ''}
          </div>
          <div class="field"><span>${t('Ambience')}</span>
            <div class="row wrap" style="gap:6px">
              ${Sound.AMBIENCES.map(([k, l]) => html`<button class="chip ${s.ambience === k ? 'on' : ''}" aria-pressed="${String(s.ambience === k)}" data-act="ambience" data-k="${k}">${t(l)}</button>`)}
              ${s.ambience !== 'off' ? html`<input type="range" class="range" min="0.05" max="1" step="0.05" value="${s.volume}" data-input="volume" aria-label="${t('Volume')}">` : ''}
            </div>
            ${s.ambience !== 'off' && st !== 'running' ? html`<div class="tiny faint">${t('Plays while a focus session is running.')}</div>` : ''}
          </div>
        </section>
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
    </div>
    ${ui.zen ? html`<div class="zen ${isBreak ? 'break' : ''}" role="dialog" aria-modal="true" aria-label="${t('Zen mode')}" data-keydown="zen">
      <div class="zen-aurora"></div>
      <button class="btn ghost zen-exit" data-act="zen">${icon('shrink', 16)}${t('Exit')}</button>
      <div class="zen-body">
        <div class="eyebrow">${st === 'paused' ? t('Paused') : isBreak ? t('Break') : tm.flow ? t('Flow') : t('Focus')}</div>
        <div class="zen-clock num ${longClock ? 'wide' : ''}" data-clock role="timer">${Timer.clock()}</div>
        <div class="zen-label">${label}</div>
        ${focusControls()}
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
ACT['timer-len'] = el => commit(s => { s.settings.focusMin = +el.dataset.n; s.timer.total = 0; }, { noUndo: true });
ACT.zen = () => {
  setUI(u => { u.zen = !u.zen; });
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
  commit(s => { const task = byId(s.tasks, el.value); s.timer.taskId = task ? task.id : ''; if (task) s.timer.subjectId = task.subjectId; }, { noUndo: true });
};
ON.change['timer-subject'] = el => {
  if (Timer.active()) {
    const subjectId = el.value;
    el.value = state.timer.subjectId;
    Timer.requestFocus({ taskId: '', subjectId });
    return;
  }
  commit(s => { s.timer.subjectId = el.value; }, { noUndo: true });
};
ACT['del-session'] = el => { commit(s => { s.sessions = s.sessions.filter(x => x.id !== el.dataset.id); }); toastUndo(t('Session removed')); };
