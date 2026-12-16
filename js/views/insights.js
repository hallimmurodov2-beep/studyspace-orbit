'use strict';
/* ───────────── Insights ───────────── */

function studyParts(sessions) {
  const groups = groupBy(sessions, s => subjectOf(s.subjectId) ? s.subjectId : '');
  return [...groups].map(([id, logs]) => ({
    id, name: id ? subjName(id) : t('No subject'), color: id ? subjColor(id) : 'var(--text-3)',
    min: sum(logs, s => s.min),
  })).sort((a, b) => b.min - a.min);
}

// The points align with the centres of the history buttons. Horizontal tangents keep
// the curve between its two measured values, even on either side of an empty day.
function activityCurve(buckets, max) {
  const points = buckets.map((b, i) => ({ x: i + .5, y: max - b.total }));
  let line = 'M.5 ' + points[0].y;
  for (let i = 1; i < points.length; i++) {
    const {x, y} = points[i];
    line += ` C${i} ${points[i - 1].y} ${i} ${y} ${x} ${y}`;
  }
  return html`<svg class="activity-curve" aria-hidden="true" viewBox="0 0 ${points.length} ${max}" preserveAspectRatio="none">
    <defs>
      <linearGradient id="focusArea" x2="0" y2="1">
        <stop stop-color="#8be9ff" stop-opacity=".48"/><stop offset=".55" stop-color="#60abff" stop-opacity=".28"/><stop offset="1" stop-color="#738bff" stop-opacity=".04"/>
      </linearGradient>
      <linearGradient id="focusLine" gradientUnits="userSpaceOnUse" x2="${points.length}">
        <stop stop-color="#aeaaff"/><stop offset=".5" stop-color="#8edbff"/><stop offset="1" stop-color="#8bf8ee"/>
      </linearGradient>
    </defs>
    <path d="${line} L${points.at(-1).x} ${max} H.5 Z" fill="url(#focusArea)"/>
    <path d="${line}" fill="none" vector-effect="non-scaling-stroke" stroke-width="2.5" stroke="url(#focusLine)"/>
  </svg>`;
}

function focusChart(from, days, sessions) {
  const weekly = days > 45, today = todayStr(), buckets = [];
  const daily = state.settings.dailyGoal, split = ui.insights.split;
  for (let d = weekly ? weekStart(from) : from; d <= today; d = addDays(d, weekly ? 7 : 1)) {
    const end = weekly ? addDays(d, 6) : d;
    const start = d < from ? from : d, to = end > today ? today : end;
    const parts = studyParts(sessions.filter(s => s.date >= start && s.date <= to));
    buckets.push({ from: start, to, parts, total: sum(parts, p => p.min), goal: daily * (diffDays(to, start) + 1) });
  }
  const peak = Math.max(30, ...buckets.map(b => Math.max(b.goal, b.total)));
  const step = [10, 15, 30, 60, 120, 180, 240, 360, 720, 1440].find(n => n * 5 >= peak) || Math.ceil(peak / 300) * 60;
  const ticks = Math.ceil(peak / step), max = ticks * step;
  const percent = n => (n / max * 100).toFixed(3) + '%';
  const focusLabel = weekly ? t('Focus time per week') : t('Focus time per day');
  const axisLabel = (b, i) => {
    if (days === 7) return fmtDate(b.from, 'wd');
    const every = weekly ? 2 : 5;
    if (i % every || buckets.length - i < every / 2) return '';
    return html`<span class="plot-day ${i % (2 * every) ? 'midpoint' : ''}">${fmtDate(b.from)}</span>`;
  };
  return html`<div class="plot-key">
    <span>${focusLabel}</span>
    <span><i></i>${weekly ? t('Weekly goal') : t('Daily goal')} · ${weekly ? fmtDur(daily) + '/day' : fmtDur(daily)}</span>
  </div>
  <div class="focus-plot" data-key="focus-plot-${days}-${split ? 'bars' : 'line'}" role="group" aria-label="${focusLabel}">
    ${Array.from({length: ticks + 1}, (_, i) => html`<div class="plot-tick" aria-hidden="true" style="bottom:${percent(i * step)}"><span>${fmtDur(i * step)}</span></div>`)}
    ${split ? '' : activityCurve(buckets, max)}
    ${buckets.map((b, i) => {
      const date = weekly ? fmtDate(b.from) + ' – ' + fmtDate(b.to) : fmtDate(b.from, 'long');
      const label = date + ', ' + fmtDur(b.total) + ' of ' + fmtDur(b.goal);
      return html`<button class="plot-column ${b.to === today ? 'now' : ''}" data-act="study-history" data-from="${b.from}" data-through="${b.to}"
        aria-label="${label}" aria-haspopup="dialog" ${b.total ? '' : raw('disabled')}>
        <span class="plot-goal" style="bottom:${percent(b.goal)}"></span>
        ${split ? html`<span class="plot-stack" style="height:${percent(b.total)}">${b.parts.map(p => html`<i style="flex:${p.min};background:${p.color}"></i>`)}</span>`
          : html`<span class="plot-point" style="bottom:${percent(b.total)}"></span>`}
        <span class="plot-date">${axisLabel(b, i)}</span>
        ${b.total ? html`<span class="plot-tip" style="--anchor:${(i * 100 / (buckets.length - 1)).toFixed(2)}%" aria-hidden="true"><b>${date}</b>
          ${b.parts.slice(0, 3).map(p => html`<span><i class="dot" style="--c:${p.color}"></i><span class="trunc grow">${p.name}</span>${fmtDur(p.min)}</span>`)}
          ${b.parts.length > 3 ? html`<span>+ ${nt(b.parts.length - 3, 'more subject', 'more subjects')}</span>` : ''}
          <span class="plot-sum">${t('Total')}<b>${fmtDur(b.total)} / ${fmtDur(b.goal)}</b></span>
        </span>` : ''}
      </button>`;
    })}
  </div>`;
}

