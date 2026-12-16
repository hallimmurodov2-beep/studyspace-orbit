'use strict';
/* First visit, or a public welcome link on a device that already has a planner. */
const onb = {};
function resetOnboarding() {
  Object.assign(onb, {step:0, name:'', school:'', grade:'', custom:[], picked:new Set(DEFAULT_SUBJECTS.map(s=>s[0])), paused:false, showMore:false});
}
resetOnboarding();

function sampleLink(view, content, cls = '') {
  return html`<a class="${cls}" href="?preview&from=welcome&theme=${document.documentElement.dataset.theme}#/${view}" target="_blank" rel="noopener" title="Open an interactive sample in a new tab">${content}</a>`;
}

function welcomeSky() {
  // Coordinates follow the stars and lights in the original 1586 × 992 illustration.
  const stars = [[7,14],[28,9],[32,34],[39.6,12],[41,40],[55,3.6],[62.3,6.6],[73,18.4],[82.4,22.6],[88,9],[94,30],[58,35]];
  const lights = [[9,73],[42,70],[49,81],[53,75],[17,88],[32,79],[12,69],[38,83],[25,66],[46,68]];
  const specks = (points, kind) => points.map(([x,y],i) => html`<i class="${kind}" style="left:${x}%;top:${y}%;animation-delay:-${i*1.67}s"></i>`);
  return html`<div class="welcome-sky" data-keep aria-hidden="true">
    <div class="welcome-landscape">
      ${specks(stars,'sky-star')}${specks(lights,'sky-ember')}
      <i class="sky-lamp"></i><i class="sky-meteor"></i><i class="sky-meteor second"></i>
    </div>
  </div>`;
}

function welcomeHeader() {
  const theme = document.documentElement.dataset.theme;
  return html`<header class="welcome-header">
    <div class="welcome-brand">
      <svg viewBox="0 0 52 44" width="50" height="42" aria-hidden="true" fill="currentColor">
        <circle cx="25" cy="23" r="14.5"/>
        <path d="M10 25C-7 39 9 39 29 29Q43 22 49 14C53 8 44 10 40 11C57 10 24 28 9 31Q4 32 10 25Z"/>
        <path d="M10 29Q21 29 41 16Q29 27 10 32Z" fill="#192f66"/>
        <path d="M41 0Q42 7 48 7Q42 8 41 14Q40 8 34 7Q40 6 41 0Z" fill="#ffdfab"/>
      </svg>
      Studyspace Orbit
    </div>
    <div class="welcome-tools">
      <button type="button" class="scene-toggle" data-act="onb-motion" aria-label="${onb.paused?'Play scene':'Pause scene'}" title="${onb.paused?'Play scene':'Pause scene'}">${icon(onb.paused?'play':'pause',16)}</button>
      <div class="welcome-themes" role="group" aria-label="Appearance">
        ${[['light','sun'],['dark','moon']].map(([k,ic]) => html`<button type="button" aria-label="Use ${k} theme" title="Use ${k} theme" aria-pressed="${String(theme===k)}" data-act="onb-theme" data-v="${k}">${icon(ic,18)}</button>`)}
      </div>
    </div>
  </header>`;
}

function welcomeProfile() {
  return html`<h2 tabindex="-1">Set up your planner</h2>
    <p class="welcome-lead">No account needed. All fields are optional.</p>
    <form class="onb-form" data-submit="onb-next">
      <label>Your name<span>${icon('user',19)}<input name="name" value="${onb.name}" placeholder="First name" maxlength="60" autocomplete="given-name" data-keep></span></label>
      <label>School<span>${icon('school',19)}<input name="school" value="${onb.school}" placeholder="School name" maxlength="100" autocomplete="organization" data-keep></span></label>
      <label>Grade or year<span>${icon('exam',19)}<input name="grade" value="${onb.grade}" placeholder="e.g. 10" maxlength="20" autocomplete="off" data-keep></span></label>
      <button class="btn primary" type="submit">Continue ${icon('arrow',18)}</button>
    </form>
    <div class="welcome-existing">
      ${Sync.available ? html`<button type="button" data-act="sync-join">${icon('swap',17)}Sync a device</button>`:''}
      <button type="button" data-act="onb-finish" data-how="file">${icon('upload',17)}Import backup</button>
    </div>`;
}

