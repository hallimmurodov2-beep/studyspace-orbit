'use strict';
/* Quiz rounds use a snapshot of the deck. Only spaced review changes card dates. */
function quizAnswerKey(text) {
  return text.normalize('NFC').trim().toLowerCase().replace(/[’‘]/g, "'")
    .replace(/[−–—]/g, '-').replace(/\s+/g, ' ').replace(/\s*([-+*/=·×])\s*/g, '$1');
}

/* A prompt can have several valid answers, including answers on filtered-out cards.
   Show each prompt once, accept any valid answer and never offer two in one question. */
function quizPool(cards, visible = cards, reverse = false) {
  const prompt = reverse ? 'back' : 'front', answer = reverse ? 'front' : 'back';
  const promptKey = card => quizPromptKey(card[prompt]);
  const questions = new Map(), answers = new Map();
  for (const card of visible) {
    const key = promptKey(card);
    if (!questions.has(key)) questions.set(key, { cardId:card.id, stamp:quizStamp(card), prompt: card[prompt].trim(), answer: card[answer].trim(), valid: new Map() });
  }
  for (const card of cards) {
    const value = card[answer].trim(), key = quizAnswerKey(value);
    if (!answers.has(key)) answers.set(key, value);
    questions.get(promptKey(card))?.valid.set(key, value);
  }
  const items = [...questions.values()];
  return { items, answers, canChoose: items.length > 0 && items.every(q => q.valid.size < answers.size) };
}

function quizChoices(question, answers) {
  const others = [...answers].filter(([key]) => !question.valid.has(key));
  return shuffle([question.answer, ...shuffle(others).slice(0, 3).map(([, value]) => value)]);
}

/* Per-round history stores references and outcomes only. Never write a student's
   typed response, card text or answer key to the history. */
function normalizeQuizLog(log) {
  if (!Array.isArray(log)) return [];
  const recent = log.filter(r => r && typeof r.id === 'string' && r.id && typeof r.deckId === 'string' &&
    r.deckId && Number.isFinite(r.at) && r.at > 0 && r.at < 8640000000000000 && Array.isArray(r.answers))
    .sort((a,b) => b.at - a.at).slice(0, 100);
  const out = [], seen = new Set();
  let remaining = 4096;
  for (const r of recent) {
    if (seen.has(r.id)) continue;
    const answers = r.answers.slice(-remaining).filter(a => a && typeof a.ok === 'boolean' &&
      typeof a.cardId === 'string' && a.cardId && typeof a.stamp === 'string' && /^[a-z0-9]{1,7}$/.test(a.stamp))
      .map(({cardId, stamp, ok}) => ({cardId, stamp, ok}));
    if (!answers.length) continue;
    seen.add(r.id);
    const answered = Number.isSafeInteger(r.answered) && r.answered >= answers.length ? r.answered : answers.length;
    const correct = Number.isSafeInteger(r.correct) && r.correct >= 0 && r.correct <= answered ? r.correct : answers.filter(a=>a.ok).length;
    out.push({
      id:r.id, deckId:r.deckId, at:r.at, mode:r.mode === 'choice' ? 'choice' : 'type',
      reverse:!!r.reverse, retry:!!r.retry, answered, correct, answers,
      total:Number.isSafeInteger(r.total) && r.total >= answered ? r.total : answered,
    });
    remaining -= answers.length;
    if (!remaining) break;
  }
  return out;
}

function quizHistory(deckId = '') {
  const decks = new Set(state.decks.map(d => d.id));
  return (state.quizLog || []).filter(r => decks.has(r.deckId) && (!deckId || deckId === r.deckId));
}

