'use strict';
/* ───────────── the timetable, one day at a time ─────────────
   A day is built the way it is written on paper: lessons in order, one under the other. */

const Builder = (() => {
  let b = null; // the day being edited and its lesson rows
  const lessonsOf = day => state.lessons.filter(l => l.day === day).sort((x, y) => x.start.localeCompare(y.start));

  /* the lessons already there; a hole between two bells is a free period */
  function rowsOf(day) {
    const bells = currentBells(), rows = [];
    for (const l of lessonsOf(day)) {
      const from = rows.length ? rows.at(-1).end : '';
      for (const [start, end] of bells) if (start >= from && end <= l.start) rows.push({ key: uid(), subjectId: '', room: '', start, end });
      rows.push({ key: l.id, id: l.id, subjectId: l.subjectId, room: l.room || '', start: l.start, end: l.end });
    }
    return rows;
  }
  function slot(rows) {
    const last = rows.at(-1), list = currentBells();
    if (!last) return list[0];
    return list.find(x => x[0] >= last.end) || (m => [fromMin(m), fromMin(m + 45)])(Math.min(1390, toMin(last.end) + 10));
  }
  /* times belong to the place in the day, not to the subject: moving a lesson up gives it the earlier bell */
  function retime(rows) { const times = rows.map(r => [r.start, r.end]).sort((x, y) => x[0].localeCompare(y[0])); rows.forEach((r, i) => { [r.start, r.end] = times[i]; }); }

  const draw = () => {
    const el = $('#builder');
    if (!b || !el) return;
    morph(el,body());
    const submit = $('.modal-foot .primary',el.closest('form'));
    submit.textContent=b.rows.some(r=>r.subjectId || r.fresh)?'Save':'No lessons';
  };
  const nameOf = r => (r.fresh ? r.fresh.name : r.subjectId ? subjName(r.subjectId) : 'Free period');

  function choices() {
    const mine = state.subjects, fresh = b.rows.filter(r => r.fresh).map(r => normName(r.fresh.name)), known = [...mine.map(s => normName(s.name)), ...fresh];
    const list = mine.length > 5 ? [] : [...DEFAULT_SUBJECTS, ...EXTRA_SUBJECTS.filter(([k]) => ['lit', 'geg', 'pe'].includes(k))].filter(([k, n]) => !known.includes(normName(n)) && !mine.some(s => subjectKeyOf(s.name) === k));
    const made = [...new Map(b.rows.filter(r => r.fresh).map(r => [normName(r.fresh.name), r.fresh])).values()];
    return html`<div class="pills builder-pills" role="group" aria-label="Add the next lesson">
      ${mine.map(s => html`<button type="button" class="pill" style="--c:${s.color}" data-act="b-add" data-id="${s.id}"><i class="dot"></i>${s.name}</button>`)}
      ${made.map(s => html`<button type="button" class="pill" style="--c:${s.color}" data-act="b-add" data-name="${s.name}"><i class="dot"></i>${s.name}</button>`)}
      ${list.map(([, n, color]) => html`<button type="button" class="pill" style="--c:${color}" data-act="b-add" data-name="${n}"><i class="dot"></i>${n}</button>`)}
      <button type="button" class="pill add" data-act="b-other">Another subject</button>
      <button type="button" class="pill add" data-act="b-add" data-id="">Free period</button>
    </div>`;
  }
  function list() {
    return html`<ol class="lessons builder-list">${b.rows.map((r,i)=>html`
      <li class="lesson" data-key="b-${r.key}">
        <span class="lesson-n" aria-hidden="true">${i+1}</span>
        <button type="button" class="builder-name ${r.subjectId || r.fresh ? '' : 'soft'}" data-act="b-time" data-id="${r.key}"
          title="Change lesson time">${nameOf(r)}
          <small class="num">${r.start}<span> – ${r.end}</span></small>
          <span class="sr-only">, change lesson time</span>
        </button>
        ${r.subjectId || r.fresh ? html`<input class="input builder-room" value="${r.room}" maxlength="12" placeholder="Room" aria-label="Room for ${nameOf(r)}" data-input="b-room" data-id="${r.key}">` : ''}
        <span class="builder-tools">
          <button type="button" class="btn icon quiet sm" data-act="b-up" data-id="${r.key}" aria-label="Move ${nameOf(r)} up" ${i?'':raw('disabled')}>${icon('up',18)}</button>
          <button type="button" class="btn icon quiet sm" data-act="b-drop" data-id="${r.key}" aria-label="Remove ${nameOf(r)}">${icon('x',18)}</button>
        </span>
      </li>`)}
      <li class="lesson builder-next" data-key="b-next"><span class="lesson-n" aria-hidden="true">${b.rows.length+1}</span><span class="soft">${b.rows.length?'Tap the next lesson':'Tap your first lesson'}</span></li>
    </ol>`;
  }
  function body() {
    const sources = [1,2,3,4,5,6,7].filter(day=>day!==b.day && lessonsOf(day).length);
    return html`${!b.rows.length && sources.length ? html`<label class="field">
      <span>Start from another day</span>
      <select class="select" data-change="b-copy"><option value="">Copy lessons and rooms…</option>
        ${sources.map(day=>html`<option value="${day}">${wdName(day,'long')}</option>`)}
      </select></label>`:''}
      <div class="builder">${list()}</div>${choices()}
      <p class="small soft">${b.rows.length?'Tap a lesson to change its time for this weekday.':'Save an empty day to mark it as a day without lessons.'}</p>`;
  }
  ON.change['b-copy'] = el => {
    const day = Number(el.value);
    if (!b || !day || b.rows.length) return;
    // A weekly change to the copied day must never move or cancel its source.
    b.rows = rowsOf(day).map(({start,end,subjectId,room})=>({key:uid(),start,end,subjectId,room}));
    draw();
  };
  ACT['b-time'] = el => {
    const row=b?.rows.find(r=>r.key===el.dataset.id);
    if(!row)return;
    const index=b.rows.indexOf(row);
    openModal({
      title:nameOf(row), cls:'narrow',
      body:html`<p class="soft">Every ${wdName(b.day,'long')}</p>
        <div class="fields builder-hours">
          <label class="field"><span>Starts</span><input class="input num" type="time" required name="start" value="${row.start}"></label>
          <label class="field"><span>Ends</span><input class="input num" type="time" required name="end" value="${row.end}"></label>
        </div><p class="danger-t small" role="alert" data-time-error></p>`,
      foot:html`<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Set time</button>`,
      onSubmit:({start,end},form)=>{
        const prev=b.rows[index-1],next=b.rows[index+1];
        const error=!isTime(start) || !isTime(end) || start>=end ? 'Choose an end time after the start.'
          : prev && start<prev.end ? 'The previous lesson ends at '+prev.end+'.'
          : next && end>next.start ? 'The next lesson starts at '+next.start+'.' : '';
        if(error){$('[data-time-error]',form).textContent=error;return false;}
        Object.assign(row,{start,end});
        draw();
      }
    });
  };

  /* saved lessons keep their identity, so changes made to single days stay with them */
  function save() {
    const { day, rows } = b;
    while (rows.length && !rows.at(-1).subjectId && !rows.at(-1).fresh) rows.pop();
    commit(s => {
      const keep = new Set(rows.filter(r => r.id).map(r => r.id));
      s.lessons = s.lessons.filter(l => l.day !== day || keep.has(l.id));
      for (const r of rows) {
        let id = r.subjectId;
        if (r.fresh) { const same = s.subjects.find(x => normName(x.name) === normName(r.fresh.name)); if (same) id = same.id; else { id = uid(); s.subjects.push({ ...r.fresh, id }); } }
        const old = r.id && byId(s.lessons, r.id);
        if (!id) { if (old) s.lessons = s.lessons.filter(l => l !== old); continue; }
        const data = { day, subjectId: id, start: r.start, end: r.end, room: r.room.trim() };
        if (old) Object.assign(old, data); else s.lessons.push({ id: uid(), ...data });
      }
      s.settings.freeDays = (s.settings.freeDays || []).filter(x => x !== day).concat(rows.length ? [] : [day]);
    });
    b = null;
  }

  ACT['b-add'] = el => {
    if (!b) return;
    const [start, end] = slot(b.rows), name = el.dataset.name;
    b.rows.push({ key: uid(), subjectId: el.dataset.id || '', fresh: name ? (b.rows.find(r => r.fresh?.name === name)?.fresh || subjectFromName(name, state.subjects.length + b.rows.length)) : null, room: (el.dataset.id && lastRoom(el.dataset.id)) || '', start, end });
    draw();
  };
  const lastRoom = id => state.lessons.find(l => l.subjectId === id && l.room)?.room || subjectOf(id)?.room || '';
  ACT['b-drop'] = el => { const times = b.rows.map(r => [r.start, r.end]); b.rows = b.rows.filter(r => r.key !== el.dataset.id); b.rows.forEach((r, i) => { [r.start, r.end] = times[i]; }); draw(); };
  ACT['b-up'] = el => { const i = b.rows.findIndex(r => r.key === el.dataset.id); if (i < 1) return; const x = b.rows.splice(i, 1)[0]; b.rows.splice(i - 1, 0, x); retime(b.rows); draw(); };
  ON.input['b-room'] = el => { const r = b?.rows.find(x => x.key === el.dataset.id); if (r) r.room = el.value; };
  ACT['b-other'] = () => openModal({
    title: 'Another subject', cls: 'narrow',
    body: html`<label class="field"><span>What is it called?</span><input class="input" name="name" maxlength="60" required autofocus></label>`,
    foot: html`<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Add</button>`,
    onSubmit: d => {
      const name = d.name.trim().replace(/\s+/g, ' '); if (!name || !b) return false;
      const same = state.subjects.find(s => normName(s.name) === normName(name)), [start, end] = slot(b.rows);
      b.rows.push({ key: uid(), subjectId: same ? same.id : '', fresh: same ? null : { ...subjectFromName(name, state.subjects.length + b.rows.length), name: cap(name) }, room: '', start, end }); draw();
    },
  });
  function openDay(day) {
    b = { day, rows:rowsOf(day) };
    openModal({
      title: `Every ${wdName(day, 'long')}`,
      body: html`<div id="builder">${body()}</div>`,
      foot: html`<button type="button" class="btn quiet left" data-act="bells">Bell times</button><button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Save</button>`,
      onMount:draw,
      onSubmit: (d,form) => {
        const bad=b.rows.find((r,i)=>!isTime(r.start) || !isTime(r.end) || r.start>=r.end || (i && r.start<b.rows[i-1].end));
        if(bad){
          toast('Check the lesson times before saving. Two lessons overlap.');
          const control=$$('[data-act="b-time"]',form).find(el=>el.dataset.id===bad.key);
          control?.focus();
          return false;
        }
        save();toastUndo(wdName(day,'long')+' saved');
      },
      onClose: () => { b = null; },
    });
  }
  /* weekdays that still have no answer, starting with the next one */
  const unset = () => (state.settings.noTimetable ? [] : [1, 2, 3, 4, 5].filter(Plan.unknownDay));
  /* the next school day, when its lessons are not written down yet */
  function ask(from = todayStr()) {
    const date = Plan.targetDay(from), day = dow(date);
    return unset().includes(day) ? { day, date } : null;
  }
  /* the bells changed while a day was being built: its lessons ring at the new times */
  function rebell(old, now) { if (!b) return; for (const r of b.rows) { const i = old.findIndex(x => x[0] === r.start && x[1] === r.end); if (i >= 0 && now[i]) [r.start, r.end] = now[i]; } draw(); }
  return { openDay, unset, ask, rowsOf, rebell, reset() { b = null; } };
})();
const openDay = Builder.openDay;
ACT['open-day'] = el => openDay(+el.dataset.day);

