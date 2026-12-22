'use strict';

/* Device sign-in is stored separately from planner data, exports and device sync. */
const edu = { stage: 'check', busy: '', message: '', token: '', school: '', data: null, tab: 'homework', refreshed: '', summary: '', matches: new Map(), currentHomework: new Map() };
const eduGradeNames = 'Algebra, Geometry, Astronomy, Physics, Biology, Chemistry, Russian and Literature';
const EDU_REFRESH_MS = 5 * 60 * 1000;
let eduRefreshTimer = 0, eduNextRead = 0;
const EDU_DEVICE_KEY = STORE_KEY + '.edupage-device';
let eduDeviceId = '', eduGeneration = 0;
const eduLocal = location.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(location.hostname);
const eduPublished = location.origin === 'https://hallimmurodov2-beep.github.io' && location.pathname.startsWith('/studyspace-orbit/');
function eduEndpoint(action) {
  if (eduPublished) return 'https://studyspace-orbit-edupage.vercel.app/api/edupage?action=' + action;
  if (eduLocal) return '/api/edupage/' + action;
  throw new Error('Open the published Studyspace app to connect.');
}
const eduSections = {
  homework: ['Homework', 'Today shows upcoming homework for Physics, Astronomy, Chemistry, Biology, Geometry and Algebra.'],
  grades: ['Grades', `Studyspace imports grades and feedback for ${eduGradeNames}. Choose a subject for any grade the school left unidentified.`],
  attendance: ['Attendance', 'Lesson and whole-day records available from your school.'],
};

async function checkEduConnector() {
  if (edu.stage !== 'check') return;
  edu.stage = 'checking';
  try {
    const res = await fetch(eduEndpoint('status'), { cache: 'no-store', redirect: 'error' });
    const capabilities = await res.json();
    if (!res.ok || capabilities.pilot !== 1) throw new Error();
    if (edu.stage === 'checking') edu.stage = capabilities.workspaceImport === 1 ? 'login' : 'upgrade';
  } catch { if (edu.stage === 'checking') edu.stage = 'unavailable'; }
  requestRender();
}

function eduLogin() {
  return html`<form id="edu-login" data-submit="edu-login" method="post" class="sheet pad ed-panel edu-form" data-key="edu-login">
    <h2>Connect your student account</h2>
    <label class="field"><span>School address</span><input class="input" id="edu-school" inputmode="url" placeholder="school.edupage.org" autocapitalize="none" spellcheck="false" required data-keep></label>
    <label class="field"><span>EduPage username or email</span><input class="input" id="edu-user" autocomplete="username" autocapitalize="none" spellcheck="false" required data-keep></label>
    <label class="field"><span>Password</span><input class="input" id="edu-password" type="password" autocomplete="current-password" required data-keep></label>
    ${eduPublished ? html`<label class="check"><input id="edu-remember" type="checkbox" data-keep> Keep me signed in on this personal device</label>` : ''}
    <p class="small muted">${eduPublished ? 'Studyspace’s hosted connector sends your sign-in details to your school over HTTPS. ' : ''}Signing in saves grades for ${eduGradeNames} and upcoming maths and science homework. Attendance stays here.</p>
    <button class="btn primary" type="submit" ${edu.busy ? raw('disabled') : ''}>Sign in</button>
  </form>`;
}

function eduVerify() {
  return html`<form id="edu-verify" data-submit="edu-verify" method="post" class="sheet pad ed-panel edu-form" data-key="edu-verify">
    <h2 class="h2">Verify your EduPage sign-in</h2>
    <p>Approve the prompt in EduPage, then select Continue. You can also enter a verification code.</p>
    <label class="field"><span>Verification code</span><input class="input" id="edu-code" autocomplete="one-time-code" data-keep></label>
    <div class="ed-actions"><button class="btn primary" ${edu.busy ? raw('disabled') : ''}>Continue</button>
    <button class="btn" type="button" data-act="edu-email">Email me a code</button>
    <button class="btn quiet" type="button" data-act="edu-disconnect">Cancel</button></div>
  </form>`;
}

