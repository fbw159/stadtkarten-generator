# Stadtkarten-Generator – 3D-Stadtkarten für den Bambu Lab P1S

<p><img src="_generator/tests/bilder/echt_rostock.jpg" width="49%" alt="Generator mit echten OpenStreetMap-Daten: Rostock-Innenstadt als Quadrat 200 mm"> <img src="_generator/tests/bilder/echt_warnemuende.jpg" width="49%" alt="Generator mit echten OpenStreetMap-Daten: Warnemünde als Kreis 190 mm mit Meer und Herz am Leuchtturm"></p>

*Mit echten OpenStreetMap-Daten: Rostock-Innenstadt (Quadrat 200 mm, 1,5 km) und Warnemünde (Kreis 190 mm, 2 km, Meer aus der Küstenlinie, Herz am Leuchtturm, Koordinaten als Text).*

Ein Programm, das im Browser läuft: Ort suchen, Ausschnitt auf der Karte festlegen, Form, Größe, Rahmen, Beschriftung und Farben einstellen. Der Generator lädt die Kartendaten aus OpenStreetMap und baut daraus eine druckfertige 3D-Stadtkarte mit Gebäuden, Straßen, Wasser und Grünflächen. Heraus kommt eine Projektdatei für Bambu Studio (P1S, Filamente und Platten vorbelegt) wie bei euren anderen Modellen, dazu STL-Einzelteile, Vorschaubild und Prüfbericht.

**Version 1.0 · Stand 10.12.2026** · Gestaltung, Rahmen, Halterungen und Programm sind selbst entwickelt. Vom Etsy-Vorbild stammt nur die Produktidee.

---

## Starten

| Weg | So geht's | Hinweis |
|---|---|---|
| **Online** | **https://fbw159.github.io/stadtkarten-generator/** im Browser öffnen | nichts installieren, ideal zum Weitergeben |
| **Auf dem PC** | Doppelklick auf **`Stadtkarten-Generator starten.bat`** | startet einen kleinen Webserver nur für diesen Rechner und öffnet `http://localhost:8765`. Das schwarze Fenster offen lassen, schließen beendet das Programm. |
| **Notlösung** | `index.html` direkt öffnen | funktioniert auch, aber die OpenStreetMap-Hintergrundkarte bleibt leer (die OSM-Server verlangen eine Webadresse als Herkunft). Der Generator nimmt dann die Karte von basemap.de, die nur Deutschland zeigt. |

Eine Internetverbindung ist nötig, weil die Kartendaten bei jedem neuen Ausschnitt live geladen werden. Getestet mit Chrome; Edge und Firefox sollten genauso laufen.

**Online-Fassung:** https://fbw159.github.io/stadtkarten-generator/ · Quellcode: https://github.com/fbw159/stadtkarten-generator

---

## Eine Karte in zehn Schritten

1. **Ort suchen:** Adresse, Ort oder Koordinaten (`54.0887, 12.1405`) eingeben, Treffer anklicken. Der Ortsname wird als Titel und Text oben vorgeschlagen.
2. **Ausschnitt:** *Kartenbreite* in Metern legt den Maßstab fest (angezeigt als 1:…). Den Mittelpunkt ⊕ auf der Karte verschieben, mit *Drehung* die Karte drehen (0° = Norden oben, 90° = Osten oben). Der blaue Rahmen auf der Karte zeigt genau, was gedruckt wird; der Strich zeigt nach oben.
3. **Form & Größe:** Quadrat, Rechteck, Kreis oder Sechseck; Breite in mm (Außenmaß mit Rahmen).
4. **Rahmen & Halterung:** einteilig, als Bilderrahmen oder ohne Rahmen; Schlüssellöcher für die Wand, zwei Standfüße.
5. **Beschriftung:** Text oben und unten auf dem Rahmen, „Koordinaten“ setzt die Koordinaten der Markierung ein; vier Schriften. Die Schriftgröße passt sich automatisch an.
6. **Markierung:** Herz, Stern, Punkt oder Pin an einer Adresse, auf der Karte verschiebbar; die Spitze kann eine eigene Farbe haben.
7. **Farben:** Vorlage wählen oder bis zu vier Filamente selbst festlegen und jedem Teil eine Farbe zuordnen.
8. **Modell erzeugen:** Daten laden (einige Sekunden), Modell rechnen (5–30 Sekunden). Danach 3D-Vorschau (*Produkt* oder *Druckplatten*) und Prüfbericht.
9. **Herunterladen:** *Bambu-Projekt (.3mf)* zum Drucken; *Alles (.zip)* für die Auftragsablage (Projekt, STL-Teile, Vorschaubild, Prüfbericht, Auftragsdatei).
10. **Auftrag speichern:** sichert alle Einstellungen samt Kartendaten. Mit *Auftrag laden* lässt sich die Karte später exakt wieder erzeugen oder ändern, ohne neuen Datenabruf.

