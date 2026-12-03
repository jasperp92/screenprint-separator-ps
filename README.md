# Screenprint Separator für Photoshop

Photoshop-Plugin (UXP) für Siebdruck-Farbauszüge: Aus einem Bild und 1–5
vorgegebenen Druckfarben berechnet es die Farbauszüge, simuliert alle
Überdrucke (bis zu 32 Zustände) und das Raster live im Panel, legt das Ergebnis
als Ebenengruppe an und exportiert die Filmpositive.

Die Logik stammt aus der Standalone-App
[screenprint-separator](https://github.com/jasperp92/screenprint-separator).
Bildvorbereitung (Zuschnitt, Größe, Auflösung, Korrekturen) erledigt Photoshop.

## Ablauf

1. Bild in Photoshop vorbereiten. Die **Dokumentauflösung ist die
   Filmauflösung** (für AM-Raster z. B. 600–1200 ppi bei Druckgröße).
2. Bildebene auswählen, im Panel **Aktive Ebene** klicken.
3. **Separationseinstellungen …** öffnet ein großes Fenster (ähnlich Camera Raw): links die
   Vorschau (Simulation oder einzelne Filme, Einpassen oder Zoom 100–400 % mit
   echten Rasterpunkten; Klick ins Bild zoomt bzw. verschiebt), rechts alle
   Einstellungen für Papier, Druckfarben, Überdruckfarben, Raster, Glättung und
   Trapping. **Abbrechen** verwirft die Änderungen.
4. **Ebenen erzeugen** (im Fenster) bzw. **Ebenen aktualisieren** (im Panel,
   mit den letzten Einstellungen): Gruppe „Separation“ mit
   - „Papier“ (Farbfläche) unten,
   - je Druckfarbe einer Farbfläche mit Ebenenmaske (= Film) in
     Druckreihenfolge, Füllmethode Normal, Deckkraft = Überdruckstärke. Der
     Stapel zeigt damit die automatisch berechneten Mischfarben,
   - „Simulation“ (exakte Überdruckfarben). Sie ist nur eingeblendet, wenn der
     Ebenenstapel die Mischung nicht exakt zeigen kann (gemessene
     Mischfarben, Sonderoptionen).
   Alles ist ein Protokollschritt (Strg/Cmd+Z).
5. Masken bei Bedarf in Photoshop retuschieren.
6. **Filme exportieren**: je Farbe ein 1-Bit-TIFF (Farbe = schwarz) in
   Dokumentauflösung, optional gespiegelt. Exportiert werden die Masken aus
   Photoshop, also inklusive Retuschen.

## Farben

- **Papier und Druckfarben**: aus der Bibliothek, als CMYK oder als
  Lab-Referenz (D50).
- **Vordergrundfarbe**: übernimmt die Photoshop-Vordergrundfarbe als Lab-Wert.
  So lassen sich Farben aus Photoshop-Farbbüchern oder per Pipette aus dem Bild
  übernehmen. **In Bibliothek** speichert die aktuelle Farbe dauerhaft.
- **Referenzfarben (RAL, HKS …)**: als JSON mit Lab-Werten importieren:

  ```json
  { "colors": [{ "id": "ral-3020", "name": "RAL 3020", "lab": [L, a, b] }] }
  ```

  Werte nur aus einer lizenzierten oder selbst gemessenen Quelle eintragen.
  Am genauesten sind Messwerte der tatsächlich gedruckten Farbe auf dem
  verwendeten Papier.
- **Überdruckfarben**: automatisch aus Überdruckstärke und Reihenfolge
  berechnet, oder je Kombination als Lab-Messwert oder Bibliotheksfarbe
  vorgegeben, jeweils mit eigenem Bias.

## Unterschiede zur Standalone-App

Gleicher Ablauf und gleiche Logik (Palette und Vollton-Zuordnung sind gegen die
Python-App getestet), an einigen Stellen verbessert:

- **Vollton**: exakte ΔE00-Zuordnung je Farbe statt einer groben Tabelle.
- **AM-Raster**: Rasterdeckungen werden trilinear interpoliert (keine Stufen
  in Verläufen). Die **Tonwertoptimierung** passt die Deckungen so an, dass die
  gedruckte Mischung überlagerter Rasterpunkte (Neugebauer-Modell, gemischt in
  XYZ) die Bildfarbe trifft. 0 % entspricht der App.
- **Vorschau „Mischwirkung“** zeigt die erwartete Farbwirkung des Rasters ohne
  Moiré; „Rasterpunkte“ zeigt echte Punkte.
- **Glättung und Trapping** werden in der Vorschau maßstabsgerecht skaliert,
  Vorschau und Ergebnis stimmen also überein.

## Plugin in Photoshop laden (Entwicklung)

Voraussetzung: Photoshop 2024 (Version 25) oder neuer.

1. In Photoshop unter **Voreinstellungen → Plug-ins** den
   **Entwicklungsmodus aktivieren** und Photoshop neu starten.
2. In der Creative-Cloud-App das **UXP Developer Tool** installieren und starten.
3. **Add Plugin** wählen und `plugin/manifest.json` öffnen, dann **Load**.
4. Das Panel erscheint unter **Plugins → Screenprint Separator**.

Fehler zeigt das Panel unten an, Details stehen im UXP Developer Tool unter
**Debug**.

## Sprachen

Das Plugin folgt der Sprache der Photoshop-Oberfläche: Deutsch, wenn
Photoshop auf Deutsch läuft, sonst Englisch. Unter **Optionen → Sprache** lässt
sich die Sprache fest einstellen.

Die Texte im Code sind Englisch und dienen als Schlüssel. Übersetzungen stehen
in `plugin/locales/`, eine Datei je Sprache. Neue Sprache: `de.js` kopieren,
die Werte übersetzen und die Datei in `plugin/i18n.js` eintragen. `npm test`
meldet fehlende oder überzählige Einträge.

## Tests

Die Rechenlogik unter `plugin/core/` hängt nicht von Photoshop ab und lässt
sich mit Node (ab Version 18) testen:

```bash
npm test
```

Dazu gehören ein Vollständigkeitstest der Übersetzungen und ein Rauchtest
(`test/ui-smoke.js`), der das Einstellungsfenster ohne Photoshop in beiden
Sprachen öffnet und alle Reiter durchklickt.

`test/make_golden.py` erzeugt die Vergleichsdaten aus der Python-App neu.

## Lizenz

MIT, siehe [LICENSE](LICENSE). Freie Nutzung, Änderung und Weitergabe erlaubt.