/* ── bell times ── */
ACT.bells = () => openBells();
function openBells() {
  let rows = currentBells().map(x => [...x]);
  const old = rows.map(x => [...x]);
  const body = () => html`${rows.map((r, i) => html`<div class="bell" data-key="bell-${i}"><span class="lesson-n">${i + 1}</span>
      <input type="time" class="input num" value="${r[0]}" data-i="${i}" data-f="0" aria-label="Lesson ${i + 1} starts"><span class="soft">to</span>
      <input type="time" class="input num" value="${r[1]}" data-i="${i}" data-f="1" aria-label="Lesson ${i + 1} ends">
      <button type="button" class="btn icon quiet sm" data-bell-del="${i}" aria-label="Remove lesson ${i + 1}" ${rows.length > 1 ? '' : raw('disabled')}>${icon('x', 18)}</button></div>`)}
    <button type="button" class="btn quiet sm" data-bell-add>${icon('plus', 16)}One more lesson</button>`;
  openModal({
    title: 'Bell times', cls: 'narrow',
    body: html`<div class="bell-fill"><label class="field"><span>First at</span><input type="time" class="input num" id="bf-start" value="${rows[0][0]}"></label>
        <label class="field"><span>Lesson, min</span><input type="number" class="input num" id="bf-len" inputmode="numeric" min="20" max="120" value="${toMin(rows[0][1]) - toMin(rows[0][0])}"></label>
        <label class="field"><span>Break, min</span><input type="number" class="input num" id="bf-gap" inputmode="numeric" min="0" max="60" value="${rows[1] ? Math.max(0, toMin(rows[1][0]) - toMin(rows[0][1])) : 10}"></label>
        <button type="button" class="btn" data-bell-fill>Fill in</button></div>
      <div id="bells">${body()}</div><p class="danger-t small" id="bell-err" role="alert"></p>`,
    foot: html`<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Save</button>`,
    onMount: scrim => {
      const box = scrim.querySelector('#bells'), draw = () => morph(box, body()), v = id => scrim.querySelector(id).value;
      const next = () => { const l = rows.at(-1), m = Math.min(1390, toMin(l[1]) + 10); return [fromMin(m), fromMin(m + toMin(l[1]) - toMin(l[0]))]; };
      box.addEventListener('input', e => { const { i, f } = e.target.dataset; if (i != null) rows[+i][+f] = e.target.value; });
      scrim.addEventListener('click', e => {
        const del = e.target.closest('[data-bell-del]');
        if (del) { rows.splice(+del.dataset.bellDel, 1); draw(); }
        else if (e.target.closest('[data-bell-add]')) { rows.push(next()); draw(); }
        else if (e.target.closest('[data-bell-fill]') && isTime(v('#bf-start'))) {
          const len = clamp(+v('#bf-len') || 45, 10, 180), gap = clamp(+v('#bf-gap') || 0, 0, 120); let m = toMin(v('#bf-start'));
          rows = rows.map(() => { const r = [fromMin(m), fromMin(m + len)]; m += len + gap; return r; }); draw();
        }
      });
    },
    onSubmit: (d, form) => {
      rows.sort((x, y) => x[0].localeCompare(y[0]));
      const bad = rows.findIndex((r, i) => !isTime(r[0]) || !isTime(r[1]) || r[0] >= r[1] || (i && r[0] < rows[i - 1][1]));
      if (bad >= 0) { form.querySelector('#bell-err').textContent = `Lesson ${bad + 1} has to end after it starts, and start after lesson ${bad || 1} ends.`; return false; }
      /* lessons that rang with the old bell move with it */
      const lessons=state.lessons.map(l=>{
        const i=old.findIndex(x=>x[0]===l.start && x[1]===l.end);
        return i>=0 && rows[i] ? {...l,start:rows[i][0],end:rows[i][1]} : l;
      });
      for(const day of new Set(lessons.map(l=>l.day))) {
        const periods=lessons.filter(l=>l.day===day).sort((a,b)=>a.start.localeCompare(b.start));
        if(periods.some((l,i)=>i && periods[i-1].end>l.start)){
          form.querySelector('#bell-err').textContent='These bells would overlap another lesson on '+wdName(day,'long')+'. Adjust its time first.';
          return false;
        }
      }
      commit(s => { s.lessons=lessons; s.settings.bells=rows; });
      Builder.rebell(old, rows);
      toastUndo('Bell times saved');
    },
  });
}