function donut(parts, total) {
  const S = 168, r = 62, c = 2 * Math.PI * r; let off = 0;
  return html`<div class="ring-wrap" style="width:${S}px;height:${S}px"><svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}" style="transform:rotate(-90deg)">
    <circle cx="${S / 2}" cy="${S / 2}" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="20"/>
    ${parts.map(p => { const len = p.min / total * c; const el = html`<circle cx="${S / 2}" cy="${S / 2}" r="${r}" fill="none" stroke="${p.color}" stroke-width="20" stroke-dasharray="${Math.max(0, len - 2).toFixed(2)} ${(c - Math.max(0, len - 2)).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`; off += len; return el; })}
  </svg><div class="ring-label"><div><div class="big-num" style="font-size:19px">${fmtDur(total)}</div><div class="tiny faint">${t('total')}</div></div></div></div>`;
}

function heatmap(weeks = 20) {
  const today = todayStr(), start = addDays(weekStart(today), -(weeks - 1) * 7), goal = state.settings.dailyGoal;
  const cell = 15, gap = 4, L = 30, T = 18;
  const cells = [], months = [];
  const minutesByDay = new Map();
  for (const s of state.sessions) minutesByDay.set(s.date, (minutesByDay.get(s.date) || 0) + s.min);
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const ws = addDays(start, w * 7), m = pd(ws).getMonth();
    if (m !== lastMonth) { months.push({ w, label: fmtDate(ws, 'mon') }); lastMonth = m; }
    for (let d = 0; d < 7; d++) {
      const date = addDays(ws, d); if (date > today) continue;
      const min = minutesByDay.get(date) || 0;
      const lvl = !min ? 0 : min < goal * 0.34 ? 1 : min < goal * 0.67 ? 2 : min < goal ? 3 : 4;
      cells.push(html`<rect x="${L + w * (cell + gap)}" y="${T + d * (cell + gap)}" width="${cell}" height="${cell}" rx="4" class="hm l${lvl} ${date === today ? 'today' : ''}"><title>${fmtDate(date, 'long')}: ${min ? fmtDur(min) : t('no study')}</title></rect>`);
    }
  }
  const W = L + weeks * (cell + gap), H = T + 7 * (cell + gap);
  return html`<div class="hm-scroll"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="chart">${months.filter((mo, i) => !months[i + 1] || months[i + 1].w - mo.w >= 3).map(mo => html`<text x="${L + mo.w * (cell + gap)}" y="10" class="ax">${mo.label}</text>`)}
    ${[1, 3, 5].map(d => html`<text x="0" y="${T + (d - 1) * (cell + gap) + 11}" class="ax">${wdName(d, 'short')}</text>`)}${cells}</svg></div>
    <div class="row tiny faint" style="gap:5px;justify-content:flex-end;margin-top:8px">${t('less')}${[0, 1, 2, 3, 4].map(l => html`<svg width="13" height="13"><rect width="13" height="13" rx="3.5" class="hm l${l}"/></svg>`)}${t('more')}</div>`;
}

// Offer a draft at the most-used timer hour. Respect the same availability,
// class buffers and daily booking limit as Calendar, including one-off windows.
function insightSlot(hour) {
  const { planningLimit, focusMin } = state.settings;
  const today = todayStr();
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    const booked = eventsOn(date);
    if (planningLimit && sum(booked, e => toMin(e.end) - toMin(e.start)) + focusMin > planningLimit) continue;
    for (const [a, b] of freeOn(date, busyOn(date, booked), focusMin)) {
      const start = Math.max(a, hour * 60);
      if (start < (hour + 1) * 60 && start + focusMin <= b)
        return { date, start: fromMin(start), end: fromMin(start + focusMin) };
    }
  }
  return null;
}

ACT['insight-block'] = el => {
  const slot = insightSlot(+el.dataset.hour);
  if (!slot || slot.date !== el.dataset.date || slot.start !== el.dataset.start || slot.end !== el.dataset.end) {
    requestRender();
    toast(t('Your schedule changed. Check the updated openings.'));
    return;
  }
  openEventModal(slot);
};

function studyRhythm(sessions) {
  const hrs = new Array(24).fill(0);
  for (const s of sessions) {
    if (s.kind === 'manual' || !Number.isFinite(s.at) || !Number.isFinite(s.min)) continue;
    const d = new Date(s.at);
    let m = d.getHours() * 60 + d.getMinutes(), left = s.min;
    while (left > 0) {
      const h = Math.floor(m / 60) % 24, take = Math.min(left, 60 - (m % 60));
      hrs[h] += take;
      left -= take;
      m += take;
    }
  }
  const max = Math.max(...hrs), peak = hrs.indexOf(max);
  if (!max) return html`<div class="muted small">Manual entries count toward focus time. Use the timer to see which hours you study most.</div>
    <a href="#/focus" class="btn soft">${icon('timer',16)}Open Focus</a>`;

  const slot = insightSlot(peak);
  const hour = pad(peak) + ':00–' + pad((peak + 1) % 24) + ':00';
  return html`<div class="rhythm-peak"><strong>${hour}</strong> <span class="small muted">${fmtDur(max)} of timed study</span></div>
    <div class="rhythm-chart" role="img" aria-label="${hrs.map((v,h) => v ? pad(h) + ':00 ' + fmtDur(v) : '').filter(Boolean).join(', ')}">
      ${hrs.map((v, h) => html`<div title="${pad(h)}:00 · ${fmtDur(v)}" class="${h === peak ? 'peak' : ''}"><i style="height:${v / max * 100}%"></i>${h % 3 === 0 ? html`<span>${pad(h)}</span>` : ''}</div>`)}
    </div>
    <div class="rhythm-next">
      ${slot ? html`<div><span>Next opening at this hour</span><strong>${relDay(slot.date)} · ${slot.start}–${slot.end}</strong></div>
        <button class="btn soft" data-act="insight-block" data-hour="${peak}" data-date="${slot.date}" data-start="${slot.start}" data-end="${slot.end}" aria-haspopup="dialog">${icon('calendar', 15)}Plan block</button>`
        : html`<span>No ${fmtDur(state.settings.focusMin)} opening at this hour in the next 7 days.</span>
          <a class="btn soft" href="#/calendar">Calendar${icon('arrow', 15)}</a>`}
    </div>`;
}

function subjectReport(parts, total, from, today) {
  const subjectButton = p => html`<button class="subject-time small" data-act="study-history" aria-haspopup="dialog" data-from="${from}" data-through="${today}" data-subject="${p.id || '__none'}" title="${p.name} · Study history">
    <i class="dot" style="--c:${p.color}"></i><span class="trunc">${p.name}</span><span class="num">${fmtDur(p.min)}</span><span class="num muted">${Math.round(p.min / total * 100)}%</span>${icon('right', 14)}
  </button>`;
  return html`<section class="card pad by-subject"><div class="card-head"><h2 class="h2">${t('Time by subject')}</h2></div>
    <div class="donut-wrap">${donut(parts, total)}
      <div class="subject-key">${parts.slice(0,5).map(subjectButton)}
        ${parts.length > 5 ? html`<details data-key="subject-breakdown-${from}">
          <summary class="small"><span>${parts.length - 5} more</span><span>Show less</span>${icon('down', 14)}</summary>
          ${parts.slice(5).map(subjectButton)}</details>` : ''}</div></div>
  </section>`;
}

function sessionReport(sessions, done) {
  const rated = sessions.filter(s => s.rating);
  const estimated = done.filter(x => x.est && taskLogged(x.id) > 0);
  const logged = sum(estimated, x => taskLogged(x.id)), planned = sum(estimated, x => x.est);
  return html`<section class="card pad session-report">
    <div class="card-head"><h2 class="h2">How sessions felt</h2><span class="small muted">${rated.length} rated</span></div>
    ${rated.length ? [['Great',3,'var(--ok)'], ['Okay',2,'var(--accent)'], ['Tough',1,'var(--warn)']].map(([label, value, color]) => {
      const n = rated.filter(s => s.rating === value).length;
      return html`<div class="rating-line small">${label}<div class="bar" style="--c:${color}"><i style="width:${n / rated.length * 100}%"></i></div><span class="num">${n}</span></div>`;
    }) : html`<p class="small muted">Rate a session when the timer ends to track how your study time feels.</p>`}
    <div class="task-estimate">
      <h3>Task estimates</h3>
      ${estimated.length ? html`<p class="small muted">You logged <b>${fmtDur(logged)}</b> against ${fmtDur(planned)} planned across ${nt(estimated.length, 'completed task', 'completed tasks')}.</p>
        ${estimated.length > 1 ? html`<p class="small muted">At that pace, a 1h estimate would take about ${fmtDur(Math.max(1, 60 * logged / planned))}.</p>` : ''}`
        : html`<p class="small muted">Estimate a task, then use its focus timer. Once you finish, compare the time you logged with your estimate.</p>`}
    </div>
  </section>`;
}

function memoryReport() {
  const stats = deckStats(state.cards), due = dueCount();
  return html`<section class="card pad memory-report">
    <div class="card-head"><h2 class="h2">Flashcards</h2><span class="small muted">${nt(stats.total, 'card', 'cards')}</span></div>
    <div>${masteryBar(stats)}${masteryLegend(stats)}</div>
    <div class="rhythm-next">
      <span>${stats.mature} of ${stats.total} cards have a review interval of at least 3 weeks.</span>
      ${due ? html`<button class="btn soft" data-act="study" data-deck="">${icon('play',14)}Review ${due}</button>`
        : html`<a href="#/cards" class="btn soft">Open decks${icon('arrow',14)}</a>`}
    </div>
  </section>`;
}

VIEWS.insights = {
  title: 'Insights', icon: 'chart',
  render() {
    const { range: days, split } = ui.insights, today = todayStr();
    const from = addDays(today, 1 - days);
    const sessions = state.sessions.filter(s => s.date >= from && s.date <= today);
    const total = sum(sessions, s => s.min), prev = focusMinRange(addDays(from, -days), addDays(from, -1));
    const delta = prev ? Math.round((total - prev) / prev * 100) : null;
    const fromTs = pd(from).setHours(0, 0, 0, 0);
    const done = state.tasks.filter(x => x.status === 'done' && x.doneAt >= fromTs && x.doneAt <= endOfToday());
    const reviews = sum(Object.entries(state.reviewLog).filter(([d]) => d >= from && d <= today), ([, n]) => n);
    const focusDays = groupBy(sessions, s => s.date);
    const goals = [...focusDays.values()].filter(logs => sum(logs, s => s.min) >= state.settings.dailyGoal).length;
    const onTime = done.filter(x => x.due), onTimeN = onTime.filter(x => ymd(new Date(x.doneAt)) <= x.due).length;
    const stat = (ic, label, value, sub) => html`<div><span>${icon(ic,16)}${label}</span><strong>${value}</strong> ${sub}</div>`;

    return html`
    <div class="page-head">
      <div><h1 class="h1">${t('Insights')}</h1><div class="sub">${fmtDate(from)} – ${fmtDate(today)}</div></div>
      <div class="seg" role="group" aria-label="Reporting period">${[[7, '7 days'], [30, '30 days'], [90, '90 days']].map(([n, l]) => html`<button class="${days === n ? 'on' : ''}" aria-pressed="${String(days === n)}" data-act="insight-range" data-n="${n}">${t(l)}</button>`)}</div>
    </div>
    <div class="study-insights">
      <section class="focus-report">
        ${total ? html`<div class="report-header">
          <div>
            <h2>${t('Focus time')}</h2>
            <div class="report-value"><strong>${fmtDur(total)}</strong>
              ${delta != null ? html`<span><b>${delta > 0 ? '+' : ''}${delta}%</b> vs prior ${days} days</span>` : ''}
            </div>
            <p>${nt(sessions.length, 'session', 'sessions')} · ${fmtDur(total / days)} a day on average</p>
          </div>
          <div class="report-tools">
            <div role="group" aria-label="Chart type">
              <button data-act="insight-mode" data-mode="trend" aria-pressed="${String(!split)}">Trend</button>
              <button data-act="insight-mode" data-mode="split" aria-pressed="${String(!!split)}">By subject</button>
            </div>
            <button data-act="study-history" data-from="${from}" data-through="${today}" aria-haspopup="dialog">${icon('list', 15)}Study history</button>
          </div>
        </div>
        ${focusChart(from, days, sessions)}`
        : html`<div class="report-empty">${icon('timer',28)}
          <h2>${state.sessions.length ? 'No focus time in this period' : 'Your first session starts the chart'}</h2>
          <p>See how often you reach your ${fmtDur(state.settings.dailyGoal)} goal and where your study time goes.</p>
          <a href="#/focus">${icon('arrow', 15)}${Timer.active() ? 'Return to timer' : 'Open Focus'}</a>
        </div>`}
        ${total || done.length || reviews ? html`<div class="report-stats">
          ${stat('calendar','Focus days',focusDays.size,'of ' + days)}
          ${stat('target','Daily goal met',goals,tn(goals,'day','days'))}
          ${stat('tasks','Tasks done',done.length,onTime.length ? Math.round(onTimeN / onTime.length * 100) + '% on time' : '')}
          ${stat('cards','Card reviews',reviews,'')}
        </div>` : ''}
      </section>
      ${total ? html`${subjectReport(studyParts(sessions), total, from, today)}
        <section class="card pad study-rhythm"><div class="card-head"><h2 class="h2">Most active hour</h2></div>${studyRhythm(sessions)}</section>` : ''}
      ${state.sessions.length || reviews ? html`<section class="card pad focus-habit">
        <div class="card-head"><h2 class="h2">Consistency</h2><span class="small muted">Last 20 weeks</span></div>
        ${heatmap(20)}
        <div class="habit-streak">${icon('flame',18)}<strong>${nt(streak(), 'day', 'days')} in a row</strong><span>Best · ${nt(bestStreak(), 'day', 'days')}</span></div>
        <p class="small muted">The chart tracks focus time. Card reviews also count toward your streak.</p>
      </section>` : ''}
      ${total ? sessionReport(sessions, done) : ''}
      ${state.cards.length ? memoryReport() : ''}
    </div>`;
  },
};
ACT['insight-range'] = el => setUI(u => { u.insights.range = +el.dataset.n; });
ACT['insight-mode'] = el => setUI(u => { u.insights.split = el.dataset.mode === 'split'; });

function openStudyHistory(from, through, subjectId) {
  const subjects = state.subjects.filter(s => state.sessions.some(log => log.subjectId === s.id && log.date >= from && log.date <= through));
  let page = 0;
  openModal({
    title: 'Study history', cls: 'wide',
    body: html`<div class="history-tools"><span class="muted small">${fmtDate(from,'short')} – ${fmtDate(through,'short')}</span>
      <label class="field">Subject<select class="select" data-history-subject>
        <option value="">All subjects</option>${subjects.map(s => html`<option value="${s.id}">${s.name}</option>`)}
        <option value="__none">No subject</option></select></label></div>
      <div data-history-list></div>`,
    foot: html`<span class="left small muted" role="status" data-history-count></span>
      <button type="button" class="btn sm" data-prev>Previous</button><button type="button" class="btn sm" data-next>Next</button>
      <button type="button" class="btn" data-close>Done</button>`,
    onMount: el => {
      const filter = el.querySelector('[data-history-subject]');
      if (subjectId) filter.value = subjectId;
      function draw() {
        const logs = state.sessions.filter(s => s.date >= from && s.date <= through &&
          (!filter.value || filter.value === (subjectOf(s.subjectId)?.id || '__none')))
          .sort((a,b) => b.date.localeCompare(a.date) || b.at - a.at);
        const size = 12;
        page = clamp(page, 0, Math.max(0, Math.ceil(logs.length / size) - 1));
        const index = page * size, visible = logs.slice(index, index + size);
        const groups = groupBy(visible, s => s.date);
        el.querySelector('[data-history-count]').textContent = logs.length ? (index + 1) + '–' + (index + visible.length) + ' of ' + logs.length + ' · ' + fmtDur(sum(logs,s => s.min)) : '0 sessions';
        el.querySelector('[data-prev]').disabled = !page;
        el.querySelector('[data-next]').disabled = index + size >= logs.length;
        el.querySelector('[data-history-list]').innerHTML = String(logs.length ? html`${[...groups].map(([date,rows]) => html`<section class="history-day">
          <h3>${fmtDate(date, 'long')}</h3>${rows.map(s => {
            const title = byId(state.tasks,s.taskId)?.title || subjName(s.subjectId) || t('Independent study');
            return html`<div class="history-entry"><div class="grow"><strong>${title}</strong>
              <div class="small muted">${s.kind === 'manual' ? 'Manual entry' : 'Focus session'}${subjName(s.subjectId) && title !== subjName(s.subjectId) ? ' · ' + subjName(s.subjectId) : ''}</div></div>
              <button class="btn sm ghost" type="button" data-correct-session="${s.id}" aria-label="Edit ${fmtDur(s.min)} logged for ${title}">${fmtDur(s.min)} ${icon('edit', 13)}</button></div>`;
          })}</section>`)}` : html`<p class="muted">No sessions match this period and subject.</p>`);
      }
      filter.addEventListener('change', () => { page = 0; draw(); });
      el.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.matches('[data-prev],[data-next]')) { page += button.hasAttribute('data-prev') ? -1 : 1; draw(); }
        const session = byId(state.sessions, button.dataset.correctSession);
        if (!session) return;
        const original = session.min;
        openModal({
          title: 'Edit study time', cls: 'narrow',
          body: html`<label class="field">Minutes studied<input class="input" name="minutes" type="number" min="1" max="${Math.max(1440,original)}" value="${original}" required autofocus></label>`,
          foot: html`<button class="btn ghost" type="button" data-close>Cancel</button><button class="btn primary">Save</button>`,
          onSubmit: (data, form) => {
            if (!form.reportValidity()) return false;
            const live = byId(state.sessions,session.id);
            if (!live || live.min !== original) { toast('The session changed. Review the updated history.'); return; }
            if (+data.minutes !== original) {
              commit(() => { live.min = +data.minutes; }, {undoAction: s => {
                const saved = byId(s.sessions,session.id);
                if (saved && saved.min === +data.minutes) saved.min = original;
              }});
              toast('Study time updated');
            }
          },
          onClose: () => { draw(); Array.from(el.querySelectorAll('[data-correct-session]')).find(b => b.dataset.correctSession === session.id)?.focus(); },
        });
      });
      draw();
    },
  });
}
ACT['study-history'] = el => openStudyHistory(el.dataset.from, el.dataset.through, el.dataset.subject);
