# Stadtkarten-Generator – 3D-Stadtkarten für den Bambu Lab P1S

<p><img src="_generator/tests/bilder/echt_rostock.jpg" width="49%" alt="Generator mit echten OpenStreetMap-Daten: Rostock-Innenstadt als Quadrat 200 mm"> <img src="_generator/tests/bilder/echt_warnemuende.jpg" width="49%" alt="Generator mit echten OpenStreetMap-Daten: Warnemünde als Kreis 190 mm mit Meer und Herz am Leuchtturm"></p>

*Mit echten OpenStreetMap-Daten: Rostock-Innenstadt (Quadrat 200 mm, 1,5 km) und Warnemünde (Kreis 190 mm, 2 km, Meer aus der Küstenlinie, Herz am Leuchtturm, Koordinaten als Text).*

Ein Programm, das im Browser läuft: Ort suchen, Ausschnitt auf der Karte festlegen, Form, Größe, Rahmen, Beschriftung und Farben einstellen. Der Generator lädt die Kartendaten aus OpenStreetMap und baut daraus eine druckfertige 3D-Stadtkarte mit Gebäuden, Straßen, Wasser und Grünflächen. Heraus kommt eine Projektdatei für Bambu Studio (P1S, Filamente und Platten vorbelegt) wie bei euren anderen Modellen, dazu STL-Einzelteile, Vorschaubild und Prüfbericht.

**Version 1.1 · Stand 10.12.2026** · Gestaltung, Rahmen, Halterungen und Programm sind selbst entwickelt. Vom Etsy-Vorbild stammt nur die Produktidee.

### Neu in Version 1.1

- **Markierung in der Kartenmitte:** Herz, Stern, Punkt oder Pin wählen schaltet die Markierung ein. Sie steht in der Kartenmitte und wandert mit, wenn der Ausschnitt verschoben wird. Auf einen festen Punkt kommt sie nur, wenn man sie auf der Karte zieht oder *Auf Suchergebnis* klickt. Liegt dieser Punkt später außerhalb des Ausschnitts, springt sie mit einem Hinweis zurück in die Mitte. (In 1.0 blieb sie am alten Suchtreffer hängen und fiel dann still weg.)
- **Ständer für runde Karten:** statt zweier gerader Füße ein Ständer, dessen Nut dem Kreisbogen folgt. Der untere Text wird beim Kreis mit Ständer kleiner und sitzt über der vorderen Kante des Ständers.
- **Standfüße und Ständer standfester** (nach dem ersten Probedruck, bei dem ein quadratisches Modell umgefallen ist): Nutwände 14 statt 10 mm hoch, der Fuß reicht 50 statt 30 mm hinter die Nut.
- **Übersichtlichere Seitenleiste:** sieben nummerierte Schritte, jeder zeigt eingeklappt seine aktuelle Wahl. Selten gebrauchte Werte stecken unter *Feineinstellungen*. Der Inhalt ist derselbe.
- **Große Ausschnitte:** Ab etwa 1:10.000 werden die Straßen schmaler, ab 1:11.000 werden Häuser zu Blöcken zusammengefasst und Zufahrten fallen weg. Ab etwa 1:22.000 bleiben Nebenstraßen nur als Fugen zwischen den Blöcken, ab etwa 1:40.000 zeigt die Karte Siedlungsflächen statt einzelner Gebäude und nur noch Haupt- und Durchgangsstraßen. Die Seitenleiste sagt, was beim gewählten Maßstab vereinfacht wird. (In 1.0 waren die Straßen hier zu breit und die Gebäude fielen weg.)
- **Dächer:** Sattel- und Walmdächer aus den OpenStreetMap-Angaben, sonst für Wohnhäuser und Villen angenommen. Häuser schmaler als 1 mm auf der Karte bleiben flach, dort sähe man den First nicht.
- **Gelände (Schalter):** Höhenrelief aus freien Höhendaten, gedruckt in Stufen wie Höhenlinien. Seen und Meer bleiben eben.
- **Robuster Datenabruf:** Sind alle Kartenserver ausgelastet, versucht der Generator es nach 8 und 16 Sekunden noch einmal. Hinweise des Modells erscheinen nach dem Erzeugen als Meldung.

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

