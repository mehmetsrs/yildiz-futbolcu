import './styles.css';
import { app, show } from './ui/app';
import { menuScreen } from './ui/screens/menu';

app.root = document.getElementById('app')!;
show(menuScreen);

// Çevrimdışı: PWA service worker (yalnızca http/https üzerinden sunulduğunda)
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
// Kalıcı depolama izni iste (tarayıcının veriyi silmesini önler)
navigator.storage?.persist?.().catch(() => {});
