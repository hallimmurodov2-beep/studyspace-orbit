'use strict';
/* ───────────── Flashcards: decks, spaced repetition, study mode ───────────── */

const masteryLevels = [
  ['mature', 'Mature', 'var(--ok)'], ['young', 'Young', 'var(--accent)'],
  ['learning', 'Learning', 'var(--warn)'], ['fresh', 'New', 'var(--surface-3)'],
];
function masteryBar(st) {
  if (!st.total) return html`<div class="bar"></div>`;
  return html`<div class="bar multi">${masteryLevels.map(([key, label, color]) => st[key]
    ? html`<i style="flex:${st[key]};background:${color}" title="${t(label)} · ${st[key]}"></i>` : '')}</div>`;
}
function masteryLegend(st, deckId = '') {
  const filter = activeCardFilter(deckId);
  return html`<div class="mastery-legend" ${deckId ? raw('role="group" aria-label="Filter by learning stage"') : ''}>${masteryLevels.map(([key, label, color]) => {
    const content = html`<i style="background:${color}"></i>${t(label)} <b class="num">${st[key]}</b>`;
    return deckId ? html`<button data-act="filter-cards" data-deck="${deckId}" data-level="${key}" aria-pressed="${String(filter === key)}" ${!st[key] && key !== filter ? raw('disabled') : ''}>${content}</button>`
      : html`<span>${content}</span>`;
  })}</div>`;
}
function cardStatus(c) {
  if (c.state === 'new') return html`<span class="chip">${t('New')}</span>`;
  if (c.state === 'learn') return html`<span class="chip warn">${t('Learning')}</span>`;
  const d = Math.round((startOfDay(c.due) - startOfDay()) / DAY);
  return d <= 0 ? html`<span class="chip accent">${t('Due')}</span>` : html`<span class="chip ${c.ivl >= 21 ? 'ok' : ''}">${daysAway(d)}</span>`;
}

function decksHome() {
  const due = dueCount(), reviewedToday = state.reviewLog[todayStr()] || 0;
  return html`
  <div class="page-head">
    <div><h1 class="h1">${t('Flashcards')}</h1>${state.decks.length ? html`<div class="sub">${t('Review due cards or take a quiz from a deck.')}</div>` : ''}</div>
    ${state.decks.length ? html`<div class="row wrap"><button class="btn" data-act="import-cards">${icon('upload', 16)}${t('Paste a list')}</button><button class="btn primary" data-act="new-deck">${icon('plus', 16)}${t('New deck')}</button></div>` : ''}
  </div>
  ${state.decks.length ? html`
  ${state.cards.length ? html`<section class="card pad review-hero">
      ${ring(due ? reviewedToday / (reviewedToday + due) : 1, 84, 8, 'url(#orbitGrad)', html`<div><div class="big-num" style="font-size:24px">${due}</div><div class="tiny faint">${t('to review')}</div></div>`)}
      <div class="grow"><h2 class="h2">${due ? t('Today’s review') : t('All caught up')}</h2>
      <div class="review-info small muted">${due ? html`<span>${icon('clock', 14)}${t('About {n} min', {n: Math.max(1, Math.round(due * 0.35))})}</span>` : ''}
        <span>${icon('tasks', 14)}${t('{r} reviewed today', {r: reviewedToday})}</span>
      </div></div>
      <div class="review-actions">
        <button class="btn ${due ? '' : 'primary'} lg" data-act="quiz-start">${icon('target', 17)}${t('Test yourself')}</button>
        ${due ? html`<button class="btn primary lg" data-act="study" data-deck="">${icon('play', 15)}${t('Study now')}</button>` : ''}
      </div>
      ${quizActivity()}
  </section>` : ''}
  <h2 class="h2 decks-heading">${t('Your decks')} <span class="num muted">${state.decks.length}</span></h2>
  <div class="deck-grid">${state.decks.map(d => {
    const cs = deckCards(d.id), st = deckStats(cs), n = dueCount(d.id);
    return html`<a class="card pad click deck" href="#/cards/${d.id}" data-key="deck-${d.id}" style="--c:${subjColor(d.subjectId)}">
      <div class="row"><div class="deck-art">${subjGlyph(d.subjectId)}</div>
        <div class="grow small muted trunc">${subjName(d.subjectId) || t('General')}</div>
        ${n ? html`<span class="chip accent">${n} ${t('to review')}</span>` : st.total ? html`<span class="chip ok">${icon('check', 12)}${t('Caught up')}</span>` : ''}
      </div>
      <div class="deck-name"><h3 class="h2" title="${d.name}">${d.name}</h3><span class="small muted">${nt(st.total, 'card', 'cards')}</span></div>
      ${st.total ? html`${masteryBar(st)}${masteryLegend(st)}` : html`<div class="row muted small">${icon('plus', 15)}${t('Open to add cards')}</div>`}
    </a>`; })}</div>`
  : html`<div class="card learning-empty">${emptyState('cards', t('Create your first deck'), t('Add cards one by one or paste a list with one “term - definition” per line.'), html`<div class="row wrap"><button class="btn primary" data-act="new-deck">${icon('plus', 16)}${t('New deck')}</button><button class="btn" data-act="import-cards">${t('Paste a list')}</button></div>`)}</div>`}`;
}