function quizStamp(card) {
  // Detect edits to either side of a card. Scheduling metadata is irrelevant.
  const text = JSON.stringify([card.front,card.back]);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
function quizPromptKey(value) { return value.normalize('NFC').trim().replace(/\s+/g, ' '); }
function quizComplete(c) { return typeof c.front === 'string' && c.front.trim() && typeof c.back === 'string' && c.back.trim(); }

function quizMisses(rounds) {
  if (!rounds.length) return [];
  const cards = new Map(state.cards.map(c => [c.id, c]));
  const sets = new Map(), seen = new Set();
  // The latest answer wins for this prompt in this direction, even when a
  // different card with an equivalent prompt appeared in a filtered quiz.
  for (const r of rounds) {
    const group = JSON.stringify([r.deckId, r.reverse]);
    for (const a of r.answers) {
      const c = cards.get(a.cardId);
      if (!c || c.deckId !== r.deckId || !quizComplete(c) || quizStamp(c) !== a.stamp) continue;
      const key = group + quizPromptKey(r.reverse ? c.back : c.front);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!a.ok) {
        if (!sets.has(group)) sets.set(group, {deckId:r.deckId, reverse:r.reverse, shown:[]});
        sets.get(group).shown.push(c);
      }
    }
  }
  return [...sets.values()];
}

function quizMistakeCount(deckId = '') { return sum(quizMisses(quizHistory(deckId)), group => group.shown.length); }
function openQuizMistakes(deckId = '') { openCardQuiz(deckId, true); }

function quizActivity(deckId = '') {
  const history = quizHistory(deckId);
  if (!history.length) return '';
  const missed = sum(quizMisses(history), group => group.shown.length);
  const byDay = groupBy(history, r => ymd(new Date(r.at))), today = todayStr();
  const days = Array.from({length:7}, (_,i) => {
    const day = addDays(today,i-6), rounds = byDay.get(day) || [];
    return { day, count:sum(rounds,r=>r.answered), correct:sum(rounds,r=>r.correct) };
  });
  const max = Math.max(...days.map(d=>d.count), 1), total = sum(days,d=>d.count), correct = sum(days,d=>d.correct);
  return html`<section class="quiz-activity" aria-label="Quiz progress">
    <button class="quiz-week" type="button" data-act="quiz-history" data-deck="${deckId}">
      ${total ? html`<span class="quiz-bars" role="img" aria-label="Questions answered in the last seven days">
        ${days.map(d=>html`<i style="--volume:${d.count / max}" title="${fmtDate(d.day)} · ${d.correct} of ${d.count} correct"><b style="height:${d.correct / (d.count || 1) * 100}%"></b></i>`)}
      </span>` : icon('clock',18)}
      <span><b>Quiz history ${icon('right',14)}</b><span class="muted">${total ? correct + '/' + total + ' correct · Last 7 days' : 'Last quiz ' + fmtDate(new Date(history[0].at),'short')}</span></span>
    </button>
    ${missed ? html`<button type="button" class="btn soft" data-act="quiz-mistakes" data-deck="${deckId}" aria-label="Review ${nt(missed, 'missed question', 'missed questions')}">${icon('repeat',16)}${missed} missed</button>`
      : html`<span class="quiz-clear">${icon('check',16)}No missed questions</span>`}
  </section>`;
}

