'use strict';

/* Today and Week share the same calendar. Dates are local school days, not
   24-hour increments. No view has to create or reschedule a homework task. */
const Plan = (() => {
  const taskDate = task => isYmd(task.due) ? task.due : isYmd(task.planned) ? task.planned : '';

  // "Do it on" is the student's own plan, not a deadline. It waits on Today for
  // a week after the day has passed, then the homework goes back to its place.
  const plannedNow = (task, date) => isYmd(task.planned) && task.planned <= date && diffDays(date, task.planned) <= 7;

  // A weekday nobody has filled in yet is a school day we do not know, not a
  // day off. Skipping it would aim Tuesday evening at Friday.
  const unknownDay = d => d <= 5 && !state.lessons.some(l => l.day === d) && !(state.settings.freeDays || []).includes(d);

  function targetDay(date) {
    let day = addDays(date, 1);
    // A long holiday may last longer than the ordinary next-lesson search.
    // Each cancelled week or holiday can add at most one extra search week
    // once we jump over the whole date range.
    const limit = 7 * (2 + state.daysOff.length + Object.keys(state.changes).length);
    for (let i = 0; i < limit; i++) {
      const off = dayOff(day);
      if (off) { day = addDays(off.end, 1); continue; }
      if (lessonsOn(day).length || unknownDay(dow(day))) return day;
      day = addDays(day, 1);
    }
    // Malformed imported timetables must not prevent Today from opening.
    day = addDays(date, 1);
    while (dow(day) > 5) day = addDays(day, 1);
    return day;
  }

  function schoolTime(date, minutes) {
    const classes = lessonsOn(date);
    const current = classes.find(l => toMin(l.start) <= minutes && minutes < toMin(l.end)) || null;
    const next = classes.find(l => toMin(l.start) > minutes) || null;
    const last = classes.filter(l => toMin(l.end) <= minutes).at(-1);
    const endedLast = last && minutes - toMin(last.end) <= 20 ? last : null;
    const phase = !classes.length ? 'free' : current || (last && next) ? 'school' : next ? 'before' : 'after';
    return { phase, lesson: { current, next, endedLast } };
  }

  /* A missed evening reduces the number of sessions, never generates a
     backlog. Count unique completed dates in this exam's four-day window. */
  function prep(exam, date = todayStr()) {
    if (!exam || !isYmd(exam.date)) return null;
    const daysLeft = diffDays(exam.date, date);
    if (!(daysLeft >= 1 && daysLeft <= 4)) return null;
    const start = addDays(exam.date, -4);
    const log = new Set(Array.isArray(exam.prep) ? exam.prep : []);
    const earlier = [...log].filter(d => isYmd(d) && d >= start && d < date).length;
    return { kind: 'prep', exam, date, daysLeft, step: earlier + 1, steps: earlier + daysLeft, done: log.has(date) };
  }

  // Called only inside a commit. This is the only write to an exam's prep log.
  function setPrep(s, examId, date, done) {
    const exam = byId(s.exams, examId);
    if (!isYmd(date) || !prep(exam, date)) return;
    const days = new Set(Array.isArray(exam.prep) ? exam.prep : []);
    if (done) days.add(date); else days.delete(date);
    exam.prep = [...days].sort();
  }

  function today(now = new Date()) {
    const date = ymd(now), minutes = now.getHours() * 60 + now.getMinutes();
    const target = targetDay(date);
    const classes = lessonsOn(target);
    const order = new Map();
    for (const l of classes) if (!order.has(l.subjectId)) order.set(l.subjectId, order.size);
    const written = new Set(state.exams.filter(e => e.date === target).map(e => e.subjectId));
    const finished = [], current = [], next = [], later = new Map(), undated = [], late = [], planned = [];
    let done = 0;
    for (const task of state.tasks) {
      const d = taskDate(task);
      const row = { kind: 'task', task, date: d };
      if (task.due === target) written.add(task.subjectId);
      if (!isOpen(task)) {
        const relevant = d >= date && d <= target;
        if (relevant) done++;
        if (relevant || (task.doneAt && ymd(new Date(task.doneAt)) === date)) finished.push(row);
        continue;
      }
      // Exactly one destination, including tasks without a subject or date.
      // Without a deadline nothing can be late: an old plan becomes "no date".
      const due = isYmd(task.due);
      if (!d) undated.push(row);
      else if (due && d < date && task.planned === date) planned.push(row);
      else if (due && d < date) late.push(row);
      else if (due && d === date) current.push(row);
      else if (due && d > date && d <= target) next.push(row);
      else if (plannedNow(task, date)) planned.push(row);
      else if (d < date) undated.push(row);
      else {
        if (!later.has(d)) later.set(d, []);
        later.get(d).push(row);
      }
    }
    const revision = state.exams.map(e => prep(e, date)).filter(Boolean)
      .sort((a, b) => a.daysLeft - b.daysLeft);
    for (const row of revision) {
      if (row.done) { done++; finished.push(row); }
      else current.push(row);
    }
    const rank = row => order.get(row.task.subjectId) ?? order.size;
    next.sort((a, b) => a.date.localeCompare(b.date) || rank(a) - rank(b));
    late.sort((a, b) => b.date.localeCompare(a.date));
    const groups = [];
    const group = (id, d, rows) => { if (rows.length) groups.push({ id, date: d, rows }); };
    group('today', date, current);
    group('next', target, next);
    group('planned', date, planned);
    for (const d of [...later.keys()].sort()) group('later', d, later.get(d));
    group('undated', '', undated);
    group('late', '', late);
    const gaps = classes.filter(l => {
      if (!l.subjectId || written.has(l.subjectId) || state.noHomework?.[target+'|'+l.subjectId]) return false;
      written.add(l.subjectId);
      return true;
    });
    const left = current.length + next.length + planned.length;
    return { date, minutes, ...schoolTime(date, minutes), target, groups, gaps, finished, left, done, ready: left === 0 };
  }

  // How long something takes: what the student wrote, or what this subject's
  // homework has usually taken with the timer (from three examples on).
  function usual(subjectId) {
    if (!subjectId) return 0;
    const spent = new Map();
    for (const x of state.sessions) if (x.taskId && x.subjectId === subjectId) spent.set(x.taskId, (spent.get(x.taskId) || 0) + x.min);
    const list = [...spent.values()].sort((a, b) => a - b);
    return list.length < 3 ? 0 : Math.max(5, Math.round(list[Math.floor(list.length / 2)] / 5) * 5);
  }
  const minutesFor = task => task.est || usual(task.subjectId);

  // A test can replace a class, run past its usual end, or stand alone.
  // Use the same times for suggestions and manual conflict warnings.
  function commitments(date, except = '') {
    const entries = agendaOn(date).filter(e => !e.done && (e.kind !== 'event' || e.id !== except));
    for (const test of state.exams) {
      if (test.date !== date || !isTime(test.time)) continue;
      const lesson = entries.find(e => e.kind === 'lesson' && test.subjectId && test.subjectId === e.subjectId && test.time === e.start);
      const end = fromMin(toMin(test.time) + (Number(test.duration) > 0 ? Number(test.duration) : 45));
      const title = test.title || subjName(test.subjectId) || 'Test';
      if (lesson) {
        lesson.title = title;
        if (test.duration && end > lesson.end) lesson.end = end;
      } else entries.push({ kind:'test', id:test.id, start:test.time, end, title });
    }
    return entries;
  }
  // Up to three times that day with room for `minutes`, around lessons and plans.
  function freeTimes(date, minutes = 45, now = new Date(), except = '') {
    if (!isYmd(date) || date < ymd(now) || !Number.isFinite(minutes) || minutes <= 0 || minutes > 1439) return [];
    const s = state.settings, busy = commitments(date, except).map(x => [toMin(x.start), toMin(x.end)]);
    const lastBell = Math.max(0, ...lessonsOn(date).map(l => toMin(l.end)));
    let from = Math.max(lastBell ? lastBell + 45 : 0, toMin(isTime(s.windowStart) ? s.windowStart : '15:00'));
    if (date === ymd(now)) from = Math.max(from, now.getHours() * 60 + now.getMinutes() + 5);
    const until = toMin(isTime(s.windowEnd) ? s.windowEnd : '21:00'), out = [];
    for (let m = Math.ceil(from / 15) * 15; m + minutes <= until && out.length < 3; m += 15) {
      const hit = busy.find(([a, b]) => m < b + 10 && a < m + minutes + 10);
      if (hit) { m = Math.ceil((hit[1] + 10) / 15) * 15 - 15; continue; }
      out.push(fromMin(m)); m += Math.max(60, Math.ceil(minutes/15)*15);
    }
    return out;
  }

  return { today, taskDate, plannedNow, targetDay, unknownDay, prep, setPrep, usual, minutesFor, commitments, freeTimes };
})();