function eduRecords() {
  const group = edu.data?.[edu.tab];
  let rows = group?.rows || [];
  if (edu.tab === 'homework') rows = rows.filter(row => edu.currentHomework.get(row.id) >= todayStr());
  if (edu.tab === 'grades') rows = rows.filter(row => edu.matches.has(row.id));
  const empty = group?.error || (group ? 'No records returned for this section.' : 'School records have not loaded yet.');
  return html`<div class="ed-actions">
    <span class="small muted grow">${edu.school}${edu.refreshed ? ', updated at ' + edu.refreshed : ''}</span>
    <button class="btn sm" data-act="edu-refresh" ${edu.busy ? raw('disabled') : ''}>${icon('repeat', 15)}Refresh</button>
    <button class="btn sm quiet" data-act="edu-disconnect" ${edu.busy ? raw('disabled') : ''}>Disconnect</button></div>
    ${eduAlertControls()}
    ${edu.summary ? html`<div class="note"><span class="grow">${edu.summary}</span><a class="linkbtn" href="#/today">Today</a><a class="linkbtn" href="#/grades">Grades</a></div>` : ''}
    <div class="seg">${Object.entries(eduSections).map(([id, [label]]) => html`<button class="${edu.tab === id ? 'on' : ''}"
        aria-pressed="${String(edu.tab === id)}" data-act="edu-tab" data-id="${id}">${label}</button>`)}</div>
    <section class="sheet ed-records"><div class="ed-intro"><h2>${eduSections[edu.tab][0]}</h2><p class="small muted">${eduSections[edu.tab][1]}</p></div>
    ${group?.warning ? html`<p class="small" role="status">${group.warning}</p>` : ''}
    ${rows.length ? rows.map(row => html`<article class="set-row edu-record"><div class="grow">
        <div class="small muted">${[(edu.tab === 'grades' ? edu.matches.get(row.id) || 'Subject unknown' : row.subject), isYmd(row.date) && fmtDate(row.date, 'full')].filter(Boolean).join(', ')}</div>
        <h3 class="h3">${row.title}</h3>${row.detail ? html`<p class="small">${row.detail}</p>` : ''}
        ${edu.tab === 'grades' && !edu.matches.get(row.id) ? html`<label class="field"><span>Assign this grade</span>
          <select class="select" data-change="edu-assign" data-id="${row.id}"><option value="">Choose a subject</option>
            ${eduCatalog().filter(([key]) => EDU_GRADES.has(key)).map(([key, name]) => html`<option value="${key}">${name}</option>`)}</select></label>` : ''}</div>
        ${row.value != null && row.value !== '' ? html`<strong>${row.value}</strong>` : ''}</article>`) : html`<p class="muted">${empty}</p>`}</section>`;
}

VIEWS.edupage = { title: 'EduPage', render() {
  let content;
  if (PREVIEW) content = html`<section class="sheet pad ed-panel"><h2>School accounts</h2><p class="soft">Leave the sample planner to connect to your school and import grades or homework.</p></section>`;
  else if (edu.stage === 'login') content = eduLogin();
  else if (edu.stage === 'verify') content = eduVerify();
  else if (edu.stage === 'records') content = eduRecords();
  else if (edu.stage === 'unavailable' && eduPublished) content = html`<section class="sheet pad ed-panel edu-form"><h2 class="h2">EduPage connection unavailable</h2><p>Check your internet connection and try again.</p><button class="btn" data-act="edu-check">Retry connection</button></section>`;
  else if (edu.stage === 'unavailable' || edu.stage === 'upgrade') content = html`<section class="sheet pad ed-panel edu-form"><h2 class="h2">${edu.stage === 'upgrade' ? 'Restart the connector to import records' : 'Open the local connector'}</h2>
    <p>On your computer, close the running Studyspace launcher, then open <b>start-edupage.command</b> on Mac or <b>start-edupage.bat</b> on Windows in the Studyspace folder.</p>
    ${eduLocal ? html`<button class="btn" data-act="edu-check">Check connection</button>` : html`<a class="btn" href="http://localhost:4173/#/edupage">Open local Studyspace</a><p class="small muted">Use Studyspace’s device sync or a workspace backup to bring imported records to this copy.</p>`}</section>`;
  else content = html`<p role="status">Connecting to EduPage…</p>`;
  return html`<div class="page ed-page">
    <a class="back" href="#/settings">${icon('left', 16)}Settings</a>
    <div class="page-head"><h1>EduPage</h1></div>
    <div class="edu-page">
      <p role="status" aria-live="polite" class="note ${edu.busy?'':'warn'}" data-key="ed-status">${edu.busy || edu.message}</p>
      ${content}
    </div></div>`;
}, after() { if (!PREVIEW) { checkEduConnector(); prepareEduAlerts(); } } };