function welcomeSubjects() {
  const count = onb.picked.size;
  const options = onb.showMore ? [...DEFAULT_SUBJECTS,...EXTRA_SUBJECTS] :
    [...DEFAULT_SUBJECTS,...EXTRA_SUBJECTS.filter(([key])=>onb.picked.has(key))];
  return html`<h2 tabindex="-1">Choose your subjects</h2>
    <p class="welcome-lead">Pick your classes. You can change them later.</p>
    <div class="pick-tools"><span aria-live="polite">${count} selected</span><button data-act="onb-all">${count?'Clear selection':'Select all'}</button></div>
    <div class="onb-subjects" id="setup-subjects" role="group" aria-label="Subjects">
      ${options.map(([k, en, , ic]) => html`<button class="onb-subj" data-key="subject-${k}" aria-pressed="${String(onb.picked.has(k))}" data-act="onb-toggle" data-k="${k}">${icon(onb.picked.has(k)?'check':ic,16)}${en}</button>`)}
      ${onb.custom.map(name=>html`<button class="onb-subj" data-key="custom-${name}" aria-pressed="${String(onb.picked.has('custom:'+name))}" data-act="onb-toggle" data-k="custom:${name}">${icon(onb.picked.has('custom:'+name)?'check':'book',16)}${name}</button>`)}
    </div>
    <button class="show-subjects" data-act="onb-more" aria-expanded="${String(onb.showMore)}" aria-controls="setup-subjects">
      ${onb.showMore?'Show fewer subjects':'More subjects'} ${icon(onb.showMore?'up':'down',15)}</button>
    <form class="welcome-add" data-submit="onb-add">${icon('plus',18)}<input name="name" aria-label="Add another subject" placeholder="Add another subject" maxlength="60" autocomplete="off" data-keep><button aria-label="Add subject" type="submit">Add</button></form>
    <div class="welcome-scale"><span>Grading scale</span>
      <div role="group" aria-label="Grading scale">${[[10,'1–10'],[5,'1–5'],[100,'0–100']].map(([v,l])=>html`<button type="button" aria-pressed="${String(state.settings.gradeScale===v)}" data-act="onb-scale" data-v="${v}">${l}</button>`)}</div>
    </div>
    <div class="welcome-actions"><button data-act="onb-back">${icon('left',15)}Back</button><button class="btn primary" data-act="onb-next2">Continue ${icon('arrow',17)}</button></div>`;
}

function welcomeStart() {
  const legacy = findLegacyLocal();
  const choices = [
    ...(legacy ? [['legacy','sparkles','Bring over my Studyspace data', nt(legacy.tasks.length,'task','tasks')+' and '+nt(legacy.subjects.length,'subject','subjects')+' found in this browser.']] : []),
    ['fresh','book','Start fresh',onb.picked.size ? 'Open an empty planner with your '+nt(onb.picked.size,'subject','subjects')+'.' : 'Add your classes and timetable whenever you’re ready.'],
    ['demo','calendar','Start with a sample week','Save example classes, tasks and grades in your planner.'],
    ['file','upload','Import a backup file','Restore an Orbit backup or an earlier Studyspace export.']
  ];
  return html`<h2 tabindex="-1">${onb.name?'Ready, '+onb.name.split(/\s+/)[0]+'?':'Ready to start?'}</h2>
    <p class="welcome-lead">Choose what to save in this browser.</p>
    <div class="onb-choices">${choices.map(([how,ic,title,copy])=>html`<button class="onb-choice" data-act="onb-finish" data-how="${how}">
      ${icon(ic,23)}<span><b>${title}</b>${copy}</span>${icon('right',17)}</button>`)}</div>
    <button class="welcome-back" data-act="onb-back">${icon('left',16)}Back</button>`;
}

