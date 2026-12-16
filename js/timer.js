'use strict';
/* ───────────── focus timer engine ─────────────
   Timestamps, not counters: it stays correct through reloads, sleep and background tabs. */

function linkedFocusBlock(target) {
  const block = target.blockId && byId(state.events, target.blockId);
  return block && block.taskId === target.taskId && !block.done ? block : null;
}
function focusBlockTime(block) {
  return `${fmtDate(block.date, 'short')} · ${block.start}–${block.end}`;
}
function completeFocusBlock(target, taskMessage) {
  const block = linkedFocusBlock(target);
  if (!block) return;
  const reopen = s => {
    const current = byId(s.events, block.id);
    if (current && current.taskId === target.taskId) current.done = false;
  };
  commit(() => { block.done = true; }, { undoAction: reopen });
  const message = [t('Study block completed'), taskMessage].filter(Boolean).join(' · ');
  toast(message, { action: t(taskMessage ? 'Undo block' : 'Undo'), onAction: () => {
    const i = undoStack.indexOf(reopen);
    if (i < 0) return;
    undoStack.splice(i, 1);
    commit(reopen, { noUndo: true });
  } });
}

const Timer = {
  modeMinutes(mode) { const s = state.settings; return mode === 'short' ? s.shortMin : mode === 'long' ? s.longMin : s.focusMin; },
  elapsed() { const tm = state.timer; return tm.acc + (tm.status === 'running' ? Date.now() - tm.segStart : 0); },
  remaining() { const tm = state.timer; return Math.max(0, (tm.total || this.modeMinutes(tm.mode) * MIN) - this.elapsed()); },
  active() { return state.timer.status !== 'idle'; },
  isFocus() { return state.timer.mode === 'focus'; },

  requestFocus(opts = {}) {
    const tm = state.timer;
    const requested = { ...opts, mode: 'focus' };
    ui.taskOpen = '';
    ui.classSheet = null;
    go('focus');
    if (!this.active()) { this.start(requested); return; }
    if (opts.taskId === undefined && opts.subjectId === undefined) return;
    const focus = this.isFocus();
    const sameTarget = tm.taskId === opts.taskId && (tm.taskId || tm.subjectId === (opts.subjectId || ''));
    if (focus && sameTarget && (!opts.queued || tm.queued) && (tm.blockId || '') === (opts.blockId || '')) return;

    const currentTask = byId(state.tasks, tm.taskId)?.title || subjName(tm.subjectId) || t('Open focus');
    const targetTask = byId(state.tasks, opts.taskId)?.title || subjName(opts.subjectId) || t('Open focus');
    const currentBlock = linkedFocusBlock(tm), nextBlock = linkedFocusBlock(opts);
    const current = currentBlock ? currentTask + ' · ' + focusBlockTime(currentBlock) : currentTask;
    const target = nextBlock ? targetTask + ' · ' + focusBlockTime(nextBlock) : targetTask;
    const minutes = this.creditMinutes();
    const { startedAt, mode, taskId, subjectId, blockId } = tm;
    const entry = openModal({
      title: focus ? t('Switch focus session?') : t('End this break?'), cls: 'narrow',
      body: html`<p>${focus ? t('{task} · {time} studied', { task: current, time: fmtDur(minutes) }) : t('Your break is still active.')}</p>
        <p class="muted">${t('Start focusing on {task}?', { task: target })}</p>`,
      foot: html`<button type="button" class="btn" data-close autofocus>${focus ? t('Keep session') : t('Continue break')}</button>
        <button class="btn primary">${focus ? t('Save & switch') : t('End break & start')}</button>`,
      onSubmit: () => {
        const live = state.timer;
        if (!entry.el.isConnected || !this.active() || live.startedAt !== startedAt || live.mode !== mode ||
            live.taskId !== taskId || live.subjectId !== subjectId || live.blockId !== blockId) return;
        if (opts.taskId && !byId(state.tasks, opts.taskId)) return;
        if (opts.blockId && !linkedFocusBlock(opts)) return;
        this.start(requested, true);
        saveNow();
      },
    });
  },
  creditMinutes() {
    const elapsed = this.elapsed();
    return Math.max(0, Math.round((state.timer.flow ? elapsed : Math.min(elapsed, state.timer.total)) / MIN));
  },
  recordFocus(s, minutes, at) {
    const tm = s.timer, id = uid();
    s.sessions.push({ id, date: ymd(new Date(at)), at, min: minutes, subjectId: byId(s.tasks, tm.taskId)?.subjectId ?? tm.subjectId ?? '', taskId: tm.taskId || '', blockId: tm.blockId || '', kind: 'focus', rating: 0 });
    if (tm.queued) creditQueue(s, minutes);
    tm.cycle = (tm.cycle || 0) + 1;
    return id;
  },
  start(opts = {}, switching = false) {
    if (this.active() && !switching) return;
    const tm = state.timer;
    const mode = opts.mode || tm.mode || 'focus';
    const flow = opts.flow ?? (mode === 'focus' ? tm.flow : false);
    const task = byId(state.tasks, opts.taskId ?? tm.taskId);
    commit(s => {
      if (switching && this.isFocus()) {
        const minutes = this.creditMinutes();
        if (minutes) this.recordFocus(s, minutes, tm.startedAt || Date.now());
      }
      Object.assign(s.timer, {
        mode, flow, followQueue:mode!=='focus' && !!tm.followQueue, queued:mode==='focus' && !!opts.queued, status: 'running', acc: 0, segStart: Date.now(), startedAt: Date.now(),
        total: flow ? 0 : (opts.minutes || this.modeMinutes(mode)) * MIN,
        blockId: mode === 'focus' ? linkedFocusBlock(opts)?.id || '' : '',
        taskId: task ? task.id : '', subjectId: opts.subjectId ?? (task ? task.subjectId : tm.subjectId),
      });
      if (task && task.status === 'todo' && mode === 'focus') task.status = 'doing';
    }, { noUndo: true });
    this.syncAudio();
    if (state.settings.notify && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  },
  pause() {
    if (state.timer.status !== 'running') return;
    commit(s => { s.timer.acc = this.elapsed(); s.timer.status = 'paused'; }, { noUndo: true });
    this.syncAudio();
  },
  resume() {
    if (state.timer.status !== 'paused') return;
    commit(s => { s.timer.segStart = Date.now(); s.timer.status = 'running'; }, { noUndo: true });
    this.syncAudio();
  },
  toggle() { const st = state.timer.status; if (st === 'running') this.pause(); else if (st === 'paused') this.resume(); else if (state.timer.followQueue && this.isFocus()) nextInQueue(); else this.start({ minutes: state.timer.total / MIN }); },
  /* discard without logging */
  reset() {
    commit(s => {
      Object.assign(s.timer, {status:'idle', followQueue:!!(s.timer.queued || s.timer.followQueue), queued:false, blockId:'', acc:0, total:0, segStart:0});
      primeQueue(s);
    }, {noUndo:true});
    this.syncAudio(); this.paint();
  },
  setMode(mode, flow = false) {
    if (this.active()) return;
    commit(s => { s.timer.mode = mode; s.timer.flow = mode === 'focus' && flow; s.timer.total = 0; s.timer.acc = 0; if (flow) s.timer.followQueue=false; primeQueue(s); }, { noUndo: true });
  },
  /* user ends the session now: keep the minutes that were actually studied */
  finish() {
    const tm = state.timer;
    if (!this.active()) return;
    if (tm.mode !== 'focus') { this.endBreak(false); return; }
    const mins = Math.round(this.elapsed() / MIN);
    if (mins < 1) { this.reset(); toast(t('Under a minute — nothing logged.')); return; }
    this.completeFocus(mins, false);
  },
  completeFocus(mins, auto, at) {
    const tm = state.timer;
    let sessionId;
    const task = byId(state.tasks, tm.taskId);
    let next = 'short';
    commit(s => {
      s.timer.followQueue = !!tm.queued;
      sessionId = this.recordFocus(s, mins, at || tm.startedAt || Date.now());
      next = s.timer.cycle % s.settings.longEvery === 0 ? 'long' : 'short';
      Object.assign(s.timer, { status: 'idle', queued:false, blockId: '', acc: 0, total: 0, segStart: 0, mode: auto ? next : 'focus', flow: auto ? false : s.timer.flow });
      primeQueue(s);
    }, { noUndo: true });
    saveNow();
    this.syncAudio(); this.paint();
    if (at) return;                                   // finished while the app was closed: log quietly
    // Keep recording and starting breaks during a presentation without showing private assignments.
    if (route.view !== 'welcome') {
      Sound.chime();
      this.notify(t('Focus session complete'), t('{n} min logged. Time for a break.', { n: mins }));
      const goalHit = focusMinOn(todayStr()) >= state.settings.dailyGoal && focusMinOn(todayStr()) - mins < state.settings.dailyGoal;
      if (goalHit) confetti();
      this.sessionModal(sessionId, mins, task, goalHit, auto);
    }
    if (auto && state.settings.autoBreak) this.start({ mode: next });
  },
  endBreak(auto) {
    commit(s => {
      const tm=s.timer;
      Object.assign(tm,{status:'idle',queued:false,blockId:'',acc:0,total:0,segStart:0,mode:'focus',flow:false});
      if (tm.followQueue) primeQueue(s);
      else if (tm.taskId && !s.tasks.some(x=>x.id===tm.taskId && isOpen(x))) tm.taskId='';
    }, { noUndo:true });
    this.syncAudio(); this.paint();
    if (auto && route.view !== 'welcome') {
      Sound.soft(); this.notify(t('Break is over'), t('Ready for the next round?'));
      toast('Break is over. Ready for the next round?', {
        action:state.timer.followQueue?'Start next':'Start focus',
        onAction:()=>{
          if (this.active()) {go('focus');return;}
          if (state.timer.followQueue) nextInQueue();
          else this.requestFocus();
        }
      });
    }
  },
  tick() {
    const tm = state.timer;
    if (tm.status === 'running' && !tm.flow && tm.total && this.elapsed() >= tm.total) {
      if (tm.mode === 'focus') this.completeFocus(Math.round(tm.total / MIN), true);
      else this.endBreak(true);
      return;
    }
    this.paint();
  },
  /* called once at startup: if a session ran out while the app was closed, credit it */
  recover() {
    const tm = state.timer;
    if (tm.status === 'running' && !tm.flow && tm.total && this.elapsed() >= tm.total) {
      if (tm.mode === 'focus') { this.completeFocus(Math.round(tm.total / MIN), false, tm.startedAt); toast(t('Your last focus session finished while you were away — it has been logged.')); }
      else this.endBreak(false);
    } else if (tm.status === 'running' && tm.flow && this.elapsed() > 6 * 60 * MIN) {
      this.reset();
    }
  },
  clock() {
    const tm = state.timer;
    const ms = tm.flow && tm.mode === 'focus' ? this.elapsed() : this.remaining();
    const total = Math.round(ms / 1000), h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  },
  progress() {
    const tm = state.timer;
    if (tm.flow && tm.mode === 'focus') return (this.elapsed() % (60 * MIN)) / (60 * MIN);
    const total = tm.total || this.modeMinutes(tm.mode) * MIN;
    return clamp(this.elapsed() / total, 0, 1);
  },
  paint() {
    const text = this.clock();
    for (const el of $$('[data-clock]')) if (el.textContent !== text) el.textContent = text;
    const p = this.progress();
    for (const el of $$('[data-timer-ring]')) {
      const c = +el.dataset.c;
      el.style.strokeDashoffset = (c * (1 - p)).toFixed(1);
    }
    for (const el of $$('[data-timer-dot]')) el.style.transform = `rotate(${(p * 360).toFixed(2)}deg)`;
    const title = this.active() ? `${text} · ${state.timer.mode === 'focus' ? t('Focus') : t('Break')} — Studyspace` : 'Studyspace Orbit';
    if (document.title !== title) document.title = title;
  },
  syncAudio() {
    const tm = state.timer, s = state.settings;
    if (tm.status === 'running' && tm.mode === 'focus' && s.ambience !== 'off') Sound.play(s.ambience, s.volume);
    else Sound.stop();
  },
  notify(title, body) {
    try { if (state.settings.notify && 'Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(title, { body, icon: 'icons/icon-192.png' }); } catch (e) {}
  },
  sessionModal(sessionId, mins, task, goalHit, auto) {
    const session = byId(state.sessions, sessionId);
    const sub = subjectOf(session?.subjectId);
    const block = session && linkedFocusBlock(session);
    const queued = focusQueue(), head = queued[0];
    const next = head && byId(state.tasks,head.taskId);
    const entry = openModal({
      title: goalHit ? t('Daily goal reached!') : t('Session complete'), cls: 'narrow',
      body: html`
        <div class="done-hero">
          ${ring(1, 96, 9, 'url(#orbitGrad)', html`<div><div class="big-num" style="font-size:26px">${mins}</div><div class="tiny faint">${t('min')}</div></div>`)}
          <div>
            <div class="h3">${task ? task.title : sub ? sub.name : t('Open focus')}</div>
            <div class="small muted">${t('Today')}: ${fmtDur(focusMinOn(todayStr()))} · ${t('goal')} ${fmtDur(state.settings.dailyGoal)}</div>
          </div>
        </div>
        ${next ? html`<p class="queue-preview">${icon('queue',17)}<span>${head.taskId===task?.id?'Resume':'Next up'} · ${next.title} (${fmtDur(head.minutes)})</span></p>`:''}
        <div class="field"><span>${t('How did it go?')}</span>
          <div class="rate">${[[1, 'Tough'], [2, 'Okay'], [3, 'Great']].map(([v, l]) => html`<label><input type="radio" name="rating" value="${v}"><span>${t(l)}</span></label>`)}</div>
        </div>
        ${block ? html`<label class="row" style="cursor:pointer"><span class="switch"><input type="checkbox" name="blockDone"><i></i></span><span>${t('Mark this block done')}<small class="muted" style="display:block">${focusBlockTime(block)}</small></span></label>` : ''}
        ${task ? html`<label class="row" style="cursor:pointer"><span class="switch"><input type="checkbox" name="done"><i></i></span><span>${t('Mark “{title}” as done', { title: task.title })}</span></label>` : ''}`,
      foot: html`${next && !auto ? html`<button type="submit" class="btn soft" value="next" data-next-queue>Save &amp; continue</button>` : ''}
        <button type="submit" class="btn primary">${t('Save')}</button>`,
      onSubmit: (d,form,submitter) => {
        if (!entry.el.isConnected || !byId(state.sessions, sessionId)) return;
        if (d.rating) commit(s => { const x = byId(s.sessions, sessionId); if (x) x.rating = +d.rating; }, { noUndo: true });
        const finishBlock = d.blockDone && block && linkedFocusBlock(session);
        const currentTask = d.done && task && byId(state.tasks, task.id);
        const taskMessage = currentTask && completeTask(currentTask, !finishBlock);
        if (finishBlock) completeFocusBlock(session, taskMessage);
        if (submitter?.value==='next' && !Timer.active()) {
          if (focusQueue().length) nextInQueue();
          else toast('Study queue complete');
        }
      },
    });
  },
};
setInterval(() => Timer.tick(), 500);
document.addEventListener('visibilitychange', () => { if (!document.hidden) Timer.tick(); });