**Empfohlene Ausschnitte:** 0,5 bis 4 km Kartenbreite. Unter 1:5.000 wird es sehr detailreich und kleinteilig, über 1:25.000 verschwinden einzelne Gebäude (alles unter 0,5 mm wird bewusst weggelassen, weil es nicht druckbar ist).

---

## Die drei Bauformen

| Bauform | Platten | Wann sinnvoll | Montage |
|---|---|---|---|
| **Einteilig** (Standard) | 1: Karte mit Rahmen · 2: Standfüße | Rahmen in der Farbe von Sockel und Gebäuden; ein Druck, keine Montage | Schlüssellöcher hinten im Rahmen oder Standfüße |
| **Bilderrahmen** | 1: Kartenplatte · 2: Rahmen · 3: Standfüße | Rahmen in eigener Farbe oder aus anderem Material (z. B. Holz-PLA, Schwarz), ohne Farbwechsel im Rahmendruck | Kartenplatte von vorn in den Rahmen drücken; sie liegt hinten auf einer 4-mm-Auflage und wird von Klemmrippen gehalten |
| **Ohne Rahmen** | 1: Kartenplatte | Untersetzer, Schreibtischplatte, Teil eines größeren Bildes | – |

**Bilderrahmen-Passung:** *Spiel je Seite* 0,3 mm und Klemmrippen mit 0,15 mm Übermaß sind der Startwert. Sitzt die Platte zu locker, 2–3 Tropfen Sekundenkleber auf die Auflage geben; geht sie zu schwer hinein, das Spiel auf 0,4 mm erhöhen. Die Passung ist noch nicht im Druck erprobt.

**Schlüssellöcher:** zwei Stück im linken und rechten Rahmenschenkel, im oberen Drittel. Passend für Schrauben mit Kopf bis 8 mm Durchmesser und Schaft bis 4 mm. Schraube 3–4 mm aus der Wand stehen lassen, Rahmen aufsetzen und nach unten ziehen. Dafür braucht der Rahmen mindestens etwa 13 mm Breite.

**Standfüße:** Die Rahmenunterkante steckt in einem um 12° nach hinten geneigten Schlitz; seine Breite rechnet der Generator aus der Rahmenhöhe (+0,3 mm Spiel). Die Füße liegen beim Druck auf der Seite, ohne Stützen.

---

## Aufbau und Farben

Die Karte wird in Schichten aufgebaut. Alle Höhen sind Vielfache von 0,2 mm, und jeder Farbwechsel liegt auf einer Schichtgrenze:

| Höhe (Standard) | Teil | Farbe in der Vorlage „Klassisch“ |
|---|---|---|
| 0 – 2,4 mm | Sockel, Rückseite mit eingeprägtem Quellenhinweis (spiegelverkehrt) | 1 Weiß |
| 2,4 – 2,8 mm | Wasser, liegt 0,4 mm tiefer als das Land | 2 Cyan |
| 2,4 – 3,2 mm | Land, auch unter Brücken und Molen | 1 Weiß |
| ab 3,2 mm | Straßen und Bahn (+0,4), Grünflächen (+0,4), Gebäude (Höhe × Höhenfaktor), Markierung | 3 Anthrazit · 4 Grün · 1 Weiß |
| 0 – 6,6 mm | Rahmen mit 45°-Fasen; Schrift 0,6 mm erhaben obenauf | 1 Weiß · 3 Anthrazit |