function openQuizHistory(deckId) {
  const rounds = quizHistory(deckId), count = quizMistakeCount(deckId);
  if (!rounds.length) return;
  const decks = new Map(state.decks.map(d => [d.id,d]));
  const byDay = groupBy(rounds, r => ymd(new Date(r.at)));
  const time = dfmt({hour:'2-digit',minute:'2-digit'});
  openModal({
    title:'Quiz history', cls:'quiz-dialog quiz-log',
    body: html`<p class="small muted">Scores include retries and skipped questions. Your review schedule stays the same.</p>
      ${[...byDay].map(([day, entries]) => html`<section>
        <h3 class="h3">${relDay(day)}</h3>
        ${entries.map(r=>html`<div class="quiz-record">
          <div class="grow">
            <b>${decks.get(r.deckId).name}</b>
            <span class="small muted">${time.format(new Date(r.at))} · ${r.mode === 'choice' ? 'Multiple choice' : 'Typed'}${r.reverse ? ' · Back first' : ''}${r.retry ? ' · Retry' : ''}</span>
            ${r.total > r.answered ? html`<span class="small muted">Stopped after ${r.answered} of ${r.total}</span>` : ''}
          </div>
          <div class="quiz-fraction"><b class="num">${r.correct} / ${r.answered}</b><progress aria-label="Correct answers" value="${r.correct}" max="${r.answered}"></progress></div>
        </div>`)}
      </section>`)}
      <p class="small muted">${PREVIEW ? 'Sample scores reset on reload.' : 'Orbit keeps up to 100 rounds and 4,096 answer results.'}</p>`,
    foot: html`<button type="button" class="btn" data-close autofocus>Done</button>
      ${count ? html`<button type="button" class="btn primary" data-open-mistakes>Review mistakes</button>` : ''}`,
    onMount(scrim,entry) {
      const retry = $('[data-open-mistakes]',scrim);
      if (retry) retry.onclick = () => { closeModal(entry); openQuizMistakes(deckId); };
    },
  });
}
ACT['quiz-history'] = el => openQuizHistory(el.dataset.deck);
ACT['quiz-mistakes'] = el => openQuizMistakes(el.dataset.deck || '');