## Eine Karte in sieben Schritten

Die Seitenleiste folgt diesen Schritten. Eingeklappt zeigt jeder Schritt rechts seine aktuelle Einstellung.

1. **Ort und Ausschnitt:** Adresse, Ort oder Koordinaten (`54.0887, 12.1405`) suchen und einen Treffer anklicken; der Ortsname wird als Titel vorgeschlagen. *Kartenbreite* in Metern legt den Maßstab fest (angezeigt als 1:…). Auf der Karte den Mittelpunkt ⊕ verschieben; *Drehung* dreht die Karte (0° = Norden oben). *Ausschnitt hierher* holt den Ausschnitt in die Mitte der angezeigten Karte. Der Rahmen auf der Karte zeigt genau, was gedruckt wird; der Strich zeigt nach oben.
2. **Form und Größe:** Quadrat, Rechteck, Kreis oder Sechseck; Breite in mm (Außenmaß mit Rahmen).
3. **Rahmen und Halterung:** einteilig, als Bilderrahmen oder ohne Rahmen; Schlüssellöcher für die Wand, Standfüße (beim Kreis ein Ständer).
4. **Beschriftung:** Text oben und unten auf dem Rahmen; *Koordinaten* setzt die Koordinaten der Markierung ein; vier Schriften, Größe automatisch.
5. **Markierung:** Herz, Stern, Punkt oder Pin. Steht in der Kartenmitte, bis man sie auf der Karte zieht oder *Auf Suchergebnis* wählt; *Auf Kartenmitte* setzt sie zurück. Die Spitze kann eine eigene Farbe haben.
6. **Karteninhalt:** was auf die Karte kommt (Gebäude, Straßen, Wasser, Grün …), Dächer und der Schalter *Gelände als Höhenrelief*.
7. **Farben:** Vorlage wählen oder bis zu vier Filamente selbst festlegen und jedem Teil eine Farbe zuordnen.

Unter *Weitere Einstellungen* liegen Höhen und Schichten, die Rückseite und *Auftrag und Daten*. Dann:

- **Modell erzeugen:** Daten laden (Sekunden bis etwa eine Minute bei großen Ausschnitten), Modell rechnen. Danach 3D-Vorschau (*Produkt* oder *Druckplatten*) und Prüfbericht.
- **Herunterladen:** *Bambu-Projekt (.3mf)* zum Drucken; *Alles (.zip)* für die Auftragsablage (Projekt, STL-Teile, Vorschaubild, Prüfbericht, Auftragsdatei).
- **Auftrag speichern:** sichert alle Einstellungen samt Karten- und Höhendaten. Mit *Auftrag laden* lässt sich die Karte später exakt wieder erzeugen oder ändern, ohne neuen Datenabruf.

**Empfohlene Ausschnitte:** 0,5 bis 3 km Kartenbreite für Karten mit Einzelhäusern und Dächern. Bis etwa 10 km geht es auch, dann mit Häuserblöcken statt Einzelhäusern (siehe *Neu in Version 1.1*). Alles unter 0,5 mm lässt der Generator bewusst weg, weil es nicht druckbar ist.

---

## Die drei Bauformen

| Bauform | Platten | Wann sinnvoll | Montage |
|---|---|---|---|
| **Einteilig** (Standard) | 1: Karte mit Rahmen · 2: Standfüße bzw. Ständer | Rahmen in der Farbe von Sockel und Gebäuden; ein Druck, keine Montage | Schlüssellöcher hinten im Rahmen oder Standfüße |
| **Bilderrahmen** | 1: Kartenplatte · 2: Rahmen · 3: Standfüße bzw. Ständer | Rahmen in eigener Farbe oder aus anderem Material (z. B. Holz-PLA, Schwarz), ohne Farbwechsel im Rahmendruck | Kartenplatte von vorn in den Rahmen drücken; sie liegt hinten auf einer 4-mm-Auflage und wird von Klemmrippen gehalten |
| **Ohne Rahmen** | 1: Kartenplatte | Untersetzer, Schreibtischplatte, Teil eines größeren Bildes | – |

