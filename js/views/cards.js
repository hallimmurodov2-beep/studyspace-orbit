'use strict';
/* ───────────── Flashcards: decks, spaced repetition, study mode ───────────── */

const masteryLevels = [
  ['mature', 'Mature', 'var(--ok)', 'Mature cards have at least 21 days between reviews.'],
  ['young', 'Young', 'var(--accent)', 'Young cards have fewer than 21 days between reviews.'],
  ['learning', 'Learning', 'var(--warn)', 'Learning cards need another pass before their next scheduled review.'],
  ['fresh', 'New', 'var(--surface-3)', 'New cards have never been rated in a review.'],
];
function masteryBar(st) {
  if (!st.total) return html`<div class="bar"></div>`;
  return html`<div class="bar multi">${masteryLevels.map(([key, label, color]) => st[key]
    ? html`<i style="flex:${st[key]};background:${color}" title="${t(label)} · ${st[key]}"></i>` : '')}</div>`;
}
function masteryLegend(st, deckId = '') {
  const filter = activeCardFilter(deckId);
  const stage = deckId && masteryLevels.find(([key]) => key === filter);
  return html`<div class="mastery-legend" ${deckId ? raw('role="group" aria-label="Filter by learning stage"') : ''}>${masteryLevels.map(([key, label, color]) => {
    const content = html`<i style="background:${color}"></i>${t(label)} <b class="num">${st[key]}</b>`;
    return deckId ? html`<button data-act="filter-cards" data-deck="${deckId}" data-level="${key}" aria-pressed="${String(filter === key)}" ${!st[key] && key !== filter ? raw('disabled') : ''}>${content}</button>`
      : html`<span>${content}</span>`;
  })}</div>
  ${stage ? html`<p class="stage-tip small muted">${stage[3]}</p>` : ''}`;
}
function cardStatus(c) {
  if (c.state === 'new') return html`<span class="chip">${t('New')}</span>`;
  if (c.state === 'learn') return html`<span class="chip warn">${t('Learning')}</span>`;
  const d = Math.round((startOfDay(c.due) - startOfDay()) / DAY);
  return d <= 0 ? html`<span class="chip accent">${t('Due')}</span>` : html`<span class="chip ${c.ivl >= 21 ? 'ok' : ''}">${daysAway(d)}</span>`;
}

function reviewIllustration() {
  return html`<div class="review-art" aria-hidden="true">
    <svg viewBox="0 0 360 224" fill="none">
      <g stroke="#accbff" stroke-width=".8">
        <ellipse cx="178" cy="112" rx="176" ry="63" transform="rotate(-18 178 112)" opacity=".49"/>
        <ellipse cx="178" cy="112" rx="150" ry="89" transform="rotate(20 178 112)" opacity=".23" stroke-dasharray="3 5"/>
      </g>
      <g fill="#ffddab"><circle cx="27" cy="118" r="4"/><circle cx="292" cy="33" r="3"/></g>
      <path fill="#caedff" d="M73 34q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11m218 126q1 12 12 13-11 1-12 13-1-12-12-13 11-1 12-13"/>
      <circle cx="110" cy="196" r="2" fill="white"/>
    </svg>
    <span>${icon('atom', 38)}</span><span>${icon('sigma', 38)}</span><span>${icon('orbit', 58)}</span>
  </div>`;
}

/* One unfinished review per device. Keep references and scheduling fingerprints
   separate from the planner so a resume never replays an answer or syncs a tab. */
const reviewKey = STORE_KEY + '.review';
let reviewMemory;
function writeReviewDraft(draft) {
  reviewMemory = draft;
  if (PREVIEW) return;
  try {
    if (draft) localStorage.setItem(reviewKey, JSON.stringify(draft));
    else localStorage.removeItem(reviewKey);
  } catch { /* This tab can still resume if storage is unavailable. */ }
}
function clearReviewDraft() { writeReviewDraft(null); }
window.addEventListener('storage', e => {
  if (PREVIEW || e.key !== reviewKey) return;
  reviewMemory = undefined;
  if (route.view === 'cards' || route.view === 'today') requestRender();
});