function openCardQuiz(deckId = '', mistakes = false) {
  const complete = state.cards.filter(quizComplete);
  const byDeck = groupBy(complete, c => c.deckId);
  const sources = mistakes ? quizMisses(quizHistory(deckId)).map(group => {
    const deck = byId(state.decks, group.deckId);
    const label = (group.reverse ? 'Back first · ' : 'Front first · ') + deck.name + ' (' + group.shown.length + ')';
    return { deck, label, cards:byDeck.get(deck.id), shown:group.shown, reverse:group.reverse };
  }) : state.decks.filter(d => byDeck.has(d.id)).map(d => ({ deck: d, cards: byDeck.get(d.id), label: d.name }));
  if (mistakes && !sources.length) { toast('No missed quiz questions.'); return; }
  if (!sources.length) { toast('Add a flashcard with a question and answer to take a quiz.', { action: 'New card', onAction: () => openCardModal(null, deckId) }); return; }

  let source = deckId ? sources.find(s => s.deck.id === deckId) : sources[0];
  if (!source) { toast('Add a complete card to this deck first.'); return; }
  if (!mistakes && deckId && route.view === 'cards' && route.arg === deckId) {
    const level = activeCardFilter(deckId), query = activeCardQuery(deckId);
    const shown = matchingDeckCards(source.cards, query, level);
    if (!shown.length) { toast('No complete cards match these filters.'); return; }
    if (shown.length < source.cards.length) {
      const stage = masteryLevels.find(([key]) => level === key)?.[1];
      const label = [stage, query.trim() ? 'Search results' : '', source.label].filter(Boolean).join(' · ');
      source = { ...source, shown, label };
      sources.unshift(source);
    }
  }

  let reverse = false, mode = 'choice', count = 5;
  let pool, round, index, options, missed, answered, record;
  const title = mistakes ? 'Missed questions' : 'Test yourself';
  openModal({
    title, cls: 'quiz-dialog',
    body: '', foot: html`<button type="button" class="btn" data-close>Done</button>`,
    onSubmit: () => false,
    onMount: (el, entry) => {
      const body = $('.modal-body',el), foot = $('.modal-foot',el);
      const heading = $('.modal-head .h2',el);
      heading.setAttribute('aria-live', 'polite');

      function setup(focus) {
        heading.textContent = title;
        if (mistakes) reverse = source.reverse;
        pool = quizPool(source.cards, source.shown, reverse);
        const total = pool.items.length;
        const sizes = [1, 3, 5, 10, 20].filter(n => n < total).concat(total);
        if (!pool.canChoose) mode = 'type';
        count = mistakes ? total : sizes.find(n => n >= count) || total;
        body.innerHTML = html`
          ${mistakes && sources.length === 1 ? html`<div class="row" style="gap:12px">
            ${subjGlyph(source.deck.subjectId)}
            <div class="grow"><h3 class="h3">${source.deck.name}</h3>
            <span class="small muted">${reverse ? 'Back first' : 'Front first'} · ${nt(total, 'question', 'questions')}</span></div>
          </div>` : html`<label class="field"><span>${mistakes ? 'Choose a set' : 'Deck'}</span><select class="select" data-quiz-deck>
            ${sources.map((s, i) => html`<option value="${i}" ${source === s ? raw('selected') : ''}>${s.label}</option>`)}
          </select></label>`}
          ${mistakes ? html`<section class="quiz-relearn">
            <p class="small muted">Reveal an answer if you need a hint. Answer correctly in a quiz to clear it from this list.</p>
            ${pool.items.map(q => html`<details><summary>${icon('right',16)}<span>${q.prompt}</span></summary><p>${[...q.valid.values()].join('  /  ')}</p></details>`)}
          </section>` : html`<div class="quiz-settings">
            <label class="field"><span>Questions</span><select class="select" data-quiz-count ${total === 1 ? raw('disabled') : ''}>
              ${sizes.map(n => html`<option value="${n}" ${count === n ? raw('selected') : ''}>${n === total && total > 1 ? 'All ' + total : n}</option>`)}
            </select></label>
            <label class="field"><span>Show first</span><select class="select" data-quiz-direction>
              <option value="front">Front of card</option><option value="back" ${reverse ? raw('selected') : ''}>Back of card</option>
            </select></label>
          </div>`}
          <div class="field"><span>Answer format</span>
            <div class="quiz-modes" role="group" aria-label="Answer format">
              <button type="button" data-quiz-mode="choice" aria-pressed="${String(mode === 'choice')}" ${pool.canChoose ? '' : raw('disabled')}>
                ${icon('list', 19)}Multiple choice
              </button>
              <button type="button" data-quiz-mode="type" aria-pressed="${String(mode === 'type')}">${icon('keyboard', 19)}Type answers</button>
            </div>
          </div>
          ${pool.canChoose ? '' : html`<p class="small muted">Multiple choice needs at least one different answer for each question.</p>`}
          ${total < (source.shown || source.cards).length ? html`<p class="small muted">Repeated prompts appear once. Any matching answer counts.</p>` : ''}
          <p class="quiz-note small muted">${icon('cards', 17)}Your review dates stay the same.</p>`;
        foot.innerHTML = html`<button type="button" class="btn ghost" data-close>Cancel</button>
          <button type="button" class="btn primary" data-quiz="begin" autofocus>${mistakes ? 'Retry ' + nt(count, 'question', 'questions') : 'Start quiz'} ${icon('arrow', 16)}</button>`;
        if (focus) $(focus,el)?.focus({ preventScroll: true });
        body.scrollTop = 0;
      }

      function begin(items, retry = false) {
        round = items; index = 0; missed = [];
        record = { id:uid(), deckId:source.deck.id, mode, reverse, retry:mistakes || retry,
          total:items.length, answered:0, correct:0, answers:[] };
        drawQuestion();
      }

      function recordAnswer(q, ok) {
        // Persist on answer, so closing the dialog or reloading mid-round is safe.
        // A fresh object prevents quiz mutations from leaking into existing state.
        record = { ...record, at:Date.now(), answered:index+1, correct:record.correct + Number(ok),
          answers:[...record.answers,{cardId:q.cardId,stamp:q.stamp,ok}] };
        if (!byId(state.decks,record.deckId)) return;
        commit(s => {
          s.quizLog = normalizeQuizLog([record, ...(s.quizLog || []).filter(r => r.id !== record.id)]);
        }, { noUndo:true });
      }

      function drawQuestion() {
        const q = round[index];
        answered = false;
        options = mode === 'choice' ? quizChoices(q, pool.answers) : [];
        heading.textContent = 'Question ' + (index + 1) + ' of ' + round.length;
        body.innerHTML = html`
          <div class="quiz-caption small muted"><span class="trunc" title="${source.deck.name}">${source.deck.name}</span>
            <b class="num" data-quiz-score>${index - missed.length} correct</b>
          </div>
          <progress class="quiz-progress" aria-label="Questions answered" value="${index}" max="${round.length}"></progress>
          <h3 class="quiz-prompt" id="quiz-prompt" tabindex="-1" data-quiz-prompt>${q.prompt}</h3>
          ${mode === 'choice' ? html`<div class="quiz-options" role="group" aria-labelledby="quiz-prompt">
            ${options.map((value,i) => html`<button type="button" data-quiz-option="${i}">
              <kbd>${i + 1}</kbd><span>${value}</span>
            </button>`)}
          </div>` : html`
            <label class="field"><span>Your answer</span>
              <input type="text" class="input" aria-describedby="quiz-prompt quiz-hint" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="done" data-quiz-answer placeholder="Type your answer">
            </label><p id="quiz-hint" class="small muted">Capitalisation and extra spaces are ignored.</p>`}`;
        foot.innerHTML = html`<button type="button" class="btn ghost left" data-quiz="skip">Skip</button>
          <div role="status" data-quiz-feedback></div>
          ${mode === 'choice' ? html`<span class="small muted" data-quiz-hint>Choose one answer</span>`
            : html`<button type="button" class="btn primary" data-quiz="check" disabled>Check answer</button>`}`;
        body.scrollTop = 0;
        ($('[data-quiz-answer]',body) || $('[data-quiz-prompt]',body)).focus({ preventScroll: true });
      }

      function answer(value) {
        if (answered) return;
        const q = round[index], skip = value == null;
        if (!skip && !value.trim()) return;
        answered = true;
        const correct = !skip && q.valid.has(quizAnswerKey(value));
        recordAnswer(q,correct);
        if (!correct) missed.push({ question: q, given: value });
        const type = $('[data-quiz-answer]',body);
        if (type) {
          type.readOnly = true;
          const hint = $('#quiz-hint',body);
          if (correct) hint.textContent = 'Your answer matched the card.';
          else hint.innerHTML = html`<strong>Answer</strong> ${q.answer}`;
        }
        $$('[data-quiz-option]',body).forEach((button,i) => {
          button.disabled = true;
          const right = q.valid.has(quizAnswerKey(options[i]));
          if (right || options[i] === value) {
            button.classList.add(right ? 'right' : 'wrong');
            button.insertAdjacentHTML('beforeend', String(icon(right ? 'check' : 'x', 18)));
          }
        });
        $('[data-quiz-score]',body).textContent = (index + 1 - missed.length) + ' correct';
        $('.quiz-progress',body).value = index + 1;
        $('[data-quiz="skip"]',foot).remove();
        $('[data-quiz="check"], [data-quiz-hint]',foot).remove();
        const feedback = $('[data-quiz-feedback]',foot);
        feedback.innerHTML = html`<div class="quiz-feedback ${correct ? 'right' : 'wrong'}">
          ${icon(correct ? 'check' : skip ? 'skip' : 'x', 18)}
          <strong>${correct ? 'Correct' : skip ? 'Skipped' : 'Incorrect'}</strong>
          ${correct ? '' : html`<span class="quiz-sr">Correct answer ${q.answer}</span>`}
        </div>`;
        foot.insertAdjacentHTML('beforeend', String(html`<button type="button" class="btn primary" data-quiz="next">
          ${index + 1 === round.length ? 'See results' : 'Next question'} ${icon('arrow', 16)}</button>`));
        $('[data-quiz="next"]',foot).focus({ preventScroll: true });
        $('#quiz-hint, [data-quiz-option].right',body).scrollIntoView({ block: 'nearest' });
      }

      function results() {
        const score = round.length - missed.length, ratio = score / round.length;
        const remaining = mistakes ? quizMistakeCount(deckId) : 0;
        heading.textContent = 'Quiz results';
        body.innerHTML = html`<section class="quiz-result" data-quiz-result>
          ${ring(ratio, 92, 8, 'var(--accent)', html`<strong class="num">${Math.round(ratio * 100)}%</strong>`)}
          <div><h3 class="h2" tabindex="-1">${score} of ${round.length} correct</h3>
            <p class="small muted">${source.deck.name}</p></div>
        </section>
        ${missed.length ? html`<section class="quiz-recap">
          <h3 class="h3">Review ${nt(missed.length, 'question', 'questions')}</h3>
          ${PREVIEW ? '' : html`<p class="small muted">You can come back to these in Flashcards.</p>`}
          ${missed.map(({question, given}) => html`<div>
            <strong>${question.prompt}</strong>
            <p class="small muted">${icon(given ? 'x' : 'skip', 15)}<span>${given || 'Skipped'}</span></p>
            <p>${icon('check', 15)}<span>${question.answer}</span></p>
          </div>`)}
        </section>` : html`<p class="muted">${mistakes ? remaining ? 'Set cleared. ' + nt(remaining,'question','questions') + ' left to practise.' : 'All missed questions cleared.' : 'Every answer was correct. Try the other side of the cards next.'}</p>`}`;
        foot.innerHTML = html`<button type="button" class="btn ghost left" data-close>Done</button>
          ${mistakes && remaining && !missed.length ? html`<button type="button" class="btn primary" data-quiz="continue">Next set</button>` :
            !mistakes || !missed.length ? html`<button type="button" class="btn ${missed.length ? '' : 'primary'}" data-quiz="setup">New quiz</button>` : ''}
          ${missed.length ? html`<button type="button" class="btn primary" data-quiz="retry">${missed.length === 1 ? 'Try again' : 'Retry ' + missed.length + ' missed'}</button>` : ''}`;
        body.scrollTop = 0;
        $('.quiz-result h3',body).focus({ preventScroll: true });
      }

      el.addEventListener('change', e => {
        if (e.target.matches('[data-quiz-deck]')) { source = sources[+e.target.value]; setup('[data-quiz-deck]'); }
        if (e.target.matches('[data-quiz-count]')) count = +e.target.value;
        if (e.target.matches('[data-quiz-direction]')) { reverse = e.target.value === 'back'; setup('[data-quiz-direction]'); }
      });
      el.addEventListener('input', e => {
        if (e.target.matches('[data-quiz-answer]')) $('[data-quiz="check"]',foot).disabled = !e.target.value.trim();
      });
      el.addEventListener('click', e => {
        const button = e.target.closest('button');
        if (!button || button.disabled) return;
        const { quiz, quizMode, quizOption } = button.dataset;
        if (quizMode) {
          mode = quizMode;
          $$('[data-quiz-mode]',body).forEach(b => b.setAttribute('aria-pressed', String(b === button)));
        }
        if (quizOption != null) answer(options[+quizOption]);
        if (quiz === 'begin') begin(shuffle(pool.items).slice(0,count));
        if (quiz === 'skip') answer(null);
        if (quiz === 'check') answer($('[data-quiz-answer]',body).value);
        if (quiz === 'next') { index++; if (index < round.length) drawQuestion(); else results(); }
        if (quiz === 'retry') begin(shuffle(missed.map(m => m.question)),true);
        if (quiz === 'continue') { closeModal(entry); openQuizMistakes(deckId); }
        if (quiz === 'setup') {
          if (mistakes) { closeModal(entry); openCardQuiz(source.deck.id); }
          else setup('[data-quiz-deck]');
        }
      });
      el.addEventListener('keydown', e => {
        if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.repeat && e.key === 'Enter') { e.preventDefault(); return; }
        if (e.key === 'Enter' && e.target.matches('[data-quiz-answer]')) {
          e.preventDefault(); answer(e.target.value);
        } else if (!e.repeat && /^[1-4]$/.test(e.key)) {
          const option = $('[data-quiz-option="' + (+e.key - 1) + '"]:enabled',body);
          if (option) { e.preventDefault(); option.click(); }
        }
      });
      setup();
    },
  });
}
ACT['quiz-start'] = el => openCardQuiz(el?.dataset?.deck || '');
