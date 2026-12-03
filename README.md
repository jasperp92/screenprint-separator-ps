# Screenprint Separator für Photoshop

Photoshop-Plugin (UXP), das die aktive Ebene in Siebdruck-Farbauszüge zerlegt
und das Ergebnis als Ebenengruppe anlegt. Die Rechenlogik stammt aus der
Standalone-App [screenprint-separator](https://github.com/jasperp92/screenprint-separator), die als
Referenz dient.

## Stand: Machbarkeitstest

Dieser Stand prüft nur, ob der Weg über die Photoshop-API trägt:

- Panel mit Papierfarbe und bis zu drei Druckfarben (Hex-Werte)
- liest die Pixel der aktiven Ebene (als 8-Bit sRGB)
- ordnet jeden Pixel dem nächsten Überdruckzustand zu (einfaches
  Multiplikationsmodell im sRGB-Raum, noch nicht Lab/CIEDE2000)
- legt die Gruppe „Separation“ an: unten eine Farbfläche „Papier“, darüber
  je Druckfarbe eine Farbfläche mit Ebenenmaske (Maske = Film), Füllmethode
  „Multiplizieren“, Farbe 1 zuerst gedruckt = unten
- alles als ein Schritt im Protokoll (rückgängig mit Strg/Cmd+Z)

Noch nicht enthalten: Lab-Farbraum und CIEDE2000, gemessene Überdruckfarben,
Raster, berechnete Deckkraft, Farbbibliothek.

## Plugin in Photoshop laden

Voraussetzung: Photoshop 2024 (Version 25) oder neuer.

1. In der Creative-Cloud-App das **UXP Developer Tool** installieren und starten.
2. **Add Plugin** wählen und `plugin/manifest.json` aus diesem Repo öffnen.
3. Beim Eintrag des Plugins **Load** klicken. In Photoshop erscheint das Panel
   unter **Plugins → Screenprint Separator**.
4. Ein Bild öffnen, die Bildebene auswählen, Farben eintragen, **Separieren**.

Fehler zeigt das Panel unten an. Mehr Details stehen im UXP Developer Tool
unter **Debug** in der Konsole.

## Tests

Die Rechenlogik in `plugin/separation.js` hängt nicht von Photoshop ab und
lässt sich mit Node (ab Version 18) testen:

```bash
npm test
```

## Lizenz

MIT, siehe [LICENSE](LICENSE). Freie Nutzung, Änderung und Weitergabe erlaubt.
