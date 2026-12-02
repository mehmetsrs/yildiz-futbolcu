import { defineConfig, type Plugin } from 'vite';

/**
 * Derleme sonunda tüm çıktı dosyalarını önbelleğe alan bir Service Worker üretir.
 * İlk açılıştan sonra oyun %100 internetsiz çalışır (PWA). Capacitor/Electron
 * paketlemesinde dosyalar zaten yerel olduğundan SW'ye ihtiyaç duyulmaz.
 */
function offlineServiceWorker(): Plugin {
  return {
    name: 'offline-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const assets = ['./', './index.html', './manifest.webmanifest', './icon.svg', ...files.map((f) => './' + f)];
      const version = Date.now().toString(36);
      const sw = `const CACHE='nss-kariyer-${version}';
const ASSETS=${JSON.stringify([...new Set(assets)])};
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).then(res=>{const copy=res.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));return res;}).catch(()=>caches.match('./index.html'))));});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [offlineServiceWorker()],
  build: { target: 'es2020', sourcemap: false, chunkSizeWarningLimit: 1500 },
  test: { environment: 'node' },
} as any);