**Bilderrahmen-Passung:** *Spiel je Seite* 0,3 mm und Klemmrippen mit 0,15 mm Übermaß sind der Startwert. Sitzt die Platte zu locker, 2–3 Tropfen Sekundenkleber auf die Auflage geben; geht sie zu schwer hinein, das Spiel auf 0,4 mm erhöhen. Die Passung ist noch nicht im Druck erprobt.

**Schlüssellöcher:** zwei Stück im linken und rechten Rahmenschenkel, im oberen Drittel. Passend für Schrauben mit Kopf bis 8 mm Durchmesser und Schaft bis 4 mm. Schraube 3–4 mm aus der Wand stehen lassen, Rahmen aufsetzen und nach unten ziehen. Dafür braucht der Rahmen mindestens etwa 13 mm Breite.

**Standfüße:** Die Rahmenunterkante steckt in einem um 12° nach hinten geneigten Schlitz, 14 mm tief, vorn und hinten gleich hoch; die Breite rechnet der Generator aus der Rahmenhöhe (+0,3 mm Spiel). Die Füße gehören **links und rechts neben den unteren Text**, möglichst weit außen; der Generator hält unten neben dem Text genug Platz dafür frei. Jeder Fuß ist 76 mm lang und reicht 50 mm hinter die Nut: Bei einer 200-mm-Karte liegt der Schwerpunkt etwa 21 mm hinter der Nut, die Karte kippt erst, wenn man sie um etwa 15° nach hinten neigt (in 1.0/1.1 schon bei etwa 4° – im Probedruck ist ein quadratisches Modell umgefallen). Die Füße liegen beim Druck auf der Seite, ohne Stützen.

**Ständer für runde Karten:** Ein gerader Schlitz passt nicht an einen Kreis, deshalb bekommt die runde Karte einen einzigen Ständer. Seine Nut ist ein Stück des Kreisbogens (Radius der Karte + 0,3 mm Spiel), ebenfalls 12° nach hinten geneigt und gleich lang nach hinten abgestützt wie die Füße. Hinten steht die Karte 14 mm tief in der Nut. Steht unten ein Text, ist die vordere Kante 6 mm hoch, und der untere Text wird so viel kleiner, dass er darüber Platz hat (bei 200 mm und Standardrahmen etwa 5 mm Versalhöhe statt 7 mm). Ohne unteren Text ist auch die vordere Kante 14 mm hoch. Bei 190 mm Durchmesser misst der Ständer 86 × 76 × 28 mm und wiegt etwa 33–38 g. Er wird ohne Stützen gedruckt.

<p><img src="_generator/tests/bilder/staender_vorn.png" width="60%" alt="Runde Karte im Ständer, Ansicht von vorn: der untere Text ROSTOCK ist über der vorderen Kante des Ständers lesbar"></p>

*Runde Karte (200 mm, „ZUHAUSE“/„ROSTOCK“) im Ständer, gerechnete Ansicht von vorn. Prüfen lässt sich das mit `node tests/ansicht_staender.mjs`; das Skript gibt auch aus, wie weit man die aufgestellte Karte nach hinten neigen kann, bevor sie kippt.*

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

**Dächer:** Hat ein Gebäude in OpenStreetMap eine Dachform (`roof:shape` gabled, hipped …), bekommt es ein Sattel- oder Walmdach mit der angegebenen Neigung oder Höhe. Ohne Angabe nimmt der Generator bei Wohnhäusern, Villen, Doppel- und Reihenhäusern bis 600 m² ein Dach an: Satteldach bei länglichem Grundriss, sonst Walmdach. Kirchen bekommen ein steiles Satteldach. Unter *Karteninhalt → Dächer* lässt sich das auf *Nur aus OSM* oder *Alle flach* stellen. Einfache Grundrisse werden ein glatter Körper, verwinkelte Dächer entstehen in 0,2-mm-Stufen. Bei kleinem Maßstab (Häuserblöcke) entfallen die Dächer.