function readEduDevice() {
  try {
    const saved = JSON.parse(localStorage.getItem(EDU_DEVICE_KEY));
    if (saved && typeof saved.id === 'string' && typeof saved.token === 'string' && typeof saved.school === 'string' && saved.id && saved.token) return saved;
  } catch { /* Device storage may be unavailable. */ }
  return null;
}

function forgetEdu(removeDevice = true) {
  if (removeDevice && eduDeviceId) stopEduAlerts(eduDeviceId).catch(() => {});
  if (removeDevice && eduDeviceId && readEduDevice()?.id === eduDeviceId) localStorage.removeItem(EDU_DEVICE_KEY);
  eduGeneration++;
  eduDeviceId = '';
  clearTimeout(eduRefreshTimer);
  eduNextRead = 0;
  Object.assign(edu, { token: '', stage: 'login', data: null, school: '', refreshed: '', tab: 'homework', summary: '', matches: new Map(), currentHomework: new Map() });
}

function restoreEduDevice() {
  if (!eduPublished || !state.profile.onboarded) return;
  const saved = readEduDevice();
  if (eduDeviceId && saved?.id !== eduDeviceId) forgetEdu(false);
  if (!saved) return;
  if (eduDeviceId !== saved.id) {
    forgetEdu(false);
    eduDeviceId = saved.id;
    Object.assign(edu, { school: saved.school, stage: 'records', message: '' });
  }
  edu.token = saved.token;
}

function resumeEduRead() {
  restoreEduDevice();
  if (eduDeviceId && !document.hidden) eduNextRead = 0;
  scheduleEduRead();
}

function scheduleEduRead() {
  clearTimeout(eduRefreshTimer);
  if (!edu.token || edu.stage !== 'records' || edu.busy || document.hidden || navigator.onLine === false) return;
  eduRefreshTimer = setTimeout(() => eduWork('Refreshing EduPage…', fetchEduRecords), Math.max(0, eduNextRead - Date.now()));
}
document.addEventListener('visibilitychange', resumeEduRead);
window.addEventListener('pageshow', e => { if (e.persisted) resumeEduRead(); });
window.addEventListener('online', resumeEduRead);
window.addEventListener('offline', scheduleEduRead);
window.addEventListener('storage', e => {
  if (!eduPublished || (e.key !== EDU_DEVICE_KEY && e.key !== null)) return;
  restoreEduDevice();
  scheduleEduRead();
  requestRender();
});

async function eduCall(action, fields = {}) {
  const generation = eduGeneration, previousToken = edu.token;
  const res = await fetch(eduEndpoint(action), { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json', ...(edu.token ? { Authorization: 'Bearer ' + edu.token } : {}) },
    body: JSON.stringify(fields) });
  const result = await res.json();
  if (action !== 'disconnect' && (generation !== eduGeneration || (eduDeviceId && readEduDevice()?.id !== eduDeviceId))) {
    throw new Error('The EduPage sign-in changed on this device.');
  }
  if (!res.ok) {
    if (res.status === 401 || (res.status === 403 && action === 'verify')) {
      const saved = eduDeviceId && readEduDevice();
      if (saved && saved.token !== previousToken) {
        edu.token = saved.token;
        eduNextRead = 0;
      } else {
        forgetEdu();
        if (action === 'records' && route.view !== 'edupage') toast('Sign in to EduPage again to sync your schoolwork.', { action: 'Sign in', onAction: () => go('edupage') });
      }
    }
    throw new Error(result.error || 'The EduPage connector could not complete the request.');
  }
  if (result.token && action !== 'disconnect') {
    edu.token = result.token;
    delete result.token;
    if (eduPublished && result.remembered && (action === 'login' || action === 'verify' || eduDeviceId)) {
      const saved = eduDeviceId && readEduDevice();
      if (saved && saved.token !== previousToken) edu.token = saved.token;
      else {
        const id = eduDeviceId || crypto.randomUUID();
        try {
          localStorage.setItem(EDU_DEVICE_KEY, JSON.stringify({ id, school: edu.school, token: edu.token }));
          eduDeviceId = id;
        } catch { edu.message = 'Your browser could not save the EduPage sign-in on this device.'; }
      }
    }
  }
  return result;
}