/* ── a subject ── */
function openSubjectModal(id) {
  const s = typeof id === 'object' ? id : subjectOf(id), used = new Set(state.subjects.map(x => x.color));
  const x = s || { name: '', color: PALETTE.find(c => !used.has(c)) || PALETTE[state.subjects.length % PALETTE.length], icon: '', teacher: '', room: '' };
  const colours = ['Violet', 'Blue', 'Turquoise', 'Green', 'Lime', 'Gold', 'Orange', 'Coral', 'Pink', 'Purple', 'Slate', 'Brown'];
  openModal({
    title: s ? 'Edit subject' : 'New subject',
    body: html`<label class="field"><span>Name</span><input class="input" name="name" maxlength="60" value="${x.name}" ${s ? '' : raw('autofocus')}></label>
      <div class="fields"><label class="field"><span>Teacher</span><input class="input" name="teacher" maxlength="80" value="${x.teacher || ''}"></label>
        <label class="field"><span>Room</span><input class="input" name="room" maxlength="40" value="${x.room || ''}"></label></div>
      <fieldset class="field"><span>Colour</span><div class="swatches">${PALETTE.map((c, i) => html`<label class="swatch" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === x.color ? raw('checked') : ''} aria-label="${colours[i]}"><i></i></label>`)}</div></fieldset>
      <fieldset class="field"><span>Picture</span><div class="swatches">${SUBJECT_ICONS.map(i => html`<label class="swatch pic"><input type="radio" name="icon" value="${i}" ${i === x.icon ? raw('checked') : ''} aria-label="${i}"><i>${icon(i, 20)}</i></label>`)}</div></fieldset>`,
    foot: html`${s ? html`<button type="button" class="btn danger left" data-del>Delete</button>` : ''}<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Save</button>`,
    onMount: (scrim, entry) => scrim.addEventListener('click', e => { if (e.target.closest('[data-del]')) { closeModal(entry); removeSubject(s.id); } }),
    onSubmit: (d, form) => {
      const name = d.name.trim().replace(/\s+/g, ' '); if (!name) { form.elements.name.focus(); return false; }
      const twin = state.subjects.find(y => y.id !== s?.id && normName(y.name) === normName(name));
      if (twin) { toast(`You already have ${twin.name}`, { kind: 'danger' }); return false; }
      const data = { name, color: d.color || x.color, icon: d.icon || x.icon || guessSubjectIcon(name), teacher: d.teacher.trim(), room: d.room.trim() };
      commit(st => { if (s) Object.assign(byId(st.subjects, s.id), data, name !== s.name ? { shortName: '' } : {}); else st.subjects.push({ id: uid(), ...data }); });
    },
  });
}
ACT['edit-subject'] = el => openSubjectModal(el.dataset.id);
ACT['new-subject'] = () => openSubjectModal();
/* its homework, tests, cards and notes stay, without a subject; its lessons and marks go with it */
function removeSubject(id) {
  const s = subjectOf(id); if (!s) return;
  const n = state.grades.filter(g => g.subjectId === id).length, l = state.lessons.filter(x => x.subjectId === id).length;
  const go2 = () => {
    commit(st => {
      st.subjects = st.subjects.filter(x => x.id !== id);
      for (const k of ['lessons', 'grades', 'bagItems']) st[k] = st[k].filter(x => x.subjectId !== id);
      if (st.timer.subjectId === id) st.timer.subjectId = '';
      delete st.termMarks[id]; delete st.goals[id];
      for (const d of Object.keys(st.changes)) { for (const k of Object.keys(st.changes[d])) if (st.changes[d][k] === id) delete st.changes[d][k]; if (!Object.keys(st.changes[d]).length) delete st.changes[d]; }
      for (const k of ['tasks', 'events', 'exams', 'projects', 'notes', 'decks', 'sessions', 'resources']) st[k].forEach(x => { if (x.subjectId === id) x.subjectId = ''; });
    });
    if (route.arg.includes(id)) go(route.view);
    toastUndo(`${s.name} deleted`);
  };
  if (!n && !l) return go2();
  const lost = [l && nt(l, 'weekly lesson', 'weekly lessons'), n && nt(n, 'mark', 'marks')].filter(Boolean).join(' and ');
  confirmModal(`Delete ${s.name}?`, `This also deletes its ${lost}. Its homework, tests, cards and notes stay, without a subject.`, 'Delete', go2);
}