function reviewStamp(card) {
  return [quizStamp(card),card.deckId,card.state,card.reps,card.last,card.due].join('|');
}
function saveReviewDraft(st) {
  if (st.finished) { clearReviewDraft(); return; }
  writeReviewDraft({
    planner: st.planner, day: todayStr(), elapsed: Math.max(0, Date.now() - st.t0),
    deckId: st.deckId, ahead: st.ahead, n: st.n, answers: state.reviewLog[todayStr()],
    queue: st.queue.slice(), seen: [...st.seen], difficult: [...st.difficult], versions: [...st.versions],
  });
}
function reviewDraft() {
  if (reviewMemory === undefined && !PREVIEW) {
    try { reviewMemory = JSON.parse(localStorage.getItem(reviewKey)); }
    catch { reviewMemory = null; }
  }
  const d = reviewMemory;
  if (!d || d.planner !== state.createdAt || d.day !== todayStr() || d.answers !== state.reviewLog[d.day] ||
      !Number.isSafeInteger(d.n) || d.n < 1 || d.n > d.answers || !Number.isFinite(d.elapsed) || d.elapsed < 0 ||
      typeof d.deckId !== 'string' || (d.deckId && !byId(state.decks, d.deckId)) || !d.queue?.length ||
      ![d.queue,d.seen,d.difficult,d.versions].every(a => Array.isArray(a) && a.length <= state.cards.length)) return null;
  const seen = new Set(d.seen), difficult = new Set(d.difficult), ids = new Set(d.queue);
  if (ids.size !== d.queue.length || !seen.size || seen.size > d.n || d.difficult.some(id => !seen.has(id))) return null;
  for (const id of seen) ids.add(id);
  if (d.versions.length !== ids.size || d.versions.some(row => !Array.isArray(row))) return null;
  const versions = new Map(d.versions), cards = new Map(state.cards.map(c => [c.id,c]));
  for (const id of ids) {
    const c = cards.get(id);
    if (!c || (d.deckId && d.deckId !== c.deckId) || reviewStamp(c) !== versions.get(id)) return null;
  }
  if (!d.ahead && d.queue.filter(id => cards.get(id).state === 'new').length > newLeftToday()) return null;
  return { planner: d.planner, deckId: d.deckId, ahead: d.ahead, queue: d.queue.slice(), versions,
    seen, difficult, done: ids.size - d.queue.length, n: d.n, t0: Date.now() - d.elapsed };
}

function pausedReview(deckId) {
  if (ui.study) return '';
  const st = reviewDraft();
  if (!st || (deckId && deckId !== st.deckId)) return '';
  const left = st.queue.length, label = st.deckId && !deckId ? byId(state.decks,st.deckId).name : 'Review paused';
  const progress = st.done ? st.done + ' done' : nt(st.n,'answer','answers');
  return html`<section class="paused-review card" data-key="paused-review" aria-label="Paused review">
    ${ring(st.done / (st.done + left), 42, 4, 'var(--accent)', icon('pause',18))}
    <div class="grow"><strong class="trunc" title="${label}">${label}</strong>
      <span class="small muted num">${progress} · ${nt(left,'card','cards')} left</span></div>
    <button class="btn primary" data-act="study-resume">${icon('play',15)}Resume</button>
    <button class="btn icon ghost" data-act="study-dismiss" aria-label="End paused review" title="End this review and keep your ratings">${icon('x',17)}</button>
  </section>`;
}