async function eduWork(status, fn) {
  if (edu.busy) return;
  edu.busy = status;
  edu.message = '';
  requestRender();
  try { await fn(); }
  catch (err) { edu.message = err instanceof SyntaxError || err instanceof TypeError ? 'Could not reach the EduPage connector. Check your connection and retry.' : err.message; }
  finally { edu.busy = ''; scheduleEduRead(); requestRender(); }
}

async function fetchEduRecords() {
  edu.stage = 'records';
  edu.busy = 'Reading your school records…';
  requestRender();
  eduNextRead = Date.now() + EDU_REFRESH_MS;
  const alertFields = eduAlertFields();
  const data = await eduCall('records', alertFields);
  if (data.alertsEnabled === false && eduAlertSetting()?.device === alertFields.device && alertFields.device) localStorage.removeItem(EDU_ALERT_KEY);
  applyEduSnapshot(data);
  edu.refreshed = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function applyEduSnapshot(data, assignments) {
  const matches = new Map(), currentHomework = new Map();
  const imported = importEduRecords(data, { assignments, matches, currentHomework });
  Object.assign(edu, { matches, currentHomework });
  edu.data = data;
  const parts = [];
  if (data.grades?.rows) parts.push(nt(imported.grades, 'grade', 'grades'));
  if (data.homework?.rows) parts.push(nt(imported.homework, 'homework task', 'homework tasks'));
  edu.summary = parts.length ? 'Synced ' + parts.join(' and ') + ' to Studyspace' : '';

}

ON.change['edu-assign'] = el => {
  if (!edu.data || !EDU_GRADES.has(el.value) || edu.matches.get(el.dataset.id) !== '') return;
  applyEduSnapshot(edu.data, new Map([[el.dataset.id, el.value]]));
  requestRender();
};

ON.submit['edu-login'] = (form, event) => {
  event.preventDefault();
  eduWork('Signing in to EduPage…', async () => {
    const school = $('#edu-school', form).value.trim();
    edu.school = school;
    const remember = eduPublished && $('#edu-remember', form).checked;
    const attempt = eduCall('login', { school, username: $('#edu-user', form).value, password: $('#edu-password', form).value, ...(remember ? { remember: 'yes' } : {}) });
    $('#edu-password', form).value = '';
    const result = await attempt;
    if (result.verification) edu.stage = 'verify';
    else await fetchEduRecords();
  });
};
ON.submit['edu-verify'] = (form, event) => {
  event.preventDefault();
  eduWork('Verifying sign-in…', async () => {
    const code = $('#edu-code', form).value;
    $('#edu-code', form).value = '';
    await eduCall('verify', { code });
    await fetchEduRecords();
  });
};
ACT['edu-check'] = () => { edu.stage = 'check'; requestRender(); };
ACT['edu-email'] = () => eduWork('Requesting a code…', async () => {
  await eduCall('email');
  edu.message = 'Check your EduPage account email for a code.';
});
ACT['edu-tab'] = el => { edu.tab = el.dataset.id; requestRender(); };
ACT['edu-refresh'] = () => eduWork('Refreshing…', fetchEduRecords);
ACT['edu-disconnect'] = () => eduWork('Disconnecting…', async () => {
  const done = eduCall('disconnect');
  forgetEdu();
  await done;
});