**Gelände:** Mit dem Schalter *Gelände als Höhenrelief* lädt der Generator freie Höhendaten (Terrain Tiles; in Deutschland aus EU-DEM und SRTM, etwa 10–30 m Auflösung) und druckt das Gelände in Stufen von 0,2, 0,4 oder 0,6 mm wie Höhenlinien. Die Überhöhung (Standard 2-fach) wird automatisch verringert, wenn das Relief sonst höher als *Höchstens* (Standard 6 mm) würde. Seen, Meer und flache Flüsse liegen eben auf ihrem Wasserspiegel; Tiefen vor der Küste zählen als 0 m. Gebäude, Straßen und Wasser stehen jeweils auf ihrer Geländestufe, der Rahmen wird entsprechend höher. Wichtig für den Druck: Mit mehreren Farben wechselt auf jeder Stufe die Farbe (Straßen, Wasser, Land). Eine Karte mit vier Farben kommt so auf 50 bis 80 Filamentwechsel; der Generator weist darauf hin. Mit der Vorlage *Zweifarbig* (Wasser blau) sind es um die 10, mit *Einfarbig* keine. In flachen Gegenden wie Rostock ist das Relief nur wenige Stufen hoch, in hügeligen deutlich sichtbar.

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
| Rostock-Innenstadt (echte Daten, 1.1): Kreis 200 mm, 1,5 km, Herz, 792 Dächer, 4 Farben | ca. 126 g | ca. 4 h 15 min | 10 |
| Schwerin, Franzosenweg (echte Daten): Quadrat 200 mm, 1 km, 169 Dächer | ca. 124 g | ca. 3 h 45 min | 10 |
| Rostock großräumig (echte Daten): Quadrat 200 mm, 6 km, Häuserblöcke | ca. 133 g | ca. 4 h 5 min | 10 |
| Schwerin mit Gelände (echte Daten): Quadrat 200 mm, 2,5 km, 4 Farben | ca. 185 g | ca. 5 h 45 min | 60 |
| Warnemünde mit Gelände (echte Daten): Kreis 190 mm, 2 km, zweifarbig | ca. 103 g | ca. 3 h 15 min | 8 |
| Teststadt: Quadrat 200 mm, einteilig, 4 Farben | ca. 128 g | ca. 4 h | 10 |
| Teststadt: Kreis 190 mm, einteilig, 4 Farben | ca. 95 g | ca. 3 h | 10 |
| Bilderrahmen 220 × 160 mm: Kartenplatte + Rahmen | ca. 75 g + 51 g | ca. 2 h 40 min + 1 h 20 min | 6 + 1 |
| Platte 120 mm ohne Rahmen | ca. 44 g | ca. 1 h 40 min | 10 |
| Zwei Standfüße | ca. 13 g | ca. 20 min | 0 |
| Ständer für den Kreis | ca. 35 g | ca. 50 min | 0 |

Die genauen Werte zeigt Bambu Studio nach dem Slicen. Für die Kalkulation (Wissensspeicher 07) bitte die echten Zeiten des ersten Probedrucks eintragen.

**Tipps:** PLA Matte lässt die Gebäude besonders plastisch wirken. Die Unterseite liegt auf der strukturierten Platte; der eingeprägte Quellenhinweis wird dadurch gut lesbar. Erste Schicht sauber halten, weil die ganze Fläche aufliegt.

---

## Recht und Quellenangabe (kurz)

- **Kartendaten:** OpenStreetMap, Lizenz ODbL. Gedruckte Karten dürfen verkauft werden, verlangt ist aber eine **Quellenangabe** – laut OSM-Richtlinie für Waren auf Verpackung bzw. Beileger, im Angebot und, soweit möglich, am Produkt selbst. Der Generator prägt „Kartendaten © OpenStreetMap-Mitwirkende (ODbL)“ in die Rückseite. Zusätzlich in jedes Angebot und auf den Beileger schreiben.
- **Höhendaten** (nur mit Gelände): Terrain Tiles von Mapzen über AWS Open Data, in Deutschland aus EU-DEM (Copernicus) und SRTM (U.S. Geological Survey). Auch hier ist eine Quellenangabe verlangt ([Übersicht der Quellen](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)). Der Generator prägt bei Gelände „Höhen: EU-DEM (Copernicus), SRTM (USGS), Terrain Tiles“ in die Rückseite. Ins Angebot und auf den Beileger zusätzlich: „Produced using Copernicus data and information funded by the European Union – EU-DEM layers“ und „SRTM data courtesy of the U.S. Geological Survey“.
- **Auftragsdateien** enthalten die OSM-Rohdaten (und bei Gelände die Höhendaten). Intern nutzen, nicht öffentlich weitergeben.
- **Datendienste:** Overpass (Kartendaten), Nominatim (Suche) und die OSM-Hintergrundkarte sind freiwillige Gemeinschaftsdienste mit Fair-Use-Regeln: ein Abruf je Karte ist in Ordnung, automatisierte Massenabrufe nicht. Die basemap.de-Karte (BKG, CC BY 4.0) dient nur zur Auswahl.
- **Etsy:** Die Karten sind eigene Designs (selbst erzeugt), passen also zu Etsys Regel „nur eigene Designs“ (Wissensspeicher 04/05).
- **Personalisierte Ware** (Wunschort, Text) fällt regelmäßig unter die Ausnahme vom Widerrufsrecht (Wissensspeicher 03). Im Angebot keine Marken, Logos oder Vereinsnamen verwenden; Ortsnamen und Koordinaten sind unkritisch.
- Das ist eine Orientierung, keine Rechtsberatung.

