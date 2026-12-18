'use strict';
/* ───────────── Settings ───────────── */

const SETTINGS_TABS = [['profile', 'Profile', 'user'], ['look', 'Appearance', 'brush'], ['study', 'Study', 'timer'], ['timetable', 'Timetable', 'calendar'], ['data', 'Your data', 'download']];

function setRow(label, hint, control, key) {
  const title = key ? html`<label class="h3" for="setting-${key}">${label}</label>` : html`<div class="h3">${label}</div>`;
  return html`<div class="set-row"><div class="grow">${title}${hint ? html`<div class="small muted">${hint}</div>` : ''}</div><div class="set-ctl">${control}</div></div>`;
}
const numInput = (key, min, max, step = 1, suffix = '') => html`<div class="row" style="gap:8px"><input type="number" id="setting-${key}" class="input num" style="width:86px" min="${min}" max="${max}" step="${step}" value="${state.settings[key]}" data-change="set-num" data-k="${key}">${suffix ? html`<span class="small muted">${suffix}</span>` : ''}</div>`;
const toggle = key => html`<span class="switch"><input type="checkbox" id="setting-${key}" ${state.settings[key] ? raw('checked') : ''} data-change="set-bool" data-k="${key}"><i></i></span>`;
const segSet = (key, opts) => html`<div class="seg">${opts.map(([v, l]) => html`<button aria-pressed="${String(String(state.settings[key]) === String(v))}" class="${String(state.settings[key]) === String(v) ? 'on' : ''}" data-act="set-val" data-k="${key}" data-v="${v}">${l}</button>`)}</div>`;