So liegen die Farbwechsel fast nur in den 4 bis 6 Schichten direkt über dem Sockel. Darüber druckt der P1S einfarbig weiter. Eine 200-mm-Karte mit vier Farben braucht etwa 10 Filamentwechsel und einen kleinen Reinigungsturm, den der Generator auf der Platte freihält.

**Vorlagen:** Klassisch (4 Farben), Matt elegant (3), Nacht (Schwarz, Blau, Gold), Zweifarbig (Weiß mit blauem Wasser), Einfarbig (nur Relief), Herz (rote Markierung). Gebäude und Rahmen in derselben Farbe wie der Sockel zu lassen, spart die meisten Wechsel.

**Gebäudehöhen:** aus OpenStreetMap (`height` oder `building:levels` × 3 m), sonst nach Gebäudeart geschätzt (Wohnhaus 7 m, Mehrfamilienhaus 14 m, Kirche 18 m, ohne Angabe 10 m). Der Prüfbericht zeigt, wie viele Höhen geschätzt sind. Der *Gebäudehöhe-Faktor* (Standard 2) überhöht die Gebäude, damit sie im kleinen Maßstab sichtbar bleiben.

**Was in der Karte steckt:** Gebäude (auch mit Innenhöfen und Gebäudeteilen wie Kirchtürmen), Straßen nach Klasse unterschiedlich breit (Tunnel weggelassen, Brücken über Wasser), Bahn, Flüsse, Seen, Kanäle, Bäche und das Meer (aus der Küstenlinie berechnet, mit Inseln), Molen und Stege, Parks, Wald, Wiesen, Friedhöfe, Sportplätze. Fuß-/Radwege, Zufahrten, Straßenbahn und Gräben sind einzeln schaltbar.

---

## Drucken

1. Bambu Studio öffnen, **Datei → Projekt öffnen**, die `.3mf` wählen.
2. **Projekt-Filamente** prüfen oder mit dem AMS abgleichen. Hinterlegt sind P1S 0,4 mm, Prozess „0.20mm Standard“, Textured PEI Plate, Bambu PLA Basic (oder PLA Matte/PETG HF, je nach Auswahl).
3. Platte slicen und in der **Vorschau** Farbwechsel, Reinigungsturm und Zeit kontrollieren.
4. Drucken und im Sendedialog die AMS-Slots zuordnen. Beim Bilderrahmen kann der Rahmen (Platte 2) mit einem anderen Filament gedruckt werden: einfach im Sendedialog einen anderen Slot wählen.

**Größe:** Bei mehreren Farben je Schicht braucht der Reinigungsturm Platz auf der Platte; bis etwa 210 mm Kantenlänge passt das neben die Karte. Größere Karten einfarbig drucken: höchstens etwa 236 mm, weil der P1S vorne links eine Ecke von 18 × 28 mm sperrt. Der Generator meldet beides und schaltet den Turm ab, wenn er nicht mehr passt.

**Richtwerte** (Schätzung des Generators, abgeglichen mit Testschnitten in PrusaSlicer mit P1S-ähnlichem Profil und 15 % Füllung; Spülabfall und Wechselzeiten eingerechnet). Je dichter die Bebauung, desto mehr Material und Zeit:

| Karte | Material | Druckzeit | Wechsel |
|---|---|---|---|
| Rostock-Innenstadt (echte Daten): Quadrat 200 mm, 1,5 km, 4 Farben | ca. 157 g | ca. 5 h 15 min | 10 |
| Warnemünde (echte Daten): Kreis 190 mm, 2 km, mit Meer | ca. 94 g | ca. 3 h 5 min | 10 |
| Teststadt: Quadrat 200 mm, einteilig, 4 Farben | ca. 128 g | ca. 4 h | 10 |
| Teststadt: Kreis 190 mm, einteilig, 4 Farben | ca. 95 g | ca. 3 h | 10 |
| Bilderrahmen 220 × 160 mm: Kartenplatte + Rahmen | ca. 75 g + 51 g | ca. 2 h 40 min + 1 h 20 min | 6 + 1 |
| Platte 120 mm ohne Rahmen | ca. 44 g | ca. 1 h 40 min | 10 |
| Zwei Standfüße | ca. 9 g | ca. 25 min | 0 |