function activeCardFilter(deckId) {
  return ui.cards.filterDeck === deckId ? ui.cards.level : '';
}
function activeCardQuery(deckId) {
  return !ui.cards.queryDeck || ui.cards.queryDeck === deckId ? ui.cards.q : '';
}
function matchingDeckCards(cards, query, level = '') {
  const text = query.trim().toLowerCase();
  return cards.filter(card => {
    const stage = card.state === 'new' ? 'fresh' : card.state === 'learn' ? 'learning' : card.ivl >= 21 ? 'mature' : 'young';
    if (level && stage !== level) return false;
    return !text || card.front.toLowerCase().includes(text) || card.back.toLowerCase().includes(text);
  });
}

function deckPage(deck) {
  const all = deckCards(deck.id), st = deckStats(all), n = dueCount(deck.id);
  const query = activeCardQuery(deck.id), list = matchingDeckCards(all, query, activeCardFilter(deck.id));
  return html`
  <div class="page-head deck-heading">
    <div><a class="btn sm ghost" href="#/cards" style="margin-left:-10px">${icon('left', 14)}${t('All decks')}</a>
      <h1 class="h1" style="margin-top:4px">${deck.name}</h1><div class="sub row wrap" style="gap:8px">${subjChip(deck.subjectId)}<span>${nt(st.total, 'card', 'cards')}</span>${n ? html`<span>· ${n} ${t('to review')}</span>` : ''}</div></div>
    <div class="row wrap">
      <button class="btn icon" aria-label="Deck options" data-act="deck-menu" data-id="${deck.id}">${icon('more', 16)}</button>
      ${all.length ? html`<button class="btn" aria-label="Paste a list of cards" data-act="import-cards" data-deck="${deck.id}">${icon('upload', 16)}<span class="hide-m">${t('Paste a list')}</span></button>
      <button class="btn" data-act="new-card" data-deck="${deck.id}">${icon('plus', 16)}${t('Add card')}</button>
      <button class="btn primary" data-act="study" data-deck="${deck.id}" ${n ? '' : raw('disabled')}>${icon('play', 14)}${n ? t('Study {n}', { n }) : t('Nothing due')}</button>` : ''}
    </div>
  </div>
  ${all.length ? html`
  <section class="card pad deck-mastery">
    <div class="row"><h2 class="h3 grow">${t('Learning stages')}</h2>
      <span class="muted small" role="status">${t('{n} of {total} shown', { n: list.length, total: st.total })}</span>
    </div>
    ${masteryBar(st)}${masteryLegend(st, deck.id)}
    ${st.total && !n && st.fresh ? html`<div class="row small muted" style="margin-top:12px"><span class="grow">${t('Today’s new-card allowance is used up. Want more?')}</span><button class="btn sm soft" data-act="study-ahead" data-deck="${deck.id}">${t('Study 10 more new cards')}</button></div>` : ''}
    ${quizActivity(deck.id)}
  </section>
  <div class="practice-tools">
    <div class="quick">${icon('search', 16)}<input type="search" value="${query}" aria-label="Search cards in this deck" placeholder="${t('Search cards…')}" data-input="cards-q" data-key="search-${deck.id}"></div>
    <button class="btn soft" data-act="deck-practice" data-id="${deck.id}" ${list.length ? '' : raw('disabled')}> ${icon('cards', 16)}${list.length ? 'Practise ' + nt(Math.min(5,list.length), 'card', 'cards') : 'Practise cards'}</button>
    <button class="btn" data-act="quiz-start" data-deck="${deck.id}" ${list.length ? '' : raw('disabled')}>${icon('target', 17)}Test yourself</button>
  </div>
  <div class="card cardtable">${list.map(c => html`<button class="cardrow" data-key="c-${c.id}" data-act="edit-card" data-id="${c.id}"><span class="trunc">${c.front}</span><span class="trunc muted">${c.back}</span>${cardStatus(c)}</button>`)}
    ${list.length ? '' : emptyState('search', t('No cards match'), t('Try a different search or learning stage.'), html`<button class="btn" data-act="clear-card-filters">${t('Show all cards')}</button>`)}</div>`
  : html`<div class="card learning-empty">${emptyState('cards', t('Add your first card'), t('Put a question on the front and its answer on the back.'), html`<div class="row wrap"><button class="btn primary" data-act="new-card" data-deck="${deck.id}">${icon('plus', 16)}${t('Add card')}</button><button class="btn" data-act="import-cards" data-deck="${deck.id}">${t('Paste a list')}</button></div>`)}</div>`}`;
}

