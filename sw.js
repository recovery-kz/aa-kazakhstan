// Service worker АА Казахстана: офлайн-режим без риска «вечной перезагрузки».
//
// Правила, которые защищают от повторения старой проблемы:
//  1. Service worker НИКОГДА не перезагружает страницу и не шлёт команд на перезагрузку.
//  2. Код и данные (HTML, JS, CSS, JSON) — «сначала сеть»: при интернете человек всегда
//     получает свежую версию, кэш используется только без сети или при очень медленной сети.
//  3. Картинки — «сначала кэш»: они не меняются, а грузятся дольше всего.
//  4. Чужие сайты (Zoom, 2ГИС, Kaspi, статистика) не трогаем вообще.
//
// При выпуске новой версии достаточно поменять CACHE_VERSION — старый кэш удалится сам.
const CACHE_VERSION = 'aa-kaz-v4.0f';
const CACHE_NAME = `${CACHE_VERSION}-app`;
const IMAGE_CACHE = `${CACHE_VERSION}-images`;
const NETWORK_TIMEOUT_MS = 4000;

const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=40f',
  './holiday.css',
  './holiday.js',
  './assets/royal.png', './assets/velvet.png', './awards.js?v=royal2', './awards.css?v=31', './background.js?v=push40d',
  './preview-map.js?v=1', './app.js?v=40f',
  './i18n.js',
  './features-text.js',
  './principles.js',
  './schedule.js',
  './groups.json',
  './books.json',
  './news.json',
  './manifest.json',
  './version.json',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/app-icon-192.png',
  './assets/app-icon-512.png',
  './assets/aa-logo-splash.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // По одному файлу: если какой-то не загрузился, остальные всё равно попадут в кэш.
    await Promise.all(APP_SHELL.map(url => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})));
    const month = String(new Date().getMonth() + 1).padStart(2, '0');
    await cache.add(new Request(`./reflections/${month}.json`, { cache: 'reload' })).catch(() => {});
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== CACHE_NAME && key !== IMAGE_CACHE && key !== 'reminder-locale').map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

function isImage(url) {
  return /\.(png|jpe?g|webp|gif|svg|ico)$/i.test(url.pathname);
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const network = fetch(request).then(response => {
    if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
    return response;
  });
  const timeout = new Promise(resolve => setTimeout(resolve, NETWORK_TIMEOUT_MS, null));
  try {
    const fast = await Promise.race([network, timeout]);
    if (fast) return fast;
  } catch (error) { /* нет сети — берём из кэша ниже */ }
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  if (request.mode === 'navigate') {
    const shell = await cache.match('./index.html', { ignoreSearch: true }) || await cache.match('./', { ignoreSearch: true });
    if (shell) return shell;
  }
  return network; // кэша нет — ждём сеть до конца (или честную ошибку)
}

async function cacheFirst(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;
  event.respondWith(isImage(url) ? cacheFirst(request) : networkFirst(request));
});

self.addEventListener('push',event=>{
  event.waitUntil((async()=>{
  let cache,lang=event.data?.text();
  try{
    cache=await caches.open('reminder-locale');
    lang=lang || await (await cache.match('./reminder-language'))?.text();
  }catch{ /* still display the default alert */ }
  let kind='scheduled';
  try{
    const plan=await (await cache.match('./reminder-plan'))?.json();
    if(plan?.topics){
      const sub=await self.registration.pushManager.getSubscription();
      const subscription={endpoint:sub.endpoint,keys:{auth:sub.toJSON().keys.auth}};
      const result=await fetch('https://royal-reminders.shipulin-s-a-328.workers.dev/status',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({subscription}),signal:AbortSignal.timeout(2500)});
      if(result.ok)kind=(await result.json()).kind||kind;
    }
    if(kind==='scheduled'&&plan?.local){
      const at=Object.keys(plan.local).map(Number).filter(n=>n<=Date.now() && n>Date.now()-300000).sort((a,b)=>b-a)[0];
      if(at)kind=plan.local[at];
    }
  }catch{ /* Offline fallback stays neutral */ }
  const strings={
    ru:{morning:'Время для ежедневного чтения',evening:'Подведите итоги дня',award:'Сегодня важная дата',news:'Вышла новая публикация',event:'Опубликовано новое мероприятие',version:'Доступна новая версия приложения'},
    kz:{morning:'Күнделікті оқу уақыты',evening:'Күнді қорытындылаңыз',award:'Бүгін маңызды күн',news:'Жаңа жазба шықты',event:'Жаңа іс-шара жарияланды',version:'Қолданбаның жаңа нұсқасы шықты'},
    en:{morning:'Time for your daily reading',evening:'Time to review your day',award:'An important day for you',news:'A new post is available',event:'A new event was announced',version:'A new app version is available'}
  };
  const [title,body]=({
    en:['Reminder','You have a scheduled event.'],
    kz:['Еске салу','Жоспарланған іс-шараңыз бар.'],
    ru:['Напоминание','У вас запланировано событие.']
  })[lang]||['Напоминание','У вас запланировано событие.'];
  let ok=false;
  try{
    await self.registration.showNotification(title,{body:strings[lang]?.[kind]||body,tag:'reminder-'+kind,renotify:true,data:{kind}});
    ok=true;
  }finally{
    if(cache)await cache.put('./push-receipt',new Response(JSON.stringify({at:Date.now(),ok})));
  }
  })());
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const tabs=await clients.matchAll({type:'window'});
    const kind=event.notification.data?.kind;
    const url=new URL(self.registration.scope);
    if(['morning','evening','award','news','event','version'].includes(kind))url.searchParams.set('reminder',kind);
    if(tabs.length){
      tabs[0].postMessage({type:'open-reminder',kind});
      return tabs[0].focus();
    }
    return clients.openWindow(url.href);
  })());
});
