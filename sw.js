// 호주 여행 영어 도우미 - 오프라인 모드 (Service Worker)
// 앱 화면(HTML)과 아이콘/매니페스트를 캐시해서 인터넷이 끊겨도 앱이 바로 열리게 합니다.
// 번역 API(Google Translate / MyMemory)와 읽어주기(TTS) 같은 외부 요청은 캐시하지 않고 그대로 둡니다.

const CACHE_PREFIX = 'aus-trip-english-';
const CACHE_NAME = CACHE_PREFIX + 'v4';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

// 설치: 앱 화면과 기본 파일을 미리 받아 캐시에 저장하고, 새 버전으로 바로 전환
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

// 활성화: 예전 캐시 정리 후 바로 페이지를 제어
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

function isAppScope(url) {
  const scope = new URL(self.registration.scope);
  return url.origin === scope.origin && url.pathname.startsWith(scope.pathname);
}

function isHtmlRequest(request, url) {
  if (request.mode === 'navigate') return true;
  const path = url.pathname;
  return path.endsWith('/') || path.endsWith('.html');
}

function fetchWithTimeout(request, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

// HTML/화면: 네트워크 우선, 실패하거나 너무 느리면 캐시로 대체
async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetchWithTimeout(request, 6000);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (e) {
    const cached =
      (await cache.match(request, { ignoreSearch: true })) ||
      (await cache.match('./index.html')) ||
      (await cache.match('./'));
    if (cached) return cached;
    return new Response(
      '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>호주 여행 영어 도우미</title></head><body style="font-family:sans-serif;padding:24px;text-align:center;color:#1b2a3a"><h1>🇦🇺 호주 여행 영어 도우미</h1><p>인터넷이 끊겨 있고 저장된 화면도 없어요.<br>인터넷에 한 번 연결한 뒤 다시 열어 주세요.</p></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

// 아이콘·매니페스트 등 고정 파일: 캐시 우선, 없으면 네트워크
async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (e) {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 외부 번역 API(Google Translate, MyMemory), TTS 등은 가로채지 않음 (실시간 번역 유지)
  if (url.origin !== self.location.origin) return;
  // 이 앱 범위 밖의 요청도 그대로 둠
  if (!isAppScope(url)) return;
  // Service Worker 파일 자체는 캐시하지 않음
  if (url.pathname.endsWith('/sw.js')) return;

  if (isHtmlRequest(request, url)) {
    event.respondWith(networkFirst(request));
  } else {
    event.respondWith(cacheFirst(request));
  }
});