/* A practice round uses a snapshot of the visible cards and keeps its answers in the dialog. */
function openCardPractice(deck) {
  const pool = shuffle(matchingDeckCards(deckCards(deck.id), activeCardQuery(deck.id), activeCardFilter(deck.id))).map(({ front, back }) => ({ front, back }));
  if (!pool.length) { toast(t('No matching cards to practise.')); return; }
  let round = pool.splice(0, 5), index = 0, revealed = false, missed = [];
  openModal({
    title: t('Quick practice'), cls: 'card-practice',
    body: '', foot: html`<button type="button" class="btn" data-close>Done</button>`,
    onMount: el => {
      const body = $('.modal-body', el), foot = $('.modal-foot', el);
      function draw() {
        const card = round[index];
        if (card) {
          body.innerHTML = html`<div class="practice-count"><span>${deck.name}</span><b>Card ${index + 1} of ${round.length}</b></div>
            <progress class="practice-meter" value="${index}" max="${round.length}" aria-label="Cards completed"></progress>
            <div class="practice-face"><h3 tabindex="-1" class="practice-question" data-practice-prompt>${card.front}</h3>
              ${revealed ? html`<div class="practice-answer" tabindex="-1"><span>Answer</span><p>${card.back}</p></div>` : ''}</div>`;
          foot.innerHTML = revealed
            ? html`<button type="button" class="btn" data-practice="miss">Missed it <kbd class="hide-m">1</kbd></button>
              <button type="button" class="btn primary" data-practice="recall">Recalled it <kbd class="hide-m">2</kbd></button>`
            : html`<button type="button" class="btn primary" data-practice="reveal" autofocus>Show answer <kbd class="hide-m">Space</kbd></button>`;
          (revealed ? $('.practice-answer', body) : $('[data-practice-prompt]', body)).focus({ preventScroll: true });
        } else {
          const recalled = round.length - missed.length;
          body.innerHTML = html`<div class="practice-result"><span>${deck.name}</span>
            <h3 tabindex="-1">${recalled} of ${round.length} recalled</h3>
            <p>Practice rounds keep your scheduled review dates intact.</p></div>
            ${missed.length ? html`<section class="practice-misses"><h4>Missed this round</h4>
              <ul>${missed.map(c => html`<li>${c.front}</li>`)}</ul></section>` : ''}`;
          foot.innerHTML = html`<button type="button" class="btn ghost" data-close>Done</button>
            ${pool.length ? html`<button type="button" class="btn ${missed.length ? '' : 'primary'}" data-practice="next">Next ${nt(Math.min(5,pool.length), 'card', 'cards')}</button>` : ''}
            ${missed.length ? html`<button type="button" class="btn primary" data-practice="retry">Retry ${nt(missed.length, 'card', 'cards')}</button>` : ''}`;
          $('h3', body).focus({ preventScroll: true });
        }
        if (card && revealed) $('.practice-answer', body).scrollIntoView({ block: 'nearest' });
        else body.scrollTop = 0;
      }
      el.addEventListener('click', event => {
        const action = event.target.closest('[data-practice]')?.dataset.practice;
        if (!action) return;
        if (action === 'reveal') revealed = true;
        else if (action === 'retry' || action === 'next') {
          round = action === 'retry' ? missed : pool.splice(0, 5);
          index = 0; missed = []; revealed = false;
        } else if (revealed) {
          if (action === 'miss') missed.push(round[index]);
          index++; revealed = false;
        }
        draw();
      });
      el.addEventListener('keydown', event => {
        if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
        const keys = { '1': 'miss', '2': 'recall', ' ': 'reveal' };
        if (event.key === ' ' && event.target.closest('button')) return;
        const action = keys[event.key];
        const button = action && foot.querySelector('[data-practice="' + action + '"]');
        if (button) { event.preventDefault(); button.click(); }
      });
      draw();
    },
  });
}
ACT['deck-practice'] = el => {
  const deck = byId(state.decks, el.dataset.id);
  if (deck) openCardPractice(deck);
};