Die genauen Werte zeigt Bambu Studio nach dem Slicen. Für die Kalkulation (Wissensspeicher 07) bitte die echten Zeiten des ersten Probedrucks eintragen.

**Tipps:** PLA Matte lässt die Gebäude besonders plastisch wirken. Die Unterseite liegt auf der strukturierten Platte; der eingeprägte Quellenhinweis wird dadurch gut lesbar. Erste Schicht sauber halten, weil die ganze Fläche aufliegt.

---

## Recht und Quellenangabe (kurz)

- **Kartendaten:** OpenStreetMap, Lizenz ODbL. Gedruckte Karten dürfen verkauft werden, verlangt ist aber eine **Quellenangabe** – laut OSM-Richtlinie für Waren auf Verpackung bzw. Beileger, im Angebot und, soweit möglich, am Produkt selbst. Der Generator prägt „Kartendaten © OpenStreetMap-Mitwirkende (ODbL)“ in die Rückseite. Zusätzlich in jedes Angebot und auf den Beileger schreiben.
- **Auftragsdateien** enthalten die OSM-Rohdaten. Intern nutzen, nicht öffentlich weitergeben.
- **Datendienste:** Overpass (Kartendaten), Nominatim (Suche) und die OSM-Hintergrundkarte sind freiwillige Gemeinschaftsdienste mit Fair-Use-Regeln: ein Abruf je Karte ist in Ordnung, automatisierte Massenabrufe nicht. Die basemap.de-Karte (BKG, CC BY 4.0) dient nur zur Auswahl.
- **Etsy:** Die Karten sind eigene Designs (selbst erzeugt), passen also zu Etsys Regel „nur eigene Designs“ (Wissensspeicher 04/05).
- **Personalisierte Ware** (Wunschort, Text) fällt regelmäßig unter die Ausnahme vom Widerrufsrecht (Wissensspeicher 03). Im Angebot keine Marken, Logos oder Vereinsnamen verwenden; Ortsnamen und Koordinaten sind unkritisch.
- Das ist eine Orientierung, keine Rechtsberatung.

---

## Was geprüft wurde

- **Echte OpenStreetMap-Daten** (10.12.2026, im Browser mit der Fassung aus diesem Repository): Rostock-Innenstadt (1,5 km, Quadrat 200 mm: 3.036 Gebäude, 1.272 Straßen, 8,9 MB Kartendaten, Modell in 12 s) und Warnemünde (2 km, Kreis 190 mm, Meer aus der Küstenlinie, Molen, Herz am Leuchtturm, Koordinaten als Text unten: 2.383 Gebäude, Modell in 7 s). In beiden Fällen alle Netze geschlossen, keine Überschneidungen, Prüfbericht ohne Fehler und Warnungen. Ortssuche und OSM-Hintergrundkarte funktionieren.
- **Acht Testvarianten** (Quadrat, Kreis, Sechseck gedreht, Bilderrahmen-Rechteck, ohne Rahmen, Meer mit Insel, Binnenland mit vertieften Straßen, einfarbig) aus einer künstlichen Teststadt mit allen Sonderfällen: Küstenlinie aus mehreren Wegen mit Flussmündung, Insel, Fluss als Multipolygon aus geteilten Wegen, Brücken, Tunnel, Reihenhäuser, Innenhöfe, Kirche mit Turm als Gebäudeteil, Winzschuppen, fehlerhafte Polygone, unvollständige Relation.
- **Netze:** alle geschlossen, richtig orientiert, ohne entartete Dreiecke; **keine Überschneidung** zwischen den Farbteilen (auch gegengerechnet mit manifold3d).
- **Projektdateien** mit `verify3mf.py` aus `Modelle/_generator` (Importer-Regeln von Bambu Studio) und mit lib3mf eingelesen: alle in Ordnung.
- **Schichtanalyse** mit `chk.py`: Filamentwechsel stimmen exakt mit der Berechnung im Generator überein; einzige „Überhänge“ sind die winzigen Brücken über der eingeprägten Rückseitenschrift und die 8,6-mm-Brücke über dem Schlüssellochkanal.
- **Testschnitt** jeder Platte mit PrusaSlicer: alle fehlerfrei geschnitten.
- **Browser-Test** (Chrome, automatisch): Suche, Einstellungen, Erzeugen, 3D-Vorschau, alle Downloads, Auftrag speichern und wieder laden – ohne Fehler.
- **Große Datenmengen:** dichte Teststadt mit 20.000 Gebäuden in 1,5 km und 2,9 km Breite.

