'use strict';
/* ───────────── writing homework down ─────────────
   One line, understood while it is typed. Only the words that became the subject
   the date or an estimate leave the text.
   Exercise numbers are not dates: "ex 5.12" stays "ex 5.12". */

const Read = (() => {
  const DAYS = { monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, sunday: 7,
    mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6, sun: 7 };
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const NUMS = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };
  const PREP = '(?:(?:due\\s+)?(?:for|by|on|until|till|before)|due)';
  const LEAD = '(^|[\\s,;:(–—-])';                    // what may stand before a date
  const TAIL = '(?=$|[\\s,;:.!?)–—-])';               // and after it
  const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

  const real = (y, m, d) => { const x = new Date(y, m, d, 12); return x.getMonth() === m && x.getDate() === d ? ymd(x) : ''; };
  /* a day and month without a year: the next time it comes round */
  function upcoming(d, m, year, today) {
    if (m < 0 || m > 11) return '';
    if (year) return real(year < 100 ? 2000 + year : year, m, d);
    const y = pd(today).getFullYear(), here = real(y, m, d);
    return here && here >= today ? here : real(y + 1, m, d) || here;
  }
  const weekday = (n, today) => addDays(today, (n - dow(today) + 7) % 7 || 7);

  /* finds one date phrase → { date, from, to } (positions in the text), or null */
  function findDate(text, today, subjectId) {
    const tries = [
      [`(?:${PREP}\\s+)?(?:the\\s+)?day after tomorrow`, () => addDays(today, 2)],
      [`(?:${PREP}\\s+)?(?:tomorrow|tmrw|tmr)`, () => addDays(today, 1)],
      [`(?:${PREP}\\s+)?tonight`, () => today],
      [`(?:${PREP}\\s+)today`, () => today],
      ['today', () => today, 'edge'],
      [`(?:${PREP}\\s+)?(?:the\\s+)?next school day`, () => nextSchoolDay(today) || Plan.targetDay(today)],
      [`(?:${PREP}\\s+)?(?:the\\s+|our\\s+)?next (?:class|lesson|time)`, () => nextLessonDate(subjectId, today)],
      [`(?:${PREP}\\s+)?(\\d{4})-(\\d{2})-(\\d{2})`, m => real(+m[2], +m[3] - 1, +m[4])],
      [`(?:due\\s+)?in\\s+(\\d{1,2}|a|one|two|three|four|five)\\s+(day|week)s?`, m => addDays(today, (NUMS[m[2].toLowerCase()] || +m[2]) * (m[3].toLowerCase() === 'week' ? 7 : 1))],
      [`(?:${PREP}\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON}(?:,?\\s+(\\d{4}))?`, m => upcoming(+m[2], MONTHS.findIndex(x => x.startsWith(m[3].toLowerCase().slice(0, 3))), +m[4] || 0, today)],
      [`(?:${PREP}\\s+)?${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`, m => upcoming(+m[3], MONTHS.findIndex(x => x.startsWith(m[2].toLowerCase().slice(0, 3))), +m[4] || 0, today)],
      /* 24.12 or 24/12, only when a word says it is a date. "for" and "on" also introduce exercise numbers, so
         after those it needs two-digit months and has to fall within the next two months. */
      [`(?:due(?: on)?|by|until|till|before)\\s+(\\d{1,2})[./](\\d{1,2})(?:[./](\\d{2,4}))?`, m => upcoming(+m[2], +m[3] - 1, +m[4] || 0, today)],
      [`(?:for|on)\\s+(\\d{1,2})[./](\\d{2})(?:[./](\\d{2,4}))?`, m => { const d = upcoming(+m[2], +m[3] - 1, +m[4] || 0, today); return d && diffDays(d, today) <= 62 ? d : ''; }],
      [`${PREP}\\s+(?:(?:this|next|coming)\\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)`, m => (/\bSAT$/.test(m[0]) ? '' : weekday(DAYS[m[2].toLowerCase()], today))],
      ['(?:(?:this|next|coming)\\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thu(?:rs?)?|fri|sat)', m => (/SAT$/.test(m[0]) ? '' : weekday(DAYS[m[2].toLowerCase()], today)), 'edge'],
      [`(?:${PREP}\\s+)?next week`, () => { const mon = addDays(weekStart(today), 7); return (subjectId && nextLessonDate(subjectId, addDays(mon, -1))) || mon; }],
    ];
    for (const [src, fn, where] of tries) {
      const re = new RegExp(LEAD + src + TAIL, 'gi');
      let m;
      while ((m = re.exec(text))) {
        const from = m.index + m[1].length, to = m.index + m[0].length;
        /* a bare day name counts only at the start, at the end or set off by a comma: not in "the Friday prayers essay" */
        if (where === 'edge' && !(/^[\s,;:]*$/.test(text.slice(0, from)) && /^\s*[,;:–—-]/.test(text.slice(to))) &&
          !/^[\s,;:.!?)]*$/.test(text.slice(to)) && !/^\s*,/.test(text.slice(to))) continue;
        /* "Essay on Friday Night Lights": a day running on into a name is part of the name */
        const after = text.slice(to).match(/^\s+(\p{Lu}[\p{L}'’-]+)/u);
        if (after && from > 0 && /day$/i.test(m[0].trim()) && !/^(?:to)?(?:morrow|day)$/i.test(m[0].trim()) && !subjectsCalled(after[1])) continue;
        const date = fn(m);
        if (date) return { date, from, to };
      }
    }
    return null;
  }

  /* short forms students really write; anything else needs four letters */
  const SHORT = ['alg', 'geo', 'phy', 'che', 'bio', 'eng', 'rus', 'taj', 'inf', 'lit', 'pe', 'ict', 'gym'];

  /* one or more words → { ids: matching subjects, fresh: a known school subject the student has not added yet } */
  function subjectsCalled(words) {
    const n = normName(words);
    if (!n) return null;
    const names = s => [normName(s.name), normName(s.shortName || '')].filter(Boolean);
    let hits = state.subjects.filter(s => names(s).includes(n));
    if (hits.length) return { ids: hits.map(s => s.id) };
    if (n.length < 4 && !SHORT.includes(n)) return null;
    if (/^math(s|ematics)?$/.test(n)) hits = state.subjects.filter(s => ['alg', 'geo'].includes(subjectKeyOf(s.name)) || /^math/.test(normName(s.name)));
    if (!hits.length) { const key = subjectKeyOf(n); if (key) hits = state.subjects.filter(s => subjectKeyOf(s.name) === key); }
    if (!hits.length) hits = state.subjects.filter(s => names(s).some(x => x.startsWith(n)));
    if (hits.length) return { ids: hits.map(s => s.id) };
    return subjectKeyOf(n) ? { ids: [], fresh: subjectFromName(words) } : null;
  }

  /* several subjects fit ("maths" with Algebra and Geometry): the lesson that just happened, else the one that comes first */
  function pick(ids, now) {
    if (ids.length < 2) return ids[0] || '';
    const today = ymd(now), min = now.getHours() * 60 + now.getMinutes();
    const past = lessonsOn(today).filter(l => toMin(l.start) <= min && ids.includes(l.subjectId)).at(-1);
    if (past) return past.subjectId;
    return ids.map(id => [nextLessonDate(id, today) || '9999', id]).sort((a, b) => a[0].localeCompare(b[0]))[0][1];
  }

  const isWord = '\\p{L}[\\p{L}\\p{N}.’\'-]*';
  function findSubject(text, now) {
    const done = (hit, from, to) => ({ ...hit, id: pick(hit.ids, now), from, to });
    /* 1. at the start: "Physics ex 4", "maths: p. 12", "English essay" */
    for (let n = 4; n >= 1; n--) {
      const m = text.match(new RegExp(`^\\s*(${isWord}(?:\\s+${isWord}){${n - 1}})(?:\\s*[:;,–—-]\\s*|\\s+|$)`, 'u'));
      const hit = m && subjectsCalled(m[1]);
      if (hit) return done(hit, 0, m[0].length);
    }
    /* 2. at the end or before a comma: "Read chapter 3 for biology", "Worksheet (physics)" */
    const end = text.match(new RegExp(`[\\s(](?:(?:for|in)\\s+)?(${isWord}(?:\\s+${isWord}){0,3})\\)?[\\s.!]*$`, 'u'));
    if (end) {
      const words = end[1].split(/\s+/);
      for (let i = 0; i < words.length; i++) {
        const hit = subjectsCalled(words.slice(i).join(' '));
        if (!hit) continue;
        const tail = words.slice(i).join(' '), at = text.lastIndexOf(tail), before = text.slice(0, at);
        if (/[,:;]\s*$/.test(before)) return done(hit,at,text.length);
        const said = before.match(/[\s(](?:(?:for|in)\s+)?\(?$/i);
        /* "revise physics" keeps its words: without "for", "in" or brackets the subject belongs to the sentence */
        return said && /(?:^|\s)(?:for|in)\s+$|\($/i.test(before) ? done(hit, at - said[0].length, text.length) : { ...done(hit, 0, 0) };
      }
    }
    /* 3. anywhere, as a full name: the text stays whole */
    const flat = ' ' + normName(text) + ' ';
    const inside = state.subjects.slice().sort((a, b) => b.name.length - a.name.length).find(s => normName(s.name).length >= 3 && flat.includes(' ' + normName(s.name) + ' '));
    return inside ? { ids: [inside.id], id: inside.id, from: 0, to: 0 } : null;
  }

  const TEST = /^(?:(?:the|a|an|our|big|final|short|unit|module|topic|quarter|quarterly|monthly|weekly|control|oral|written|mock|chapter\s+\S+)\s+)*(?:tests?|exam|quiz|midterm|mid-term|control work|summative|olympiad)(?!\s+(?:questions?|papers?|corrections?|prep|preparation|review|revision|yourself|sheets?|mistakes?|tomorrow's))\b/i;
  /* "French quiz" is a test even when the app has never heard of French; "revise for the quiz" is homework */
  const DO = /^(?:study|revise|revision|review|prepare|prep|practi[sc]e|learn|read|do|finish|complete|correct|write|make|sign|bring|print|check|redo|re-?take|start|solve|find|ask|get|buy|copy|show|watch|submit|hand|for|no|after|before|past|online)\b/i;
  const isTest = title => TEST.test(title) || (/^(?:[\p{L}\p{N}'’.-]+\s+){1,4}(?:tests?|exam|quiz|midterm|olympiad)$/iu.test(title) && !DO.test(title) && !/\b(?:for|from|after|before)\b/i.test(title));
  const tidy = s => s.replace(/\s+/g, ' ').replace(/^[\s,;:.–—-]+/, '').replace(/[\s,;:–—-]+$/, '').replace(/\s+([,.;:!?])/g, '$1').trim();

  /* text → { title, subjectId, fresh, due, test }. `subjectId` in the options is what the student tapped: it wins. */
  /* A number followed by a compact unit can be a time estimate. Do not
     swallow distances ("run 100m"), formulae, or quantities in a sentence. */
  function details(input,out) {
    let text=input.replace(/(?:\s+!!(?:!)?|!{2,3})\s*$/,()=>{out.priority=3;return '';});
    const duration=/(^|[\s,;])(?:for\s+)?(?:(\d{1,2})\s*(?:hours?|hrs?|h)(?:\s*(\d{1,2})\s*(?:minutes?|mins?|m))?|(\d{1,3})\s*(?:minutes?|mins?|m))(?=$|[\s,;.!?])/i;
    const m=text.match(duration);
    if(!m)return text;
    const min=(+m[2]||0)*60+(+m[3]||+m[4]||0);
    const before=text.slice(0,m.index),after=text.slice(m.index+m[0].length);
    if(!before.trim() || min<1 || min>720 || +m[3]>=60)return text;
    if(m[4] && /\d\s*m$/i.test(m[0]) && (/\b(?:run|sprint|swim|distance|relay|dash|race|jump|throw|length|width|walk|metres?|meters?|speed|tall|height|track|athletics|pe|gym)\b/i.test(text) ||
      /[=+*/×÷^-]\s*$/.test(before) || /^\s*(?:[=+*/×÷^-]|\d)/.test(after)))return text;
    if(!/^\s*(?:$|[,.!;?]|(?:by|due|for|on|in|today|tonight|tomorrow|tmr|next|mon|tue|wed|thu|fri|sat|sun)\w*\b)/i.test(after))return text;
    out.est=min;
    return (before+' '+after).trim();
  }
  function line(input, { subjectId = '', now = new Date(), omitSubject = false } = {}) {
    const today = ymd(now);
    let text = String(input || '').replace(/^\s*(?:[-•*]\s+|\[\s?\]\s*)/, '').replace(/\s+/g, ' ').trim();
    const out = { title: '', subjectId: '', fresh: null, due: '', test: false, est:0, priority:0 };
    text=details(text,out);
    if (!text) return out;
    text = text.replace(/(^|\s)#(\p{L}[\p{L}\p{N}]*)/gu, (all, sp, w) => (subjectsCalled(w) ? sp + (sp ? 'for ' : '') + w : all));   // "#physics" was a shortcut in version 7
    /* the date first: "…due next lesson" needs the subject, so look the subject up, then cut both */
    let sub = !omitSubject && findSubject(text, now);
    let when = findDate(text, today, subjectId || sub?.id || '');
    let cut = when ? text.slice(0, when.from) + (when.from && when.to < text.length ? ' ' : '') + text.slice(when.to) : text;
    /* "Study tomorrow morning" → "Study in the morning", tomorrow */
    if (when) cut = tidy(cut.replace(/[!.]+$/, '')).replace(/^(.*?\S)\s+(morning|afternoon|evening|night)$/i, (all, a, part) => (new RegExp(`(?:tomorrow|day|tmrw)\\s+${part}`, 'i').test(text) ? `${a} ${part.toLowerCase() === 'night' ? 'at' : 'in the'} ${part.toLowerCase()}` : all));
    if(when && when.from && when.to<text.length && subjectsCalled(text.slice(when.to).trim())) {
      const tail=text.slice(when.to).trim();
      cut=tidy(text.slice(0,when.from))+', '+tail;
    }
    // Offsets in the original line are invalid once the date has been cut.
    sub = !omitSubject && findSubject(cut, now);
    if (sub) {
      if (sub.to && !(subjectId && sub.id !== subjectId)) cut = tidy(cut.slice(0, sub.from) + ' ' + cut.slice(sub.to));
      out.subjectId = sub.id || ''; out.fresh = sub.fresh || null;
    }
    if (subjectId) { out.subjectId = subjectId; out.fresh = null; }
    out.due = when ? when.date : '';
    out.title = /^pp?\b/.test(tidy(cut)) ? tidy(cut) : cap(tidy(cut));                    // "p. 84" stays "p. 84"
    out.test = isTest(out.title);
    return out;
  }
  /* A list pasted from the class chat. "Homework for Wednesday:" dates every line under it, a subject on its own
     line names the lines under it, and "1. 2. 3." in front of every line is the list's numbering, not homework. */
  function many(input, { subjectId = '', now = new Date() } = {}) {
    let list = String(input || '').split(/\n+/).map(x => x.trim()).filter(Boolean), date = '', head = null;
    if (list.length < 2) return list.map(x => line(x, { subjectId, now })).filter(p => p.title);
    const top = list[0].match(/^(?:(?:our|the)\s+)?(?:homeworks?|hw|home\s+work)\s+(?:for\s+|on\s+)?(.+?)\s*:?$/i) || list[0].match(/^(.+?)\s*:$/);
    const named = top && findDate('for ' + top[1], ymd(now), '');
    if (named && named.to >= ('for ' + top[1]).length - 1) { date = named.date; list = list.slice(1); }
    else if (/^(?:homeworks?|hw)\s*:?$/i.test(list[0])) list = list.slice(1);
    if (list.every(x => /^\d{1,2}[.)]\s*\p{L}/u.test(x))) list = list.map(x => x.replace(/^\d{1,2}[.)]\s*/, ''));
    const out = [];
    for (const x of list) {
      const p = line(x, { now });
      if (!p.title) { if (p.subjectId || p.fresh) head = p; else if (p.due) date = p.due; continue; }
      if (!p.subjectId && !p.fresh) { if (head) { p.subjectId = head.subjectId; p.fresh = head.fresh; } else p.subjectId = subjectId; }
      p.due = p.due || date;
      out.push(p);
    }
    return out;
  }
  return { line, many, findDate };
})();

/* ───────────── the writing line itself ─────────────
   Fixed above the tabs on a phone, in the top bar on a laptop. It is drawn on its own,
   so nothing else on the page can disturb what is being typed. */
const Capture = (() => {
  /* What was tapped wins, then what was typed, then the guess: the lesson that just ended, or the line that was
     tapped on the page. `due`: null = not chosen, '' = "no date". */
  const blank = () => ({ open: false, text: '', subjectId: '', fresh: null, omitSubject: false, due: null, guess: '', guessDue: '', homework: false, more: false, saved: '', error: '' });
  let c = blank();
  const box = () => $('#capture');
  const field = () => $('#capture textarea');
  const isList = () => /\S\s*\n\s*\S/.test(c.text);

  // A line can outlive a navigation or an app update, without becoming an
  // assignment in the planner, backups or sync. Only keep the student's
  // choices. Inferred dates like “tomorrow” are read again when opened.
  const draftKey = STORE_KEY + '.homework-draft';
  let lastDraft = '';
  function remember() {
    if (PREVIEW) return;
    const { text, subjectId, fresh, omitSubject, due, guess, guessDue, homework } = c;
    const value = text.trim() ? JSON.stringify({ text, subjectId, fresh:fresh?.name, omitSubject,
      due, guess, guessDue, homework, replacedAt:state.meta.replacedAt }) : '';
    if (value === lastDraft) return;
    try {
      if (value) sessionStorage.setItem(draftKey, value);
      else sessionStorage.removeItem(draftKey);
      lastDraft = value;
    } catch { /* Private browsing can disable tab storage. The live line still works. */ }
  }
  function restore() {
    if (PREVIEW) return;
    try {
      const d = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
      if (!d) return;
      if ((SANDBOX && new URLSearchParams(location.search).has('fresh')) ||
          d.replacedAt !== state.meta.replacedAt || typeof d.text !== 'string' || !d.text.trim()) {
        sessionStorage.removeItem(draftKey);
        return;
      }
      const fresh = DEFAULT_SUBJECTS.some(([, name]) => name === d.fresh) && subjectFromName(d.fresh);
      const match = fresh && state.subjects.find(s => normName(s.name) === normName(fresh.name));
      c = { ...blank(), text:d.text.slice(0, 2000), subjectId:match?.id || subjectOf(d.subjectId)?.id || '',
        fresh:!match && fresh || null, omitSubject:d.omitSubject === true, homework:d.homework === true,
        guess:subjectOf(d.guess)?.id || '', guessDue:isYmd(d.guessDue) ? d.guessDue : '',
        due:d.due === '' || isYmd(d.due) ? d.due : null };
      remember();
    } catch { /* An unreadable draft must never prevent startup. */ }
  }

  function settle(p, selectedDay = c.due) {
    const auto = nextLessonDate(p.subjectId, todayStr());
    let due = selectedDay, why = 'you';
    if (due == null) {
      if (p.due) { due = p.due; why = 'text'; }
      else if (c.guessDue && (!c.guess || p.subjectId === c.guess)) { due = c.guessDue; why = due === auto ? 'lesson' : 'line'; }
      else if (auto) { due = auto; why = 'lesson'; }
      else { due = ''; why = 'none'; }
    }
    return { ...p, due, why, auto, test: p.test && !!due && !c.homework };
  }
  /* what would be saved right now */
  function current() {
    let p = Read.line(c.text, { subjectId: c.subjectId, omitSubject: c.omitSubject });
    if (!p.subjectId && !p.fresh && c.guess) p = Read.line(c.text, { subjectId: c.guess });
    if (c.fresh) {
      if (p.subjectId || (p.fresh && p.fresh.name !== c.fresh.name)) p = Read.line(c.text, { omitSubject: true });
      p.subjectId = ''; p.fresh = c.fresh;
    }
    return settle(p);
  }
  const currentList = () => Read.many(c.text, { subjectId: c.subjectId || c.guess }).map(p => {
    if (!p.subjectId && !p.fresh && c.fresh) p.fresh = c.fresh;
    return settle(p, p.due ? null : c.due); // a line with its own day keeps it
  });

  /* today's lessons, most recent first, then everything else */
  function subjectChoices() {
    const now = nowMin(), today = lessonsOn(todayStr());
    const past = today.filter(l => toMin(l.start) <= now).reverse(), ahead = today.filter(l => toMin(l.start) > now);
    const ids = [...new Set([...past, ...ahead].map(l => l.subjectId).filter(id => subjectOf(id)))];
    return { first: ids, rest: state.subjects.map(s => s.id).filter(id => !ids.includes(id)) };
  }

  function dateChoices(p) {
    const today = todayStr(), list = [], add = (date, label) => { if (date && !list.some(x => x.date === date)) list.push({ date, label }); };
    const day = d => (diffDays(d, today) === 1 ? 'Tomorrow' : diffDays(d, today) < 7 ? fmtDate(d, 'wdlong') : fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }));
    if (p.due) add(p.due, p.due === today ? 'Today' : day(p.due));
    if (c.guessDue && (!c.guess || p.subjectId === c.guess)) add(c.guessDue, c.guessDue === today ? 'Today' : day(c.guessDue));
    if (p.auto) { add(p.auto, day(p.auto)); add(nextLessonDate(p.subjectId, p.auto), ''); }
    if (lessonsOn(today).some(l => l.subjectId === p.subjectId && toMin(l.start) > nowMin()) || !state.lessons.length) add(today, 'Today');
    add(addDays(today, 1), 'Tomorrow');
    for (let i = 2; list.length < 6 && i < 8; i++) { const d = addDays(today, i); if (dow(d) < 6 || lessonsOn(d).length) add(d, ''); }
    return list.map(x => ({ ...x, label: x.label || day(x.date) })).sort((a, b) => (b.date === p.due) - (a.date === p.due) || a.date.localeCompare(b.date));
  }

  const subjectPill = (id, on) => { const s = subjectOf(id); return html`<button type="button" class="pill" style="--c:${s.color}" aria-pressed="${String(on)}" data-act="cap-subject" data-id="${id}"><i class="dot"></i>${s.shortName || s.name}</button>`; };

  function panel() {
    const list = isList() ? currentList() : null, p = list ? { subjectId: c.subjectId, fresh: c.fresh } : current();
    const { first, rest } = subjectChoices();
    const known = state.subjects.map(s => normName(s.name));
    const suggest = DEFAULT_SUBJECTS.filter(([, n]) => !known.includes(normName(n)));
    const picked = p.subjectId;
    const shown = c.more || !first.length ? [...first, ...rest] : picked && !first.includes(picked) ? [picked, ...first] : first;
    const hidden = c.more || !first.length ? 0 : rest.filter(id => id !== picked).length;
    const freshName = p.fresh && p.fresh.name;
    return html`<div class="cap-panel">
      ${c.error ? html`<p role="alert" class="cap-hint"><b>${c.error}</b></p>` : ''}
      ${c.saved ? html`<p class="cap-saved" role="status">${raw(String(WING))}<span class="grow">${c.saved}</span><button type="button" class="linkbtn" data-act="cap-undo">Undo</button></p>` : ''}
      <div class="cap-row" role="group" aria-label="Subject">
        ${freshName ? html`<button type="button" class="pill" style="--c:${p.fresh.color}" aria-pressed="true" data-act="cap-fresh-off"><i class="dot"></i>${freshName}</button>` : ''}
        ${shown.map(id => subjectPill(id, id === picked))}
        ${hidden ? html`<button type="button" class="pill add" data-act="cap-more">${hidden} more</button>` :
          !c.more && known.length && suggest.length ? html`<button type="button" class="pill add" data-act="cap-more">More subjects</button>` : ''}
        ${!hidden ? suggest.filter(([, n]) => n !== freshName).slice(0, state.subjects.length ? (c.more ? 12 : 0) : 12).map(([k, n, color]) => html`<button type="button" class="pill" style="--c:${color}" aria-pressed="false" data-act="cap-fresh" data-k="${k}"><i class="dot"></i>${n}</button>`) : ''}
      </div>
      ${list ? html`<ol class="cap-list" aria-label="What will be saved">${list.map(x => html`<li><b>${x.fresh ? x.fresh.name : subjName(x.subjectId) || 'No subject'}</b><span>${x.title}</span><em>${[x.due?relDay(x.due):'No date',x.est?fmtDur(x.est):'',x.priority && !x.test?'Highlighted':'',x.test?'Test':''].filter(Boolean).join(', ')}</em></li>`)}</ol>` : html`
      <div class="cap-row" role="group" aria-label="${p.test ? 'Test day' : 'Needed for'}">
        ${dateChoices(p).map(x => html`<button type="button" class="pill" aria-pressed="${String(x.date === p.due)}" data-act="cap-due" data-date="${x.date}">${x.label}</button>`)}
        <button type="button" class="pill" aria-pressed="${String(p.due === '' && c.due === '')}" data-act="cap-due" data-date="">No date</button>
        <label class="pill add cap-date">Other day<input type="date" aria-label="Choose another day" data-change="cap-date" value="${p.due}" min="2000-01-01" max="9999-12-31"></label>
      </div>
      <p class="cap-hint" aria-live="polite">${hint(p)}${p.est?html` <b>${fmtDur(p.est)}.</b>`:''}${p.priority && !p.test?html` <b>Highlighted.</b>`:''}</p>
      ${Read.line(c.text).test && p.due ? html`<button type="button" class="linkbtn cap-kind" data-act="cap-kind">${p.test ? 'It’s homework, not a test' : 'Save it as a test'}</button>` : ''}`}
    </div>`;
  }
  /* says what will happen, so no date is ever filled in silently */
  function hint(p) {
    const name = p.fresh ? p.fresh.name : subjName(p.subjectId);
    if (p.test) return html`<b>${name ? name + ' test' : 'Test'}</b> on ${fmtDate(p.due, 'long')}. It goes to Study, and practice shows up here four days before.`;
    if (p.due) return html`For ${fmtDate(p.due, 'long')}${p.why === 'lesson' ? html`, your next ${name} lesson` : ''}.`;
    if (c.due === '') return 'It stays on Today under “No date” until you tick it.';
    return name && state.lessons.length && !state.lessons.some(l => l.subjectId === p.subjectId) ? html`${name} isn’t in your timetable, so choose a day.` : 'Choose a day, or save it without one.';
  }

  function draw() {
    remember();
    const el = box(); if (!el) return;
    const first=!!el.closest('.first-capture');
    const wide = innerWidth >= 860, count = c.open && isList() ? currentList().length : 1;
    el.classList.toggle('open', c.open);
    document.body.classList.toggle('capturing', c.open);
    const last = !c.open && Plan.today().lesson.endedLast;
    const cue = last && subjectOf(last.subjectId) ? `Homework from ${subjName(last.subjectId)}?` : 'Write homework';
    morph(el, html`<form data-submit="cap-save" autocomplete="off">
      ${c.open ? panel() : ''}
      <div class="cap-line" data-key="line">
        ${icon('pen', 20)}
        <textarea data-keep rows="1" name="text" aria-label="Write homework" enterkeyhint="done" maxlength="2000" data-input="cap-text" data-keydown="cap-key"></textarea>
        ${c.open ? html`<button class="btn primary sm" data-key="save">${count > 1 ? 'Save ' + count : 'Save'}</button>` : first ? html`<button type="button" data-act="write" class="btn primary sm" data-key="begin">Write</button>` : wide ? html`<kbd data-key="kbd" aria-hidden="true">N</kbd>` : ''}
      </div>
    </form>`);
    // Selecting a subject or a date must not leave the selection out of view.
    if(c.open && !wide)for(const row of $$('.cap-row',el)){
      const pressed=$('[aria-pressed=true]',row);
      if(pressed && pressed.offsetWidth){
        const diff=pressed.getBoundingClientRect().left-row.getBoundingClientRect().left;
        if(diff<0 || diff+pressed.offsetWidth>row.clientWidth-20)row.scrollLeft+=diff-6;
      }
    }
    const f = field();
    f.placeholder = first && !c.open ? (innerWidth<460?'Maths ex 5 for Thursday':'Maths exercises 1–5 for Thursday') : c.open ? (state.subjects.length ? 'Exercises 12 to 15, page 84' : 'Physics: exercises 12 to 15') : cue;
    if (f.value !== c.text && document.activeElement !== f) f.value = c.text;
    if (!c.open) { f.style.height = ''; f.scrollTop = 0; }
  }
  function grow() { const f = field(); if (!c.open || !f) return; f.style.height = 'auto'; f.style.height = Math.min(f.scrollHeight, 148) + 'px'; }

  function open(preset = {}) {
    const now = Plan.today();
    if (!c.open) {
      const last = now.lesson.endedLast;
      if (!c.text.trim()) c = { ...blank(), text: c.text, guess: last && subjectOf(last.subjectId) ? last.subjectId : '' };
      c.open = true;
    }
    Object.assign(c, preset); c.saved = '';
    draw();
    const f = field(); if (document.activeElement !== f) f.focus({ preventScroll: true });
    grow();
  }
  function close() {
    if (!c.open) return;
    c = c.text.trim() ? { ...c, open:false, more:false, saved:'', error:'' } : blank();
    draw(); const f = field(); if (f && document.activeElement === f) f.blur();
  }

  function store(s, p) {
    let id = p.subjectId;
    if (!id && p.fresh) {
      const same = s.subjects.find(x => normName(x.name) === normName(p.fresh.name));
      id = same ? same.id : uid();
      if (!same) s.subjects.push({ ...p.fresh, id });
    }
    if (p.test) { const x = { id: uid(), title: p.title, subjectId: id, date: p.due, duration:p.est, time: '', room: '', notes: '', topics: [] }; s.exams.push(x); return { key: 'exam-' + x.id, subjectId: id }; }
    const x = newTask({ title: p.title, subjectId: id, due: p.due, est:p.est, priority:p.priority });
    s.tasks.push(x);
    delete s.noHomework[p.due + '|' + id];
    return { key: 'hw-' + x.id, subjectId: id };
  }
  function save(again=false) {
    const ready = (isList() ? currentList() : [current()]).filter(p => p.title);
    if (!ready.length) {
      c.error = 'Add the homework itself, like “Read chapter 3”.';
      draw(); field().focus({ preventScroll: true }); return;
    }
    const made = [];
    commit(s => { for (const p of ready) made.push(store(s, p)); });
    const p = ready[0], name = subjName(made[0].subjectId);
    const saved = ready.length > 1 ? `${ready.length} saved.`
      : p.test ? `${name || 'Test'} on ${fmtDate(p.due, 'long')} saved.`
      : `${name ? name + ' saved' : 'Saved'}${p.due ? ' for ' + relDayIn(p.due) : ' without a date'}.`;
    flash(made.map(x => x.key));
    if(!again || box().closest('.first-capture')){
      c=blank();field().value='';field().blur();draw();grow();
      toastUndo(saved);
      return;
    }
    c = { ...blank(), open: true, guess:made[0].subjectId,guessDue:p.due, saved };
    const f = field(); f.value = ''; f.focus({ preventScroll: true });
    draw(); grow();
  }

  ON.input['cap-text'] = el => { c.text = el.value; if (!c.open) { open(); return; } c.error = c.saved = ''; draw(); grow(); };
  ON.keydown['cap-key'] = (el, e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); save(e.ctrlKey||e.metaKey); }
  };
  ON.submit['cap-save'] = (form, e) => { e.preventDefault(); save(); };
  ON.change['cap-date'] = el => { if (isYmd(el.value)) { c.due = el.value; draw(); field().focus({ preventScroll: true }); } };
  const keepTyping = fn => el => { fn(el); c.error = ''; draw(); field().focus({ preventScroll: true }); };
  // Unselecting a guess is an explicit choice. Preserve the full sentence
  // and the chosen diary day, including when a class name is a common word.
  function selectSubject(id, fresh = null) {
    c.subjectId = id; c.fresh = fresh; c.omitSubject = !id && !fresh;
    if (c.guess) c.guessDue = '';
    c.guess = '';
  }
  ACT['cap-subject'] = keepTyping(el => selectSubject(el.getAttribute('aria-pressed') === 'true' ? '' : el.dataset.id));
  ACT['cap-fresh'] = keepTyping(el => selectSubject('', subjectFromName(DEFAULT_SUBJECTS.find(x => x[0] === el.dataset.k)[1])));
  ACT['cap-fresh-off'] = keepTyping(() => selectSubject(''));
  ACT['cap-due'] = keepTyping(el => { c.due = el.dataset.date; });
  ACT['cap-more'] = keepTyping(() => { c.more = true; });
  ACT['cap-kind'] = keepTyping(() => { c.homework = !c.homework; });
  ACT['cap-undo'] = keepTyping(() => { if (undo()) c.saved = ''; });
  ACT['cap-close'] = close;
  /* a blank line on the diary page: the lesson and the day are already known */
  ACT.write = el => {
    if (c.text.trim() || (!el.dataset.subject && !el.dataset.date)) return open();
    open({ ...blank(), open:true, guess:el.dataset.subject || '', guessDue:el.dataset.date || '' });
  };

  document.addEventListener('focusin', e => { if (e.target === field() && !c.open) open(); });
  document.addEventListener('pointerdown', e => {
    if (!c.open || modalStack.length || e.target.closest('#capture, #toasts, [data-act="write"]')) return;
    close();
  });
  document.addEventListener('focusout', e => {
    // WebKit focuses the surrounding <main tabindex="-1"> when pressing a
    // button in the first assignment form. Closing on that blur removes
    // the Save button before its click. Outside presses are handled above.
    if (innerWidth < 860 || !c.open || !e.relatedTarget || e.relatedTarget === $('#main') || e.relatedTarget.closest('#capture')) return;
    close();
  });
  /* keep the line just above the on-screen keyboard */
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const fit = () => document.documentElement.style.setProperty('--kb', Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) + 'px');
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
  }
  addEventListener('resize', debounce(() => draw(), 120));

  function reset() {
    c = blank();
    remember();
    const f = field();
    if (f) { f.value = ''; f.blur(); draw(); grow(); }
  }
  return { draw, open, close, reset, restore, get isOpen() { return c.open; }, get text() { return c.text; } };
})();
