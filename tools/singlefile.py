"""dist/ çıktısını tek, çift tıklanınca açılan bir HTML dosyasına gömer (Node.js gerekmez)."""
import base64, re, sys, pathlib
d = pathlib.Path('dist')
html = (d / 'index.html').read_text(encoding='utf-8')
js = next((d / 'assets').glob('*.js')).read_text(encoding='utf-8').replace('</script', '<\\/script')
css = next((d / 'assets').glob('*.css')).read_text(encoding='utf-8')
icon = base64.b64encode((d / 'icon.svg').read_bytes()).decode()
html = re.sub(r'\s*<link rel="manifest"[^>]*>', '', html)
html = re.sub(r'<link rel="icon"[^>]*>', f'<link rel="icon" href="data:image/svg+xml;base64,{icon}" />', html)
html = re.sub(r'<link rel="stylesheet"[^>]*>', lambda m: f'<style>{css}</style>', html)
html = re.sub(r'<script type="module" crossorigin src="[^"]*"></script>', lambda m: f'<script type="module">{js}</script>', html)
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'YildizFutbolcu.html')
out.write_text(html, encoding='utf-8')
print(out, out.stat().st_size)