function settingsProfile() {
  const p = state.profile;
  return html`<section class="card pad set profile-card">
    <div class="row profile-heading"><span class="avatar">${(p.name || 'S').charAt(0).toUpperCase()}</span>
      <div class="grow"><div class="h2">${p.name || t('Student')}</div><div class="small muted">${t('Studying here since {d}', { d: fmtDate(ymd(new Date(state.createdAt)), 'full') })}</div></div>
    </div>
    <div class="profile-fields">${[['name', 'Name', 'Your name'], ['school', 'School', 'School name'], ['grade', 'Grade / year', 'Grade or year']].map(([k, label, placeholder]) => html`
      <label class="field">${t(label)}<input class="input" value="${p[k]}" data-change="profile" data-k="${k}" placeholder="${t(placeholder)}"></label>`)}
    </div>
  </section>`;
}
function settingsLook() {
  return html`<section class="card pad set">
    <h2 class="h2">${t('Theme')}</h2><div class="small muted">${t('Auto follows your device.')}</div>
    <div class="theme-options" role="group" aria-label="Theme">${['auto', 'light', 'dark'].map(k => html`
      <button data-act="set-val" data-k="theme" data-v="${k}" aria-pressed="${String(state.settings.theme === k)}">
        <span class="theme-preview" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="theme-caption">${t(cap(k))}${icon('check', 14)}</span>
      </button>`)}
    </div>
    ${setRow(t('Accent colour'), cap(state.settings.accent), html`<div class="swatches" role="group" aria-label="Accent colour">${Object.entries(ACCENTS).map(([k, c]) => html`<button class="swatch ${state.settings.accent === k ? 'on' : ''}" style="--c:${c}" data-act="set-val" data-k="accent" data-v="${k}" aria-pressed="${String(state.settings.accent === k)}" aria-label="${k}" title="${cap(k)}">${icon('check', 16)}</button>`)}</div>`)}
    ${setRow('Today’s backdrop', scenes[currentScene()], html`<button class="btn sm" data-act="choose-scene">${icon('landscape',16)}Change</button>`)}
    ${setRow('Pause scenery', 'Keep the illustrations still throughout your planner.', toggle('stillSky'), 'stillSky')}
    ${setRow('Today’s shortcuts', 'Pick four tools for the row below your backdrop on this device.', html`<button class="btn sm" data-act="edit-day-tools">Customize</button>`)}
    ${setRow('Phone shortcuts', 'Choose the three tabs between Today and More on this device.', html`<button class="btn sm" data-act="edit-tabs">Customize</button>`)}
    ${setRow(t('Sounds'), t('A soft chime when a session ends or a task is done.'), toggle('sound'), 'sound')}
  </section>`;
}
function settingsStudy() {
  const s = state.settings;
  return html`<section class="card pad set">
    <div class="eyebrow">${t('Focus timer')}</div>
    ${setRow(t('Focus length'), '', numInput('focusMin', 5, 180, 5, t('min')), 'focusMin')}
    ${setRow(t('Short break'), '', numInput('shortMin', 1, 30, 1, t('min')), 'shortMin')}
    ${setRow(t('Long break'), t('After every {n} focus sessions.', { n: s.longEvery }), html`<div class="row" style="gap:8px">${numInput('longMin', 5, 60, 5, t('min'))}</div>`, 'longMin')}
    ${setRow(t('Sessions before a long break'), '', numInput('longEvery', 2, 8), 'longEvery')}
    ${setRow(t('Start breaks automatically'), '', toggle('autoBreak'), 'autoBreak')}
    ${setRow(t('Notify me when the timer ends'), t('Shows a system notification if the app is in the background.'), toggle('notify'), 'notify')}
  </section>
  <section class="card pad set">
    <div class="eyebrow">${t('Planning')}</div>
    ${setRow(t('Evening homework reminder'), t('At this time, a notification lists the homework still open for the next school day. Works while Studyspace is open, even in a background tab.'),
      html`<select class="select" style="width:120px" data-change="set-remind" aria-label="Evening homework reminder">${options([['', t('Off')], ...['17:00', '18:00', '19:00', '20:00', '21:00', '22:00'].map(x => [x, x])], state.settings.remindAt)}</select>`)}
    ${setRow(t('Daily focus goal'), t('Tracks your daily focus progress.'), numInput('dailyGoal', 15, 600, 15, t('min')), 'dailyGoal')}
    ${setRow(t('Default study hours'), s.windowEnd > s.windowStart ? t('Used on days without custom hours.') : t('Choose an end time after the start to use Auto-plan.'), html`<div class="row" style="gap:6px"><input type="time" class="input" aria-label="${t('Study window start')}" style="width:112px" value="${s.windowStart}" data-change="set-time" data-k="windowStart"><span class="faint">–</span><input type="time" class="input" aria-label="${t('Study window end')}" style="width:112px" value="${s.windowEnd}" data-change="set-time" data-k="windowEnd"></div>`)}
    ${setRow(t('Weekly availability'), t('Choose when you can study on each weekday.'), html`<div class="row wrap">${Array.from({length: 7}, (_, i) => {
      const date = addDays(weekStart(todayStr()), i);
      return html`<button class="btn sm" data-act="weekday-hours" data-date="${date}" aria-label="${wdName(dow(date), 'long')} study hours">${wdName(dow(date), 'short')}</button>`;
    })}</div>`)}
    ${setRow(t('Calendar hours'), t('The part of the day shown in the week view.'), html`<div class="row" style="gap:6px"><select class="select" style="width:96px" data-change="set-num" data-k="dayStart" aria-label="Calendar start time">${options(Array.from({ length: 13 }, (_, i) => [i, pad(i) + ':00']), s.dayStart)}</select><span class="faint">–</span><select class="select" style="width:96px" data-change="set-num" data-k="dayEnd" aria-label="Calendar end time">${options(Array.from({ length: 9 }, (_, i) => [16 + i, pad(16 + i) + ':00']), s.dayEnd)}</select></div>`)}
  </section>
  <section class="card pad set">
    <div class="eyebrow">${t('Learning')}</div>
    ${setRow(t('New flashcards per day'), t('Reviews are never limited — only brand-new cards.'), numInput('newPerDay', 0, 200, 5), 'newPerDay')}
    ${setRow(t('Grading scale'), t('Existing grades keep their own “out of” value.'), segSet('gradeScale', [[10, '1 – 10'], [5, '1 – 5'], [100, '0 – 100']]))}
  </section>
  ${termsEditor()}
  ${daysOffEditor()}`;
}
ACT['weekday-hours'] = btn => openStudyHours(btn.dataset.date, true, requestRender);
function termsEditor() {
  const ts = state.terms.slice().sort((a, b) => a.start.localeCompare(b.start)), now = currentTerm();
  return html`<section class="card pad set">
    <div class="spread"><div class="eyebrow">${t('School terms')}</div>
      <div class="row" style="gap:6px"><button class="btn sm ghost" data-act="terms-preset" data-k="quarters">${t('4 quarters')}</button><button class="btn sm ghost" data-act="terms-preset" data-k="semesters">${t('2 semesters')}</button></div></div>
    <div class="small muted" style="margin:4px 0 10px">${t('Grades are averaged per term, like on your report card. Set the dates your school uses.')}</div>
    ${ts.map(x => html`<div class="term-row" data-key="term-${x.id}">
      <input class="input" value="${t(x.name)}" data-change="term-field" data-id="${x.id}" data-f="name" aria-label="${t('Name')}">
      <input type="date" class="input" value="${x.start}" data-change="term-field" data-id="${x.id}" data-f="start" aria-label="${t('Start')}">
      <span class="faint">–</span>
      <input type="date" class="input" value="${x.end}" data-change="term-field" data-id="${x.id}" data-f="end" aria-label="${t('End')}">
      ${now && now.id === x.id ? html`<span class="chip accent">${t('now')}</span>` : html`<span class="chip" style="visibility:hidden">${t('now')}</span>`}
      <button class="btn icon sm ghost" data-act="term-del" data-id="${x.id}" title="${t('Remove')}" ${ts.length < 2 ? raw('disabled') : ''}>${icon('x', 14)}</button>
    </div>`)}
    <button class="btn sm soft" style="margin-top:10px" data-act="term-add">${icon('plus', 14)}${t('Add term')}</button>
  </section>`;
}
/* holidays and breaks: no classes, no homework due, countdowns skip them */
function daysOffEditor() {
  const list = state.daysOff.slice().sort((a, b) => a.start.localeCompare(b.start)), today = todayStr();
  const missing = tjHolidays().filter(h => !state.daysOff.some(x => x.start <= h.start && x.end >= h.end));
  return html`<section class="card pad set" id="days-off">
    <div class="spread"><div class="eyebrow">${t('Holidays and days off')}</div>
      ${missing.length ? html`<button class="btn sm ghost" data-act="off-tj" title="${missing.map(h => h.name).join(', ')}">${icon('plus', 13)}${t('Public holidays of Tajikistan')}</button>` : ''}</div>
    <div class="small muted" style="margin:4px 0 10px">${t('On these days the timetable is empty: no classes on Today or in the Diary, and homework is never set for them. Add your breaks and any day the school is closed.')}</div>
    ${list.map(x => html`<div class="term-row off-row ${x.end < today ? 'past' : ''}" data-key="off-${x.id}">
      <input class="input" value="${x.name}" placeholder="${t('e.g. Winter break')}" data-change="off-field" data-id="${x.id}" data-f="name" aria-label="${t('Name')}">
      <input type="date" class="input" value="${x.start}" data-change="off-field" data-id="${x.id}" data-f="start" aria-label="${t('Start')}">
      <span class="faint">–</span>
      <input type="date" class="input" value="${x.end}" data-change="off-field" data-id="${x.id}" data-f="end" aria-label="${t('End')}">
      <span class="tiny faint num off-len">${nt(diffDays(x.end, x.start) + 1, 'day', 'days')}</span>
      <button class="btn icon sm ghost" data-act="off-del" data-id="${x.id}" title="${t('Remove')}">${icon('x', 14)}</button>
    </div>`)}
    ${list.length ? '' : html`<div class="small faint" style="padding:2px 0 6px">${t('Nothing added yet — every weekday counts as a school day.')}</div>`}
    <button class="btn sm soft" style="margin-top:10px" data-act="off-add">${icon('plus', 14)}${t('Add days off')}</button>
  </section>`;
}
function settingsTimetable() {
  const days = WD_KEYS.filter(n => n <= 5 || state.lessons.some(l => l.day === n) || n === 6);
  return html`
  <div class="tt-tools">
    <div class="small muted">Add your weekly classes. Orbit keeps study blocks clear of lesson times.</div>
    <div class="row wrap">
      <button class="btn primary" data-act="build-day">${icon('calendar',16)}Build a day</button>
      <button class="btn" data-act="add-lesson">${icon('plus',16)}Add class</button>
      <button class="btn" data-act="paste-timetable">${icon('list',16)}Paste timetable</button>
    </div>
  </div>
  ${state.subjects.length ? html`<div class="tt-grid">${days.map(n => {
    const ls = state.lessons.filter(l => l.day === n).sort((a, b) => a.start.localeCompare(b.start));
    return html`<section class="card tt-day ${dow(todayStr()) === n ? 'today' : ''}"><div class="tt-head"><b>${wdName(n, 'long')}</b><span class="tiny faint">${ls.length || ''}</span></div>
      ${ls.map(l => html`<button class="tt-lesson" data-key="l-${l.id}" data-act="edit-lesson" data-id="${l.id}" style="--c:${subjColor(l.subjectId)}"><span class="num tiny">${l.start}<br>${l.end}</span><i class="agenda-bar"></i><span class="grow trunc" style="text-align:left"><b class="trunc" style="display:block">${subjName(l.subjectId) || t('Class')}</b>${l.room ? html`<span class="tiny faint">${l.room}</span>` : ''}</span></button>`)}
      <button class="tt-add" data-act="add-lesson" data-day="${n}">${icon('plus', 14)}${t('Add')}</button>
    </section>`; })}</div>` : html`<div class="card">${emptyState('book', t('Add your subjects first'), t('Classes are linked to subjects.'), html`<a class="btn primary" href="#/subjects">${t('Go to subjects')}</a>`)}</div>`}`;
}
/* A paper timetable can be entered in any order. Existing lessons stay locked
   so their IDs, dated substitutions and lesson notes are never detached. */
