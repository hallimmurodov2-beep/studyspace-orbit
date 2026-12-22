'use strict';

const EDU_ALERT_KEY = STORE_KEY + '.edupage-alerts';
let eduPushSetup = null, eduPushPreparing = false, eduPushFailure = '';
async function prepareEduAlerts() {
  if (!eduPublished || SANDBOX || !eduDeviceId || edu.stage !== 'records' || eduPushSetup || eduPushPreparing || eduPushFailure ||
      !('PushManager' in window) || !('serviceWorker' in navigator) || !('Notification' in window)) return;
  eduPushPreparing = true;
  try {
    const [registration, response] = await Promise.all([navigator.serviceWorker.ready, fetch(eduEndpoint('status'), {cache:'no-store'})]);
    const {pushKey} = await response.json();
    if (!response.ok || !pushKey) throw new Error();
    const key = Uint8Array.from(atob(pushKey.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
    const subscription = await registration.pushManager.getSubscription();
    if (subscription && String(new Uint8Array(subscription.options.applicationServerKey)) !== String(key)) await subscription.unsubscribe();
    eduPushSetup = {registration, key};
  } catch { eduPushFailure = 'Could not prepare phone notifications.'; }
  finally { eduPushPreparing = false; requestRender(); }
}
ACT['edu-alert-retry'] = () => { eduPushFailure = ''; prepareEduAlerts(); };
function eduAlertSetting() {
  try { return JSON.parse(localStorage.getItem(EDU_ALERT_KEY)); } catch { return null; }
}
function eduAlertControls() {
  if (!eduPublished || SANDBOX) return '';
  if (!eduDeviceId) return html`<p class="small muted">For notifications while Studyspace is closed, sign in with Keep me signed in on this device selected.</p>`;
  const setting = eduAlertSetting();
  const on = setting?.device === eduDeviceId && !setting.stopping;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (setting && (setting.stopping || setting.device !== eduDeviceId)) return html`<p class="small muted">Turning off alerts when Studyspace reconnects. <button class="btn sm" data-act="edu-alert-stop">Retry</button></p>`;
  if (!supported && !on) return html`<p class="small muted">For alerts on iPhone, add Studyspace to your Home Screen and open it there. This browser currently has no push notification support.</p>`;
  if (!on && eduPushFailure) return html`<p class="small muted">${eduPushFailure} <button class="btn sm" data-act="edu-alert-retry">Retry</button></p>`;
  if (!on && !eduPushSetup) return html`<p class="small muted">Preparing phone notifications…</p>`;
  return html`<section class="sheet pad ed-panel"><h2 class="h3">EduPage notifications</h2>
    <p class="small muted">${on ? 'Alerts are on for this device.' : 'Allow Studyspace to keep an encrypted school session and check about every ten minutes while the app is closed. Alerts show counts for new grades and upcoming science homework.'}</p>
    <button class="btn sm" data-act="${on ? 'edu-alert-stop' : 'edu-alert-enable'}" ${edu.busy ? raw('disabled') : ''}>${on ? 'Turn off alerts' : 'Enable alerts'}</button></section>`;
}

function eduAlertPrefs() {
  const aliases = {}, subjects = {}, calendar = {};
  for (const [key, name] of eduCatalog()) {
    for (const word of [name, ...(EDU_NAMES[key] || []), ...(SUBJECT_ALIASES[key] || [])]) {
      const code = eduCurriculum(word)?.[0];
      if (code) aliases[normName(word)] = code;
    }
  }
  const courses = new Map();
  for (const s of state.subjects) {
    const code = (eduCurriculum(s.name) || eduCurriculum(s.shortName) || eduCatalog().find(([k]) => s.id === 's_' + k))?.[0];
    if (!code) continue;
    courses.set(s.id, code);
    // School subject IDs are encoded by the importer as UTF-8 hex.
    const prefix = 'edu-' + (edu.data?.accountKey || '') + '-subject-';
    for (const key of s.eduKeys || []) {
      if (!key.startsWith(prefix)) continue;
      const hex = key.slice(prefix.length);
      if (!/^(?:[a-f0-9]{2})+$/.test(hex)) continue;
      const id = new TextDecoder().decode(Uint8Array.from(hex.match(/../g), x => parseInt(x, 16)));
      if (id && id !== '0' && !id.startsWith('course-')) subjects[id] = code;
    }
  }
  const today = todayStr(), weekly = new Set(state.lessons.map(l => l.subjectId));
  for (let offset = -8; offset <= 94; offset++) {
    const day = addDays(today, offset);
    const codes = new Set(lessonsOn(day).filter(l => weekly.has(l.subjectId)).map(l => courses.get(l.subjectId)));
    for (const code of codes) if (EDU_SCIENCE.has(code)) (calendar[code] ||= []).push(day);
  }
  return JSON.stringify({ aliases, subjects, calendar, zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
}

function eduAlertFields() {
  const saved = eduAlertSetting();
  return saved && saved.device === eduDeviceId && !saved.stopping ? { device: saved.device, prefs: eduAlertPrefs() } : {};
}

async function stopEduAlerts(device) {
  const saved = eduAlertSetting();
  if (!device || saved?.device !== device) return;
  localStorage.setItem(EDU_ALERT_KEY, JSON.stringify({device, stopping:true}));
  const browserStop = (async () => {
    const registration = await navigator.serviceWorker?.getRegistration();
    const sub = await registration?.pushManager?.getSubscription();
    if (sub && eduAlertSetting()?.device === device) await sub.unsubscribe();
  })().catch(() => {}); // The server can still remove a device when the browser subscription has expired.
  const response = await fetch(eduEndpoint('alert-stop'), {method:'POST', credentials:'omit', cache:'no-store',
    headers:{'Content-Type':'application/json'}, body:JSON.stringify({device})});
  if (!response.ok) throw new Error('Studyspace will retry turning off alerts when it reconnects.');
  await browserStop;
  if (eduAlertSetting()?.device === device) localStorage.removeItem(EDU_ALERT_KEY);
}
function retryEduAlertStop() {
  const setting = eduAlertSetting();
  if (setting?.stopping && navigator.onLine !== false) stopEduAlerts(setting.device).catch(() => {});
}
window.addEventListener('online', retryEduAlertStop);

ACT['edu-alert-stop'] = () => eduWork('Turning off alerts…', async () => {
  await stopEduAlerts(eduAlertSetting()?.device);
  edu.message = 'EduPage alerts are off.';
});
ACT['edu-alert-enable'] = () => eduWork('Setting up notifications…', async () => {
  const device = eduDeviceId;
  if (!device) throw new Error('Sign in with Keep me signed in on this device selected.');
  if (!eduPushSetup) throw new Error('Phone notifications are still being prepared.');
  // Subscribe in the tap handler so iOS receives the original user activation.
  let subscription;
  try {
    subscription = await eduPushSetup.registration.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:eduPushSetup.key});
  } catch (err) {
    if (err.name === 'NotAllowedError') throw new Error('Allow notifications for Studyspace in your phone settings to receive alerts.');
    throw err;
  }
  const old = eduAlertSetting();
  if (old && (old.stopping || old.device !== device)) throw new Error('Finish turning off the previous alerts and try again.');
  if (device !== eduDeviceId) throw new Error('The EduPage sign-in changed. Try again.');
  localStorage.setItem(EDU_ALERT_KEY, JSON.stringify({device, enrolling:true}));
  try {
    await eduCall('alert-enable', {device, subscription:JSON.stringify(subscription.toJSON()), prefs:eduAlertPrefs()});
    localStorage.setItem(EDU_ALERT_KEY, JSON.stringify({device}));
  } catch (err) {
    await stopEduAlerts(device).catch(() => {});
    throw err;
  }
  edu.message = 'Alerts are on. Existing schoolwork was marked as seen.';
});