function reviewHero() {
  const stats = deckStats(state.cards), fresh = Math.min(stats.fresh, newLeftToday());
  const due = stats.due + fresh, answers = state.reviewLog[todayStr()] || 0;
  let next = '';
  if (!due) {
    const first = state.cards.reduce((date, c) => c.state !== 'new' && c.due < date ? c.due : date, Infinity);
    next = stats.fresh && state.settings.newPerDay ? 'Next review tomorrow' :
      Number.isFinite(first) ? 'Next review ' + fmtDate(new Date(first), 'short') : 'New cards paused in Settings';
  }
  return html`<section class="card pad review-hero">
    <div class="review-kicker">${icon('cards', 16)}Today’s review</div>
    <h2 class="h2">${due ? nt(due, 'card', 'cards') + ' ready' : 'All caught up'}</h2>
    <div class="review-info">
      ${due ? html`<span>${stats.due} scheduled · ${fresh} new</span>
        <span>${icon('clock', 15)}${t('About {n} min', {n: Math.max(1, Math.round(due * 0.35))})}</span>`
        : html`<span>${icon('calendar', 15)}${next}</span>`}
      ${answers ? html`<span>${icon('check', 16)}${nt(answers, 'answer', 'answers')} today</span>` : ''}
    </div>
    <div class="review-actions">
      ${due ? html`<button class="btn primary" data-act="study" data-deck="">${icon('play', 15)}Study all</button>` : ''}
      ${due > 5 ? html`<button class="btn" data-act="study" data-limit="5" data-deck="" title="Review the first five cards due">${icon('zap', 16)}Study 5</button>` : ''}
      <button class="btn ${due ? '' : 'primary'}" data-act="quiz-start">${icon('target', 17)}${t('Test yourself')}</button>
    </div>
  </section>${quizActivity()}`;
}