---

## Was geprüft wurde

**Version 1.1 (10.12.2026)**

- **Echte OpenStreetMap-Daten** im Browser mit der Online-Fassung: Rostock-Innenstadt als Kreis mit Herz und Ständer (das Fehlerbild aus dem ersten Probelauf: alter Markierungspunkt außerhalb, Herz gewählt → Herz steht in der Mitte), Schwerin Franzosenweg (169 Häuser mit Dach), Rostock großräumig mit 6 km (27.337 Gebäude zu Blöcken, 2.894 Nebenstraßen nur als Fugen, 49 MB Daten, Modell in 21 s), Schwerin mit Gelände (36–65 m, 10 Stufen, 14 Gewässer eben) und Warnemünde mit Gelände (0–8 m, Meer eben, zweifarbig 8 Wechsel). In allen Fällen Prüfbericht ohne Fehler.
- **15 Testvarianten** aus der künstlichen Teststadt, neu: Gelände (Quadrat und Kreis mit Bilderrahmen und Ständer), große Ausschnitte (4,5 und 9 km), Flachdächer. Alle Projektdateien mit `verify3mf.py` und lib3mf eingelesen, Netze geschlossen, keine Überschneidungen, Filamentwechsel stimmen mit `chk.py` überein, jede Platte mit PrusaSlicer fehlerfrei geschnitten (Protokoll in `_generator/tests/ergebnisse/`).
- **Ständer und Standfüße im Gebrauch** (nach dem Probedruck überarbeitet): gerechnete Ansicht von vorn für Kreis, Quadrat und Sechseck – der untere Text ist lesbar, die Füße stehen neben dem Text. Kippreserve nach hinten berechnet: 200-mm-Quadrat 15°, 236-mm-Quadrat 11,5°, Kreis 200 mm 15° (vorher etwa 4°). Ständer und Füße in 1.068 Kombinationen aus Kartengröße, Nutbreite, Kantenhöhe und Neigung erzeugt: jeweils ein geschlossener Körper ohne Splitter. Zwei neue Testvarianten: Sechseck mit Füßen, Kreis mit Koordinaten unten und Ständer.
- **Gelände mit ebenen Gewässern** zusätzlich mit künstlichen Höhendaten geprüft, in denen Wasser eben liegt: Meer und Fluss liegen danach auf einer Höhe, Bäche am Hang folgen dem Gelände.
- **Dichte Teststadt** (20.500 Gebäude, 3 km): Modell in 19 s, Prüfung 14 s, ohne Fehler; in 1.0 fielen dort alle Gebäude weg.
- **Browser-Test** (Chrome, automatisch): Suche, alle Schritte, Herz-Auswahl, Markierung nach Verschieben des Ausschnitts, Kreis mit Ständer, Gelände (nachgebildete Höhendaten), Auftrag mit Höhendaten speichern und ohne neuen Abruf laden, großer Ausschnitt mit gröberer Abfrage, überlastete Kartenserver mit erneutem Versuch, alle Downloads – ohne Seitenfehler.

