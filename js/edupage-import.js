'use strict';

/* EduPage can return a full subject name, a school abbreviation, or a translated
   label. Use exact aliases for the homework allowlist: "Geo" and "Math" are ambiguous. */
const EDU_SCIENCE = new Set(['phy', 'ast', 'che', 'bio', 'geo', 'alg']);
const EDU_GRADES = new Set([...EDU_SCIENCE, 'rus', 'lit']);
const EDU_NAMES = {
  phy: ['phy', 'phys', 'физ', 'физика'], ast: ['astranomy', 'astr', 'astro', 'астр', 'астрономия', 'нуҷум', 'ситорашиносӣ'],
  che: ['chem', 'хим', 'химия', 'кимиё'], bio: ['bio', 'biol', 'биол', 'биология', 'зистшиносӣ'],
  geo: ['geom', 'геом', 'геометрия', 'ҳандаса'], alg: ['alg', 'алг', 'алгебра', 'ҷабр', 'алгебра ва ибтидои анализ'],
  eng: ['английский язык', 'забони англисӣ'], rus: ['rus', 'rus lang', 'russian lang', 'рус яз', 'русский', 'русский язык', 'забони русӣ'],
  lit: ['lit', 'russian literature', 'tajik literature', 'литературное чтение', 'лит чтение', 'лит ра', 'таджикская литература', 'литература', 'русская литература', 'адабиёт', 'адабиёти тоҷик'],
  taj: ['таджикский язык', 'забони тоҷикӣ', 'забони давлатӣ'], inf: ['информатика', 'технологияи иттилоотӣ'],
  geg: ['география', 'география мира', 'ҷуғрофия'], pe: ['физкультура', 'физическая культура', 'тарбияи ҷисмонӣ'],
};
function eduCurriculum(name) {
  const label = normName(name || '').replace(/\s+(?:grade\s+)?\d{1,2}\p{L}?$/u, '');
  return [...DEFAULT_SUBJECTS, ...EXTRA_SUBJECTS].find(([key, en]) =>
    label === normName(en) || EDU_NAMES[key]?.includes(label) ||
    (key !== 'alg' && SUBJECT_ALIASES[key]?.includes(label)));
}

const eduCatalog = () => [...DEFAULT_SUBJECTS, ...EXTRA_SUBJECTS];
function eduTitleCourse(title) {
  // Prefer the longest label at a given position ("Russian literature" is one course).
  const words = normName(title || '').split(' ');
  const found = new Set();
  for (let i = 0; i < words.length; i++) {
    for (let n = Math.min(5, words.length - i); n > 0; n--) {
      const label = words.slice(i, i + n).join(' ');
      const course = eduCurriculum(label);
      if (!course) continue;
      found.add(course[0]); i += n - 1; break;
    }
  }
  return found.size === 1 ? [...found][0] : '';
}
function eduDue(row, subjectId) {
  if (isYmd(row.date)) return row.date;
  return row.nextLesson && isYmd(row.assignedOn) && subjectId ? nextLessonDate(subjectId, row.assignedOn) : '';
}
function expiredEduTask(task, today) {
  if (!task.eduAssignment || task.status === 'done') return false;
  const due = task.eduAssignment.due || task.due;
  return !isYmd(due) || due < today || (isYmd(task.due) && task.due < today);
}
function detachEduBlocks(s, removed) {
  for (const block of s.events) if (removed.has(block.taskId)) block.taskId = '';
}
function clearExpiredEduTasks() {
  const today = todayStr();
  const removed = new Set(state.tasks.filter(task => expiredEduTask(task, today)).map(task => task.id));
  if (removed.size) commit(s => {
    s.tasks = s.tasks.filter(task => !removed.has(task.id));
    detachEduBlocks(s, removed);
  });
}

