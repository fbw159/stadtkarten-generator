# Liste für die nächste Version

Wünsche und Änderungen für die nächste Überarbeitung des Stadtkarten-Generators. Erledigte Punkte wandern mit Datum nach unten.

## Offen

1. **Ausschnitt und Markierung gemeinsam verschieben** (gewünscht am 11.12.2026)
   - Heute: Die Markierung (Herz, Stern, Punkt, Pin) liegt auf der Karte genau über dem Griff des Ausschnitts (⊕). Beim Ziehen erwischt man entweder den Ausschnitt oder die Markierung. Zieht man die Markierung, bleibt der Ausschnitt stehen, und die Markierung sitzt danach an einem festen Punkt neben der Mitte.
   - Gewünscht: Ziehen verschiebt immer Ausschnitt und Markierung zusammen; die Markierung bleibt in der Kartenmitte.
   - Erst wenn man ausdrücklich wählt, dass die Markierung nicht in der Kartenmitte liegen soll (etwa ein Schalter „Markierung frei platzieren“ in Schritt 5), lässt sie sich einzeln ziehen. „Auf Kartenmitte“ schaltet das wieder zurück.
   - Ansatz: In `src/ui/mapview.js` die Markierung nur dann ziehbar machen, wenn sie frei platziert werden darf; sonst verschiebt Ziehen an der Markierung den Ausschnitt. In `src/ui/main.js` den Schalter in Schritt 5 ergänzen; „Auf Suchergebnis“ schaltet ihn ein.

## Erledigt

(noch nichts)