function decksHome() {
  const byDeck = groupBy(state.cards, c => c.deckId), allowance = newLeftToday();
  const decks = state.decks.map(d => {
    const st = deckStats(byDeck.get(d.id) || []);
    return { d, st, n: st.due + Math.min(st.fresh, allowance) };
  }).sort((a, b) => b.n - a.n || b.st.due - a.st.due);
  return html`
  <div class="page-head">
    <div><h1 class="h1">${t('Flashcards')}</h1>${decks.length ? html`<div class="sub">Study to schedule your next review, or take a quiz to check your recall.</div>` : ''}</div>
    ${decks.length ? html`<div class="row wrap"><button class="btn" data-act="import-cards">${icon('upload', 16)}${t('Paste a list')}</button><button class="btn primary" data-act="new-deck">${icon('plus', 16)}${t('New deck')}</button></div>` : ''}
  </div>
  ${decks.length ? html`
  ${pausedReview()}
  ${state.cards.length ? reviewHero() : ''}
  <div class="row decks-heading"><h2 class="h2 grow">${t('Your decks')} <span class="num muted">${decks.length}</span></h2>
    ${decks.length > 1 && decks[0].n ? html`<small class="muted">Most to review first</small>` : ''}
  </div>
  <div class="deck-grid">${decks.map(({d, st, n}) => html`
    <article class="card pad click deck" data-key="deck-${d.id}" style="--c:${subjColor(d.subjectId)}">
      <div class="row"><div class="deck-art">${subjGlyph(d.subjectId)}</div>
        <div class="grow small muted trunc">${subjName(d.subjectId) || t('General')}</div>
        <span class="small muted">${nt(st.total, 'card', 'cards')}</span>
      </div>
      <div class="deck-name"><h3 class="h2"><a href="#/cards/${d.id}" title="${d.name}">${d.name}</a></h3></div>
      ${st.total ? html`${masteryBar(st)}${masteryLegend(st)}` : ''}
      <div class="row deck-foot">
        <span class="small grow">${n ? n + ' to review' : st.total ? html`${icon('check', 15)}Caught up` : 'Empty deck'}</span>
        ${n ? html`<button class="btn soft" data-act="study" data-deck="${d.id}" aria-label="Study ${d.name}">${icon('play', 13)}Study</button>`
          : st.total ? html`<button class="btn soft" data-act="deck-practice" data-id="${d.id}" aria-label="Practise ${d.name}">${icon('cards', 15)}Practise</button>`
          : html`<button class="btn soft" data-act="new-card" data-deck="${d.id}">${icon('plus', 15)}Add card</button>`}
      </div>
    </article>`)}</div>`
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
  ${pausedReview(deck.id)}
  <section class="card pad deck-mastery">
    <div class="row"><h2 class="h3 grow">${t('Learning stages')}</h2>
      <span class="muted small" role="status">${t('{n} of {total} shown', { n: list.length, total: st.total })}</span>
    </div>
    ${masteryBar(st)}${masteryLegend(st, deck.id)}
    ${st.total && !n && st.fresh ? html`<div class="row wrap small muted stage-tip"><span class="grow">${state.settings.newPerDay ? 'You’ve reached today’s new card limit.' : 'New cards are paused in Settings.'}</span><button class="btn sm soft" data-act="study-ahead" data-deck="${deck.id}">${'Study ' + nt(Math.min(10, st.fresh), 'new card', 'new cards')}</button></div>` : ''}
    ${quizActivity(deck.id)}
  </section>
  <p class="small muted practice-hint">Practice and quizzes use the cards shown. Your review dates stay the same.</p>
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
function openCardPractice(deck, cards) {
  const visible = cards || matchingDeckCards(deckCards(deck.id), activeCardQuery(deck.id), activeCardFilter(deck.id));
  const pool = shuffle(visible).map(({ front, back }) => ({ front, back }));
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
            <progress class="practice-meter" value="${recalled}" max="${round.length}" aria-label="Cards recalled"></progress>
            <p>${missed.length ? 'Retry the cards you missed while they’re fresh.' : 'You recalled every card this round.'} Review dates are unchanged.</p></div>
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
  if (deck) openCardPractice(deck, route.arg === deck.id ? null : deckCards(deck.id));
};

function sessionResult(st) {
  const duration = (st.end || Date.now()) - st.t0, due = dueCount();
  const inDeck = st.deckId ? dueCount(st.deckId) : 0;
  const nextDeck = inDeck ? st.deckId : '', batch = Math.min(5, inDeck || due);
  const time = duration < MIN ? 'under a minute' : Math.round(duration / MIN) + ' min';
  const again = st.difficult.size;
  return html`<div class="study" role="dialog" aria-modal="true" aria-label="Session complete">
    <div class="study-done">
      ${reviewIllustration()}
      <div class="review-kicker">Session complete</div>
      <h2 class="h1">${nt(st.done, 'card', 'cards')} reviewed</h2>
      <p class="study-summary">${nt(st.n, 'answer', 'answers')} in ${time} · ${due ? due + (st.deckId && !nextDeck ? ' in other decks' : ' left today') : 'All caught up'}</p>
      ${again ? html`<div class="study-revisit">
        <strong>${nt(again, 'card', 'cards')} rated Again or Hard</strong>
        <p>You can practise these now without changing their next review.</p>
        <button class="btn" data-act="study-retry">${icon('repeat', 16)}Practise ${nt(Math.min(5, again), 'card', 'cards')}</button>
      </div>` : ''}
      <div class="study-complete-actions">
        <button class="btn ${due ? '' : 'primary'} lg" data-act="study-exit">Done</button>
        ${due ? html`<button class="btn primary lg" data-act="study" data-deck="${nextDeck}" data-limit="5">${icon('play', 15)}Next ${nt(batch, 'card', 'cards')}</button>` : ''}
      </div>
    </div></div>`;
}

function studyOverlay() {
  const st = ui.study;
  const card = byId(state.cards, st.queue[0]);
  const total = st.done + st.queue.length;
  if (st.finished || !card) return sessionResult(st);
  const deck = byId(state.decks, card.deckId);
  const sub = subjectOf(deck?.subjectId);
  const grades = ['Again', 'Hard', 'Good', 'Easy'];
  return html`<div class="study" role="dialog" aria-modal="true" aria-label="Flashcard review">
    <div class="study-top">
      ${st.n ? html`<button class="btn ghost study-pause" data-act="study-exit" title="Pause until later today (Esc)">${icon('pause', 16)}Pause</button>`
        : html`<button class="btn ghost icon" data-act="study-exit" aria-label="Close" title="Close review (Esc)">${icon('x', 18)}</button>`}
      <div class="bar grow" role="progressbar" aria-label="Cards completed" aria-valuenow="${st.done}" aria-valuemin="0" aria-valuemax="${total}"><i style="width:${Math.round(st.done / total * 100)}%"></i></div>
      <span class="small num">${st.done} / ${total} done</span>
    </div>
    <div class="study-stage">
      <div class="study-caption small">${icon('cards', 16)}<span class="trunc">${deck?.name || ''}</span>
        ${st.seen.has(card.id) ? html`<span class="study-label">Repeat</span>` :
          card.state === 'new' ? html`<span class="study-label">New</span>` : ''}
      </div>
      <div class="fc ${st.flipped ? 'flipped' : ''}" data-key="fc-${card.id}-${st.n}" data-act="study-flip" style="--c:${sub ? sub.color : 'var(--accent)'}">
        <div class="fc-inner">
          <div class="fc-face fc-front" tabindex="-1" ${st.flipped ? raw('inert') : ''}>
            <span class="fc-side">Question</span>
            <div class="fc-text">${card.front}</div>
          </div>
          <div class="fc-face fc-back" tabindex="-1" ${st.flipped ? '' : raw('inert')}>
            <div class="fc-q" title="${card.front}">${card.front}</div>
            <span class="fc-side">Answer</span><div class="fc-text">${card.back}</div>
          </div>
        </div>
      </div>
      <div class="study-instruction">${st.flipped ? 'How well did you recall it?' : 'Try to answer from memory.'}</div>
      ${st.flipped ? html`<div class="grade-row" data-key="grade-row">${grades.map((label, g) => {
        // Learning steps re-enter this round. Their time interval matters if the student leaves early.
        const repeat = srsOutcome(card, g).state === 'learn', interval = srsLabel(card, g);
        return html`<button class="gradebtn ${label.toLowerCase()}" data-act="study-grade" data-g="${g}"
            title="${repeat ? 'Returns this round, or in ' + interval + ' if you leave' : 'Review in ' + interval}">
          <b>${label}</b><span class="num">${repeat ? 'This round' : interval}</span><kbd class="hide-m">${g + 1}</kbd>
        </button>`;
      })}</div>`
        : html`<div class="grade-row" data-key="show-row"><button class="btn primary lg" data-act="study-flip">Show answer <kbd class="hide-m">Space</kbd></button></div>`}
    </div>
  </div>`;
}

VIEWS.cards = {
  title: 'Flashcards', icon: 'cards',
  render(arg) {
    if (ui.study && !ui.study.finished && !currentReviewCard(ui.study)) {
      ui.study = null;
      toast('Your cards changed. Start a fresh review.');
    }
    const deck = arg && byId(state.decks, arg);
    return html`${deck ? deckPage(deck) : decksHome()}${ui.study ? studyOverlay() : ''}`;
  },
  after() {
    if (!ui.study || modalStack.length || document.activeElement?.closest('.study button')) return;
    $('.study .fc-face:not([inert]), .study-done [data-act="study-exit"]')?.focus({ preventScroll: true });
  },
};

function showReview(st) {
  const origin = ui.study?.origin || document.activeElement;
  ui.study = { ...st, origin, flipped: false, finished: false };
  if (route.view !== 'cards' || (route.arg && route.arg !== st.deckId)) go('cards' + (st.deckId ? '/' + st.deckId : ''));
  else requestRender();
}
ACT['study-resume'] = () => {
  const st = reviewDraft();
  if (st) showReview(st);
  else { requestRender(); toast('This review has expired. Start a fresh review.'); }
};
ACT['study-dismiss'] = () => {
  const previous = reviewMemory;
  if (!previous) { requestRender(); return; }
  clearReviewDraft();
  requestRender();
  queueMicrotask(() => $('main [data-act="study"]:enabled, main [data-act="quiz-start"]:enabled')?.focus({ preventScroll:true }));
  toast('Review ended. Your ratings are unchanged.', { action: 'Undo', onAction: () => {
    if (ui.study || reviewMemory !== null || previous.answers !== state.reviewLog[previous.day] || previous.day !== todayStr() ||
        previous.planner !== state.createdAt) { toast('This review is no longer available.'); return; }
    writeReviewDraft(previous);
    requestRender();
  }});
};
function startStudy(deckId, extraNew = 0, limit = 0) {
  let q = studyQueue(deckId);
  if (extraNew) {
    const pool = (deckId ? deckCards(deckId) : state.cards).filter(c => c.state === 'new' && !q.includes(c.id)).slice(0, extraNew).map(c => c.id);
    q = [...q, ...pool];
  }
  if (!q.length) { toast(t('Nothing due right now.')); return; }
  if (limit) q = q.slice(0, limit);
  const ids = new Set(q), versions = new Map();
  for (const c of state.cards) if (ids.has(c.id)) versions.set(c.id,reviewStamp(c));
  showReview({ planner:state.createdAt, deckId, ahead: !!extraNew, versions, queue: q, done: 0,
    seen: new Set(), difficult: new Set(), n: 0, t0: Date.now() });
}
function currentReviewCard(st) {
  const c = byId(state.cards,st.queue[0]);
  return c && st.planner === state.createdAt && st.versions.get(c.id) === reviewStamp(c) ? c : null;
}
function studyAnswer(grade) {
  const st = ui.study; if (!st || !st.flipped || st.finished) return;
  const id = st.queue[0], card = currentReviewCard(st); if (!card) { requestRender(); return; }
  const wasNew = card.state === 'new', next = srsOutcome(card, grade), day = todayStr();
  commit(s => {
    Object.assign(byId(s.cards, id), next);
    s.reviewLog[day] = (s.reviewLog[day] || 0) + 1;
    if (wasNew) s.newLog[day] = (s.newLog[day] || 0) + 1;
  }, { noUndo: true });
  st.queue.shift();
  st.seen.add(id);
  st.versions.set(id,reviewStamp(next));
  if (grade < 2) st.difficult.add(id);
  if (next.state === 'learn') st.queue.splice(Math.min(st.queue.length, grade === 0 ? 3 : 7), 0, id);
  else st.done++;
  st.flipped = false; st.n++;
  if (!st.queue.length) { st.finished = true; st.end = Date.now(); Sound.chime(); }
  saveReviewDraft(st);
  requestRender();
}
function studyKey(e) {
  const st = ui.study; if (!st) return false;
  if (e.repeat && /^(Enter| |[1-4])$/.test(e.key)) return true;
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
ACT.study = el => startStudy(el.dataset.deck || '', 0, +el.dataset.limit || 0);
ACT['study-retry'] = () => {
  const st = ui.study;
  if (!st?.finished) return;
  const cards = state.cards.filter(c => st.difficult.has(c.id));
  ACT['study-exit']();
  queueMicrotask(() => openCardPractice({ name: 'Rated Again or Hard' }, cards));
};
ACT['study-ahead'] = el => startStudy(el.dataset.deck || '', 10);
ACT['study-flip'] = () => setUI(u => { if (u.study) u.study.flipped = !u.study.flipped; });
ACT['study-grade'] = el => studyAnswer(+el.dataset.g);
ACT['study-exit'] = () => {
  const origin = ui.study?.origin;
  setUI(u => { u.study = null; });
  queueMicrotask(() => {
    const targets = 'main [data-act="study"]:enabled, main [data-act="deck-practice"]:enabled, main [data-act="quiz-start"]:enabled';
    const resume = $('main [data-act="study-resume"]');
    const target = resume || (origin?.isConnected && origin.matches(targets) ? origin : $(targets));
    target?.focus({ preventScroll: !resume });
  });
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
