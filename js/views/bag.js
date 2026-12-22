'use strict';
/* A school day is derived from the real timetable, including swaps and holidays.
   Only the student's own items and per-date checks are persisted. */
function studyURL(input) {
  const raw = String(input || '').trim();
  if (!raw || raw.length > 4096 || /[\u0000-\u001f\u007f]/.test(raw)) return '';
  try {
    const url = new URL(/^[\w+.-]+:/.test(raw) ? raw : 'https://' + raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.')) return '';
    return url.href;
  } catch { return ''; }
}
function normalizeBag(data) {
  const validItem = item => item && typeof item.id === 'string' && item.id && typeof item.title === 'string' && item.title.trim();
  data.resources = data.resources.filter(validItem).map(x => ({ ...x, url: studyURL(x.url) })).filter(x => x.url);
  data.bagItems = data.bagItems.filter(x => validItem(x) && (isYmd(x.date) || x.date === 'school' || (x.date === 'class' && x.subjectId)));
  for (const [day, checks] of Object.entries(data.packing)) {
    if (!isYmd(day) || !checks || typeof checks !== 'object' || Array.isArray(checks)) delete data.packing[day];
  }
}
function schoolBagDate(today = todayStr(), now = nowMin()) {
  if (lessonsOn(today).some(l => toMin(l.end) > now)) return today;
  const exam = state.exams.filter(e=>e.date > today || (e.date === today && now<1440 && (!e.time || toMin(e.time) >= now)))
    .map(e=>e.date).sort()[0];
  const next = nextSchoolDay(today);
  return (exam && (!next || exam < next) ? exam : next) || addDays(today,1);
}
function bagDay(date) {
  const lessons = lessonsOn(date), exams = state.exams.filter(e => e.date === date);
  const ids = [...new Set([...lessons, ...exams].map(l => l.subjectId).filter(id => id && subjectOf(id)))];
  const items = state.bagItems.filter(x => x.date === date || (x.date === 'school' && (lessons.length || exams.length)));
  const list = items.map(x => ({ id: 'i-' + x.id, item:x, title:x.title }));
  for (const subjectId of ids) {
    const recurring = state.bagItems.filter(x => x.date === 'class' && x.subjectId === subjectId);
    const lesson = lessons.find(l => l.subjectId === subjectId);
    const when = lesson ? [lesson.start, lesson.room && 'Room ' + lesson.room].filter(Boolean).join(' · ') : 'Exam';
    if (!recurring.length) list.push({id:'s-' + subjectId, title:subjName(subjectId) + ' materials', subjectId, when});
    else recurring.forEach(item => list.push({id:'i-' + item.id, title:item.title, subjectId, item, when}));
  }
  for (const x of list) x.done = state.packing[date]?.[x.id] === true;
  const tasks = sortTasks(state.tasks.filter(x => x.due === date));
  return { lessons, exams, ids, tasks, list, done:list.filter(x=>x.done).length };
}

function linkRow(x, editable) {
  const url = studyURL(x.url);
  if (!url) return '';
  return html`<div class="material-link" data-key="material-${x.id}">
    <a href="${url}" rel="noopener noreferrer" target="_blank" aria-label="Open ${x.title} in a new tab" title="${url}">
      ${x.subjectId ? subjGlyph(x.subjectId, 'sm') : icon('globe',17)}
      <span class="grow"><b class="trunc">${x.title}</b><small class="trunc">${x.subjectId ? subjName(x.subjectId)+' · ' : ''}${new URL(url).hostname}</small></span>
      ${x.pinned ? icon('pin',14) : ''}${icon('outbound',15)}
    </a>
    ${editable ? html`<button class="btn sm icon ghost" data-act="edit-resource" data-id="${x.id}" aria-label="Edit ${x.title}">${icon('edit',16)}</button>` : ''}
  </div>`;
}
const linkOrder = (a,b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.at || 0) - (a.at || 0);
function subjectLinks(subjectId, limit = 4, editable = false) {
  if (!subjectId) return '';
  const links = state.resources.filter(x => x.subjectId === subjectId).sort(linkOrder).slice(0,limit);
  return links.length ? html`<div class="material-list">${links.map(x => linkRow(x,editable))}</div>` : '';
}
function editResource(item, subjectId = '') {
  const orig = item && JSON.stringify(item);
  openModal({
    title: item ? 'Edit study link' : 'Save a study link',
    body: html`
      <label class="field"><span>Web address</span><input class="input" name="url" inputmode="url" placeholder="https://…" maxlength="4096" value="${item?.url || ''}" required autofocus autocomplete="off"></label>
      <label class="field"><span>Name</span><input class="input" name="title" maxlength="90" value="${item?.title || ''}" placeholder="e.g. Algebra practice sheets"></label>
      <label class="field"><span>Subject</span><select class="select" name="subjectId">${subjectOptions(item ? item.subjectId : subjectId,'General')}</select></label>
      <label class="row"><input type="checkbox" name="pinned" ${item?.pinned ? raw('checked') : ''}>Pin to the top</label>
      <p class="hint">Save a class website, shared document or lesson. The page opens in a new tab and may need an internet connection.</p>`,
    foot: html`${item ? html`<button class="btn danger icon left" type="button" data-remove-link aria-label="Remove link">${icon('trash',16)}</button>` : ''}
      <button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Save link</button>`,
    onMount: (root, entry) => {
      const field = root.querySelector('[name=url]');
      field.oninput = () => field.setCustomValidity('');
      root.querySelector('[data-remove-link]')?.addEventListener('click', () => {
        if (JSON.stringify(byId(state.resources,item.id)) !== orig) { toast('This link changed. Reopen it to remove it.'); return; }
        commit(s => { s.resources = s.resources.filter(x=>x.id!==item.id); });
        closeModal(entry); toastUndo('Link removed');
      });
    },
    onSubmit: (d,f) => {
      const url = studyURL(d.url);
      f.elements.url.setCustomValidity(url ? '' : 'Enter a valid web address without a username or password.');
      if (!f.reportValidity()) return false;
      if (item && JSON.stringify(byId(state.resources,item.id)) !== orig) { toast('This link changed. Reopen it to edit it.'); return false; }
      if (state.resources.some(x=>x.id!==item?.id && x.subjectId===d.subjectId && x.url===url)) {
        toast('This link is already saved for that subject.'); return false;
      }
      const data = { subjectId:d.subjectId, title:d.title.trim() || new URL(url).hostname, url, pinned:!!d.pinned, at:Date.now() };
      commit(s=>{ if (item) Object.assign(byId(s.resources,item.id),data); else s.resources.push({id:uid(), ...data}); });
      ui.linkFilter = ''; ui.linkQuery = '';
      toast('Link saved', { action:'View links', onAction:()=>go('bag/links') });
    },
  });
}
ACT['edit-resource'] = el => editResource(byId(state.resources,el.dataset.id),el.dataset.subject || '');

function linkLibrary() {
  const filter = subjectOf(ui.linkFilter) ? ui.linkFilter : '', query = ui.linkQuery || '';
  const links = state.resources.filter(x => (!filter || x.subjectId === filter) && searchText([x.title,x.url,subjName(x.subjectId)].join(' ')).includes(searchText(query.trim()))).sort(linkOrder);
  return html`<section class="card pad saved-links">
    <div class="card-head"><h2 class="h2">Study links</h2><button class="btn soft" data-act="edit-resource" data-subject="${filter}">${icon('plus',16)}Save link</button></div>
    ${state.resources.length ? html`<div class="link-filters">
      <input type="search" class="input" data-input="find-link" value="${query}" aria-label="Search links" placeholder="Search links…">
      <select class="select" aria-label="Filter links by subject" data-change="link-filter">${subjectOptions(filter,'All subjects')}</select></div>
      <div class="links-grid">${links.map(x=>linkRow(x,true))}</div>
      ${!links.length ? html`<p class="muted">No matching links. <button class="linkbtn" data-act="clear-links">Clear filters</button></p>` : ''}`
      : emptyState('link','Keep class materials together','Save the links you need for class. Subject links also appear in class details and Focus.','')}
  </section>`;
}
ON.input['find-link'] = el => setUI(u => { u.linkQuery = el.value; });
ON.change['link-filter'] = el => setUI(u => { u.linkFilter = el.value; });
ACT['clear-links'] = () => setUI(u => { u.linkFilter = ''; u.linkQuery = ''; });

function bagItemDialog(day, item, subjectId = '') {
  const selected = item?.date === 'class' ? 's-' + item.subjectId : item?.date === 'school' ? 'school' : subjectId ? 's-' + subjectId : 'once';
  const original = item && JSON.stringify(item);
  const dates = [['once','Only ' + fmtDate(day,'long')],['school','Every school day'], ...state.subjects.map(s=>['s-'+s.id, 'Whenever I have ' + s.name])];
  openModal({
    title: item ? 'Edit packing item' : 'Add to school bag',
    body: html`<label class="field"><span>What do you need?</span><input class="input" name="title" value="${item?.title || ''}" required maxlength="90" autofocus placeholder="e.g. Calculator"></label>
      <label class="field"><span>When to bring it</span><select class="select" name="when">${options(dates,selected)}</select></label>
      <p class="hint">Subject items replace the general materials reminder for that class. Each day has its own checkmarks.</p>`,
    foot: html`${item ? html`<button class="btn danger icon left" type="button" data-remove-item aria-label="Remove packing item">${icon('trash',16)}</button>` : ''}
      <button class="btn ghost" type="button" data-close>Cancel</button><button class="btn primary">${item ? 'Save' : 'Add item'}</button>`,
    onMount: (root,entry) => {
      root.querySelector('[data-remove-item]')?.addEventListener('click', () => {
        if (JSON.stringify(byId(state.bagItems,item.id)) !== original) { toast('This item changed. Reopen it to remove it.'); return; }
        commit(s=>{ s.bagItems = s.bagItems.filter(x=>x.id!==item.id); });
        closeModal(entry); toastUndo('Packing item removed');
      });
    },
    onSubmit: (d,f) => {
      if (!d.title.trim()) { f.elements.title.focus(); return false; }
      if (item && JSON.stringify(byId(state.bagItems,item.id)) !== original) { toast('This item changed. Reopen it to edit it.'); return false; }
      const sub = d.when.startsWith('s-') ? d.when.slice(2) : '';
      const data = { title:d.title.trim(), date: sub ? 'class' : d.when === 'school' ? 'school' : day, subjectId:sub };
      commit(s=>{
        if (item) Object.assign(byId(s.bagItems,item.id),data);
        else s.bagItems.push({ ...data, id:uid() });
      });
      const inList = data.date === day || (sub ? bagDay(day).ids.includes(sub) : lessonsOn(day).length || state.exams.some(e=>e.date===day));
      toastUndo(inList ? 'Packing list updated' : sub ? 'Saved for ' + subjName(sub) + ' days' : 'Saved for school days');
    },
  });
}
ACT['bag-edit'] = el => bagItemDialog(el.dataset.date,byId(state.bagItems,el.dataset.id),el.dataset.subject || '');
ACT['bag-check'] = el => {
  const {date,id} = el.dataset;
  const row = bagDay(date).list.find(x => x.id === id);
  if (!row) return;
  commit(s => {
    if (!s.packing[date]) s.packing[date] = {};
    if (row.done) delete s.packing[date][id]; else s.packing[date][id] = true;
  });
  if (!row.done && ui.unpackedDate === date) queueMicrotask(() => {
    if (!el.isConnected) ($('.pack-row [data-act="bag-check"]') || $('[data-act="bag-unpacked"]'))?.focus({preventScroll:true});
  });
};
ACT['bag-unpacked'] = el => setUI(u => {
  u.unpackedDate = u.unpackedDate === el.dataset.date ? '' : el.dataset.date;
});
ACT['bag-date'] = el => go('bag/' + el.dataset.date);
ON.change['bag-date'] = el => { if (validCalendarDate(el.value)) go('bag/' + el.value); else requestRender(); };
function packingPanel(day, data) {
  const {list,done,ids,lessons,exams} = data;
  const unpacked = list.length > 1 && day === ui.unpackedDate;
  const off = dayOff(day);
  const label = [off ? off.name || 'No school' : lessons.length || !exams.length ? nt(lessons.length,'class','classes') : '',
    exams.length && nt(exams.length,'exam','exams'), lessons.length && 'Starts at ' + lessons[0].start].filter(Boolean).join(' · ');
  const other = state.bagItems.filter(x => x.date==='class' && !ids.includes(x.subjectId) || x.date==='school' && !lessons.length && !exams.length);
  const edit = (item,subjectId) => html`<button class="btn sm icon ghost" data-act="bag-edit" data-date="${day}" data-id="${item?.id || ''}" data-subject="${subjectId || ''}" aria-label="${item ? 'Edit ' + item.title : 'Customize items for ' + subjName(subjectId)}">${icon(item ? 'edit' : 'plus',16)}</button>`;
  return html`<div class="col bag-main">
    <section class="pack-hero">
      <div><div class="bag-day-label">${label}</div>
        <h2>${done === list.length && done ? 'All packed!' : 'Pack for ' + (Math.abs(diffDays(day,todayStr())) < 2 ? relDay(day).toLowerCase() : relDay(day))}</h2>
        <div class="pack-meter" aria-live="polite">${list.length ? html`<progress value="${done}" max="${list.length}" aria-label="Packed items"></progress> ${done} of ${list.length} packed` : 'Add what you need to take with you.'}</div>
      </div>
    </section>
    <section class="card pad packing-list">
      <div class="card-head"><h2 class="h2">Packing list</h2><button class="btn sm soft" data-act="bag-edit" data-date="${day}">${icon('plus',16)}Add item</button></div>
      ${list.length > 1 ? html`<button class="packing-filter" aria-pressed="${String(unpacked)}" data-act="bag-unpacked" data-date="${day}">
        ${icon(unpacked?'check':'list',15)}Only unpacked · ${list.length-done}
      </button>` : ''}
      ${unpacked && list.length === done ? html`<p class="small muted">Everything is packed. Turn off the filter to check your list.</p>` : ''}
      ${list.length ? list.filter(row => !unpacked || !row.done).map(row => html`<div class="pack-row" data-key="pack-${row.id}">
        <button data-act="bag-check" data-date="${day}" data-id="${row.id}" role="checkbox" aria-checked="${String(row.done)}">
          <i>${icon('check',14)}</i>
          <span class="grow"><b>${row.title}</b>
            <small>${row.subjectId ? html`${subjectLabel(row.subjectId)}${row.when}` : row.item.date==='school' ? 'Every school day' : 'Just this day'}</small>
          </span>
        </button>${edit(row.item,row.subjectId)}
      </div>`) : html`<p class="small muted">${state.lessons.length ? 'No class materials for this day.' : html`<a class="linkbtn" href="#/settings/timetable">Set up a timetable</a> to get automatic class reminders.`}</p>`}
      ${other.length ? html`<details data-key="bag-other"><summary>Other recurring items (${other.length})</summary>
        ${other.map(x=>html`<div class="pack-row"><span class="grow">${x.title} <small>${subjName(x.subjectId) || 'Every school day'}</small></span>${edit(x,x.subjectId)}</div>`)}
      </details>` : ''}
    </section>
  </div>`;
}
function bagSummary(day, data) {
  const {tasks, exams, lessons, ids} = data;
  const links = state.resources.filter(x=>ids.includes(x.subjectId) || (!x.subjectId && x.pinned)).sort(linkOrder);
  return html`<div class="col bag-side">
    <section class="card pad"><div class="card-head"><h2 class="h2">Due ${fmtDate(day,'short')}</h2>
      <button class="btn sm ghost" data-act="day-task" data-date="${day}">${icon('plus',15)}Task</button></div>
      ${exams.map(e=>html`<button class="day-deadline" data-act="jump-exam" data-id="${e.id}">${icon('exam',18)}<span>${e.title}</span><small>Exam ${e.time || ''}</small></button>`)}
      ${tasks.map(x=>html`<button class="day-deadline" data-act="open-task" data-id="${x.id}">${icon(x.status==='done'?'check':'tasks',17)}<span>${x.title}</span><small>${isOpen(x) ? x.est ? fmtDur(x.est) : 'Open' : 'Done'}</small></button>`)}
      ${tasks.length + exams.length ? '' : html`<p class="small muted">No homework or exams due.</p>`}
    </section>
    <section class="card pad">
      <div class="card-head"><h2 class="h2">Classes</h2><a class="btn sm ghost" href="#/calendar/${day}">Calendar${icon('right',15)}</a></div>
      ${lessons.length ? lessons.map(l=>html`<button class="bag-lesson" data-act="open-class" data-id="${l.id}" data-date="${day}">
        <span class="num">${l.start}</span><span class="grow">${subjectLabel(l.subjectId)}</span>${l.room ? html`<small class="trunc">Room ${l.room}</small>` : ''}${icon('right',15)}
      </button>`) : html`<p class="small muted">No classes scheduled.</p>`}
    </section>
    <section class="card pad">
      <div class="card-head"><h2 class="h2">Study links</h2><a class="btn sm ghost" href="#/bag/links">All links${icon('right',15)}</a></div>
      ${links.length ? links.slice(0,5).map(x=>linkRow(x,false)) : html`<button class="btn sm soft" data-act="edit-resource">${icon('link',15)}Save link</button>`}
    </section>
  </div>`;
}
VIEWS.bag = {
  title: 'School bag', icon:'bag',
  render(arg) {
    const links = arg === 'links', next = schoolBagDate();
    const date = validCalendarDate(arg) ? arg : next;
    if (!links) ui.bagDate = date;
    const day = links ? null : bagDay(date);
    return html`<div class="page-head bag-heading">
      <div><h1 class="h1">School bag</h1><div class="sub">${links ? 'Materials for your classes' : fmtDate(date,'long')}</div></div>
      <div class="seg" role="group" aria-label="School bag view">
        <button class="${links?'':'on'}" aria-pressed="${String(!links)}" data-act="go" data-to="bag/${ui.bagDate || next}">${icon('bag',16)}Packing</button>
        <button class="${links?'on':''}" aria-pressed="${String(links)}" data-act="go" data-to="bag/links">${icon('link',16)}Study links</button>
      </div>
    </div>
    ${links ? linkLibrary() : html`
      <div class="bag-date-bar">
        <button class="btn icon" data-act="bag-date" aria-label="Previous day" data-date="${addDays(date,-1)}">${icon('left',16)}</button>
        <input class="input" type="date" aria-label="Packing date" data-change="bag-date" data-key="bag-input-${date}" value="${date}">
        <button class="btn icon" data-act="bag-date" aria-label="Next day" data-date="${addDays(date,1)}">${icon('right',16)}</button>
        <button class="btn ghost" data-act="bag-date" data-date="${next}">${next===todayStr()?'Today':nextSchoolDay() === next ? 'Next school day' : state.exams.some(e=>e.date === next) ? 'Next exam' : relDay(next)}</button>
      </div>
      <div class="bag-layout" data-key="day-bag-${date}">${packingPanel(date,day)}${bagSummary(date,day)}</div>`}`;
  },
};
