# Builds the website (site/): index.html with the game code as a separate, minified, cached file loaded after the
# first paint, the app manifest, the service worker and the icons. The single-file build (build.py) stays for tests.
import os, subprocess, hashlib, json, pathlib, re, shutil
root = pathlib.Path(__file__).resolve().parent.parent
os.chdir(root)
env = dict(os.environ, OUT='/tmp/pt-single.html'); subprocess.run(['python3', 'build.py'], check=True, env=env, stdout=subprocess.DEVNULL)
html = pathlib.Path('/tmp/pt-single.html').read_text()
i = html.rindex('<script>\n'); j = html.rindex('</script>')
head, js, tail = html[:i], html[i + len('<script>\n'):j], html[j + len('</script>'):]
js += """
// installable app + faster reopening (not inside bot frames, only on the real site)
try { if ('serviceWorker' in navigator && location.protocol === 'https:' && !(typeof BOTMODE !== 'undefined' && BOTMODE)) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {})); } catch {}
"""
esb = os.environ.get('ESBUILD') or str(root / 'test/node_modules/.bin/esbuild')
mini = subprocess.run([esb, '--minify', '--loader=js', '--target=es2020', '--charset=utf8', '--legal-comments=none'], input=js.encode(), capture_output=True, check=True).stdout
h = hashlib.sha256(mini).hexdigest()[:10]
out = pathlib.Path('site'); shutil.rmtree(out, ignore_errors=True); (out / 'assets').mkdir(parents=True)
(out / f'app.{h}.js').write_bytes(mini)
head = head.replace('<script src="https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js"></script>', '<script src="https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js" defer></script>')
(out / 'index.html').write_text(head + f'<script src="app.{h}.js" defer></script>' + tail)
for f in pathlib.Path('assets').glob('*.png'): shutil.copy(f, out / 'assets' / f.name)
(out / 'manifest.webmanifest').write_text(json.dumps({
  'name': 'Proxy Table', 'short_name': 'Proxy Table', 'description': 'Playtest Commander decks with friends or bots.',
  'start_url': './', 'scope': './', 'display': 'standalone', 'orientation': 'any', 'background_color': '#0b1210', 'theme_color': '#0b1210',
  'icons': [{'src': 'assets/icon-192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any maskable'},
            {'src': 'assets/icon-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any maskable'}]}, indent=1))
(out / 'sw.js').write_text(pathlib.Path('tools/sw.js').read_text().replace('__VERSION__', h))
print('site built:', f'app.{h}.js', len(mini), 'bytes (was', len(js.encode()), ')')