function eduScore(row, scale) {
  const mark = String(row.mark ?? '').trim().replace(/,/g, '.');
  // In a normal-mark column, a slash separates multiple marks. Points columns use a denominator.
  if (row.markType === '1' && mark.includes('/')) {
    const values = mark.split('/').map(v => v.trim());
    if (!values.every(v => /^\d+(?:\.\d+)?$/.test(v) && +v <= scale)) return { value: null, max: null };
    return { value: sum(values, Number) / values.length, max: scale, eduMultiplicity: values.length };
  }
  const parts = /^(\d+(?:\.\d+)?)\s*(?:(%)|\/\s*(\d+(?:\.\d+)?))?$/.exec(mark);
  if (!parts) return { value: null, max: null };
  const value = Number(parts[1]);
  const max = parts[2] ? 100 : parts[3] ? Number(parts[3]) : row.maximum ?? scale;
  return Number.isFinite(value) && Number.isFinite(max) && max > 0 && value <= max
    ? { value, max } : { value: null, max: null };
}

// An exact, uniquely identifiable manual grade can keep its Orbit ID and links.
// A title is required: two untitled marks on the same day may be separate assessments.
function eduGradeSignature(g) {
  return String(g.title || '').trim() && g.date && g.value != null
    ? JSON.stringify([g.subjectId, g.date, normName(g.title), +g.value, +g.max, g.weight ?? 1]) : '';
}

