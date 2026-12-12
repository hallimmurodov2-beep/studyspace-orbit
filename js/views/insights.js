'use strict';
/* ───────────── Insights: where the time went, and what it bought ───────────── */

function focusChart(from, days, sessions) {
  const weekly = days > 45, today = todayStr(), buckets = [];
  for (let d = weekly ? weekStart(from) : from; d <= today; d = addDays(d, weekly ? 7 : 1)) {
    const end = weekly ? addDays(d, 6) : d;
    buckets.push({ from: d < from ? from : d, to: end > today ? today : end });
  }
  for (const b of buckets) {
    const ss = sessions.filter(s => s.date >= b.from && s.date <= b.to);
    b.parts = [...groupBy(ss, s => (subjectOf(s.subjectId) ? s.subjectId : '')).entries()].map(([id, list]) => ({ id, min: sum(list, s => s.min) })).sort((a, b2) => b2.min - a.min);
    b.total = sum(b.parts, p => p.min);
  }
  const goal = state.settings.dailyGoal * (weekly ? 7 : 1);
  const peak = Math.max(goal, ...buckets.map(b => b.total), 30);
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
  return html`<div class="plot-key small muted">
    <span>${t('{n} a day on average', { n: fmtDur(sum(sessions, s => s.min) / days) })}</span>
    <span><i></i>${weekly ? t('Weekly goal') : t('Daily goal')} · ${fmtDur(goal)}</span>
  </div>
  <div class="focus-plot" role="group" aria-label="${focusLabel}">
    ${Array.from({length: ticks + 1}, (_, i) => html`<div class="plot-tick" style="bottom:${percent(i * step)}"><span>${fmtDur(i * step)}</span></div>`)}
    <div class="plot-goal" style="bottom:${percent(goal)}"></div>
    ${buckets.map((b, i) => {
      const date = weekly ? fmtDate(b.from) + ' – ' + fmtDate(b.to) : fmtDate(b.from, 'long');
      const label = date + ', ' + fmtDur(b.total);
      return html`<button class="plot-column ${b.to === today ? 'now' : ''}" data-act="study-history" data-from="${b.from}" data-through="${b.to}"
        aria-label="${label}" aria-haspopup="dialog" ${b.total ? '' : raw('disabled')}>
        <span class="plot-stack" style="height:${percent(b.total)}">${b.parts.map(p => html`<i style="flex:${p.min};background:${p.id ? subjColor(p.id) : 'var(--text-3)'}"></i>`)}</span>
        <span class="plot-date">${axisLabel(b, i)}</span>
        ${b.total ? html`<span class="plot-tip" style="--anchor:${(i * 100 / (buckets.length - 1)).toFixed(2)}%" aria-hidden="true"><b>${date}</b>
          ${b.parts.slice(0, 4).map(p => html`<span><i class="dot" style="--c:${p.id ? subjColor(p.id) : 'var(--text-3)'}"></i><span class="trunc grow">${p.id ? subjName(p.id) : t('No subject')}</span>${fmtDur(p.min)}</span>`)}
          ${b.parts.length > 4 ? html`<span>+ ${nt(b.parts.length - 4, 'more subject', 'more subjects')}</span>` : ''}
          ${b.parts.length > 1 ? html`<span class="plot-sum">${t('Total')}<b>${fmtDur(b.total)}</b></span>` : ''}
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

function hoursChart(sessions) {
  const hrs = new Array(24).fill(0);
  for (const s of sessions) { const d = new Date(s.at); let m = d.getHours() * 60 + d.getMinutes(), left = s.min; while (left > 0) { const h = Math.floor(m / 60) % 24, take = Math.min(left, 60 - (m % 60)); hrs[h] += take; left -= take; m += take; } }
  const max = Math.max(...hrs, 1), W = 480, H = 150, bw = W / 24;
  const peak = hrs.indexOf(Math.max(...hrs));
  return { peak: hrs[peak] > 0 ? peak : -1, svg: html`<svg viewBox="0 0 ${W} ${H}" class="chart">${hrs.map((v, h) => html`<rect x="${(h * bw + 3).toFixed(1)}" y="${(H - 22 - v / max * (H - 30)).toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${Math.max(2, v / max * (H - 30)).toFixed(1)}" rx="3" fill="${h === peak && v ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 35%, var(--surface-3))'}"><title>${pad(h)}:00 — ${fmtDur(v)}</title></rect>${h % 3 === 0 ? html`<text x="${(h * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="ax">${pad(h)}</text>` : ''}`)}</svg>` };
}

VIEWS.insights = {
  title: 'Insights', icon: 'chart',
  render() {
    const days = ui.insights.range, today = todayStr();
    const from = addDays(today, -(days - 1)), prevFrom = addDays(from, -days), prevTo = addDays(from, -1);
    const sessions = state.sessions.filter(s => s.date >= from && s.date <= today);
    const total = sum(sessions, s => s.min), prev = focusMinRange(prevFrom, prevTo);
    const delta = prev ? Math.round((total - prev) / prev * 100) : null;
    const fromTs = pd(from).setHours(0, 0, 0, 0);
    const done = state.tasks.filter(x => x.status === 'done' && x.doneAt >= fromTs);
    const reviews = sum(Object.entries(state.reviewLog).filter(([d]) => d >= from && d <= today), ([, n]) => n);
    const activeDaysN = new Set(sessions.map(s => s.date)).size;
    const parts = [...groupBy(sessions, s => (subjectOf(s.subjectId) ? s.subjectId : '')).entries()].map(([id, list]) => ({ id, name: id ? subjName(id) : t('No subject'), color: id ? subjColor(id) : 'var(--text-3)', min: sum(list, s => s.min) })).sort((a, b) => b.min - a.min);
    const hours = hoursChart(sessions.filter(s => s.kind !== 'manual' && Number.isFinite(s.at) && Number.isFinite(s.min)));
    const est = done.filter(x => x.est && taskLogged(x.id) > 0);
    const ratio = est.length >= 2 ? sum(est, x => taskLogged(x.id)) / sum(est, x => x.est) : null;
    const rated = sessions.filter(s => s.rating);
    const onTime = done.filter(x => x.due), onTimeN = onTime.filter(x => ymd(new Date(x.doneAt)) <= x.due).length;
    const subjectButton = p => html`<button class="subject-time small" data-act="study-history" aria-haspopup="dialog" data-from="${from}" data-through="${today}" data-subject="${p.id || '__none'}" title="${p.name} · Study history">
            <i class="dot" style="--c:${p.color}"></i><span class="trunc">${p.name}</span><span class="num">${fmtDur(p.min)}</span><span class="num muted">${Math.round(p.min / total * 100)}%</span>
          </button>`;
    const tile = (label, value, sub, ic) => html`<div class="card pad stat"><div class="spread"><div class="eyebrow">${label}</div><span class="stat-icon">${icon(ic, 16)}</span></div><div class="big-num" style="margin-top:10px">${value}</div><div class="small muted">${sub}</div></div>`;

    return html`
    <div class="page-head">
      <div><h1 class="h1">${t('Insights')}</h1><div class="sub">${t('{a} – {b}', { a: fmtDate(from, 'short'), b: fmtDate(today, 'short') })}</div></div>
      <div class="seg">${[[7, '7 days'], [30, '30 days'], [90, '90 days']].map(([n, l]) => html`<button class="${days === n ? 'on' : ''}" aria-pressed="${String(days === n)}" data-act="insight-range" data-n="${n}">${t(l)}</button>`)}</div>
    </div>
    ${state.sessions.length || state.tasks.length ? html`
    <div class="stat-row progress-stats">
      ${tile(t('Focus time'), fmtDur(total), delta == null ? t('in this period') : html`<span style="color:${delta >= 0 ? 'var(--ok)' : 'var(--danger)'};font-weight:650">${delta >= 0 ? '↑' : '↓'} ${Math.abs(delta)}%</span> ${t('vs prior {n}d', {n: days})}`, 'timer')}
      ${tile(t('Study days'), html`${activeDaysN}<span style="font-size:15px;color:var(--text-3)"> / ${days}</span>`, nt(sessions.length, 'session', 'sessions'), 'calendar')}
      ${tile(t('Tasks done'), done.length, onTime.length ? t('{p}% on time', { p: Math.round(onTimeN / onTime.length * 100) }) : t('in this period'), 'tasks')}
      ${tile(t('Streak'), html`${streak()}<span style="font-size:15px;color:var(--text-3)"> ${tn(streak(), 'day', 'days')}</span>`, t('Best · {n}', { n: nt(bestStreak(), 'day', 'days') }), 'flame')}
    </div>
    <div class="insight-grid">
      <section class="card pad focus-report"><div class="card-head"><h2 class="h2">${days > 45 ? t('Focus time per week') : t('Focus time per day')}</h2><button class="btn sm" data-act="study-history" data-from="${from}" data-through="${today}">${icon('list', 14)} Study history</button></div>
        ${total ? focusChart(from, days, sessions) : html`<div class="plot-empty">${icon('timer', 28)}${t('No focus time in this period yet.')}<a href="#/focus" class="btn sm">${t('Start a focus session')}</a></div>`}
      </section>
      <section class="card pad by-subject"><div class="card-head"><h2 class="h2">${t('By subject')}</h2></div>
        ${total ? html`<div class="donut-wrap">${donut(parts, total)}
          <div class="subject-key">${parts.slice(0,6).map(subjectButton)}
            ${parts.length > 6 ? html`<details data-key="subject-breakdown-${days}">
              <summary class="small"><span>${parts.length - 6} more</span><span>Show less</span>${icon('down', 14)}</summary>
              ${parts.slice(6).map(subjectButton)}</details>` : ''}</div></div>` : html`<div class="small muted">${t('Log a focus session to compare your subjects.')}</div>`}
      </section>
      <section class="card pad"><div class="card-head"><h2 class="h2">${t('When you study')}</h2></div>${hours.svg}
        <div class="small muted" style="margin-top:8px">${hours.peak >= 0 ? t('Your timer recorded the most study time between {a} and {b}.', { a: pad(hours.peak) + ':00', b: pad((hours.peak + 1) % 24) + ':00' }) : t('Finish a timed session to see when you study.')}</div>
      </section>
      <section class="card pad span2"><div class="card-head"><h2 class="h2">${t('Consistency')}</h2><span class="small muted">${t('last 20 weeks')}</span></div>${heatmap(20)}</section>
      <section class="card pad"><div class="card-head"><h2 class="h2">${t('Estimates vs reality')}</h2></div>
        ${ratio != null ? html`<div class="big-num">${ratio.toFixed(1)}×</div><div class="small muted" style="margin-top:6px">${ratio > 1.15 ? t('Tasks take you about {p}% longer than you plan. Pad your estimates a little.', { p: Math.round((ratio - 1) * 100) }) : ratio < 0.85 ? t('You finish faster than planned — your estimates are generous.') : t('Your estimates are impressively accurate.')}</div><div class="tiny faint" style="margin-top:6px">${t('Based on {n} completed tasks with logged time.', { n: est.length })}</div>`
          : html`<div class="small muted">${t('Give tasks a time estimate and start focus sessions on them — Studyspace will learn how accurate your planning is.')}</div>`}
      </section>
      <section class="card pad"><div class="card-head"><h2 class="h2">${t('How sessions felt')}</h2></div>
        ${rated.length ? html`<div class="col" style="gap:10px">${[[3, 'Great', 'var(--ok)'], [2, 'Okay', 'var(--accent)'], [1, 'Tough', 'var(--warn)']].map(([v, l, c]) => { const n = rated.filter(s => s.rating === v).length; return html`<div><div class="spread small"><span>${t(l)}</span><span class="num muted">${n}</span></div><div class="bar" style="--c:${c};margin-top:5px"><i style="width:${Math.round(n / rated.length * 100)}%"></i></div></div>`; })}</div>` : html`<div class="small muted">${t('Rate a session when it ends to see patterns here.')}</div>`}
      </section>
      <section class="card pad"><div class="card-head"><h2 class="h2">${t('Memory')}</h2></div>
        <div class="big-num">${reviews}</div><div class="small muted" style="margin-top:6px">${t('flashcard reviews in this period')}</div>
        ${state.cards.length ? html`<div style="margin-top:12px">${masteryBar(deckStats(state.cards))}</div><div class="tiny faint" style="margin-top:6px">${t('{a} of {b} cards are mature (remembered for 3+ weeks).', { a: deckStats(state.cards).mature, b: state.cards.length })}</div>` : ''}
      </section>
    </div>`
    : html`<div class="card">${emptyState('chart', t('Nothing to chart yet'), t('Finish a focus session or complete a task and your progress shows up here.'), html`<a class="btn primary" href="#/focus">${icon('play', 14)}${t('Start a focus session')}</a>`)}</div>`}`;
  },
};
ACT['insight-range'] = el => setUI(u => { u.insights.range = +el.dataset.n; });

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