function studyOverlay() {
  const st = ui.study;
  const deck = byId(state.decks, st.deckId);
  const card = byId(state.cards, st.queue[0]);
  const total = st.done + st.queue.length;
  if (st.finished || !card) {
    const mins = Math.max(1, Math.round((Date.now() - st.t0) / MIN));
    return html`<div class="study" role="dialog" aria-modal="true" aria-label="${t('Session complete')}">
      <div class="study-done">
        ${ring(1, 120, 10, 'url(#orbitGrad)', html`<span style="color:var(--accent)">${icon('check', 44)}</span>`)}
        <h2 class="h1">${t('Session complete')}</h2>
        <p class="muted">${t('{n} reviewed in {m} min.', { n: nt(st.done, 'card', 'cards'), m: mins })} ${st.again ? t('{n} needed another look — they will come back sooner.', { n: st.again }) : t('Not a single miss.')}</p>
        <button class="btn primary lg" data-act="study-exit">${t('Done')}</button>
      </div></div>`;
  }
  const sub = subjectOf((byId(state.decks, card.deckId) || {}).subjectId);
  const grades = [[0, 'Again', 'again'], [1, 'Hard', 'hard'], [2, 'Good', 'good'], [3, 'Easy', 'easy']];
  return html`<div class="study" role="dialog" aria-modal="true" aria-label="${t('Flashcard review')}">
    <div class="study-top">
      <button class="btn ghost icon" data-act="study-exit" aria-label="${t('Close')}">${icon('x', 18)}</button>
      <div class="bar grow"><i style="width:${total ? Math.round(st.done / total * 100) : 0}%"></i></div>
      <span class="small num muted">${st.done}/${total}</span>
    </div>
    <div class="study-stage">
      <div class="study-caption small muted">${icon('cards', 16)}<span class="trunc">${deck ? deck.name : (byId(state.decks, card.deckId) || {}).name || ''}</span>${card.state === 'new' ? html`<span class="chip accent">${t('New')}</span>` : ''}</div>
      <div class="fc ${st.flipped ? 'flipped' : ''}" data-key="fc-${card.id}-${st.n}" data-act="study-flip" style="--c:${sub ? sub.color : 'var(--accent)'}">
        <div class="fc-inner">
          <div class="fc-face fc-front" tabindex="-1" ${st.flipped ? raw('inert') : ''}><div class="fc-text">${card.front}</div></div>
          <div class="fc-face fc-back" tabindex="-1" ${st.flipped ? '' : raw('inert')}><div class="fc-q">${card.front}</div><div class="fc-text">${card.back}</div></div>
        </div>
      </div>
      ${st.flipped ? html`<div class="grade-row" data-key="grade-row">${grades.map(([g, l, cls]) => html`<button class="gradebtn ${cls}" data-act="study-grade" data-g="${g}"><b>${t(l)}</b><span class="num">${srsLabel(card, g)}</span><kbd class="hide-m">${g + 1}</kbd></button>`)}</div>`
        : html`<div class="grade-row" data-key="show-row"><button class="btn primary lg" style="grid-column:1/-1" data-act="study-flip">${t('Show answer')} <kbd class="hide-m">Space</kbd></button></div>`}
    </div>
  </div>`;
}

