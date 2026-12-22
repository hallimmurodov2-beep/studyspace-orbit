'use strict';
/* Notebook — shared with subject pages, backups and device sync. */
const notebook = { openChecks:false, query: '', subject: '', editing: '', draft: null, focus: '', lastEdit: null };
const noteRoute = id => 'notes/' + encodeURIComponent(id);
const noteName = note => String(note.title || '').trim() || t('Untitled note');
const noteOrder = (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt;
function noteDate(note) {
  const date = new Date(note.updatedAt);
  if (!Number.isFinite(date.getTime())) return '';
  return ymd(date) === todayStr() ? dfmt({hour:'2-digit', minute:'2-digit'}).format(date) : relDay(ymd(date));
}
function noteResults() {
  const query = searchText(notebook.query.trim());
  return state.notes.filter(note =>
    (!notebook.subject || note.subjectId === notebook.subject) &&
    (!notebook.openChecks || openNoteChecks(note)) &&
    (!query || searchText([note.title, note.body, subjName(note.subjectId)].join(' ')).includes(query))
  ).sort(noteOrder);
}
// Editing one long note shouldn't rescan the entire library on every keypress.
const noteCheckCounts = new WeakMap();
function openNoteChecks(note) {
  const saved = noteCheckCounts.get(note);
  if (saved && saved.body === note.body) return saved.count;
  const count = noteChecklist(note.body).filter(c=>!c.done && c.text).length;
  noteCheckCounts.set(note,{body:note.body, count});
  return count;
}
function noteSection(label, notes, current) {
  if (!notes.length) return '';
  return html`<section><h2 class="nb-list-heading">${label}<span>${notes.length}</span></h2>
    ${notes.map(n => { const count = openNoteChecks(n); return html`<a href="#/${noteRoute(n.id)}" class="nb-row" style="--c:${n.subjectId ? subjColor(n.subjectId) : 'var(--accent)'}" data-key="nb-row-${n.id}" ${n.id === current ? raw('aria-current="page"') : ''}>
      <div class="spread">${subjectLabel(n.subjectId) || html`<span class="row">${icon('note',14)}General</span>`}<span class="faint">${noteDate(n)}</span></div>
      <b>${noteName(n)}</b>
      <span class="nb-snippet">${String(n.body || '').slice(0, 200).replace(/^[#>*\s-]+|[*`~]|^#{1,3} /gm, '').replace(/\s+/g, ' ').trim() || 'Empty note'}</span>
      ${count ? html`<span class="nb-check-count">${icon('tasks',14)}${nt(count,'open item','open items')}</span>` : ''}
    </a>`; })}
  </section>`;
}
function noteLibrary(list, current) {
  const filtering = notebook.query || notebook.subject || notebook.openChecks;
  return html`<aside class="card nb-library" aria-label="Note library">
    <div class="nb-filters">
      <div class="quick">${icon('search',17)}<input type="search" aria-label="Search notes" data-input="note-search" value="${notebook.query}" placeholder="Search notes"></div>
      <select class="select" aria-label="Filter notes by subject" data-change="note-filter">${subjectOptions(notebook.subject, 'All subjects')}</select>
      ${state.notes.length ? html`<button type="button" class="nb-check-filter" data-act="note-open-items" aria-pressed="${String(notebook.openChecks)}">
        ${icon('tasks',16)} Open checklists ${notebook.openChecks ? icon('x',14) : ''}
      </button>` : ''}
    </div>
    <div class="nb-results">
      ${noteSection('Pinned', list.filter(n => n.pinned), current)}
      ${noteSection('Recent', list.filter(n => !n.pinned), current)}
      ${list.length ? '' : html`<div class="empty"><b>${filtering ? notebook.openChecks ? 'No open checklists' : 'No matching notes' : 'No notes yet'}</b>
        ${filtering ? html`<button class="btn sm soft" data-act="note-reset">Clear filters</button>` : html`<p>Start with a class note or exam review. Write a checklist to turn it into homework.</p>`}</div>`}
    </div>
  </aside>`;
}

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
function noteFollowups(note) {
  const checks = noteChecklist(note.body);
  const linked = state.tasks.filter(x=>x.sourceNoteId === note.id);
  const links = new Map(linked.map(task=>[task.sourceNoteText, task]));
  const pending = [...new Set(checks.filter(c=>!c.done && c.text && !links.has(c.text)).map(c=>c.text))];
  return {checks,linked,links,pending};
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

function noteTaskLabel(task) {
  return isOpen(task) ? task.due ? 'Due '+ relDay(task.due) : 'In Tasks' : 'Completed';
}
// Every checklist control corresponds to a list item emitted by the Markdown renderer.
function notePreview(note, follow) {
  let index = 0;
  return raw(md(note.body).s.replace(/<li class="todo(?: (done)?)?">([\s\S]*?)<\/li>/g, (tag,done,content) => {
    const i = index++, row = follow.checks[i], task = follow.links.get(row?.text);
    return html`<li class="todo ${done ? 'done' : ''}">
      <button class="check sq ${done ? 'done' : ''}" data-act="note-check" data-id="${note.id}" data-index="${i}"
        aria-pressed="${String(!!done)}" aria-label="${row?.text || 'Checklist item '+index}">${icon('check',13)}</button>
      <span>${raw(content)}</span>${task ? html`<button class="nb-linked-task" data-act="open-task" data-id="${task.id}"
        aria-label="Open task ${task.title}, ${noteTaskLabel(task)}">${icon('tasks',13)}${noteTaskLabel(task)}${icon('right',12)}</button>` : ''}
    </li>`.s;
  }));
}

ACT['note-tasks'] = el => {
  const note = byId(state.notes,el.dataset.id);
  if (!note) return;
  const {pending,linked} = noteFollowups(note);
  const today = todayStr(), tomorrow = addDays(today,1);
  const after = validCalendarDate(note.lessonDate) && note.lessonDate > today ? note.lessonDate : today;
  const next = nextLessonDate(note.subjectId,after);
  const presets = [[today,'Today'],[tomorrow,'Tomorrow']];
  if (next) {
    if (next === tomorrow) presets.pop();
    presets.push([next,'Next class · '+fmtDate(next)]);
  }
  const source = [note.subjectId, note.projectId, note.body];
  const existing = due => new Set(state.tasks.filter(x=>x.due===due && x.subjectId===note.subjectId).map(x=>x.title.trim()));
  openModal({
    title:pending.length ? 'Plan checklist' : 'Linked tasks', cls:'nb-plan',
    body:html`<div class="nb-plan-origin">${subjGlyph(note.subjectId)}<div class="grow">
        <b class="trunc">${noteName(note)}</b><span>${subjName(note.subjectId) || 'No subject'}</span>
      </div></div>
      ${pending.length ? html`<label class="field"><span>Due date</span>
        <input class="input" type="date" name="due" required value="${next || addDays(after,1)}"></label>
        <div class="nb-plan-dates">${presets.map(([date,label])=>html`<button type="button" class="btn sm" data-date="${date}">${label}</button>`)}</div>
        <div class="nb-candidates">${pending.map((text,i)=>html`<label>
          <input type="checkbox" name="item" value="${i}" checked><span>${text}<small hidden>Already scheduled for this date</small></span>
        </label>`)}</div>
        <p class="hint">Checking a linked item in either place updates both. Identical lines share one task.</p>` : ''}
      ${linked.length ? html`<section class="nb-assigned">
        <h3 class="h3">Already in Tasks</h3>
        ${linked.map(x=>html`<button type="button" data-open-linked="${x.id}">
          ${icon('tasks',16)}<span class="grow">${x.title}</span><b>${noteTaskLabel(x)}</b>${icon('right',14)}
        </button>`)}
      </section>` : ''}`,
    foot:html`<span class="left small muted" role="status" data-task-count></span>
      <button type="button" class="btn ghost" data-close>${pending.length?'Cancel':'Done'}</button>
      ${pending.length ? html`<button type="submit" class="btn primary">Add tasks</button>` : ''}`,
    onMount: (root,entry) => {
      for (const button of $$('[data-open-linked]',root)) button.onclick = () => {
        closeModal(entry);
        setUI(u=>{ u.taskOpen = button.dataset.openLinked; });
      };
      if (!pending.length) return;
      const due = $('[name=due]',root);
      const refresh = () => {
        const taken = existing(due.value);
        let count = 0;
        for (const input of $$('[name=item]',root)) {
          const duplicate = taken.has(pending[input.value]);
          input.disabled = duplicate;
          $('small',input.parentElement).hidden = !duplicate;
          if (input.checked && !duplicate) count++;
        }
        for (const btn of $$('.nb-plan-dates button',root)) btn.setAttribute('aria-pressed',String(due.value===btn.dataset.date));
        $('[data-task-count]',root).textContent = count + ' selected';
        $('[type=submit]',root).disabled = !count || !due.value;
      };
      for (const btn of $$('.nb-plan-dates button',root)) btn.onclick = () => { due.value = btn.dataset.date; refresh(); };
      root.addEventListener('change',refresh);
      refresh();
    },
    onSubmit: (data,form) => {
      const current = byId(state.notes,note.id);
      if (!current || [current.subjectId,current.projectId,current.body].some((v,i)=>v!==source[i])) {
        toast('The note changed. Close and reopen the checklist.'); return false;
      }
      if (!validCalendarDate(data.due)) { toast('Choose a due date.'); return false; }
      const available = new Set(noteFollowups(current).pending), taken = existing(data.due);
      const chosen = $$('[name=item]:checked:enabled',form).map(input => pending[input.value]);
      if (!chosen.length || chosen.some(item=>!available.has(item) || taken.has(item))) {
        toast('The task list changed. Close and reopen the checklist.'); return false;
      }
      const additions = chosen.map(text=>newTask({ title:text, subjectId:current.subjectId, projectId:current.projectId || '',
        due:data.due, sourceNoteId:current.id, sourceNoteText:text }));
      commit(s=>s.tasks.push(...additions));
      toastUndo(nt(additions.length,'task','tasks')+' added for '+fmtDate(data.due));
    },
  });
};

const noteTemplates = {
  lesson: ['Class notes', '## Main idea\n\n\n## Key points\n- \n\n## Questions\n- \n\n## Follow up\n- [ ] '],
  review: ['Exam review', '## What I remember\n\n\n## Gaps to revisit\n- [ ] \n\n## Practice questions\n1. \n\n## Mistakes to avoid\n- '],
};
function noteEditor(n) {
  const editing = route.arg === n.id && notebook.editing === n.id, draft = notebook.draft === n;
  const project = byId(state.projects, n.projectId);
  const follow = noteFollowups(n);
  const words = String(n.body || '').match(/\S+/g)?.length || 0;
  const stateLabel = PREVIEW ? 'Sample note' : !storageOK ? 'Not saved' : draft ? 'Start typing to save' :
    noteSaveStatus && _saveTimer && notebook.lastEdit?.note === n ? 'Saving…' : localSaved ? 'Saved on device' : 'Sample note';
  return html`<article class="card nb-sheet" data-key="nb-sheet-${n.id}" data-note="${n.id}" style="--c:${n.subjectId ? subjColor(n.subjectId) : 'var(--accent)'}">
    <div class="nb-tools">
      <div class="seg" role="group" aria-label="Note mode">
        <button class="${editing ? 'on' : ''}" data-act="note-edit" data-id="${n.id}" aria-pressed="${String(editing)}">${icon('edit', 15)}Edit</button>
        <button class="${editing ? '' : 'on'}" data-act="note-preview" aria-pressed="${String(!editing)}">${icon('eye', 15)}Preview</button>
      </div>
      <div class="grow"></div>
      <button class="btn icon ghost" data-act="note-pin" data-id="${n.id}" aria-label="${n.pinned ? 'Unpin note' : 'Pin note'}" title="${n.pinned ? 'Unpin note' : 'Pin note'}" aria-pressed="${String(!!n.pinned)}">${icon('pin')}</button>
      <button class="btn icon ghost" data-act="note-menu" data-id="${n.id}" aria-label="Note options" aria-haspopup="menu" ${draft ? raw('disabled') : ''}>${icon('more')}</button>
    </div>
    <div class="nb-paper">
      <div class="nb-info">
        ${editing ? html`<label class="nb-subject">${subjChip(n.subjectId) || html`<span class="chip">${icon('book', 14)}No subject</span>`}${icon('down', 14)}
          <select aria-label="Note subject" data-change="note-subject" data-id="${n.id}">${subjectOptions(n.subjectId)}</select></label>`
          : n.subjectId ? html`<a href="#/subjects/${encodeURIComponent(n.subjectId)}">${subjChip(n.subjectId)}</a>` : ''}
        ${project ? html`<a class="nb-project" href="#/tasks/project/${encodeURIComponent(project.id)}">${icon('folder',14)}<span class="trunc">${project.title}</span></a>` : ''}
        ${draft ? '' : html`<span>${noteDate(n)}</span>`}
      </div>
      ${editing ? html`
        <input class="nb-title" data-key="nb-title" data-input="note-field" data-keydown="note-field" data-field="title" aria-label="Note title" data-id="${n.id}" value="${n.title}" placeholder="Untitled note" maxlength="180" autocomplete="off">
        <div class="nb-templates" ${n.body ? raw('hidden') : ''}>${Object.entries(noteTemplates).map(([k,[name]]) => html`<button class="btn sm soft" data-act="note-template" data-id="${n.id}" data-template="${k}">${icon('plus',14)}${name}</button>`)}</div>
        <div class="nb-format" role="group" aria-label="Note tools">
          ${[['heading','Heading','H'],['bold','Bold','B'],['list','List',icon('list',17)],['check','Checklist',icon('tasks',16)],['pair','Flashcard pair',html`${icon('cards',14)}Q&A`]].map(([key,label,content]) => html`<button type="button" data-act="note-format" data-format="${key}" title="${label}" aria-label="${label}">${content}</button>`)}
          <button type="button" data-act="note-to-task" title="Make a task from the selection or current line" aria-label="Task from text, using the selection or current line">${icon('plus',15)}Task <span>from text</span></button>
        </div>
        <textarea class="nb-write" data-key="nb-write" aria-label="Note text" data-input="note-field" data-keydown="note-field" data-field="body" data-id="${n.id}" placeholder="Start writing…&#10;&#10;Use the checklist button to plan tasks.&#10;Write term :: definition for flashcards.">${n.body}</textarea>`
        : html`<h2 class="nb-title">${noteName(n)}</h2>
          <div class="nb-read md" data-key="nb-read" tabindex="0">${n.body ? notePreview(n,follow) : html`<button class="btn soft" data-act="note-edit" data-id="${n.id}">${icon('pen',16)}Start writing</button>`}</div>`}
    </div>
    <footer class="nb-footer ${follow.pending.length || follow.linked.length ? 'has-checks' : ''}">
      <div class="grow"><span data-save-label>${stateLabel}</span><span class="nb-words">${nt(words,'word','words')}</span></div>
      ${follow.pending.length || follow.linked.length ? html`<button class="btn soft" data-act="note-tasks" data-id="${n.id}">
        ${icon('tasks',16)}${follow.pending.length ? 'Plan checklist' : 'Linked tasks'}
      </button>` : ''}
      <button class="btn soft" data-act="note-cards" data-id="${n.id}" ${draft ? raw('disabled') : ''}>${icon('cards',16)}Make cards</button>
    </footer>
  </article>`;
}
function refreshNoteField(current) {
  // The shared renderer leaves focused fields untouched. Note input already
  // commits synchronously, so a differing value here came from outside it.
  const el = document.activeElement;
  if (current && ['focus-pad', 'note-field'].includes(el?.dataset.input) && el.dataset.id === current.id) {
    const text = String(current[el.dataset.field] ?? '').replace(/\r\n?/g, '\n');
    if (text !== el.value) {
      const { selectionStart: start, selectionEnd: end, selectionDirection: direction } = el;
      const atEnd = start === end && end === el.value.length;
      el.value = text;
      el.setSelectionRange(atEnd ? text.length : start, atEnd ? text.length : end, direction);
    }
  }
}

VIEWS.notes = {
  title: 'Notebook', icon: 'note',
  render(arg) {
    if (notebook.subject && !subjectOf(notebook.subject)) notebook.subject = '';
    const list = noteResults();
    const current = arg ? byId(state.notes, arg) || (notebook.draft?.id === arg && notebook.draft) : list[0];
    refreshNoteField(current);
    return html`<div class="page-head nb-head">
      ${arg ? html`<a class="btn ghost only-m" href="#/notes">${icon('left',15)}All notes</a>` : ''}
      <div class="${arg ? 'hide-m' : ''}"><h1 class="h1">Notebook</h1>
        <div class="sub">${nt(state.notes.length,'note','notes')} · ${state.notes.filter(n=>n.pinned).length} pinned</div></div>
      <button class="btn primary" data-act="new-note" data-subject="${notebook.subject}">${icon('plus',17)}New note</button>
    </div>
    <div class="nb-layout ${arg ? 'nb-open' : ''}">
      ${noteLibrary(list, current?.id)}
      ${current ? noteEditor(current) : html`<div class="card nb-welcome">${emptyState('pen', arg ? 'Note unavailable' : 'Start a new note',
        arg ? 'It may have been deleted on another device.' : 'Keep class notes, revision checklists and ideas in one place.',
        arg ? html`<a class="btn soft" href="#/notes">All notes</a>` : html`<button class="btn soft" data-act="new-note" data-subject="${notebook.subject}">${icon('plus',16)}New note</button>`)}</div>`}
    </div>`;
  },
  after() {
    if (notebook.focus && notebook.editing === $('.nb-sheet')?.dataset.note) {
      const rename = notebook.focus === 'rename';
      const field = $('[data-input="note-field"][data-field="' + (rename ? 'title' : notebook.focus) + '"]');
      field?.focus({ preventScroll: true });
      if (rename) field?.select();
      notebook.focus = '';
    }
  },
};

function filterNotes(query, subject) {
  Object.assign(notebook, { query, subject, editing: '' });
  go('notes');
}
ON.input['note-search'] = el => filterNotes(el.value, notebook.subject);
ON.change['note-filter'] = el => filterNotes(notebook.query, el.value);
ACT['note-open-items'] = () => {
  notebook.openChecks = !notebook.openChecks;
  filterNotes(notebook.query,notebook.subject);
};
ACT['note-reset'] = () => { notebook.openChecks = false; filterNotes('', ''); };
ACT['subject-notes'] = el => { notebook.openChecks = false; filterNotes('', el.dataset.subject); };
ACT['new-note'] = el => {
  const subjectId = el?.dataset?.subject || '';
  const draft = { id: uid(), title: '', subjectId, projectId: '', body: '', pinned: false, updatedAt: Date.now() };
  Object.assign(notebook, { openChecks:false, editing: draft.id, draft, focus: 'title', query: '', subject: '' });
  go(noteRoute(draft.id));
};
ACT['note-edit'] = el => {
  notebook.editing = el.dataset.id;
  notebook.focus = 'body';
  go(noteRoute(el.dataset.id));
};
ACT['note-preview'] = () => { notebook.editing = ''; requestRender(); };

// Commit immediately so navigation, backup and sync see each change. Group a run of
// typing into one app-level undo entry. Native text undo is never intercepted.
let noteSaveStatus;
function changeNote(id, changes, field = '', draft = notebook.draft) {
  const note = byId(state.notes, id) || (draft?.id === id && draft);
  if (!note) return;
  const now = Date.now(), prev = notebook.lastEdit;
  const grouped = !!field && prev?.note === note && prev.field === field && now - prev.at < 1400 && prev.at === state.updatedAt;
  commit(s => {
    if (note === draft) { s.notes.push(note); if (note === notebook.draft) notebook.draft = null; }
    const before = note.body;
    Object.assign(note, changes, { updatedAt: now });
    if (typeof changes.body === 'string' && before !== changes.body) updateNoteTasks(s,note,before);
  }, { noUndo: grouped });
  notebook.lastEdit = { note, field, at: state.updatedAt, saveTimer: _saveTimer };
  clearTimeout(noteSaveStatus);
  noteSaveStatus = setTimeout(() => {
    noteSaveStatus = 0;
    const status = $('.nb-sheet [data-save-label]');
    if (!PREVIEW && status && $('.nb-sheet').dataset.note === id) status.textContent = storageOK ? 'Saved on device' : 'Not saved';
  }, 310);
}
// store.js adopts the other tab's workspace first. If two edits overlapped
// inside the autosave window, retain the pending local text as its own note.
window.addEventListener('storage', event => {
  const edit = notebook.lastEdit;
  if (event.key !== STORE_KEY || !event.newValue || !_saveTimer || edit?.saveTimer !== _saveTimer) return;
  const local = edit.note;
  if (!(route.view === 'notes' && route.arg === local.id && notebook.editing === local.id) && !local.focusKey) return;
  const incoming = byId(state.notes, local.id);
  if (incoming?.body === local.body && incoming?.title === local.title) return;
  const copy = { ...local, id: uid(), title: noteName(local) + ' (copy)', updatedAt: Date.now() };
  delete copy.focusKey;
  delete copy.lessonKey;
  commit(s => s.notes.push(copy), { noUndo: true });
  notebook.lastEdit = null;
  toast(t('This note changed in another tab. Your edits are in a copy.'), {
    action: t('Open copy'), onAction: () => go(noteRoute(copy.id)),
  });
});
ON.input['note-field'] = el => changeNote(el.dataset.id, { [el.dataset.field]: el.value }, el.dataset.field);
ON.keydown['note-field'] = (el, e) => {
  if (e.isComposing) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'b' && el.dataset.field === 'body') {
    e.preventDefault();
    insertNoteMarkup(el, 'bold');
  } else if (mod && (e.key === 'Enter' || e.key.toLowerCase() === 's')) {
    e.preventDefault();
    if (_saveTimer) saveNow();
    if (e.key === 'Enter') { ACT['note-preview'](); queueMicrotask(() => $('.nb-read')?.focus()); }
    else if (!PREVIEW && storageOK && byId(state.notes, el.dataset.id)) toast(t('Note saved'));
  } else if (el.dataset.field === 'body' && e.key === 'Enter' && !e.shiftKey && !e.altKey && el.selectionStart === el.selectionEnd) {
    const pos = el.selectionStart, before = el.value.slice(0,pos);
    const line = before.slice(before.lastIndexOf('\n')+1);
    const item = line.match(/^(\s*[-*] )(?:\[[ xX]\] )?(.*)$/);
    if (!item || (pos < el.value.length && el.value[pos] !== '\n')) return;
    if (before.split('\n').filter(text=>text.trim().startsWith('```')).length%2) return;
    e.preventDefault();
    const content = item[2].trim();
    if (!content) el.setSelectionRange(pos-line.length,pos);
    const next = content ? '\n' + item[1] + (/^\s*[-*] \[[ xX]\] /.test(line) ? '[ ] ' : '') : '';
    if (!document.execCommand?.(next ? 'insertText' : 'delete',false,next)) {
      el.setRangeText(next,el.selectionStart,el.selectionEnd,'end');
      changeNote(el.dataset.id,{body:el.value});
    }
  } else if (el.dataset.field === 'title' && e.key === 'Enter') {
    e.preventDefault(); $('.nb-write')?.focus();
  }
};
// The insertion controls leave the text selected, ready to replace or continue.
function insertNoteMarkup(editor, type) {
  const text = editor.value, start = editor.selectionStart, end = editor.selectionEnd;
  const selected = text.slice(start,end);
  const prefix = { heading:'## ', list:'- ', check:'- [ ] ' }[type];
  const line = start && text[start - 1] !== '\n' ? '\n' : '';
  const before = type === 'bold' ? '**' : line + (prefix || '');
  const lines = selected && ['check','list'].includes(type) && selected.includes('\n');
  const content = (lines ? selected.split('\n').map(line=>line.replace(/^\s*[-*]\s+(?:\[[ xX]\]\s+)?/,'')).join('\n'+prefix) : selected) || { heading:'Heading', list:'Item', check:'', pair:'Term', bold:'Text' }[type];
  const after = type === 'bold' ? '**' : type === 'pair' ? ' :: Definition' : '';
  editor.focus();
  const insert = before + content + after;
  // Native text insertion participates in the textarea's undo history and
  // emits input. Fall back to setRangeText in browsers without this command.
  if (!document.execCommand?.('insertText', false, insert)) {
    editor.setRangeText(insert, start, end);
    changeNote(editor.dataset.id, { body: editor.value });
  }
  const pos = start + before.length;
  editor.setSelectionRange(pos, pos + content.length);
}
ACT['note-format'] = el => insertNoteMarkup($('.nb-write'), el.dataset.format);
ACT['note-to-task'] = () => {
  const editor = $('.nb-write');
  if (!editor) return;
  const { value, selectionStart:start, selectionEnd:end } = editor;
  const next = value.indexOf('\n',end);
  const text = start !== end ? value.slice(start,end) :
    value.slice(value.slice(0,start).lastIndexOf('\n') + 1, next < 0 ? value.length : next);
  const title = text.split('\n').map(line => line.trim().replace(/^(?:[-*]\s+(?:\[[ xX]\]\s*)?|#{1,3}\s+|>\s+)/,'')).join(' ').trim();
  // Quick add restores its trigger on close. Resume writing where the cursor was.
  editor.focus({ preventScroll:true });
  openQuickAdd(title, { subjectId: $('.nb-subject select').value });
};
ON.change['note-subject'] = el => changeNote(el.dataset.id, { subjectId: el.value });
ACT['note-template'] = el => {
  const text = noteTemplates[el.dataset.template][1];
  changeNote(el.dataset.id, { body: text });
  queueMicrotask(() => {
    const editor = $('.nb-write');
    editor.focus();
    const start = text.indexOf('\n') + 1;
    editor.setSelectionRange(start, start);
  });
};
ACT['note-pin'] = el => {
  const id = el.dataset.id, note = byId(state.notes,id) || notebook.draft;
  if (note) changeNote(id, { pinned: !note.pinned });
  if (!route.arg) go(noteRoute(id));
};
ACT['note-check'] = el => {
  const note = byId(state.notes, el.dataset.id);
  if (!note) return;
  const {checks,links} = noteFollowups(note);
  const row = checks[+el.dataset.index];
  if (!row) return;
  const task = links.get(row.text);
  if (task && isOpen(task) === !row.done) {
    if (isOpen(task)) completeTask(task);
    else toggleTask(task.id,false);
  } else changeNote(note.id, { body: noteCheckBody(note.body,[row],!row.done) });
};
async function copyNote(note) {
  const text = noteName(note) + (note.body ? '\n\n' + note.body : '');
  try {
    await navigator.clipboard.writeText(text);
    toast('Note copied');
  } catch {
    if ($('.nb-sheet')?.dataset.note !== note.id) return;
    openModal({
      title: 'Copy note',
      body: html`<p class="muted">Use your device’s Copy command on the selected text.</p>
        <textarea class="input" rows="9" aria-label="Note to copy" readonly>${text}</textarea>`,
      foot: html`<button type="button" class="btn primary" data-close>Done</button>`,
    });
  }
}
function duplicateNote(note, reset = false) {
  // A fresh identity keeps task links, class notes and Focus scratchpads separate.
  const copy = {
    id: uid(), title: 'Copy of ' + noteName(note).slice(0,172).replace(/[\uD800-\uDBFF]$/,''), subjectId: note.subjectId || '', projectId: '',
    body: reset ? noteCheckBody(note.body, noteChecklist(note.body), false) : note.body || '',
    pinned: false, updatedAt: Date.now(),
  };
  commit(s => s.notes.push(copy));
  Object.assign(notebook, { editing:copy.id, draft:null, focus:'rename' });
  go(noteRoute(copy.id));
}
ACT['note-menu'] = el => {
  const note = byId(state.notes, el.dataset.id);
  if (!note) return;
  openMenu(el, [
    { icon:'note', label:'Copy note', fn: () => copyNote(note) },
    { icon:'layers', label:'Duplicate note', fn: () => duplicateNote(note) },
    ...(noteChecklist(note.body).some(item=>item.done)
      ? [{ icon:'reset', label:'Duplicate and uncheck', fn: () => duplicateNote(note,true) }] : []),
    { icon:'download', label:'Download Markdown', fn: () => {
      const filename = noteName(note).replace(/[^\p{L}\p{N} _-]/gu,'').slice(0,80).trim() || 'Note';
      downloadFile(filename + '.md', '# ' + noteName(note) + '\n\n' + note.body, 'text/markdown');
    } },
    '-',
    { icon:'trash', label:'Delete note', danger:true, fn: () => {
      const index = state.notes.indexOf(note);
      if (index < 0) return;
      const restore = s => {
        if (!byId(s.notes, note.id)) s.notes.splice(index, 0, note);
      };
      commit(s => { s.notes.splice(index, 1); }, { undoAction: restore });
      go('notes');
      // Typing in another note may have added undo entries while the toast was open.
      toast(t('Note deleted'), { action: t('Undo'), onAction: () => {
        const i = undoStack.indexOf(restore);
        if (i < 0) return;
        undoStack.splice(i, 1);
        commit(restore, { noUndo: true });
      } });
    } },
  ]);
};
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
ACT['note-cards'] = el => {
  const note = byId(state.notes, el.dataset.id);
  if (!note) return;
  const pairs = noteDefinitions(note.body);
  const target = state.decks.find(d => note.subjectId && d.subjectId === note.subjectId);
  const pairRow = ({ front, back }, i) => html`<div class="nb-pair">
    <input type="checkbox" aria-label="Include card ${i+1}" checked>
    <textarea class="input" rows="2" aria-label="Question ${i+1}" placeholder="Question">${front}</textarea>
    <textarea class="input" rows="2" aria-label="Answer ${i+1}" placeholder="Answer">${back}</textarea>
  </div>`;
  openModal({
    title:'Make flashcards', cls:'wide nb-convert',
    body: html`<p class="small muted">${pairs.length ? 'Choose which pairs to keep. Edit either side before adding them.' : 'Write a question and answer below. Next time, put “term :: definition” on its own line in your note.'}</p>
      <div class="form-grid">
        <label class="field"><span>Deck</span><select class="select" name="deckId">
          <option value="">Create a deck</option>${options(state.decks.map(d=>[d.id,d.name]), target?.id)}
        </select></label>
        <label class="field" data-new-deck><span>Deck name</span><input name="name" class="input" value="${noteName(note)}" maxlength="120"></label>
      </div>
      <div class="nb-pairs">${pairs.length ? pairs.map(pairRow) : pairRow({front:'',back:''},0)}</div>
      <button type="button" class="btn sm ghost" data-add-pair>${icon('plus',14)}Add another pair</button>`,
    foot: html`<span class="left small muted" role="status" data-card-count></span>
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="submit" class="btn primary">Add cards</button>`,
    onMount: scrim => {
      const deck = $('select',scrim), list = $('.nb-pairs',scrim);
      const refresh = () => {
        $('[data-new-deck]',scrim).hidden = !!deck.value;
        const count = $$('input:checked',list).length;
        $('[data-card-count]',scrim).textContent = count + ' selected';
        $('[type=submit]',scrim).disabled = !count;
      };
      $('[data-add-pair]',scrim).onclick = () => {
        list.insertAdjacentHTML('beforeend', pairRow({front:'',back:''},list.children.length).s);
        $('textarea',list.lastElementChild).focus();
        refresh();
      };
      scrim.addEventListener('change',refresh);
      refresh();
    },
    onSubmit: (data, form) => {
      const deck = data.deckId ? byId(state.decks,data.deckId) : { id:uid(), name:data.name.trim(), subjectId:note.subjectId };
      if (!deck?.name) { toast('Choose a deck or enter a deck name.'); return false; }
      const seen = new Set(deckCards(deck.id).map(c => JSON.stringify([c.front.trim(),c.back.trim()])));
      const cards = [];
      for (const input of $$('.nb-pair input:checked',form)) {
        const fields = $$('textarea',input.parentElement);
        const empty = fields.find(field => !field.value.trim());
        if (empty) { toast('Fill in both sides or uncheck the pair.'); empty.focus(); return false; }
        const [front,back] = fields.map(field => field.value.trim());
        const key = JSON.stringify([front,back]);
        if (seen.has(key)) continue;
        seen.add(key);
        cards.push(newCard({ deckId:deck.id, front, back }));
      }
      if (!cards.length) { toast('Those cards are already in this deck.'); return false; }
      commit(s => {
        if (!data.deckId) s.decks.push(deck);
        s.cards.push(...cards);
      });
      toast(nt(cards.length,'card','cards') + ' added', { action:'Open deck', onAction:() => go('cards/' + encodeURIComponent(deck.id)) });
    },
  });
};