**Aus Version 1.0 weiterhin gültig:** Testschnitte, Schichtanalyse (einzige „Überhänge“ sind die kleinen Brücken über der Rückseitenschrift und über dem Schlüssellochkanal), Netze ohne Fehler.

## Was nicht geprüft wurde

- Öffnen und Slicen in **Bambu Studio** selbst, ein **echter Druck** (Passung Bilderrahmen, Standfüße, Ständer für den Kreis, Schlüssellöcher, Lesbarkeit der Schrift, Dächer und Geländestufen im Druck).
- Das Startskript `Stadtkarten-Generator starten.bat` unter **Windows**.
- Die **Projektdateien aus echten Daten** nicht zusätzlich mit `verify3mf.py`, lib3mf und PrusaSlicer, nur mit dem Prüfbericht im Browser.
- Gelände in steilen Gegenden (Mittelgebirge, Alpen): Dort wird die Überhöhung stark verringert; wie das gedruckt wirkt, ist offen.

---

## Ändern und erweitern

Geplante Änderungen für die nächste Version stehen in [`Liste_naechste_Version.md`](Liste_naechste_Version.md).
 (`_generator/`)

Der Quellcode liegt in `_generator/` (JavaScript). Die fertige `index.html` enthält alles in einer Datei: Programm, Geometriekern (manifold-3d als WebAssembly), Schriften.

```
cd _generator
npm install
node build.mjs                      # schreibt ../index.html neu
node tests/build_variants.mjs       # Testvarianten -> out/
python3 tests/verify_all.py         # Prüfung wie bei den anderen Modellen (manifold3d, lib3mf, PrusaSlicer)
python3 tests/e2e.py ../index.html  # Browser-Test (Playwright + Chrome)
node tests/pruefe_staender.mjs      # Ständer und Standfüße in vielen Größen
node tests/ansicht_staender.mjs '{"shape":"circle","text":{"bottom":"ROSTOCK"},"mount":{"feet":true}}' ansicht.png
```

| Datei | Inhalt |
|---|---|
| `src/core/model.js` | Aufbau der Karte, Standardwerte (`DEFAULTS`), Rahmen, Schrift, Schlüssellöcher, Plattenbelegung |
| `src/core/features.js` | Einordnung der OSM-Daten: Gebäudehöhen, Dachangaben, Straßenbreiten (`ROAD_CLASSES`) und Ausdünnung nach Maßstab (`roadStyle`), Grünflächen |
| `src/core/buildings.js` | Gebäude als Säulen je Höhe, Dächer (`roofPlan`), Blockbildung bei kleinem Maßstab (`aggregation`) |
| `src/core/terrain.js` | Höhendaten laden, Geländestufen, ebene Gewässer, Quellenangaben |
| `src/core/coast.js` | Meeresflächen aus der Küstenlinie |
| `src/core/osm.js` | Overpass-Abfrage und Zerlegung der Antwort |
| `src/core/shapes.js` | Formen, Markierungen, Schlüsselloch (`KEYHOLE`), Standfuß-Profil, Ständer für den Kreis (`cradleSolid`) |
| `src/core/b3mf.js` | Bambu-Projektdatei (JavaScript-Fassung von `b3mf.py`) |
| `src/core/checks.js`, `export.js` | Netzprüfung, Filamentwechsel, Reinigungsturm, Richtwerte, Export |
| `src/ui/` | Oberfläche: Karte (Leaflet), 3D-Vorschau (three.js), Farbvorlagen (`PRESETS` in `main.js`) |
| `src/start/` | Startskript und lokaler Webserver |
| `tests/` | Testdaten-Generator, Varianten, Prüfung, Browser-Test, Ergebnisse |

## Lizenzen

Programm: eigene Entwicklung (3D-Druckservice Rostock). Eingebettet sind manifold-3d (Apache-2.0), three.js (MIT), Leaflet (BSD-2-Clause), opentype.js (MIT), fflate (MIT) und die Schriften Fira Sans, Archivo Black und Pacifico (SIL Open Font License); die Texte stehen in `THIRD_PARTY_LICENSES.txt`. Kartendaten © OpenStreetMap-Mitwirkende (ODbL). Höhendaten (mit Gelände): Terrain Tiles (Mapzen), EU-DEM (Copernicus), SRTM (USGS).