// A public link to #/welcome never displays a returning student's personal information.
function welcomeReturning() {
  return html`<h2 tabindex="-1">Explore Orbit</h2>
    <p class="welcome-lead">Try these tools with sample data in a separate tab.</p>
    <div class="onb-choices">${[['day/bells','bell','Follow a school day','See the next lesson and room.'],['notes','note','Study from notes','Turn a checklist into assignments.'],['exams','exam','Try a mock test','Practise your weakest topics.']].map(([view,ic,title,copy])=>
      sampleLink(view,html`${icon(ic,22)}<span><b>${title}</b>${copy}</span>${icon('outbound',17)}`,'onb-choice'))}</div>
    <a class="btn primary" href="#/today">${PREVIEW?'Open sample planner':'Open my planner'} ${icon('arrow',18)}</a>`;
}

function renderOnboarding() {
  const returning = state.profile.onboarded;
  const stage = returning ? 'returning' : onb.step;
  const last = $('.welcome-panel')?.dataset.stage;
  const steps = html`<div class="setup-progress"><span>Step ${onb.step+1} of 3</span><div aria-hidden="true">${[0,1,2].map(i=>html`<i class="${i<=onb.step?'complete':''}"></i>`)}</div></div>`;
  morph($('#app'), html`${DEFS}<main class="welcome ${onb.paused?'scene-paused':''}" data-key="welcome">
    ${welcomeSky()}${welcomeHeader()}
    <div class="welcome-content">
      <section class="welcome-intro">
        <h1>Welcome to <span>Orbit<svg aria-hidden="true" viewBox="0 0 56 58" fill="currentColor"><path d="M21 12Q23 32 41 34Q23 36 21 56Q19 36 1 34Q19 32 21 12ZM44 0Q45 11 55 12Q45 13 44 24Q43 13 33 12Q43 11 44 0Z"/></svg></span></h1>
        <p>Plan your week, track assignments and turn class notes into quizzes.</p>
        ${sampleLink('today',html`<span>${icon('play',13)}</span>Explore a sample week ${icon('outbound',16)}`,'explore-sample')}
      </section>
      <section class="welcome-panel" data-stage="${stage}" data-key="setup-${stage}">
        ${returning ? welcomeReturning() : html`${steps}${[welcomeProfile,welcomeSubjects,welcomeStart][stage]()}`}
      </section>
    </div>
  </main>`);
  if (last !== undefined && last !== String(stage)) {
    const heading = $('.welcome-panel h2');
    heading.focus({preventScroll:true});
    window.scrollTo(0,0);
    if ((stage===1 || stage===2) && matchMedia('(max-width: 850px)').matches) {
      const panel = $('.welcome-panel');
      if (panel.getBoundingClientRect().bottom>innerHeight) panel.scrollIntoView({block:'start'});
    }
  }
}

