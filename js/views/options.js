'use strict';
/* ───────────── Settings: things you set once ───────────── */

const Options = (() => {
  const week = () => [1, 2, 3, 4, 5, 6, 7];
  const dayLine = d => { const l = state.lessons.filter(x => x.day === d).sort((a, b) => a.start.localeCompare(b.start)); return l.length ? l.map(x => subjectOf(x.subjectId)?.shortName || subjName(x.subjectId) || 'Lesson').join(', ') : (state.settings.freeDays || []).includes(d) || d > 5 ? 'No lessons' : 'Not added yet'; };
  const line = (title, text, control, key = '') => html`<div class="opt-line" ${key ? raw(`data-key="${key}"`) : ''}><div><b>${title}</b>${text ? html`<p>${text}</p>` : ''}</div>${control}</div>`;
  const seg = (k, list) => html`<div class="seg">${list.map(([v, l]) => html`<button type="button" aria-pressed="${String(String(state.settings[k]) === String(v))}" data-act="opt-set" data-k="${k}" data-v="${v}">${l}</button>`)}</div>`;
  const known = b => { try { return Math.max(1, Math.round(b.data.length / 1024)); } catch { return 0; } };

  function look() {
    const s=state.settings;
    const swatches=(k,list)=>html`<div class="opt-colours" role="group" aria-label="${k==='pen'?'Pen colour':'Highlighter colour'}">
      ${list.map(([key,color])=>html`<button type="button" aria-label="${cap(key)}" aria-pressed="${String(s[k]===key)}"
        data-act="opt-set" data-k="${k}" data-v="${key}" title="${cap(key)}" style="--sample:${color}">
        <span>${s[k]===key?icon('check',19):''}</span></button>`)}
    </div>`;
    return html`<section class="block">
      <div class="sheet opt-look">
        ${line('Theme','',seg('theme',[['auto','Automatic'],['light','Light'],['dark','Dark']]))}
        ${line('Pen colour','',swatches('pen',[['blue','#3349BE'],['pine','#08645B'],['plum','#6E3FA7'],['berry','#9E2856']]))}
        ${line('Highlighter','',swatches('highlight',[['gold','#FFCB68'],['mint','#8EE7C1'],['peach','#FFA989'],['lilac','#CBB5FF']]))}
        ${line('Paper','',seg('paper',[['plain','Plain'],['lined','Lined'],['squared','Squared']]))}
      </div>
      <div class="sheet opt-example diary" aria-label="Appearance preview">
        <span class="date">${fmtDate(todayStr(),'long')}</span>
        <p>${icon('pen',16)} <mark>Read chapter 4</mark> and write a summary</p>
      </div>
    </section>
    <section class="block">
      <div class="block-head"><h2>Study habits</h2></div>
      <div class="sheet">
        ${line('Evening reminder','Only when work is still open for the next school day. Keep Studyspace open, even in the background.',html`<div class="set-ctl"><input type="time" class="input num" value="${s.remindAt}" data-change="opt-remind" aria-label="Reminder time">${s.remindAt?html`<button class="btn quiet" data-act="opt-set" data-k="remindAt" data-v="">Turn off</button>`:''}</div>`)}
        ${line('Study hours','Time suggestions stay within these hours after lessons.',html`<button class="btn" data-act="opt-hours">${s.windowStart} – ${s.windowEnd}</button>`)}
        ${line('New cards per day','Spaced review introduces this many new cards across your decks. You can always take a quiz.',html`<input type="number" class="input" aria-label="New cards per day" min="1" max="200" step="1" inputmode="numeric" value="${s.newPerDay}" data-change="opt-count" data-k="newPerDay">`)}
        ${line('Daily study goal','Minutes on the timer. Set to zero to hide it.',html`<input type="number" class="input" aria-label="Daily goal in minutes" min="0" max="720" step="1" inputmode="numeric" value="${s.dailyGoal}" data-change="opt-count" data-k="dailyGoal">`)}
        ${line('Keyboard shortcuts','Press ? to see them anytime.',html`<button class="btn" data-act="shortcuts">Show shortcuts</button>`)}
      </div>
    </section>`;
  }

  const PAGES = {
    timetable: ['Timetable', 'calendar', () => (state.lessons.length ? `${nt(state.lessons.length, 'lesson', 'lessons')} a week` : 'Not added yet'), () => html`
      <div class="sheet rows opt-week">${week().map(d => html`<button type="button" class="row" data-act="open-day" data-day="${d}" data-key="d-${d}"><span class="row-title">${wdName(d, 'long')}</span><span class="row-sub">${dayLine(d)}</span>${icon('edit', 18)}</button>`)}</div>
      <div class="pills" style="margin-top:16px"><button class="btn" data-act="bells">Bell times</button><button class="btn" data-act="paste-timetable">Paste the whole week</button></div>
      <label class="check opt-prompts"><span class="switch"><input type="checkbox" data-change="opt-prompts" ${state.settings.noTimetable?'':raw('checked')}><i></i></span>
        <span>Suggest adding missing school days</span></label>`],
    subjects: ['Subjects', 'book', () => nt(state.subjects.length, 'subject', 'subjects'), () => html`
      ${state.subjects.length ? html`<div class="sheet rows">${state.subjects.map(s => html`<button type="button" class="row" data-act="edit-subject" data-id="${s.id}" data-key="s-${s.id}" style="--c:${s.color}"><span class="sticker">${icon(s.icon || 'book', 18)}</span><span class="row-main"><span class="row-title">${s.name}</span><span class="row-sub">${[s.teacher, s.room && 'Room ' + s.room].filter(Boolean).join(', ')}</span></span>${icon('edit', 18)}</button>`)}</div>` : html`<div class="sheet empty"><b>No subjects yet</b><p>They appear by themselves when you add lessons or write homework.</p></div>`}
      <button class="btn" style="margin-top:16px" data-act="new-subject">Add a subject</button>`],
    year: ['School year', 'flag', () => 'Holidays, quarters and marks', year],
    look: ['Appearance and reminders','settings',()=>[state.settings.remindAt && 'Reminder at '+state.settings.remindAt,cap(state.settings.paper)+' paper'].filter(Boolean).join(', '),look],
    edupage: ['EduPage', 'swap', () => 'Marks from the school website', null],
    data: ['Your planner', 'download', () => (Sync.on ? 'Syncing between devices' : state.meta.lastExport ? 'Last copy ' + relDayIn(ymd(new Date(state.meta.lastExport))) : 'Other devices, copies'), data],
  };

  const range = (x, kind) => html`<div class="fields"><label class="field"><span class="sr-only">First day</span><input type="date" class="input" value="${x.start}" data-change="opt-date" data-kind="${kind}" data-id="${x.id}" data-f="start" aria-label="First day"></label>
    <label class="field"><span class="sr-only">Last day</span><input type="date" class="input" value="${x.end}" data-change="opt-date" data-kind="${kind}" data-id="${x.id}" data-f="end" aria-label="Last day"></label></div>`;
  function year() {
    const off = state.daysOff.slice().sort((a, b) => a.start.localeCompare(b.start)), terms = state.terms.slice().sort((a, b) => a.start.localeCompare(b.start)), now = currentTerm();
    const missing = tjHolidays().filter(h => !state.daysOff.some(x => x.start <= h.start && x.end >= h.end));
    const row = (x, kind, last) => html`<div class="opt-dates" data-key="${kind}-${x.id}"><input class="input" value="${x.name}" placeholder="Winter holidays" maxlength="40" data-change="opt-date" data-kind="${kind}" data-id="${x.id}" data-f="name" aria-label="Name">
      <button type="button" class="btn icon quiet" data-act="opt-drop" data-kind="${kind}" data-id="${x.id}" aria-label="Remove ${x.name || 'this one'}" ${last ? raw('disabled') : ''}>${icon('x', 18)}</button>${range(x, kind)}</div>`;
    return html`<section class="block"><div class="block-head"><h2>Holidays and days off</h2></div><p class="soft">No lessons on these days, so homework moves past them.</p>
        ${off.length ? html`<div class="sheet rows">${off.map(x => row(x, 'daysOff'))}</div>` : ''}
        <div class="pills" style="margin-top:14px"><button class="btn" data-act="opt-add" data-kind="daysOff">Add days off</button>${missing.length ? html`<button class="btn quiet" data-act="off-tj">Add Tajikistan’s public holidays</button>` : ''}</div></section>
      <section class="block"><div class="block-head"><h2>Quarters</h2></div><p class="soft">Marks are averaged inside each one${now ? html`. Now: ${now.name}` : ''}.</p>
        <div class="sheet rows">${terms.map(x => row(x, 'terms', terms.length < 2))}</div>
        <div class="pills" style="margin-top:14px"><button class="btn" data-act="opt-add" data-kind="terms">Add one</button><button class="btn quiet" data-act="opt-terms" data-k="quarters">Use 4 quarters</button><button class="btn quiet" data-act="opt-terms" data-k="semesters">Use 2 semesters</button></div></section>
      <section class="block"><div class="block-head"><h2>Marks</h2></div><div class="sheet">${line('Highest mark', 'What a perfect answer gets at your school.', seg('gradeScale', [[5, '5'], [10, '10'], [12, '12'], [100, '100']]))}</div></section>`;
  }

  let offline = 'unknown';
  function offlineLine() {
    if (SANDBOX || location.protocol==='file:') return '';
    if (!('serviceWorker' in navigator)) {
      return line('Offline access unavailable','Keep this page open while studying. Save a copy before you leave.', '');
    }
    const [title, text, action] = ({
      unknown:['Offline access','Check this device before you leave Wi-Fi.','Check'],
      checking:['Checking offline access…','Verifying the app files in this browser.',''],
      ready:['Available offline','Homework, notes and cards can open here without internet. Sync and school updates need a connection.','Check again'],
      missing:['Offline copy incomplete','Reconnect to the internet to download missing app files. Your work stays in this browser.','Download missing files'],
      unavailable:['Offline access unconfirmed','Open Studyspace online, wait a moment and try again.','Try again']
    })[offline];
    return line(html`<span role="status" data-offline="${offline}">${title}</span>`,text,
      action ? html`<button type="button" class="btn" data-act="opt-offline">${action}</button>` : '', 'offline');
  }
  function checkOffline() {
    if (SANDBOX || offline==='checking' || !('serviceWorker' in navigator) || location.protocol==='file:') return;
    const repair=offline==='missing';
    offline='checking'; requestRender();
    let channel, finished=false;
    const finish = answer => {
      if (finished) return;
      finished=true; clearTimeout(timeout); channel?.port1.close();
      offline=answer;
      if (route.view==='settings' && route.arg==='data') requestRender();
    };
    const timeout=setTimeout(()=>finish('unavailable'),repair?18000:6000);
    const ask=worker=>{
      if (finished) return;
      try {
        if (!worker) return finish('unavailable');
        channel=new MessageChannel();
        channel.port1.onmessage=e=>finish(e.data===true?'ready':'missing');
        worker.postMessage(repair?'studyspace-repair':'studyspace-offline',[channel.port2]);
      } catch { finish('unavailable'); }
    };
    const sw=navigator.serviceWorker;
    if (sw.controller) ask(sw.controller);
    else sw.register('sw.js').then(()=>sw.ready).then(()=>ask(sw.controller)).catch(()=>finish('unavailable'));
  }
  ACT['opt-offline']=checkOffline;


  function data() {
    if (PREVIEW) return html`<div class="sheet empty"><b>This is a sample</b><p>Nothing here is saved. Your own planner stays untouched.</p></div>`;
    const copies = listBackups().slice().reverse(), old = findLegacyLocal(), size = known({ data: JSON.stringify(state) });
    return html`<section class="block"><div class="block-head"><h2>Other devices</h2></div><div class="sheet">${syncRow() || line('Sync', 'Not available in this copy of Studyspace.', '')}</div></section>
      <section class="block"><div class="block-head"><h2>Copies</h2></div><div class="sheet">
        ${line('Save a copy', html`One file with everything in it, ${size} KB. ${state.meta.lastExport ? 'Last one: ' + relDayIn(ymd(new Date(state.meta.lastExport))) + '.' : 'You have not saved one yet.'}`, html`<button class="btn" data-act="export">Save a copy</button>`)}
        ${line('Open a copy', 'Also opens planners from older versions and plans from Studyspace SAT and IELTS. You can undo it.', html`<button class="btn" data-act="import">Open a copy</button>`)}
        ${old ? line('Older Studyspace in this browser', `${nt((old.tasks || []).length, 'task', 'tasks')} and ${nt((old.subjects || []).length, 'subject', 'subjects')}. The old planner is not changed.`, html`<button class="btn" data-act="import-legacy">Bring it over</button>`) : ''}
        ${fileBackupRow()}
        ${line('Calendar file', 'Lessons, tests and homework for the calendar on your phone.', html`<button class="btn" data-act="export-ics">Save calendar</button>`)}</div></section>
      ${copies.length ? html`<section class="block"><div class="block-head"><h2>Go back to an earlier day</h2></div><p class="soft">Studyspace keeps one copy a day for a week.</p>
        <div class="sheet">${copies.map(b => line(relDay(b.day), `${known(b)} KB`, html`<button class="btn sm" data-act="restore-backup" data-day="${b.day}">Go back</button>`, 'b-' + b.day))}</div></section>` : ''}
      ${!SANDBOX && location.protocol!=='file:'?html`<section class="block"><div class="block-head"><h2>This device</h2></div><div class="sheet">${offlineLine()}</div></section>`:''}
      <section class="block"><div class="block-head"><h2>Start over</h2></div><div class="sheet">${line('Delete everything', 'Removes the whole planner from this browser.', html`<button class="btn danger" data-act="erase">Delete</button>`)}</div></section>`;
  }

  function render(arg) {
    const key = Object.hasOwn(PAGES,arg) && PAGES[arg][3] ? arg : '', shown = key || 'timetable', [title, , , body] = PAGES[shown];
    return html`<div class="opts ${key ? 'inside' : ''}">
      <div class="opt-nav"><div class="page-head"><h1>Settings</h1></div>
        <nav class="sheet rows" aria-label="Settings">${Object.entries(PAGES).map(([k, [name, ic, sub, fn]]) => html`<a class="row" href="#/${fn ? 'settings/' + k : k}" ${k === shown ? raw('aria-current="page"') : ''}>${icon(ic, 21)}<span class="row-main"><span class="row-title">${name}</span><span class="row-sub">${sub()}</span></span>${icon('right', 18)}</a>`)}</nav>
        <p class="about" style="margin:18px 4px">Studyspace ${APP_VERSION}. ${Sync.on ? 'Your planner is encrypted before it leaves this device.' : 'Your planner stays on this device.'} </p></div>
      <div class="opt-body" data-key="opt-${shown}"><a class="back" href="#/settings">${icon('left', 16)}Settings</a><div class="page-head"><h1>${title}</h1></div>${body()}</div></div>`;
  }
  return { render };
})();
VIEWS.settings = { title: 'Settings', render: arg => Options.render(arg) };

