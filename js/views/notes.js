'use strict';
/* Notebook — shared with subject pages, backups and device sync. */
const notebook = { query: '', subject: '', editing: '', draft: null, focus: '', lastEdit: null };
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
    (!query || searchText([note.title, note.body, subjName(note.subjectId)].join(' ')).includes(query))
  ).sort(noteOrder);
}
function noteSection(label, notes, current) {
  if (!notes.length) return '';
  return html`<section><h2 class="nb-list-heading">${label}<span>${notes.length}</span></h2>
    ${notes.map(n => html`<a href="#/${noteRoute(n.id)}" class="nb-row" data-key="nb-row-${n.id}" ${n.id === current ? raw('aria-current="page"') : ''}>
      <div class="spread">${subjectLabel(n.subjectId) || html`<span class="row">${icon('note',14)}General</span>`}<span class="faint">${noteDate(n)}</span></div>
      <b>${noteName(n)}</b>
      <span class="nb-snippet">${String(n.body || '').slice(0, 200).replace(/^[#>*\s-]+|[*`~]|^#{1,3} /gm, '').replace(/\s+/g, ' ').trim() || 'Empty note'}</span>
    </a>`)}
  </section>`;
}
function noteLibrary(list, current) {
  const filtering = notebook.query || notebook.subject;
  return html`<aside class="card nb-library" aria-label="Note library">
    <div class="nb-filters">
      <div class="quick">${icon('search',17)}<input type="search" aria-label="Search notes" data-input="note-search" value="${notebook.query}" placeholder="Search notes"></div>
      <select class="select" aria-label="Filter notes by subject" data-change="note-filter">${subjectOptions(notebook.subject, 'All subjects')}</select>
    </div>
    <div class="nb-results">
      ${noteSection('Pinned', list.filter(n => n.pinned), current)}
      ${noteSection('Recent', list.filter(n => !n.pinned), current)}
      ${list.length ? '' : html`<div class="empty"><b>${filtering ? 'No matching notes' : 'No notes yet'}</b>
        ${filtering ? html`<button class="btn sm soft" data-act="note-reset">Clear filters</button>` : html`<p>New notes appear here as you type.</p>`}</div>`}
    </div>
  </aside>`;
}

// Attach a real control to each task list item that the Markdown renderer emitted.
function notePreview(note) {
  let index = 0;
  return raw(md(note.body).s.replace(/<li class="todo(?: (done)?)?">/g, (tag, done) =>
    tag + html`<button class="check sq ${done ? 'done' : ''}" data-act="note-check" data-id="${note.id}" data-index="${index++}" aria-pressed="${String(!!done)}" aria-label="Checklist item ${index}">${icon('check', 13)}</button>`.s));
}
const noteTemplates = {
  lesson: ['Class notes', '## Main idea\n\n\n## Key points\n- \n\n## Questions\n- \n\n## Follow up\n- [ ] '],
  review: ['Exam review', '## What I remember\n\n\n## Gaps to revisit\n- [ ] \n\n## Practice questions\n1. \n\n## Mistakes to avoid\n- '],
};
function noteEditor(n) {
  const editing = route.arg === n.id && notebook.editing === n.id, draft = notebook.draft === n;
  const project = byId(state.projects, n.projectId);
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
        <div class="nb-format" role="group" aria-label="Insert Markdown">
          ${[['heading','Heading','H'],['bold','Bold','B'],['list','List',icon('list',17)],['check','Checklist',icon('tasks',16)],['pair','Flashcard pair',html`${icon('cards',14)}Q&A`]].map(([key,label,content]) => html`<button type="button" data-act="note-format" data-format="${key}" title="${label}" aria-label="${label}">${content}</button>`)}
        </div>
        <textarea class="nb-write" data-key="nb-write" aria-label="Note text" data-input="note-field" data-keydown="note-field" data-field="body" data-id="${n.id}" placeholder="Write your notes here. Use ## for a heading or **bold** to mark key ideas.&#10;&#10;Write term :: definition on separate lines to make flashcards.">${n.body}</textarea>`
        : html`<h2 class="nb-title">${noteName(n)}</h2>
          <div class="nb-read md" data-key="nb-read" tabindex="0">${n.body ? notePreview(n) : html`<button class="btn soft" data-act="note-edit" data-id="${n.id}">${icon('pen',16)}Start writing</button>`}</div>`}
    </div>
    <footer class="nb-footer">
      <div class="grow"><span data-save-label>${stateLabel}</span><span class="nb-words">${nt(words,'word','words')}</span></div>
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
      $('[data-input="note-field"][data-field="' + notebook.focus + '"]')?.focus({ preventScroll: true });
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
ACT['note-reset'] = () => filterNotes('', '');
ACT['subject-notes'] = el => filterNotes('', el.dataset.subject);
ACT['new-note'] = el => {
  const subjectId = el?.dataset?.subject || '';
  const draft = { id: uid(), title: '', subjectId, projectId: '', body: '', pinned: false, updatedAt: Date.now() };
  Object.assign(notebook, { editing: draft.id, draft, focus: 'title', query: '', subject: '' });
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
    Object.assign(note, changes, { updatedAt: now });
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
  const content = selected || { heading:'Heading', list:'Item', check:'Task', pair:'Term', bold:'Text' }[type];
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
  let code = false, index = 0;
  const lines = note.body.split('\n').map(line => {
    if (line.trim().startsWith('```')) code = !code;
    if (code) return line;
    return line.replace(/^(\s*[-*]\s+\[)( |x)(\]\s+)/i, (original, start, mark, end) =>
      index++ === +el.dataset.index ? start + (mark === ' ' ? 'x' : ' ') + end : original);
  });
  changeNote(note.id, { body: lines.join('\n') });
};
ACT['note-menu'] = el => {
  const note = byId(state.notes, el.dataset.id);
  if (!note) return;
  openMenu(el, [
    { icon:'download', label:'Download Markdown', fn: () => {
      const filename = noteName(note).replace(/[^\p{L}\p{N} _-]/gu,'').slice(0,80).trim() || 'Note';
      downloadFile(filename + '.md', '# ' + noteName(note) + '\n\n' + note.body, 'text/markdown');
    } },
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
