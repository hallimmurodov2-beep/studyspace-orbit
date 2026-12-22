/* Studyspace. Download a complete release before replacing the offline app.
   This cache contains only files below. School and sync requests bypass it. */
const CACHE = 'studyspace-orbit-v54';
const ASSETS = [
  'index.html', 'manifest.webmanifest',
  'css/base.css', 'css/pages.css', 'css/week.css', 'css/study.css', 'css/grades.css', 'css/edupage.css', 'css/focus.css',
  'fonts/dm-sans.woff2', 'fonts/dm-sans-ext.woff2',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable.png',
  'js/util.js', 'js/i18n.js', 'js/icons.js', 'js/store.js', 'js/ui.js', 'js/filebackup.js', 'js/sync.js',
  'js/nlp.js', 'js/srs.js', 'js/demo.js', 'js/importer.js', 'js/edupage-import.js', 'js/edupage-alerts.js',
  'js/sound.js', 'js/plan.js', 'js/capture.js', 'js/homework.js', 'js/setup.js', 'js/views/home.js', 'js/views/week.js',
  'js/views/study.js', 'js/views/marks.js', 'js/views/edupage.js', 'js/views/options.js', 'js/focus.js', 'js/find.js', 'js/shell.js',
];
const shellURL = new URL('index.html', self.registration.scope).href;
const shellAssets = new Set(ASSETS.map(file => new URL(file, self.registration.scope).href));

async function installShell() {
  const cache = await caches.open(CACHE);
  // addAll is a single transaction. Verify that the host actually serves the
  // matching page, not a previous release or an HTML fallback for a missing file.
  const requests = [...shellAssets].map(url => new Request(url, {cache:'reload', redirect:'error'}));
  await cache.addAll(requests);
  const page = await cache.match(shellURL, {ignoreVary:true});
  const markup = await page.text();
  const dependencies = ASSETS.filter(f => /\.(js|css)$/.test(f));
  if (!dependencies.every(path => markup.includes('"'+path+'"'))) {
    throw new Error('The Studyspace update is still being uploaded.');
  }
  await Promise.all(requests.map(async request => {
    const item = await cache.match(request,{ignoreVary:true});
    if (!item || (request.url !== shellURL && item.headers.get('content-type')?.includes('text/html'))) {
      throw new Error('Missing Studyspace file: ' + request.url);
    }
  }));
  await self.skipWaiting();
}
self.addEventListener('install', event => event.waitUntil(installShell()));

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('studyspace-orbit-') && key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

// Only confirm readiness if this exact release is complete. No planner
// records, school credentials or sync codes enter the offline cache.
async function restoreMissing(cache, urls) {
  // Never mix new files into an older offline app during an update.
  const load = async url => {
    const response = await fetch(url, { cache:'no-store', redirect:'error' });
    if (!response.ok || (url !== shellURL && response.headers.get('content-type')?.includes('text/html'))) throw new Error('Missing app file');
    return response;
  };
  const script = await load(self.location.href);
  if (!(await script.text()).includes("const CACHE = '" + CACHE + "';")) return false;
  const files = await Promise.all(urls.map(load));
  if (urls.includes(shellURL)) {
    const html = await files[urls.indexOf(shellURL)].clone().text();
    if (!ASSETS.filter(f => /\.(js|css)$/.test(f)).every(path => html.includes('"'+path+'"'))) return false;
  }
  await Promise.all(files.map((file,i) => cache.put(urls[i],file)));
  return true;
}
self.addEventListener('message', event => {
  const reply = event.ports[0];
  const repair = event.data === 'studyspace-repair';
  if (!reply || (!repair && event.data !== 'studyspace-offline')) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE), entries = await cache.keys();
      const stored = new Set(entries.map(r => r.url));
      const missing = [...shellAssets].filter(url => !stored.has(url));
      reply.postMessage(!missing.length || (repair && await restoreMissing(cache,missing)));
    } catch { reply.postMessage(false); }
  })());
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
  const view = data.grades && data.homework ? 'edupage' : data.grades ? 'grades' : 'today';
  event.waitUntil(self.registration.showNotification('Studyspace – EduPage', {
    body: items.join(' and '), tag: 'edupage-' + data.tag, data: {view},
    icon: new URL('icons/icon-192.png', self.registration.scope).href
  }));
});

self.addEventListener('notificationclick', event => {
  if (!event.notification.tag.startsWith('edupage-')) return;
  event.notification.close();
  const destination = event.notification.data?.view;
  const view = destination === 'tasks' ? 'today' : destination;
  const url = new URL('index.html#/' + (['grades','today'].includes(view) ? view : 'edupage'), self.registration.scope);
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