## Was nicht geprüft wurde

- Öffnen und Slicen in **Bambu Studio** selbst, ein **echter Druck** (Passung Bilderrahmen, Standfüße, Schlüssellöcher, Lesbarkeit der Schrift).
- Das Startskript `Stadtkarten-Generator starten.bat` unter **Windows**: In meiner Arbeitsumgebung gibt es kein Windows. Falls es nicht startet: `index.html` direkt öffnen oder die Online-Fassung nutzen.
- Die **Projektdateien aus echten Daten** habe ich nicht zusätzlich mit `verify3mf.py`, lib3mf und PrusaSlicer geprüft; das lief nur mit den Testdaten. Bei den echten Karten wurden die Netze und Überschneidungen im Browser geprüft (Prüfbericht).

---

## Ändern und erweitern (`_generator/`)

Der Quellcode liegt in `_generator/` (JavaScript). Die fertige `index.html` enthält alles in einer Datei: Programm, Geometriekern (manifold-3d als WebAssembly), Schriften.

```
cd _generator
npm install
node build.mjs                      # schreibt ../index.html neu
node tests/build_variants.mjs       # Testvarianten -> out/
python3 tests/verify_all.py         # Prüfung wie bei den anderen Modellen (manifold3d, lib3mf, PrusaSlicer)
python3 tests/e2e.py ../index.html  # Browser-Test (Playwright + Chrome)
```

| Datei | Inhalt |
|---|---|
| `src/core/model.js` | Aufbau der Karte, Standardwerte (`DEFAULTS`), Rahmen, Schrift, Schlüssellöcher, Plattenbelegung |
| `src/core/features.js` | Einordnung der OSM-Daten: Gebäudehöhen, Straßenbreiten (`ROAD_CLASSES`), Grünflächen |
| `src/core/coast.js` | Meeresflächen aus der Küstenlinie |
| `src/core/osm.js` | Overpass-Abfrage und Zerlegung der Antwort |
| `src/core/shapes.js` | Formen, Markierungen, Schlüsselloch (`KEYHOLE`), Standfuß-Profil |
| `src/core/b3mf.js` | Bambu-Projektdatei (JavaScript-Fassung von `b3mf.py`) |
| `src/core/checks.js`, `export.js` | Netzprüfung, Filamentwechsel, Reinigungsturm, Richtwerte, Export |
| `src/ui/` | Oberfläche: Karte (Leaflet), 3D-Vorschau (three.js), Farbvorlagen (`PRESETS` in `main.js`) |
| `src/start/` | Startskript und lokaler Webserver |
| `tests/` | Testdaten-Generator, Varianten, Prüfung, Browser-Test, Ergebnisse |

## Lizenzen

Programm: eigene Entwicklung (3D-Druckservice Rostock). Eingebettet sind manifold-3d (Apache-2.0), three.js (MIT), Leaflet (BSD-2-Clause), opentype.js (MIT), fflate (MIT) und die Schriften Fira Sans, Archivo Black und Pacifico (SIL Open Font License); die Texte stehen in `THIRD_PARTY_LICENSES.txt`. Kartendaten © OpenStreetMap-Mitwirkende (ODbL).