function buildSchoolDay(initial) {
  if (!state.subjects.length) { go('subjects'); toast('Add a subject to start your timetable.'); return; }
  let day = WD_KEYS.includes(initial) ? initial : dow(todayStr()), reviewing = false, form;
  const bells = [], drafts = new Map();
  // A short day may have different bells. Avoid offering two overlapping
  // slots drawn from two different school days.
  for (const [start,end] of currentBells()) {
    if (isTime(start) && isTime(end) && start<end && (!bells.length || start>=bells.at(-1)[1])) bells.push([start,end]);
  }
  if (!bells.length) bells.push(['08:00','08:45']);
  while (bells.length<7 && toMin(bells.at(-1)[1])<1380) bells.push(periodTime(bells,bells.length));
  const overlaps = (a,b) => a.start < b.end && b.start < a.end;
  const saved = d => state.lessons.filter(l=>l.day===d);
  const byStart = (a,b) => a.start.localeCompare(b.start);
  const blank = (d,start,end) => ({day:d,start,end,subjectId:'',room:''});
  const rows = d => {
    if (!drafts.has(d)) {
      const busy = saved(d);
      drafts.set(d,bells.map(([start,end])=>blank(d,start,end)).filter(x=>!busy.some(y=>overlaps(x,y))));
    }
    return drafts.get(d);
  };
  const pending = d => (drafts.get(d)||[]).filter(x=>x.subjectId);
  const additions = () => WD_KEYS.flatMap(d=>pending(d).sort(byStart));
  const source = d => [...saved(d),...pending(d)].sort(byStart);
  const issue = item => {
    if (!subjectOf(item.subjectId)) return 'Subject unavailable';
    if (!isTime(item.start) || !isTime(item.end) || item.start >= item.end) return 'Check the start and end times';
    const conflict = source(item.day).find(x=>x!==item && overlaps(x,item));
    return conflict ? 'Overlaps ' + (subjName(conflict.subjectId) || 'another class') + ' at ' + conflict.start : '';
  };
  const choices = () => WD_KEYS.filter(d=>d!==day && source(d).length);
  const total = d => pending(d).length;
  const field = key => $('[data-build-'+key+']',form);
  function summary() {
    const list = additions(), problem = list.find(issue);
    const action = field('action');
    action.disabled = !list.length || !!problem;
    const label = nt(list.length,'class','classes');
    action.textContent = reviewing ? 'Add ' + label : list.length ? 'Review ' + label : 'Review';
    if (reviewing) return;
    field('status').textContent = problem ? wdName(problem.day) + ' · ' + issue(problem) :
      list.length ? label + ' ready across ' + nt(new Set(list.map(x=>x.day)).size,'day','days') : 'Choose subjects and leave free periods blank.';
    for (const btn of $$('[data-build-day]',form)) {
      const d = +btn.dataset.buildDay;
      btn.classList.toggle('pending',!!total(d));
      btn.setAttribute('aria-label',wdName(d,'long') + (total(d) ? ', ' + total(d) + ' new' : ''));
    }
    for (const row of $$('[data-build-row]',form)) {
      const item = rows(day)[+row.dataset.buildRow], message = item.subjectId && issue(item);
      row.classList.toggle('selected',!!item.subjectId);
      row.style.setProperty('--c',subjColor(item.subjectId));
      $('[data-build-error]',row).textContent = message;
      const times = $('[data-build-time]',row);
      $('b',times).textContent=item.start || 'Start';
      $('span',times).textContent=item.end || 'End';
      $('[data-k=room]',row).disabled = !item.subjectId;
    }
  }
  const timeLabel = item => html`<b>${item.start||'Start'}</b><span>${item.end||'End'}</span>${icon('edit',12)}`;
  const fixed = (x,existing) => html`<div class="builder-fixed" style="--c:${subjColor(x.subjectId)}">
    <span class="num">${x.start}–${x.end}</span><b>${subjName(x.subjectId) || 'Class'}${x.room ? ' · ' + x.room : ''}</b>
    ${existing ? html`<small>Saved</small>` : ''}
  </div>`;
  function row(x) {
    const n = rows(day).indexOf(x);
    if (n<0) return fixed(x,true);
    const label = 'period starting ' + x.start;
    return html`<div class="builder-row" data-build-row="${n}">
      <button class="builder-time num" type="button" data-build-time aria-expanded="false" aria-label="Edit times for ${label}">${timeLabel(x)}</button>
      <select class="select" aria-label="Subject for ${label}" data-k="subjectId">${subjectOptions(x.subjectId,'Free period')}</select>
      <input class="input" data-k="room" aria-label="Room for ${label}" autocomplete="off" placeholder="Room" value="${x.room}">
      <div class="build-times" hidden>
        <label>Start<input type="time" class="input" data-k="start" value="${x.start}"></label>
        <label>End<input type="time" class="input" data-k="end" value="${x.end}"></label>
      </div>
      <span class="build-error" data-build-error></span>
    </div>`;
  }
  function showDay(message='') {
    reviewing = false;
    field('back').hidden = true;
    field('cancel').hidden = false;
    const copies = choices(), body = $('.modal-body',form);
    body.innerHTML = html`<div class="build-week" role="group" aria-label="Day to build">
      ${WD_KEYS.map(d=>html`<button type="button" data-build-day="${d}" aria-pressed="${String(day===d)}">${wdName(d)}</button>`)}
    </div>
    <div class="build-heading"><b>${wdName(day,'long')}</b>
      ${copies.length ? html`<select class="select" data-build-copy aria-label="Copy classes into free times">
        <option value="">Copy from…</option>${options(copies.map(d=>[d,wdName(d,'long')]),'')}</select>` : ''}
    </div>
    <p class="small muted" data-build-status role="status"></p>
    ${message ? html`<p class="build-notice" role="status">${message}</p>` : ''}
    <div class="build-list">${[...saved(day),...rows(day)].sort(byStart).map(row)}</div>
    <button type="button" class="btn sm soft" data-build-more>${icon('plus',15)}Add period</button>
    <small class="muted">Tap a time to change it. Saved classes stay in place.</small>`;
    body.scrollTop=0;
    summary();
  }
  function copyFrom(d) {
    let count=0, skipped=0;
    const items = rows(day);
    for (const item of source(d)) {
      if (issue(item) || source(day).some(x=>overlaps(x,item))) { skipped++; continue; }
      // Keep copied bell times even if this weekday has a different timetable.
      const same = items.find(x=>x.start===item.start);
      const copy = {...blank(day,item.start,item.end),subjectId:item.subjectId,room:item.room||''};
      if (same) Object.assign(same,copy); else items.push(copy);
      count++;
    }
    drafts.set(day,items.filter(x=>x.subjectId || !source(day).some(y=>overlaps(x,y))));
    showDay(nt(count,'class','classes') + ' copied' + (skipped ? ' · ' + skipped + ' skipped due to a conflict' : ''));
    field('copy')?.focus({preventScroll:true});
  }
  function review() {
    reviewing = true;
    const body = $('.modal-body',form);
    body.innerHTML = html`<p class="small muted">These classes repeat every week. Existing classes and one-day changes will stay in place.</p>
      ${WD_KEYS.filter(total).map(d=>html`<section class="build-review">
        <h3 class="h3">${wdName(d,'long')}</h3>${pending(d).sort(byStart).map(x=>fixed(x,false))}
      </section>`)}`;
    body.scrollTop=0;
    field('cancel').hidden = true;
    field('back').hidden = false;
    summary();
    field('back').focus({preventScroll:true});
  }
  openModal({
    title:'Build a day',cls:'day-builder',
    body:'',
    foot:html`<button type="button" class="btn ghost" data-build-cancel data-close>Cancel</button>
      <button type="button" class="btn" data-build-back hidden>Back</button>
      <button class="btn primary" type="submit" data-build-action>Review</button>`,
    onMount:root=>{
      form = $('form',root); showDay();
      field('back').onclick = ()=>{ showDay(); $('[aria-pressed=true]',form).focus(); };
      form.addEventListener('click',e=>{
        const btn=e.target.closest('button');
        if (!btn || reviewing) return;
        if (btn.hasAttribute('data-build-day')) {
          day=+btn.dataset.buildDay; showDay(); $('[aria-pressed=true]',form).focus({preventScroll:true});
        } else if (btn.hasAttribute('data-build-time')) {
          const area=$('.build-times',btn.parentElement);
          area.hidden=!area.hidden;
          btn.setAttribute('aria-expanded',String(!area.hidden));
          if (!area.hidden) $('input',area).focus();
        } else if (btn.hasAttribute('data-build-more')) {
          const last = [...saved(day),...rows(day)].map(x=>x.end).filter(isTime).sort().at(-1);
          const start = last ? toMin(last)+10 : 480;
          if (start>=1439) { toast('No space left before midnight. Edit an earlier period.'); return; }
          rows(day).push(blank(day,fromMin(start),fromMin(Math.min(start+45,1439))));
          showDay(); $$('[data-build-row] select',form).at(-1).focus();
        }
      });
      const edit = e => {
        const target = e.target, k = target.dataset.k;
        if (!k || reviewing) return;
        const item = rows(day)[+target.closest('[data-build-row]').dataset.buildRow];
        if (k==='subjectId' && item.subjectId!==target.value) {
          item.room=subjectOf(target.value)?.room || '';
          $('[data-k=room]',target.parentElement).value=item.room;
        }
        item[k]=target.value; summary();
      };
      form.addEventListener('input',edit);
      form.addEventListener('change',e=>{
        if (e.target.hasAttribute('data-build-copy') && e.target.value) copyFrom(+e.target.value);
        else edit(e);
      });
    },
    onSubmit:()=>{
      const list=additions(), problem=list.find(issue);
      if (!list.length || problem) {
        if (problem) day=problem.day;
        showDay('Review the times and subjects before adding.'); return false;
      }
      if (!reviewing) { review(); return false; }
      commit(s=>{for (const item of list) s.lessons.push({...item,id:uid(),room:item.room.trim()});});
      toastUndo(nt(list.length,'class','classes') + ' added');
    },
  });
}
ACT['build-day'] = el => buildSchoolDay(+el?.dataset.day);