function onbSubjects() {
  const out = [...DEFAULT_SUBJECTS, ...EXTRA_SUBJECTS].filter(s => onb.picked.has(s[0])).map(([k, en, color, ic]) => ({ id: 's_' + k, name: en, color, icon: ic, teacher: '', room: '' }));
  onb.custom.filter(name=>onb.picked.has('custom:'+name)).forEach((name, i) => out.push({ id: uid(), name, color: PALETTE[(i + 3) % PALETTE.length], icon: guessSubjectIcon(name), teacher: '', room: '' }));
  return out;
}
ON.submit['onb-next'] = (form, e) => { e.preventDefault(); const d = Object.fromEntries(new FormData(form).entries()); onb.name = d.name.trim().slice(0, 60); onb.school = d.school.trim().slice(0, 100); onb.grade = d.grade.trim().slice(0, 20); onb.step = 1; requestRender(); };
ACT['onb-motion'] = () => { onb.paused = !onb.paused; requestRender(); };
ACT['onb-theme'] = el => {
  state.settings.theme = el.dataset.v;
  applySettings(); scheduleSave(); requestRender();
};
ACT['onb-toggle'] = el => {
  const key = el.dataset.k;
  if (onb.picked.has(key)) onb.picked.delete(key);
  else onb.picked.add(key);
  requestRender();
};
ACT['onb-more'] = () => { onb.showMore = !onb.showMore; requestRender(); };
ACT['onb-all'] = () => {
  if (onb.picked.size) onb.picked.clear();
  else {
    onb.showMore=true;
    [...DEFAULT_SUBJECTS, ...EXTRA_SUBJECTS].forEach(([key])=>onb.picked.add(key));
    onb.custom.forEach(name=>onb.picked.add('custom:'+name));
  }
  requestRender();
};
ON.submit['onb-add'] = (form,e) => {
  e.preventDefault();
  const input = form.elements.name, name = input.value.trim().slice(0,60);
  if (!name) { input.focus(); return; }
  const same = existing => existing.toLowerCase() === name.toLowerCase();
  const found = [...DEFAULT_SUBJECTS,...EXTRA_SUBJECTS].find(([,title])=>same(title));
  const custom = onb.custom.find(same);
  if (!found && !custom) onb.custom.push(name);
  if (found && EXTRA_SUBJECTS.includes(found)) onb.showMore=true;
  onb.picked.add(found?.[0] || 'custom:'+(custom || name));
  input.value=''; input.focus(); requestRender();
};
ACT['onb-scale'] = el => { state.settings.gradeScale = +el.dataset.v; scheduleSave(); requestRender(); };
ACT['onb-back'] = () => { onb.step = Math.max(0, onb.step - 1); requestRender(); };
ACT['onb-next2'] = () => {
  const form = $('.welcome-add');
  if (form.elements.name.value.trim()) form.requestSubmit();
  onb.step = 2; requestRender();
};
ACT['onb-finish'] = el => {
  if (state.profile.onboarded) return;
  const how = el.dataset.how;
  const profile = { name: onb.name, school: onb.school, grade: onb.grade, onboarded: true };
  const settings = { theme: state.settings.theme, accent: state.settings.accent, gradeScale: state.settings.gradeScale };
  const done = () => {
    if (route.view === 'calendar') { requestRender(); return; }
    location.hash = route.view === 'edupage' ? '#/edupage' : '#/today';
    requestRender();
    if (how !== 'fresh') return;
    setTimeout(() => {
      if (state.profile.onboarded && route.view==='today') toast('Ready to add your classes?', { ms:7000, action:'Set up timetable', onAction:()=>go('settings/timetable') });
    },600);
  };
  if (how === 'demo') { state = normalizeState(demoState(profile, settings)); applySettings(); saveNow(); done(); return; }
  if (how === 'legacy') {
    const l = findLegacyLocal(); if (!l) return;
    const next = convertLegacy(l); Object.assign(next.settings, settings);
    if (profile.name) next.profile.name = profile.name;
    state = normalizeState(next); applySettings(); saveNow(); done();
    setTimeout(() => toast(t('Imported {a} tasks, {b} subjects and {c} sessions from Studyspace {v}', { a: next.tasks.length, b: next.subjects.length, c: next.sessions.length, v: l.version }), { ms: 6000 }), 500);
    return;
  }
  if (how === 'file') {
    pickFile(text => {
      if (state.profile.onboarded || !importAny(text)) return;
      undoStack.length = 0;
      if (profile.name && !state.profile.name) state.profile.name = profile.name;
      saveNow();
    });
    return;
  }
  commit(s => { s.profile = profile; s.subjects = onbSubjects(); }, { noUndo: true });
  saveNow(); done();
};