ACT['opt-set'] = el => { const { k, v } = el.dataset; commit(s => { s.settings[k] = k === 'gradeScale' ? +v : v; }, { noUndo: true }); applySettings(); requestRender(); };
ON.change['opt-prompts']=el=>commit(s=>{ s.settings.noTimetable=!el.checked; });
ON.change['opt-remind'] = el => {
  const v = isTime(el.value) ? el.value : '';
  commit(s => { s.settings.remindAt = v; }, { noUndo: true });
  if (v && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(p => { if (p !== 'granted') toast('Notifications are off, so the reminder shows inside Studyspace.'); }).catch(() => {});
};
ON.change['opt-count']=el=>{
  const k=el.dataset.k;
  if(!['newPerDay','dailyGoal'].includes(k))return;
  if(!el.value || !el.reportValidity()){el.value=state.settings[k];return;}
  commit(s=>{s.settings[k]=el.valueAsNumber;},{noUndo:true});
};
ACT['opt-hours']=()=>openModal({
  title:'Study hours',cls:'narrow',
  body:html`<p class="small soft">The homework planner suggests times in this window, around classes and other plans.</p>
    <div class="fields opt-hours">
      <label class="field"><span>From</span><input class="input" type="time" name="start" required value="${state.settings.windowStart}"></label>
      <label class="field"><span>Until</span><input class="input" type="time" name="end" required value="${state.settings.windowEnd}"></label>
    </div><p class="small danger-t" role="alert" data-hours-error></p>`,
  foot:html`<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Save</button>`,
  onSubmit:(d,f)=>{
    if(!f.reportValidity())return false;
    if(d.start>=d.end){$('[data-hours-error]',f).textContent='Choose an end time after the start.';return false;}
    commit(s=>Object.assign(s.settings,{windowStart:d.start,windowEnd:d.end}),{noUndo:true});
  }
});
ACT['opt-terms'] = el => { commit(s => { s.terms = defaultTerms(el.dataset.k); }); toastUndo('Dates changed. Check them against your school’s.'); };
ACT['opt-add'] = el => {
  const kind = el.dataset.kind, last = state[kind].slice().sort((a, b) => b.end.localeCompare(a.end))[0], id = uid();
  const start = last && last.end >= todayStr() ? addDays(last.end, 1) : todayStr();
  commit(s => { s[kind].push({ id, name: kind === 'terms' ? `Quarter ${s.terms.length + 1}` : '', start, end: kind === 'terms' ? addDays(start, 60) : start }); });
  setTimeout(() => $(`[data-key="${kind}-${id}"] input`)?.focus(), 60);
};
ACT['opt-drop'] = el => { const { kind, id } = el.dataset; if (kind === 'terms' && state.terms.length < 2) return; commit(s => { s[kind] = s[kind].filter(x => x.id !== id); }); toastUndo('Removed'); };
ON.change['opt-date'] = el => {
  const { kind, id, f } = el.dataset, x = byId(state[kind], id), v = el.value.trim(); if (!x) return;
  if (f !== 'name' ? !isYmd(v) : kind === 'terms' && !v) { requestRender(); return; }
  const next = { ...x, [f]: f === 'name' ? v.slice(0, 40) : v };
  if (next.end < next.start) { if (f === 'start' && kind === 'daysOff') next.end = next.start; else { toast('The last day has to come after the first.', { kind: 'danger' }); requestRender(); return; } }
  commit(s => { Object.assign(byId(s[kind], id), next); });
};
ACT['off-tj'] = () => {
  const add = tjHolidays().filter(h => !state.daysOff.some(x => x.start <= h.start && x.end >= h.end));
  commit(s => { for (const h of add) s.daysOff.push({ id: uid(), ...h }); });
  toastUndo(`${nt(add.length, 'holiday', 'holidays')} added. Check them against your school’s.`);
};
ACT['export-ics'] = () => { exportICS(); toast('Calendar file saved to your downloads'); };
ACT.import = () => pickFile(text => importAny(text));
ACT['import-legacy'] = () => { const l = findLegacyLocal(); if (l) importLegacy(l); };
ACT['restore-backup'] = el => {
  const b = listBackups().find(x => x.day === el.dataset.day); if (!b) return;
  try { replaceState(parseStoredPlanner(b.data)); state.profile.onboarded = true; toastUndo(`Back to ${fmtDate(b.day, 'long')}`); } catch { toast('That copy could not be read.', { kind: 'danger' }); }
};
/* Only this browser: it leaves sync and lets go of the backup file first, otherwise the empty planner would follow to both. */
ACT.erase = () => confirmModal('Delete everything?', `Homework, marks, cards and notes in this browser are deleted for good, and so are the daily copies. ${Sync.on || FileBackup.status !== 'off' ? 'Your other devices and your backup file keep theirs.' : 'Save a copy first if you might want them back.'}`, 'Delete everything', async () => {
  if (FileBackup.status !== 'off') await FileBackup.stop();
  if (Sync.on) await Sync.stop(false);
  if (typeof forgetEdu === 'function') forgetEdu();
  try { if (!PREVIEW) { localStorage.removeItem(BACKUP_KEY); for (const k of Object.keys(sessionStorage)) if (k.startsWith(STORE_KEY)) sessionStorage.removeItem(k); } } catch { /* storage may be blocked */ }
  clearStudyDrafts();Capture.reset();Focus.reset();Week.reset();
  const theme = state.settings.theme;
  undoStack.length = 0; state = freshState(); state.settings.theme = theme; state.profile.onboarded = true; state.meta.moved = 'new';
  Builder.reset(); applySettings(); saveNow({replace:true}); location.hash = '#/today'; requestRender();
});