/* the whole week in one go: one line per day, plus the bell times */
function openTimetablePaste() {
  const bellsText = currentBells().map(([a, b]) => `${a}–${b}`).join('\n');
  const example = 'Mon: Algebra, Tajik, Physics, English\nTue: Geometry, Russian, Chemistry (204)\n…';
  let plan = null;
  openModal({
    title: t('Paste your timetable'), cls: 'wide',
    body: html`
      <div class="tp-grid">
        <label class="field"><span>${t('Classes — one line per day')}</span><textarea class="input tp-text" name="tt" rows="7" spellcheck="false" placeholder="${example}"></textarea></label>
        <label class="field"><span>${t('Bell times')}</span><textarea class="input tp-bells num" name="bells" rows="7" spellcheck="false">${bellsText}</textarea></label>
      </div>
      <div class="hint" style="margin-top:-6px">${t('Start a line with the day (Mon, Monday, Душанбе…) or put the day on its own line with one class per line under it. Use “—” for a free period and brackets for the room. Subjects you do not have yet are created.')}</div>
      <div id="tp-preview" class="tp-preview"></div>
      <label class="row small" style="cursor:pointer;gap:10px"><span class="switch"><input type="checkbox" name="replace" checked><i></i></span>${t('Replace the classes already on these days')}</label>`,
    foot: html`<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary" id="tp-save" disabled>${t('Set timetable')}</button>`,
    onMount: scrim => {
      const tt = scrim.querySelector('[name=tt]'), bl = scrim.querySelector('[name=bells]'), prev = scrim.querySelector('#tp-preview'), save = scrim.querySelector('#tp-save');
      const draw = () => {
        const p = parseTimetable(tt.value), bells = parseBells(bl.value), fresh = new Map();
        plan = { days: p.order.map(d => ({ d, items: p.days[d].map((x, i) => x && { ...x, subject: findSubjectByName(x.name), time: periodTime(bells, i) }) })), bells };
        for (const day of plan.days) for (const x of day.items) if (x && !x.subject) fresh.set(normName(x.name), x.name);
        plan.fresh = [...fresh.values()];
        const n = sum(plan.days, day => day.items.filter(Boolean).length);
        save.disabled = !n;
        prev.innerHTML = !plan.days.length ? '' : String(html`
          ${plan.days.map(({ d, items }) => html`<div class="tp-day"><b>${wdName(d, 'short')}</b><div class="tp-items">${items.map((x, i) => !x ? html`<span class="tp-item free"><small class="num">${i + 1}</small>—</span>`
            : html`<span class="tp-item ${x.subject ? '' : 'new'}" style="--c:${x.subject ? x.subject.color : 'var(--text-3)'}" title="${x.time[0]}–${x.time[1]}${x.room ? ' · ' + x.room : ''}"><small class="num">${i + 1}</small>${x.subject ? x.subject.name : x.name}${x.subject ? '' : html` <em>${t('new')}</em>`}</span>`)}</div></div>`)}
          <div class="small muted">${t('{n} on {d}', { n: nt(n, 'class', 'classes'), d: nt(plan.days.length, 'day', 'days') })}${plan.fresh.length ? html` · ${t('new subjects: {list}', { list: plan.fresh.join(', ') })}` : ''}</div>`);
      };
      tt.addEventListener('input', draw); bl.addEventListener('input', draw); draw();
    },
    onSubmit: d => {
      if (!plan || !plan.days.length) return false;
      commit(s => {
        const made = new Map();
        for (const name of plan.fresh) { const sub = subjectFromName(name, s.subjects.length); s.subjects.push(sub); made.set(normName(name), sub); }
        for (const { d: day, items } of plan.days) {
          if (d.replace) s.lessons = s.lessons.filter(l => l.day !== day);
          items.forEach(x => { if (!x) return; const sub = x.subject || made.get(normName(x.name)); s.lessons.push({ id: uid(), subjectId: sub.id, day, start: x.time[0], end: x.time[1], room: x.room }); });
        }
      });
      toastUndo(t('Timetable set — {n}', { n: nt(sum(plan.days, day => day.items.filter(Boolean).length), 'class', 'classes') }));
    },
  });
}
ACT['paste-timetable'] = () => openTimetablePaste();

