/* Studyspace Orbit — versioned offline app shell. */
const CACHE = 'studyspace-orbit-v50';
const ASSETS = [
  'index.html', 'manifest.webmanifest',
  'css/app.css', 'css/views.css', 'css/today-update.css', 'css/exams-update.css', 'css/card-practice.css', 'css/diary-week.css', 'css/grade-plan.css',
  'css/orbit.css', 'css/planning.css', 'css/learning.css', 'css/progress.css',
  'css/workspace.css', 'css/capture.css', 'css/organize.css', 'css/quiz.css', 'css/notebook.css', 'icons/study-desk.svg',
  'css/month.css', 'css/focus-space.css', 'css/campus.css', 'css/studio.css',
  'css/observatory.css', 'css/observatory-focus.css', 'css/observatory-cards.css', 'css/observatory-progress.css', 'css/observatory-gaps.css',
  'css/agenda.css', 'css/resume-review.css', 'css/shortcuts.css',
  'icons/aurora.webp', 'icons/satchel.webp', 'icons/summit.webp', 'icons/campus.webp', 'icons/reading-room.webp', 'icons/library.webp',
  'css/welcome.css', 'icons/observatory.webp', 'css/lesson.css', 'css/horizon.css', 'js/views/schoolday.js', 'js/views/queue.js', 'icons/harbour.svg',
  'js/views/bag.js', 'icons/valley.svg',
  'js/views/quiz.js', 'js/views/notes.js',
  'fonts/dm-sans.woff2', 'fonts/dm-sans-ext.woff2', 'icons/twilight.svg',
  'js/util.js', 'js/i18n.js', 'js/icons.js', 'js/store.js', 'js/ui.js', 'js/filebackup.js', 'js/sync.js', 'js/nlp.js', 'js/srs.js', 'js/sound.js', 'js/timer.js',
  'js/views/today.js', 'js/views/tasks.js', 'js/views/calendar.js', 'js/views/diary.js', 'js/views/focus.js', 'js/views/cards.js', 'js/views/exams.js',
  'js/views/grades.js', 'js/views/subjects.js', 'js/views/insights.js', 'js/views/settings.js', 'js/views/edupage.js',
  'js/demo.js', 'js/importer.js', 'js/edupage-import.js', 'js/edupage-alerts.js', 'js/onboarding.js', 'js/app.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable.png',
];
const shellURL = new URL('index.html', self.registration.scope).href;
const shellAssets = new Set(ASSETS.map(file => new URL(file, self.registration.scope).href));

self.addEventListener('install', event => {
  // An installation is usable only after every file in this release is present.
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll([...shellAssets].map(url => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('studyspace-orbit-') && key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const path = url.origin + url.pathname;
  const key = path === self.registration.scope ? shellURL : path;
  if (!shellAssets.has(key)) return;

  // Use one installed release for navigation and its scripts, including ordinary
  // reloads with no network. Workspace data and other requests bypass this cache.
  event.respondWith(caches.open(CACHE).then(async cache => {
    const saved = await cache.match(key, { ignoreVary: true });
    return saved || fetch(req);
  }));
});

self.addEventListener('push', event => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (!data) return;
  const items = [];
  if (Number.isInteger(data.grades) && data.grades > 0) items.push(data.grades === 1 ? '1 new grade' : data.grades + ' new grades');
  if (Number.isInteger(data.homework) && data.homework > 0) items.push(data.homework === 1 ? '1 new science assignment' : data.homework + ' new science assignments');
  if (!items.length) return;
  const view = data.grades && data.homework ? 'edupage' : data.grades ? 'grades' : 'tasks';
  event.waitUntil(self.registration.showNotification('Orbit · EduPage', {
    body: items.join(' and '), tag: 'edupage-' + data.tag, data: {view},
    icon: new URL('icons/icon-192.png', self.registration.scope).href
  }));
});

self.addEventListener('notificationclick', event => {
  if (!event.notification.tag.startsWith('edupage-')) return;
  event.notification.close();
  const view = event.notification.data?.view;
  const url = new URL('index.html#/' + (['grades','tasks'].includes(view) ? view : 'edupage'), self.registration.scope);
  event.waitUntil((async () => {
    for (const client of await self.clients.matchAll({type:'window'})) {
      if (client.url.startsWith(self.registration.scope)) {
        const target = await client.navigate(url.href);
        if (target) return target.focus();
      }
    }
    return self.clients.openWindow(url.href);
  })());
});