function importEduRecords(data, { assignments = new Map(), matches = new Map(), currentHomework = new Map() } = {}) {
  const today = todayStr();
  if (!/^[a-f0-9]{32}$/.test(data.accountKey || '')) throw new Error('Restart the EduPage launcher to enable automatic imports.');
  const prefix = 'edu-' + data.accountKey + '-';
  const policy = data.grades?.policy;
  const period = policy && /^\d{4}-Q[1-4]$/.test(policy.id) && isYmd(policy.start) && isYmd(policy.end) &&
    policy.start <= policy.end && Array.isArray(policy.categories) && policy.categories.length &&
    policy.categories.every(c => c.id && c.name && Number.isFinite(c.weight) && c.weight >= 0) ? policy : null;
  const subjects = new Map(state.subjects.map(s => [s.id, s]));
  const tasks = new Map(state.tasks.map(t => [t.id, t]));
  const grades = new Map(state.grades.map(g => [g.id, g]));
  const linkedSubjects = new Map();
  for (const subject of subjects.values()) {
    for (const key of subject.eduKeys || []) linkedSubjects.set(key, subject.id);
  }
  let changed = false;
  function put(map, record) {
    if (sameJSON(map.get(record.id), record)) return;
    map.set(record.id, record);
    changed = true;
  }
  // Keys are also used in hash routes and selectors. Encode every byte to a URL-safe alphabet.
  function recordId(type, remote) {
    const bytes = new TextEncoder().encode(remote);
    return prefix + type + '-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }
  function sourceSubjectKey(row, code) {
    const id = String(row.subjectId || '').trim();
    return recordId('subject', id && id !== '0' ? id : 'course-' + code);
  }
  function localCourse(subject) {
    return subject && (eduCurriculum(subject.name)?.[0] || eduCurriculum(subject.shortName)?.[0] ||
      eduCatalog().find(([k]) => subject.id === 's_' + k)?.[0]);
  }
  function subjectFor(row, catalog) {
    const key = sourceSubjectKey(row, catalog[0]);
    const linked = subjects.get(linkedSubjects.get(key));
    if (linked && (!localCourse(linked) || localCourse(linked) === catalog[0]) &&
        !/^EduPage subject |^Unassigned subject$/.test(linked.name)) return linked;
    const name = catalog[1];
    const list = [...subjects.values()];
    const full = normName(name);
    let subject = list.find(s => normName(s.name) === full);
    if (!subject) subject = subjects.get('s_' + catalog[0]) || list.find(s => eduCurriculum(s.name)?.[0] === catalog[0]);
    if (!subject && eduCurriculum(row.subjectShort)?.[0] === catalog[0]) {
      const labels = [full, normName(row.subjectShort || '')];
      const matches = list.filter(s => {
        if (!s.shortName || !labels.includes(normName(s.shortName))) return false;
        const known = eduCurriculum(s.name);
        return !known || known[0] === catalog[0];
      });
      if (matches.length === 1) subject = matches[0];
    }
    if (!subject) {
      const label = catalog[1];
      subject = { ...subjectFromName(label, subjects.size), name: label, id: key };
    }
    subject = { ...subject, eduKeys: [...(subject.eduKeys || []), key] };
    linkedSubjects.set(key, subject.id);
    put(subjects, subject);
    return subject;
  }

  const linkedGrades = new Map(state.grades.filter(g => g.eduId).map(g => [g.eduId, g]));
  const candidates = groupBy(state.grades.filter(g => !g.eduId), eduGradeSignature);
  const incoming = [];
  const returned = new Set();
  const gradeRows = data.grades?.rows || [];
  const assessmentSubjects = new Map();
  for (const row of gradeRows) {
    if (!row.assessmentId || String(row.assessmentId) === '0' || !row.subjectId || String(row.subjectId) === '0') continue;
    const label = row.subject || row.subjectShort;
    if (!label) continue;
    const key = eduCurriculum(label)?.[0] || 'other';
    const course = assessmentSubjects.get(row.assessmentId);
    assessmentSubjects.set(row.assessmentId, course && course !== key ? 'ambiguous' : key);
  }
  for (const row of gradeRows) {
    if (!row.id) continue;
    const eduId = recordId('grade', row.id);
    returned.add(eduId);
    const linked = linkedGrades.get(eduId);
    const course = eduCurriculum(row.subject) || eduCurriculum(row.subjectShort);
    const realId = row.subjectId && String(row.subjectId) !== '0';
    const known = realId && subjects.get(linkedSubjects.get(sourceSubjectKey(row, '')));
    const unnamed = !row.subject || /^(?:0|general|all subjects|unassigned subject|edupage subject 0)$/i.test(row.subject);
    let code = course?.[0];
    const sameEntry = linked?.date === (row.date || '') && linked?.title === (row.title || 'Grade');
    const manualCourse = assignments.get(row.id) || (sameEntry && linked.eduManualCourse);
    if (!code && unnamed) {
      const assessment = assessmentSubjects.get(row.assessmentId);
      code = localCourse(known) || manualCourse || (assessment === 'ambiguous' ? '' : assessment || eduTitleCourse(row.title));
    }
    if (!EDU_GRADES.has(code)) {
      if (!code && unnamed) matches.set(row.id, '');
      continue;
    }
    const catalog = eduCatalog().find(([k]) => k === code);
    matches.set(row.id, catalog[1]);
    const scale = period && row.markType === '1' ? 10 : linked?.eduScale ?? state.settings.gradeScale;
    const score = eduScore(row, scale);
    incoming.push({
      eduId, eduCourse: code, eduManualCourse: course ? '' : manualCourse || '', subjectId: subjectFor(row, catalog).id, date: row.date || '', title: row.title || 'Grade',
      eduAssessment: row.assessmentId ? recordId('assessment', row.assessmentId) : '',
      eduMark: row.value || '', comment: row.detail || '', ...score,
      eduScale: scale, eduMultiplicity: score.eduMultiplicity || 1,
      eduPeriod: period?.id || '', eduCategory: String(row.categoryId || ''),
      weight: row.weight == null ? 1 : Math.max(0, row.weight),
    });
  }
  const bySignature = groupBy(incoming, eduGradeSignature);
  for (const fields of incoming) {
    const signature = eduGradeSignature(fields);
    const matches = candidates.get(signature);
    const manual = signature && matches?.length === 1 && bySignature.get(signature).length === 1 ? matches[0] : null;
    const old = linkedGrades.get(fields.eduId) || manual;
    put(grades, { id: fields.eduId, kind: 'edupage', ...old, ...fields });
  }
  // EduPage can correct the number of marks on a single assessment. Reconcile only
  // assessments actually returned in this read, retaining history across term switches.
  const assessments = new Set(incoming.map(g => g.eduAssessment).filter(Boolean));
  const seenGrades = new Set(incoming.map(g => g.eduId));
  for (const old of linkedGrades.values()) {
    if (!old.eduId.startsWith(prefix) || seenGrades.has(old.eduId) || !data.grades?.rows) continue;
    if (data.grades.warning && !returned.has(old.eduId) && !assessments.has(old.eduAssessment)) continue;
    const local = subjects.get(old.subjectId);
    const placeholder = local && /^(?:EduPage subject 0|Unassigned subject)$/i.test(local.name);
    const code = old.eduCourse || localCourse(local) || (placeholder && eduTitleCourse(old.title));
    if (!returned.has(old.eduId) && !assessments.has(old.eduAssessment) && EDU_GRADES.has(code)) {
      if (placeholder) {
        const catalog = eduCatalog().find(([key]) => key === code);
        put(grades, { ...old, eduCourse: code, subjectId: subjectFor({}, catalog).id });
      }
      continue;
    }
    if (old.id !== old.eduId) {
      // Older imports could adopt a manually entered mark. Keep its local record.
      const manual = { ...old };
      for (const key of Object.keys(manual)) if (key.startsWith('edu')) delete manual[key];
      put(grades, manual);
    } else {
      grades.delete(old.id);
      changed = true;
    }
  }

  let homework = 0;
  const reclassified = new Set();
  for (const row of data.homework?.rows || []) {
    if (!row.id) continue;
    const id = recordId('homework', row.id);
    const old = tasks.get(id);
    const catalog = eduCurriculum(row.subject) || eduCurriculum(row.subjectShort);
    const prior = catalog && (subjects.get(linkedSubjects.get(sourceSubjectKey(row, catalog[0]))) ||
      [...subjects.values()].find(s => localCourse(s) === catalog[0]));
    const due = eduDue(row, prior?.id);
    if (row.category === 'hw' && EDU_SCIENCE.has(catalog?.[0]) && isYmd(due) && due >= today) currentHomework.set(row.id, due);
    if (!currentHomework.has(row.id)) {
      // Act only on a returned, identified assignment, never on gaps in a rolling window.
      if (old?.eduAssignment && old.status !== 'done' && row.subject && row.category) {
        reclassified.add(id);
        tasks.delete(id);
        changed = true;
      }
      continue;
    }
    const subjectId = subjectFor(row, catalog).id;
    const assignedOn = row.assignedOn || '';
    const school = { title: row.title || 'Homework', due,
      notes: [row.nextLesson && !row.date ? 'Due next lesson.' : '', row.detail].filter(Boolean).join('\n') };
    const task = { ...(old || newTask({ id })), subjectId, assignedOn, eduAssignment: school };
    // Keep the student's planning, completion and any personal edits to the imported text.
    for (const field of Object.keys(school)) {
      if (!old || old[field] === old.eduAssignment?.[field]) task[field] = school[field];
    }
    put(tasks, task);
    homework++;
  }
  for (const task of tasks.values()) {
    if (task.id.startsWith(prefix) && expiredEduTask(task, today)) {
      tasks.delete(task.id); reclassified.add(task.id); changed = true;
    }
  }
  // Drop only an empty, generated placeholder. Manual work and subject settings keep it alive.
  for (const subject of subjects.values()) {
    if (!subject.id.startsWith(prefix + 'subject-') || !/^(EduPage subject 0|Unassigned subject)$/.test(subject.name)) continue;
    const id = subject.id;
    const used = [...grades.values(), ...tasks.values(), ...state.lessons, ...state.events, ...state.exams,
      ...state.notes, ...state.decks, ...state.projects, ...state.sessions].some(x => x.subjectId === id);
    if (!used && !state.goals[id] && !state.termMarks[id] && state.timer.subjectId !== id &&
        !Object.values(state.changes).some(day => Object.values(day).includes(id))) {
      subjects.delete(id); changed = true;
    }
  }
  const newPolicy = period && !sameJSON(byId(state.eduPeriods, period.id), period);
  if (changed || newPolicy) commit(s => {
    if (newPolicy) s.eduPeriods = [...s.eduPeriods.filter(p => p.id !== period.id), period];
    s.subjects = [...subjects.values()];
    s.grades = [...grades.values()];
    s.tasks = [...tasks.values()];
    if (reclassified.size) detachEduBlocks(s, reclassified);
  });
  return { grades: incoming.length, homework };
}