function offlineAccessRow() {
  if (SANDBOX || location.protocol === 'file:') return '';
  const states = {
    ready: ['Ready for offline use', 'You can reopen this app and keep studying without a connection.', 'ok'],
    preparing: ['Preparing offline access…', 'Keep this tab open while the app downloads.', ''],
    failed: ['Offline download incomplete', 'Reopen the app with a connection to finish downloading it.', 'warn'],
    unavailable: ['Offline access unavailable', 'This browser cannot install an offline copy of the app.', 'warn'],
  };
  const [label, hint, color] = states[offlineReadiness];
  return setRow(t('Offline access'), t(hint), html`<div class="fb-head" role="status" data-offline-readiness><span class="fb-dot ${color}"></span>${t(label)}</div>`);
}
function settingsData() {
  if (PREVIEW) return html`<section class="card pad"><h2 class="h2">Sample workspace</h2><p class="muted">Changes here disappear when you reload. Exit the preview to manage backups, import data or connect another device.</p></section>`;
  const size = (() => { try { return (localStorage.getItem(STORE_KEY) || '').length; } catch (e) { return 0; } })();
  const backups = listBackups().slice().reverse();
  const legacy = findLegacyLocal();
  return html`
  <section class="card pad set">
    <div class="row" style="gap:12px;align-items:flex-start;margin-bottom:6px"><span class="glyph" style="--c:var(--ok)">${icon('check', 18)}</span><div><div class="h3">${Sync.on ? t('Stored on this device, synced encrypted') : t('Everything stays on this device')}</div><div class="small muted">${Sync.on ? t('No account and no tracking. This browser holds your workspace ({kb} KB). Your connected devices share an encrypted copy.', { kb: Math.max(1, Math.round(size / 1024)) }) : t('Your workspace uses {kb} KB in this browser. Export a backup to keep a separate copy.', { kb: Math.max(1, Math.round(size / 1024)) })}</div></div></div>
    ${offlineAccessRow()}
    ${syncRow()}
    ${setRow('EduPage', 'Grades, science homework and attendance', html`<a class="btn" href="#/edupage" aria-label="Open EduPage">Open ${icon('right', 15)}</a>`)}
    ${fileBackupRow()}
    ${setRow(t('Export a backup'), html`${t('One JSON file with everything. Keep a copy somewhere safe, or move it to another device.')} <b>${state.meta.lastExport ? t('Last copy: {d}.', { d: fmtDate(ymd(new Date(state.meta.lastExport)), 'short') }) : FileBackup.covers() ? '' : t('You have not saved a copy yet.')}</b>`, html`<button class="btn" data-act="export">${icon('download', 15)}${t('Export')}</button>`)}
    ${setRow(t('Add to your phone’s calendar'), t('Timetable, study blocks, exams and deadlines as one .ics file — open it on your phone or import it into Google Calendar.'), html`<button class="btn" data-act="export-ics">${icon('calendar', 15)}${t('Export .ics')}</button>`)}
    ${setRow(t('Import'), t('Restore a Studyspace Orbit backup, bring over a backup from the older Studyspace (v1–v8), or add a study plan saved by Studyspace SAT.'), html`<button class="btn" data-act="import">${icon('upload', 15)}${t('Import file')}</button>`)}
    ${legacy ? setRow(t('Older Studyspace found in this browser'), t('{a} tasks and {b} subjects from Studyspace {v} are stored here. Bring them over in one click — the old data is not modified.', { a: (legacy.tasks || []).length, b: (legacy.subjects || []).length, v: legacy.version || '' }), html`<button class="btn primary" data-act="import-legacy">${icon('sparkles', 15)}${t('Bring it over')}</button>`) : ''}
  </section>
  <section class="card pad set">
    <div class="eyebrow">${t('Automatic snapshots')}</div>
    <div class="small muted" style="margin:4px 0 8px">${t('Studyspace quietly keeps one snapshot per day for the last week. If something goes wrong, go back in time.')}</div>
    ${backups.length ? backups.map(b => html`<div class="set-row"><div class="grow"><div class="h3">${relDay(b.day)}</div><div class="small muted">${fmtDate(b.day, 'long')} · ${Math.max(1, Math.round(b.data.length / 1024))} KB</div></div><button class="btn sm" data-act="restore-backup" data-day="${b.day}">${t('Restore')}</button></div>`) : html`<div class="small faint">${t('The first snapshot appears after your first day.')}</div>`}
  </section>
  <section class="card pad set">
    <div class="eyebrow">Preview Orbit</div>
    ${setRow('Explore a sample week', 'Try Orbit in a separate tab. Your own planner stays untouched.', html`<a href="?preview#/today" class="btn" target="_blank" rel="noopener">Preview ${icon('arrow',15)}</a>`)}
    ${setRow('Welcome tour', 'Share this tour to show Orbit with sample classes, notes and exams.', html`<a href="?preview&from=welcome#/welcome" class="btn" target="_blank" rel="noopener">Open tour ${icon('outbound',15)}</a>`)}
  </section>
  <section class="card pad set">
    <div class="eyebrow">${t('Start over')}</div>
    ${setRow(t('Erase everything'), t('Deletes all data in this browser and starts fresh.'), html`<button class="btn danger" data-act="erase">${icon('trash', 15)}${t('Erase')}</button>`)}
  </section>
  <div class="tiny faint" style="text-align:center;margin-top:18px">Studyspace Orbit ${APP_VERSION} · ${t('made for students who would rather be done by dinner')} · <button data-act="shortcuts" style="text-decoration:underline">${t('Keyboard shortcuts')}</button></div>`;
}