/* ── the whole week in one go ── */
ACT['paste-timetable'] = () => openTimetablePaste();
function openTimetablePaste() {
  let plan = null;
  openModal({
    title: 'Paste a timetable', cls: 'wide',
    body: html`<label class="field"><span>One line for each day</span><textarea class="input" name="tt" rows="7" spellcheck="false" autofocus placeholder="Mon: Algebra, Tajik, Physics (310), English&#10;Tue: Geometry, Russian, Chemistry"></textarea>
        <small>Start with the day, then the lessons in order. A dash is a free period, brackets hold the room.</small></label>
      <div id="tp" aria-live="polite"></div>`,
    foot: html`<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary" id="tp-save" disabled>Save timetable</button>`,
    onMount: scrim => {
      const tt = scrim.querySelector('[name=tt]'), save = scrim.querySelector('#tp-save'), out = scrim.querySelector('#tp');
      const draw = () => {
        const p = parseTimetable(tt.value), bells = currentBells();
        plan = p.order.map(day => ({ day, items: p.days[day].map((x, i) => x && { ...x, subject: findSubjectByName(x.name), time: periodTime(bells, i) }) })).filter(d => d.items.some(Boolean));
        save.disabled = !plan.length;
        morph(out, html`${plan.map(d => html`<p class="tp-day" data-key="tp-${d.day}"><b>${wdName(d.day, 'long')}</b><span>${d.items.map(x => (x ? (x.subject ? x.subject.name : x.name) : '–')).join(', ')}</span></p>`)}
          ${plan.some(d => state.lessons.some(l => l.day === d.day)) ? html`<p class="small soft">These days replace the lessons you have on them now.</p>` : ''}`);
      };
      tt.addEventListener('input', draw);
    },
    onSubmit: () => {
      if (!plan?.length) return false;
      commit(s => {
        const made = new Map();
        for (const { day, items } of plan) {
          s.lessons = s.lessons.filter(l => l.day !== day);
          for (const x of items) {
            if (!x) continue;
            let sub = x.subject || made.get(normName(x.name));
            if (!sub) { sub = subjectFromName(x.name, s.subjects.length); s.subjects.push(sub); made.set(normName(x.name), sub); }
            s.lessons.push({ id: uid(), subjectId: sub.id, day, start: x.time[0], end: x.time[1], room: x.room });
          }
        }
        s.settings.freeDays = (s.settings.freeDays || []).filter(d => !plan.some(x => x.day === d));
      });
      Builder.reset(); toastUndo('Timetable saved');
    },
  });
}
