/* Studyspace Orbit — versioned offline app shell. */
const CACHE = 'studyspace-orbit-v38';
const ASSETS = [
  'index.html', 'manifest.webmanifest',
  'css/app.css', 'css/views.css', 'css/today-update.css', 'css/exams-update.css', 'css/card-practice.css', 'css/diary-week.css', 'css/grade-plan.css',
  'js/util.js', 'js/i18n.js', 'js/icons.js', 'js/store.js', 'js/ui.js', 'js/filebackup.js', 'js/sync.js', 'js/nlp.js', 'js/srs.js', 'js/sound.js', 'js/timer.js',
  'js/views/today.js', 'js/views/tasks.js', 'js/views/calendar.js', 'js/views/diary.js', 'js/views/focus.js', 'js/views/cards.js', 'js/views/exams.js',
  'js/views/grades.js', 'js/views/subjects.js', 'js/views/insights.js', 'js/views/settings.js', 'js/views/edupage.js',
  'js/demo.js', 'js/importer.js', 'js/edupage-import.js', 'js/onboarding.js', 'js/app.js',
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