VIEWS.settings = {
  title: 'Settings', icon: 'settings',
  render(arg) {
    if (arg && SETTINGS_TABS.some(x => x[0] === arg)) ui.settings.tab = arg;
    const tab = ui.settings.tab;
    return html`
    <div class="page-head"><div><h1 class="h1">${t('Settings')}</h1></div></div>
    <nav class="settings-nav" aria-label="Settings">${SETTINGS_TABS.map(([k, l, ic]) => html`<a aria-current="${tab === k ? 'page' : 'false'}" href="#/settings/${k}">${icon(ic, 16)}${t(l)}</a>`)}</nav>
    <div data-key="settings-${tab}" class="col set-wrap ${tab === 'timetable' ? 'wide' : ''}" style="gap:16px">${tab === 'look' ? settingsLook() : tab === 'study' ? settingsStudy() : tab === 'timetable' ? settingsTimetable() : tab === 'data' ? settingsData() : settingsProfile()}</div>`;
  },
};

const setSetting = (k, v) => { commit(s => { s.settings[k] = v; if (k === 'focusMin') s.timer.total = s.timer.status === 'idle' ? 0 : s.timer.total; }, { noUndo: true }); applySettings(); requestRender(); };
ACT['set-val'] = el => { let v = el.dataset.v; if (el.dataset.k === 'gradeScale') v = +v; setSetting(el.dataset.k, v); };
ON.change['set-num'] = el => { const v = clamp(Math.round(+el.value || 0), +el.min || 0, +el.max || 9999); setSetting(el.dataset.k, v); };
ON.change['set-remind'] = el => {
  const v = isTime(el.value) ? el.value : '';
  setSetting('remindAt', v);
  if (v && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(p => { if (p !== 'granted') toast(t('Notifications are blocked — the reminder will show inside the app instead.')); });
};
ON.change['set-time'] = el => { if (isTime(el.value)) setSetting(el.dataset.k, el.value); };
ON.change['set-bool'] = el => {
  setSetting(el.dataset.k, el.checked);
  if (el.dataset.k === 'notify' && el.checked && 'Notification' in window) Notification.requestPermission().then(p => { if (p !== 'granted') { setSetting('notify', false); toast(t('Notifications are blocked in this browser.')); } });
  if (el.dataset.k === 'sound' && el.checked) Sound.tick();
};
ACT['terms-preset'] = el => { commit(s => { s.terms = defaultTerms(el.dataset.k); }); ui.grades.term = ''; toastUndo(t('Terms updated')); };
ACT['term-del'] = el => { if (state.terms.length < 2) return; commit(s => { s.terms = s.terms.filter(x => x.id !== el.dataset.id); }); ui.grades.term = ''; };
ACT['term-add'] = () => {
  const last = state.terms.slice().sort((a, b) => b.end.localeCompare(a.end))[0];
  const start = last ? addDays(last.end, 1) : todayStr();
  commit(s => { s.terms.push({ id: uid(), name: t('Term {n}', { n: s.terms.length + 1 }), start, end: addDays(start, 60) }); });
};
ON.change['term-field'] = el => {
  const f = el.dataset.f, v = el.value.trim();
  if (f === 'name' ? !v : !isYmd(v)) { requestRender(); return; }
  const x = byId(state.terms, el.dataset.id); if (!x) return;
  const next = { ...x, [f]: v.slice(0, 40) };
  if (next.end < next.start) { toast(t('The end date must be after the start.'), { kind: 'danger' }); requestRender(); return; }
  commit(s => { Object.assign(byId(s.terms, x.id), next); });
};
ACT['off-add'] = () => {
  const last = state.daysOff.slice().sort((a, b) => b.end.localeCompare(a.end))[0];
  const start = last && last.end >= todayStr() ? addDays(last.end, 1) : todayStr();
  commit(s => { s.daysOff.push({ id: uid(), name: '', start, end: start }); });
  setTimeout(() => { const el = $$('.off-row input[data-f=name]').find(i => !i.value); if (el) el.focus(); }, 40);
};
ACT['off-del'] = el => { commit(s => { s.daysOff = s.daysOff.filter(x => x.id !== el.dataset.id); }); toastUndo(t('Days off removed')); };
ACT['off-tj'] = () => {
  const add = tjHolidays().filter(h => !state.daysOff.some(x => x.start <= h.start && x.end >= h.end));
  commit(s => { for (const h of add) s.daysOff.push({ id: uid(), ...h }); });
  toastUndo(t('{n} added — check the dates against your school’s', { n: nt(add.length, 'holiday', 'holidays') }));
};
ON.change['off-field'] = el => {
  const f = el.dataset.f, v = el.value.trim(), x = byId(state.daysOff, el.dataset.id); if (!x) return;
  if (f !== 'name' && !isYmd(v)) { requestRender(); return; }
  const next = { ...x, [f]: f === 'name' ? v.slice(0, 40) : v };
  if (f === 'start' && next.end < next.start) next.end = next.start;        // moving the first day past the last drags the last day along
  if (next.end < next.start) { toast(t('The end date must be after the start.'), { kind: 'danger' }); requestRender(); return; }
  commit(s => { Object.assign(byId(s.daysOff, x.id), next); });
};
ON.change.profile = el => commit(s => { s.profile[el.dataset.k] = el.value.trim().slice(0, 80); }, { noUndo: true });
ACT['export-ics'] = () => { exportICS(); toast(t('Calendar file downloaded')); };
ACT.export = () => { exportBackup(); toast(t('Backup downloaded')); };
ACT.import = () => pickFile(text => importAny(text));
ACT['import-legacy'] = () => { const l = findLegacyLocal(); if (l) importLegacy(l); };
ACT['restore-backup'] = el => {
  const b = listBackups().find(x => x.day === el.dataset.day); if (!b) return;
  try { replaceState(JSON.parse(b.data)); toastUndo(t('Restored the snapshot from {d}', { d: relDay(b.day).toLowerCase() })); } catch (e) { toast(t('That snapshot could not be read.'), { kind: 'danger' }); }
};
ACT.erase = () => confirmModal(t('Erase everything?'), t('All tasks, grades, cards and history in this browser will be deleted. Export a backup first if you might want them back.'), t('Erase all data'), () => {
  forgetEdu();
  resetOnboarding();
  clearReviewDraft();
  recentRefs().length = 0;
  rehearsalDrafts.clear(); saveMockDrafts(); examDraftTopics.clear(); classDrafts.clear();
  try {
    if (!PREVIEW) for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(STORE_KEY+'.hw.')) sessionStorage.removeItem(key);
    }
  } catch { /* Storage may be unavailable. */ }
  const keep = { theme: state.settings.theme, accent: state.settings.accent };
  const fresh = freshState(); Object.assign(fresh.settings, keep);
  undoStack.length = 0; state = fresh; applySettings(); saveNow(); location.hash = '#/today'; requestRender();
});
ACT.shortcuts = () => openShortcuts();
