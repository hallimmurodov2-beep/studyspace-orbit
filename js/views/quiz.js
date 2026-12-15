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
  const promptKey = card => card[prompt].normalize('NFC').trim().replace(/\s+/g, ' ');
  const questions = new Map(), answers = new Map();
  for (const card of visible) {
    const key = promptKey(card);
    if (!questions.has(key)) questions.set(key, { prompt: card[prompt].trim(), answer: card[answer].trim(), valid: new Map() });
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

function openCardQuiz(deckId = '') {
  const complete = state.cards.filter(c => typeof c.front === 'string' && c.front.trim() && typeof c.back === 'string' && c.back.trim());
  const byDeck = groupBy(complete, c => c.deckId);
  const sources = state.decks.filter(d => byDeck.has(d.id)).map(d => ({ deck: d, cards: byDeck.get(d.id), label: d.name }));
  if (!sources.length) { toast('Add a flashcard with a question and answer to take a quiz.', { action: 'New card', onAction: () => openCardModal(null, deckId) }); return; }

  let source = deckId ? sources.find(s => s.deck.id === deckId) : sources[0];
  if (!source) { toast('Add a complete card to this deck first.'); return; }
  if (deckId && route.view === 'cards' && route.arg === deckId) {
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
  let pool, round, index, options, missed, answered;
  openModal({
    title: 'Test yourself', cls: 'quiz-dialog',
    body: '', foot: html`<button type="button" class="btn" data-close>Done</button>`,
    onSubmit: () => false,
    onMount: el => {
      const body = $('.modal-body',el), foot = $('.modal-foot',el);
      const heading = $('.modal-head .h2',el);
      heading.setAttribute('aria-live', 'polite');

      function setup(focus) {
        heading.textContent = 'Test yourself';
        pool = quizPool(source.cards, source.shown, reverse);
        const total = pool.items.length;
        const sizes = [1, 3, 5, 10, 20].filter(n => n < total).concat(total);
        if (!pool.canChoose) mode = 'type';
        count = sizes.find(n => n >= count) || total;
        body.innerHTML = html`
          <label class="field"><span>Deck</span><select class="select" data-quiz-deck>
            ${sources.map((s, i) => html`<option value="${i}" ${source === s ? raw('selected') : ''}>${s.label}</option>`)}
          </select></label>
          <div class="quiz-settings">
            <label class="field"><span>Questions</span><select class="select" data-quiz-count ${total === 1 ? raw('disabled') : ''}>
              ${sizes.map(n => html`<option value="${n}" ${count === n ? raw('selected') : ''}>${n === total && total > 1 ? 'All ' + total : n}</option>`)}
            </select></label>
            <label class="field"><span>Show first</span><select class="select" data-quiz-direction>
              <option value="front">Front of card</option><option value="back" ${reverse ? raw('selected') : ''}>Back of card</option>
            </select></label>
          </div>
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
          <button type="button" class="btn primary" data-quiz="begin" autofocus>Start quiz ${icon('arrow', 16)}</button>`;
        if (focus) $(focus,el)?.focus({ preventScroll: true });
        body.scrollTop = 0;
      }

      function begin(items) {
        round = items; index = 0; missed = [];
        drawQuestion();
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
        heading.textContent = 'Quiz results';
        body.innerHTML = html`<section class="quiz-result" data-quiz-result>
          ${ring(ratio, 92, 8, 'var(--accent)', html`<strong class="num">${Math.round(ratio * 100)}%</strong>`)}
          <div><h3 class="h2" tabindex="-1">${score} of ${round.length} correct</h3>
            <p class="small muted">${source.deck.name}</p></div>
        </section>
        ${missed.length ? html`<section class="quiz-recap">
          <h3 class="h3">Review ${nt(missed.length, 'question', 'questions')}</h3>
          ${missed.map(({question, given}) => html`<div>
            <strong>${question.prompt}</strong>
            <p class="small muted">${icon(given ? 'x' : 'skip', 15)}<span>${given || 'Skipped'}</span></p>
            <p>${icon('check', 15)}<span>${question.answer}</span></p>
          </div>`)}
        </section>` : html`<p class="muted">Every answer was correct. Try the other side of the cards next.</p>`}`;
        foot.innerHTML = html`<button type="button" class="btn ghost left" data-close>Done</button>
          <button type="button" class="btn ${missed.length ? '' : 'primary'}" data-quiz="setup">New quiz</button>
          ${missed.length ? html`<button type="button" class="btn primary" data-quiz="retry">Retry ${missed.length} missed</button>` : ''}`;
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
        if (quiz === 'retry') begin(shuffle(missed.map(m => m.question)));
        if (quiz === 'setup') setup('[data-quiz-deck]');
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
