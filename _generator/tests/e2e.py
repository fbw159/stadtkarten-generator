# Ende-zu-Ende-Test der Oberfläche in Chrome (Playwright). Netzwerk wird nachgebildet:
# Kartenkacheln -> leeres Bild, Overpass -> Testdaten, Nominatim -> feste Treffer.
# Aufruf: python3 tests/e2e.py [dist/index.html]
import json, os, sys, threading, time, zipfile, io, http.server, socketserver, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html'))
OUT = 'out/e2e'
os.makedirs(OUT, exist_ok=True)
FIXTURE = open('tests/fixtures/synth_rostock.json', 'rb').read()
PNG = bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010806000000'
                    '1f15c4890000000d49444154789c63f8cfc0f01f0005040201a3c2a4ad0000000049454e44ae426082')
NOMI = json.dumps([{"lat": "54.0887", "lon": "12.1405", "display_name": "Rostock, Mecklenburg-Vorpommern, Deutschland",
                    "name": "Rostock", "type": "city", "address": {"city": "Rostock", "state": "Mecklenburg-Vorpommern"}}])


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main():
    httpd = serve()
    port = httpd.server_address[1]
    errors, logs = [], []
    stats = {'overpass': 0, 'tiles': 0, 'nominatim': 0}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                                args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = br.new_context(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
        page = ctx.new_page()
        page.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        page.on('pageerror', lambda e: errors.append(str(e)))

        def route(r):
            u = r.request.url
            if 'overpass' in u or 'interpreter' in u:
                stats['overpass'] += 1
                body = r.request.post_data or ''
                stats['query'] = body[:300]
                return r.fulfill(status=200, body=FIXTURE, headers={'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'})
            if 'nominatim' in u:
                stats['nominatim'] += 1
                return r.fulfill(status=200, body=NOMI, headers={'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'})
            if 'tile.openstreetmap' in u or 'geodatenzentrum' in u:
                stats['tiles'] += 1
                return r.fulfill(status=200, body=PNG, headers={'Content-Type': 'image/png'})
            if u.startswith(f'http://127.0.0.1:{port}') or u.startswith('blob:') or u.startswith('data:'):
                return r.continue_()
            stats.setdefault('other', []).append(u)
            return r.abort()
        page.route('**/*', route)
        t0 = time.time()
        page.goto(f'http://127.0.0.1:{port}/index.html')
        page.wait_for_function('window.__app !== undefined', timeout=30000)
        print('geladen in', round(time.time() - t0, 1), 's')
        page.screenshot(path=f'{OUT}/01_start.png')
        # Suche
        page.fill('#q', 'Rostock')
        page.click('#btn-search')
        page.wait_for_selector('#results li[data-i]', timeout=10000)
        page.click('#results li[data-i="0"]')
        # Einstellungen
        page.fill('[data-p="text.bottom"]', '')
        page.click('#btn-coords')
        page.check('[data-p="mount.feet"]')
        page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        page.check('[data-p="marker.enabled"]')
        page.select_option('[data-p="marker.kind"]', 'heart')
        page.click('#btn-marker-center')
        # Markierung etwas verschieben (wie Ziehen auf der Karte)
        page.evaluate("""() => { const a = window.__app; a.S.params.marker.lat = 54.0875; a.S.params.marker.lon = 12.1360; }""")
        page.screenshot(path=f'{OUT}/02_einstellungen.png')
        # Erzeugen
        t1 = time.time()
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig') || document.querySelector('#status').textContent.includes('Fehler')", timeout=240000)
        status = page.inner_text('#status')
        print('Status:', status, '| Dauer', round(time.time() - t1, 1), 's')
        page.wait_for_timeout(800)
        page.screenshot(path=f'{OUT}/03_vorschau_produkt.png')
        page.click('#view-seg button[data-view="plates"]')
        page.wait_for_timeout(600)
        page.screenshot(path=f'{OUT}/04_vorschau_platten.png')
        page.click('#view-seg button[data-view="product"]')
        page.click('#btn-top')
        page.wait_for_timeout(500)
        page.screenshot(path=f'{OUT}/05_draufsicht.png')
        page.click('.tabs button[data-tab="report"]')
        page.wait_for_timeout(300)
        page.screenshot(path=f'{OUT}/06_pruefbericht.png', full_page=True)
        rep_text = page.inner_text('#report')
        # Downloads
        with page.expect_download(timeout=180000) as d1:
            page.click('#dl-3mf')
        p3 = f'{OUT}/{d1.value.suggested_filename}'
        d1.value.save_as(p3)
        with page.expect_download(timeout=180000) as d2:
            page.click('#dl-all')
        pz = f'{OUT}/{d2.value.suggested_filename}'
        d2.value.save_as(pz)
        with page.expect_download(timeout=60000) as d3:
            page.click('#btn-save')
        pj = f'{OUT}/{d3.value.suggested_filename}'
        d3.value.save_as(pj)
        print('Downloads:', os.path.basename(p3), os.path.getsize(p3), '|', os.path.basename(pz), os.path.getsize(pz), '|', os.path.basename(pj), os.path.getsize(pj))
        z = zipfile.ZipFile(pz)
        print('ZIP-Inhalt:', [(i.filename, i.file_size) for i in z.infolist()])
        # Auftrag wieder laden (ohne neuen Datenabruf) und erneut erzeugen
        before = stats['overpass']
        page.click('.tabs button[data-tab="map"]')
        page.set_input_files('#file-load', pj)
        page.wait_for_timeout(500)
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig')", timeout=240000)
        print('Nach Laden des Auftrags neu erzeugt, Overpass-Abrufe:', before, '->', stats['overpass'])
        page.screenshot(path=f'{OUT}/07_nach_laden.png')
        # Variante: Bilderrahmen, Kreis
        page.click('.tabs button[data-tab="map"]')
        page.select_option('[data-p="frame.mode"]', 'separate')
        page.click('#shape-seg button[data-shape="circle"]')
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig')", timeout=240000)
        page.wait_for_timeout(600)
        page.screenshot(path=f'{OUT}/08_kreis_bilderrahmen.png')
        page.click('#view-seg button[data-view="plates"]')
        page.wait_for_timeout(600)
        page.screenshot(path=f'{OUT}/09_kreis_platten.png')
        info = page.evaluate("() => ({ issues: window.__app.S.built.report.issues, warnings: window.__app.S.built.warnings, plates: window.__app.S.built.report.plates.map(p => [p.name, p.material_g, p.swaps]) })")
        print('Kreis/Bilderrahmen:', json.dumps(info, ensure_ascii=False))
        br.close()
    httpd.shutdown()
    print('Netzwerk:', {k: v for k, v in stats.items() if k != 'query'})
    print('Overpass-Abfrage (Anfang):', stats.get('query', '')[:160])
    print('Seitenfehler:', errors or 'keine')
    bad = [l for l in logs if l.startswith('error')]
    print('Konsolenfehler:', bad[:10] or 'keine')
    print('Prüfbericht (Anfang):', rep_text[:600].replace('\n', ' | '))
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