VIEWS.cards = {
  title: 'Flashcards', icon: 'cards',
  render(arg) {
    const deck = arg && byId(state.decks, arg);
    return html`${deck ? deckPage(deck) : decksHome()}${ui.study ? studyOverlay() : ''}`;
  },
  after() {
    if (!ui.study || modalStack.length || document.activeElement?.closest('.study button')) return;
    $('.study .fc-face:not([inert]), .study-done button')?.focus({ preventScroll: true });
  },
};

function startStudy(deckId, extraNew = 0) {
  let q = studyQueue(deckId);
  if (extraNew) {
    const pool = (deckId ? deckCards(deckId) : state.cards).filter(c => c.state === 'new' && !q.includes(c.id)).slice(0, extraNew).map(c => c.id);
    q = [...q, ...pool];
  }
  if (!q.length) { toast(t('Nothing due right now.')); return; }
  ui.study = { deckId, queue: q, flipped: false, done: 0, again: 0, n: 0, t0: Date.now(), finished: false };
  if (route.view !== 'cards') go('cards' + (deckId ? '/' + deckId : '')); else requestRender();
}
function studyAnswer(grade) {
  const st = ui.study; if (!st || !st.flipped) return;
  const id = st.queue[0], card = byId(state.cards, id); if (!card) return;
  const wasNew = card.state === 'new', next = srsOutcome(card, grade), day = todayStr();
  commit(s => {
    Object.assign(byId(s.cards, id), next);
    s.reviewLog[day] = (s.reviewLog[day] || 0) + 1;
    if (wasNew) s.newLog[day] = (s.newLog[day] || 0) + 1;
  }, { noUndo: true });
  st.queue.shift();
  if (next.state === 'learn') { st.queue.splice(Math.min(st.queue.length, grade === 0 ? 3 : 7), 0, id); if (grade === 0) st.again++; }
  else st.done++;
  st.flipped = false; st.n++;
  if (!st.queue.length) { st.finished = true; Sound.chime(); }
  requestRender();
}
function studyKey(e) {
  const st = ui.study; if (!st) return false;
  if (e.key === 'Tab') {
    const buttons = $$('.study button'), i = buttons.indexOf(e.target);
    if (!buttons.length) return false;
    const next = i === -1 ? (e.shiftKey ? buttons.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
    buttons[next].focus();
    return true;
  }
  if ((e.key === ' ' || e.key === 'Enter') && e.target.closest('.study button')) return false;
  if (st.finished) { if (e.key === 'Enter' || e.key === ' ') { ACT['study-exit'](); return true; } return false; }
  if (e.key === ' ' || e.key === 'Enter') { if (!st.flipped) setUI(u => { u.study.flipped = true; }); else studyAnswer(2); return true; }
  if (st.flipped && /^[1-4]$/.test(e.key)) { studyAnswer(+e.key - 1); return true; }
  return false;
}
ACT.study = el => startStudy(el.dataset.deck || '');
ACT['study-ahead'] = el => startStudy(el.dataset.deck || '', 10);
ACT['study-flip'] = () => setUI(u => { if (u.study) u.study.flipped = !u.study.flipped; });
ACT['study-grade'] = el => studyAnswer(+el.dataset.g);
ACT['study-exit'] = () => {
  setUI(u => { u.study = null; });
  queueMicrotask(() => $('main [data-act="study"]:enabled, main [data-act="deck-practice"]:enabled, main [data-act="new-deck"]')?.focus({ preventScroll: true }));
};
ACT['filter-cards'] = el => setUI(u => {
  const { deck, level } = el.dataset;
  u.cards.level = activeCardFilter(deck) === level ? '' : level;
  u.cards.filterDeck = deck;
});
ACT['clear-card-filters'] = () => {
  setUI(u => { u.cards.level = ''; u.cards.q = ''; });
  queueMicrotask(() => $('[data-input="cards-q"]')?.focus());
};
ON.input['cards-q'] = el => setUI(u => { u.cards.q = el.value; u.cards.queryDeck = route.arg; });

/* ── decks & cards CRUD ── */
function ensureDeck(s, subjectId = '') {
  if (s.decks.length) return s.decks[0].id;
  const d = { id: uid(), name: t('General'), subjectId };
  s.decks.push(d); return d.id;
}
function openDeckModal(deck) {
  const d = deck || { name: '', subjectId: '' };
  openModal({
    title: deck ? t('Edit deck') : t('New deck'), cls: 'narrow',
    body: html`<label class="field"><span>${t('Name')}</span><input class="input" name="name" value="${d.name}" required placeholder="${t('e.g. English irregular verbs')}" autofocus></label>
      <label class="field"><span>${t('Subject')}</span><select class="select" name="subjectId">${subjectOptions(d.subjectId)}</select></label>`,
    foot: html`<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary">${deck ? t('Save') : t('Create deck')}</button>`,
    onSubmit: f => {
      if (!f.name.trim()) return false;
      if (deck) commit(s => { Object.assign(byId(s.decks, deck.id), { name: f.name.trim(), subjectId: f.subjectId }); });
      else { const nd = { id: uid(), name: f.name.trim(), subjectId: f.subjectId }; commit(s => { s.decks.push(nd); }); go('cards/' + nd.id); }
    },
  });
}
function openCardModal(card, deckId) {
  const c = card || { front: '', back: '', deckId: deckId || (route.view === 'cards' && route.arg) || (state.decks[0] || {}).id || '' };
  openModal({
    title: card ? t('Edit card') : t('New flashcard'),
    body: html`
      <label class="field"><span>${t('Deck')}</span><select class="select" name="deckId">${state.decks.length ? state.decks.map(d => html`<option value="${d.id}" ${d.id === c.deckId ? raw('selected') : ''}>${d.name}</option>`) : html`<option value="">${t('General')}</option>`}</select></label>
      <label class="field"><span>${t('Front — the question')}</span><textarea class="input" name="front" rows="2" required autofocus>${c.front}</textarea></label>
      <label class="field"><span>${t('Back — the answer')}</span><textarea class="input" name="back" rows="3" required>${c.back}</textarea></label>`,
    foot: html`${card ? html`<button type="button" class="btn danger left" data-del>${icon('trash', 15)}${t('Delete')}</button>` : html`<span class="left hint hide-m">${t('Tip: paste a whole list instead')}</span>`}<button type="button" class="btn ghost" data-close>${t('Cancel')}</button>${card ? '' : html`<button class="btn" name="more" value="1">${t('Save & add another')}</button>`}<button class="btn primary">${t('Save')}</button>`,
    onMount: (scrim, entry) => {
      const del = scrim.querySelector('[data-del]');
      if (del) del.onclick = () => { commit(s => { s.cards = s.cards.filter(x => x.id !== card.id); }); closeModal(entry); toastUndo(t('Card deleted')); };
      scrim.querySelectorAll('textarea').forEach(ta => ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); scrim.querySelector('form').requestSubmit(); } }));
    },
    onSubmit: (f, form, submitter) => {
      if (!f.front.trim() || !f.back.trim()) return false;
      if (card) { commit(s => { Object.assign(byId(s.cards, card.id), { front: f.front.trim(), back: f.back.trim(), deckId: f.deckId || card.deckId }); }); return; }
      commit(s => { s.cards.push(newCard({ deckId: f.deckId || ensureDeck(s), front: f.front.trim(), back: f.back.trim() })); });
      if (submitter && submitter.name === 'more') { form.front.value = ''; form.back.value = ''; form.front.focus(); toast(t('Card added')); return false; }
      toast(t('Card added'));
    },
  });
}
function openImportCards(deckId) {
  openModal({
    title: t('Paste a list of cards'), cls: 'wide',
    body: html`
      <p class="muted small">${t('One card per line. Separate question and answer with a tab, “ - ”, “;”, “=” or “::”. Copying two columns from a spreadsheet works too.')}</p>
      <textarea class="input" name="text" rows="9" style="font-family:var(--mono);font-size:13px" placeholder="photosynthesis - how plants turn light into chemical energy&#10;mitochondria - the powerhouse of the cell&#10;H2O = water" autofocus></textarea>
      <div class="form-grid">
        <label class="field"><span>${t('Add to deck')}</span><select class="select" name="deckId">${state.decks.map(d => html`<option value="${d.id}" ${d.id === deckId ? raw('selected') : ''}>${d.name}</option>`)}<option value="__new">${t('+ New deck…')}</option></select></label>
        <label class="field"><span>${t('New deck name')}</span><input class="input" name="newName" placeholder="${t('Only if creating a new deck')}"></label>
      </div>
      <div class="chip accent" id="imp-count" style="align-self:flex-start">${t('0 cards detected')}</div>`,
    foot: html`<button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn primary">${t('Import cards')}</button>`,
    onMount: scrim => {
      const ta = scrim.querySelector('textarea'), out = scrim.querySelector('#imp-count');
      ta.addEventListener('input', () => { const n = parseCardLines(ta.value).length; out.textContent = t('{n} detected', { n: nt(n, 'card', 'cards') }); });
    },
    onSubmit: f => {
      const rows = parseCardLines(f.text);
      if (!rows.length) { toast(t('No cards found — check the separator.'), { kind: 'danger' }); return false; }
      let target = f.deckId;
      commit(s => {
        if (!target || target === '__new') { const nd = { id: uid(), name: f.newName.trim() || t('Imported deck'), subjectId: '' }; s.decks.push(nd); target = nd.id; }
        for (const r of rows) s.cards.push(newCard({ deckId: target, front: r.front, back: r.back }));
      });
      toastUndo(t('{n} imported', { n: nt(rows.length, 'card', 'cards') }));
      go('cards/' + target);
    },
  });
}
ACT['new-deck'] = () => openDeckModal();
ACT['new-card'] = el => openCardModal(null, el.dataset.deck);
ACT['edit-card'] = el => { const c = byId(state.cards, el.dataset.id); if (c) openCardModal(c); };
ACT['import-cards'] = el => openImportCards(el.dataset.deck || '');
ACT['deck-menu'] = el => {
  const deck = byId(state.decks, el.dataset.id); if (!deck) return;
  openMenu(el, [
    { icon: 'edit', label: t('Rename / change subject'), fn: () => openDeckModal(deck) },
    { icon: 'reset', label: t('Reset review schedule'), fn: () => { commit(s => { s.cards.forEach(c => { if (c.deckId === deck.id) Object.assign(c, { state: 'new', step: 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0, due: Date.now() }); }); }); toastUndo(t('Deck progress reset')); } },
    '-',
    { icon: 'trash', label: t('Delete deck'), danger: true, fn: () => { commit(s => { s.decks = s.decks.filter(d => d.id !== deck.id); s.cards = s.cards.filter(c => c.deckId !== deck.id); s.quizLog = (s.quizLog || []).filter(r => r.deckId !== deck.id); }); go('cards'); toastUndo(t('Deck deleted')); } },
  ]);
};
