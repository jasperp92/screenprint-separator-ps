"use strict";

// Deutsch. Schlüssel = englischer Quelltext, Wert = Übersetzung.
// Platzhalter in {geschweiften Klammern} unverändert übernehmen.

module.exports = {
  // Panel und Fenster
  "Active layer": "Aktive Ebene",
  "Reload": "Neu einlesen",
  "Export film positives …": "Filmpositive exportieren …",
  "Export film positives": "Filmpositive exportieren",
  "Film positive {n} · {name}": "Filmpositiv {n} · {name}",
  "View": "Anzeige",
  "Zoom": "Zoom",
  "Source": "Quelle",
  "All visible layers": "Alle sichtbaren Ebenen",
  "All visible layers (without separation)": "Alle sichtbaren Ebenen (ohne Separation)",
  "Selected layer": "Ausgewählte Ebene",
  "Document: {doc}": "Dokument: {doc}",
  "“All visible layers” separates what you see: masks, filters and adjustment layers are included, the “Separation” group is left out. “Selected layer” uses only the pixels of one layer, without its mask.":
    "„Alle sichtbaren Ebenen“ separiert, was du siehst: Masken, Filter und Einstellungsebenen wirken mit, die Gruppe „Separation“ bleibt außen vor. „Ausgewählte Ebene“ nimmt nur die Pixel einer Ebene, ohne ihre Maske.",
  "Quick preview": "Schnellvorschau",
  "Create as": "Erzeugen als",
  "Layer group": "Ebenengruppe",
  "Spot channels": "Volltonfarbkanäle",
  "Create spot channels": "Volltonfarbkanäle erzeugen",
  "Replaces existing spot channels of the separation.": "Ersetzt vorhandene Volltonfarbkanäle der Separation.",
  "Creating spot channels …": "Erzeuge Volltonfarbkanäle …",
  "Spot channels created ({w}×{h} px, {s} s).": "Volltonfarbkanäle erzeugt ({w}×{h} px, {s} s).",
  "Could not create spot channel “{name}”.": "Volltonfarbkanal „{name}“ konnte nicht angelegt werden.",
  "No spot channels of the separation in the active document.": "Keine Volltonfarbkanäle der Separation im aktiven Dokument.",
  "Layer group: one fill layer with mask per ink, the stack shows the overprints. Spot channels: one spot channel per ink with its color and solidity (= overprint strength), for retouching in the channels and output to the RIP; Photoshop's spot channel preview only approximates the overprint colors.":
    "Ebenengruppe: je Druckfarbe eine Farbfläche mit Maske, der Stapel zeigt die Mischfarben. Volltonfarbkanäle: je Druckfarbe ein Volltonfarbkanal mit Farbe und Solidität (= Überdruckstärke), zum Retuschieren in den Kanälen und für die Ausgabe an den RIP; Photoshops Kanalvorschau zeigt die Mischfarben nur näherungsweise.",
  "Replaces an existing “Separation” group.": "Ersetzt eine vorhandene Gruppe „Separation“.",
  "Create layers": "Ebenen erzeugen",
  "Source: {name}": "Quelle: {name}",
  "No source: select an image layer and click “Active layer”.": "Keine Quelle: Bildebene auswählen und „Aktive Ebene“ klicken.",
  "Colors": "Farben",
  "Overprints": "Mischfarben",
  "Halftone": "Raster",
  "Options": "Optionen",
  "Fit": "Einpassen",
  "Click the image to zoom to 100%": "Klick ins Bild zoomt auf 100 %",
  "Click to move the view": "Klick verschiebt den Ausschnitt",
  "{share} of the area": "{share} der Fläche",

  // Farben
  "Paper and inks ({n})": "Papier und Druckfarben ({n})",
  "Printed top to bottom. Drag a row to change the print order (blue line = insertion point), click to expand its settings.":
    "Oben wird zuerst gedruckt. Zeile ziehen ändert die Druckreihenfolge (blaue Linie = Einfügestelle), Klick klappt die Einstellungen auf.",
  "Paper": "Papier",
  "Paper / background": "Papier / Hintergrund",
  "Ink {n}": "Farbe {n}",
  "+ Ink": "+ Druckfarbe",
  "Remove ink": "Druckfarbe entfernen",
  "Name": "Name",
  "Source": "Quelle",
  "Library": "Bibliothek",
  "Lab reference": "Lab-Referenz",
  "– choose –": "– wählen –",
  "Color": "Farbe",
  "Color picker …": "Farbwähler …",
  "Open the Photoshop color picker (including color libraries); the result is taken as a Lab value":
    "Photoshop-Farbwähler öffnen (auch Farbbibliotheken); Ergebnis wird als Lab-Wert übernommen",
  "Add to library": "In Bibliothek",
  "“{name}” saved to the library.": "„{name}“ in der Bibliothek gespeichert.",
  "Color picker: {error}": "Farbwähler: {error}",
  "Overprint strength": "Überdruckstärke",

  // Mischfarben
  "Overprint and mixed colors": "Überdruck- und Mischfarben",
  "Needs at least two inks.": "Erst ab zwei Druckfarben.",
  "Calculated automatically from overprint strength and order, or set as a Lab measurement / library color.":
    "Automatisch aus Überdruckstärke und Reihenfolge berechnet, oder als Lab-Messwert / Bibliotheksfarbe vorgegeben.",
  "Level {level} · {n} inks": "Level {level} · {n} Druckfarben",
  "Share of image area: {share}": "Flächenanteil im Bild: {share}",
  "calculated automatically": "automatisch berechnet",
  "used": "verwendet",
  "specified": "vorgegeben",
  "Calculation: {formula}": "Berechnung: {formula}",
  "{name} (base)": "{name} (Basis)",
  "{steps}. Each step: below × (1 − strength) + ink × strength.": "{steps}. Je Schritt: darunter × (1 − Stärke) + Farbe × Stärke.",
  "Automatic": "Automatisch",
  "Lab measurement": "Lab-Messwert",
  "Overprint {names}": "Mischfarbe {names}",

  // Raster
  "Halftone screening": "Rasterung",
  "Mode": "Modus",
  "Solid": "Vollton",
  "AM halftone": "AM-Raster",
  "AM halftone: gradients and mixed tones are created by halftone dots.": "AM-Raster: Verläufe und Mischtöne entstehen über Rasterpunkte.",
  "Solid: every area gets exactly one overprint state. The halftone settings below only apply in AM halftone mode.":
    "Vollton: jede Fläche bekommt genau einen Überdruckzustand. Die Rastereinstellungen unten gelten erst im Modus AM-Raster.",
  "Screen ruling lpi": "Rasterweite lpi",
  "Circle": "Kreis",
  "Ellipse": "Ellipse",
  "Cross": "Kreuz",
  "Document {ppi} ppi → halftone cell {cell} px": "Dokument {ppi} ppi → Rasterzelle {cell} px",
  "(too small: increase resolution or lower lpi)": "(zu klein: Auflösung erhöhen oder lpi senken)",
  "Gradient softness": "Verlaufsweichheit",
  "Tone optimization": "Tonwertoptimierung",
  "Dot gain γ": "Punktzuwachs γ",
  "Output": "Ausgabe",
  "Halftone dots (binary)": "Rasterpunkte (binär)",
  "Grayscale (RIP screens)": "Graustufen (RIP rastert)",
  "Fit preview": "Vorschau Einpassen",
  "Blended look": "Mischwirkung",
  "Halftone dots": "Rasterpunkte",
  "Automatic: real dots as soon as a halftone cell is at least 4 px on screen, otherwise the blended look. Zoomed views (100% and more) always show the real dots.":
    "Automatisch: echte Rasterpunkte, sobald eine Rasterzelle auf dem Bildschirm mindestens 4 px groß ist, sonst die Mischwirkung. In der Zoomansicht (100 % und mehr) sind immer die echten Rasterpunkte zu sehen.",
  "Screen angles": "Rasterwinkel",
  "Different angles avoid moiré; check on the actual mesh.": "Unterschiedliche Winkel vermeiden Moiré; am konkreten Gewebe prüfen.",
  "Smoothing and trapping": "Glättung und Trapping",
  "Smoothing": "Glättung",
  "None": "Keine",
  "{n} × {n} px": "{n} × {n} Pixel",

  // Optionen und Bibliothek
  "Language": "Sprache",
  "Automatic (Photoshop language)": "Automatisch (Photoshop-Sprache)",
  "Don't include paper in overprint colors": "Papier nicht in Mischfarben einrechnen",
  "Ignore overprint strength for color simulation": "Überdruckstärke für Farbsimulation ignorieren",
  "Export film positives mirrored": "Filmpositive gespiegelt exportieren",
  "Update preview when the document changes": "Vorschau bei Änderungen im Dokument aktualisieren",
  "Preview resolution": "Vorschauauflösung",
  "Resolution of the “Fit” view.": "Auflösung der Ansicht „Einpassen“.",
  "Color library": "Farbbibliothek",
  "{total} colors, {own} of them your own.": "{total} Farben, davon {own} eigene.",
  "Import reference colors (e.g. RAL, HKS) as JSON with Lab values:": "Referenzfarben (z. B. RAL, HKS) als JSON mit Lab-Werten importieren:",
  "Or open “Color picker …” on a color and choose from “Color Libraries” there.":
    "Oder bei einer Farbe „Farbwähler …“ öffnen und dort über „Farbbibliotheken“ wählen.",
  "Import JSON": "JSON importieren",
  "Remove own colors": "Eigene Farben entfernen",
  "{n} colors imported.": "{n} Farben importiert.",
  "Import failed: {error}": "Import fehlgeschlagen: {error}",

  // Standardbibliothek
  "Dark green": "Dunkelgrün",
  "Light yellow": "Hellgelb",
  "Light blue": "Hellblau",
  "Black": "Schwarz",
  "Bright white": "Reinweiß",
  "Natural white": "Naturweiß",
  "Cream": "Creme",
  "Light gray": "Hellgrau",
  "Warm gray": "Warmgrau",
  "Kraft paper": "Kraftpapier",

  // Abläufe und Meldungen
  "Preview: {error}": "Vorschau: {error}",
  "Calculating separation at full resolution …": "Berechne Separation in voller Auflösung …",
  "Creating layers …": "Lege Ebenen an …",
  "Screen print separation": "Siebdruck-Separation",
  "Layers created ({w}×{h} px, {s} s).": "Ebenen erzeugt ({w}×{h} px, {s} s).",
  "The simulation layer is visible (measured overprint colors or special options).":
    "Die Simulationsebene ist eingeblendet (gemessene Mischfarben oder Sonderoptionen).",
  "Error: {error}": "Fehler: {error}",
  "Exporting film positives …": "Exportiere Filmpositive …",
  "{n} film positives saved to {folder}: {files}": "{n} Filmpositive gespeichert in {folder}: {files}",
  "Export cancelled.": "Export abgebrochen.",
  "Export failed: {error}": "Export fehlgeschlagen: {error}",

  // Photoshop
  "Read source": "Quelle lesen",
  "Color picker": "Farbwähler",
  "Choose color": "Farbe wählen",
  "Ink {n} · {name}": "Farbe {n} · {name}",
  "No document open.": "Kein Dokument geöffnet.",
  "Please select an image layer.": "Bitte eine Bildebene auswählen.",
  "Please select the image layer, not the separation group.": "Bitte die Bildebene auswählen, nicht die Separationsgruppe.",
  "The source document is no longer open.": "Das Quelldokument ist nicht mehr geöffnet.",
  "The source layer no longer exists.": "Die Quellebene existiert nicht mehr.",
  "The source layer is empty.": "Die Quellebene ist leer.",
  "Could not create fill layer “{name}”.": "Farbfläche „{name}“ konnte nicht angelegt werden.",
  "No “Separation” group in the active document.": "Keine Gruppe „Separation“ im aktiven Dokument.",
  "Every library color needs 'id' and 'name'.": "Jede Bibliotheksfarbe braucht 'id' und 'name'.",
  "{name}: 'lab', 'rgb' or 'cmyk' is missing.": "{name}: 'lab', 'rgb' oder 'cmyk' fehlt.",
  "The library needs a 'colors' list.": "Die Bibliothek braucht eine Liste 'colors'.",
  "The separation needs one to five inks.": "Für die Separation werden eine bis fünf Farben benötigt.",
  "Unknown dot shape: {shape}": "Unbekannte Rasterform: {shape}",

  // Erklärungen (Tooltips)
  "Mixes this ink with the color underneath, starting from the background. 50% gives equal parts. The value only applies in automatic mode; library and Lab measurements stay unchanged. In Photoshop it becomes the opacity of the color layer.":
    "Mischt diese Druckfarbe mit der darunterliegenden Farbe, beginnend mit dem Hintergrund. 50 % ergeben gleiche Anteile. Der Wert wirkt nur im Automatikmodus; Bibliotheks- und Lab-Messwerte bleiben unverändert. In Photoshop wird er zur Deckkraft der Farbebene.",
  "Shifts the color assignment toward or away from this ink. Positive values favor states containing this ink; negative values make it more reluctant.":
    "Verschiebt die Farbzuordnung zugunsten oder zulasten dieser Druckfarbe. Positive Werte bevorzugen Zustände mit dieser Farbe; negative Werte machen ihre Auswahl zurückhaltender.",
  "Positive values favor unprinted background areas; negative values reduce their share. Also applies in halftone mode.":
    "Positive Werte bevorzugen unbedruckte Hintergrundflächen; negative Werte reduzieren ihren Anteil. Wirkt auch im Rastermodus.",
  "Positive values favor exactly this mix; negative values reduce its share. Adds to the bias of the inks involved, also in halftone mode. Other combinations keep their weighting.":
    "Bevorzugt bei positiven Werten genau diese Mischung; negative Werte reduzieren ihren Anteil. Gilt zusätzlich zum Bias der beteiligten Druckfarben, auch im Rastermodus. Andere Kombinationen bleiben unverändert gewichtet.",
  "The background color stays visible in the simulation but is not included in the automatically calculated ink and overprint colors. The first active ink forms the base instead.":
    "Die Hintergrundfarbe bleibt in der Simulation sichtbar, wird aber nicht in die automatisch berechneten Druck- und Mischfarben eingerechnet. Die erste aktive Druckfarbe bildet stattdessen die Basis.",
  "Single inks keep their defined RGB and Lab values when the overprint strength changes. The strength still affects the calculation of new overprint colors.":
    "Einzelne Druckfarben behalten ihre festgelegten RGB- und Lab-Werte, wenn die Überdruckstärke geändert wird. Die Stärke beeinflusst weiterhin die Berechnung neuer Überdruck-Mischfarben.",
  "Solid: every area gets exactly one overprint state. AM halftone: continuous coverage is converted into regularly arranged halftone dots; gradients and new mixed tones come from the dot size.":
    "Vollton: jede Fläche bekommt genau einen Überdruckzustand. AM-Raster: kontinuierliche Flächendeckungen werden in regelmäßig angeordnete Rasterpunkte umgesetzt; Verläufe und neue Mischtöne entstehen über die Punktgröße.",
  "Controls the distance-weighted interpolation between the nearest solid and overprint states. Small values stay closer to the hard color assignment. Neutral tones are reproduced directly through the coverage of a neutral color axis, if one is available.":
    "Steuert die distanzgewichtete Interpolation zwischen den nächstliegenden Vollton- und Überdruckzuständen. Kleine Werte bleiben näher an der harten Farbzuordnung. Neutrale Töne werden bei verfügbarer neutraler Farbachse direkt über deren Rasterdeckung wiedergegeben.",
  "Adjusts the halftone coverages so that the printed mix of overlapping dots (Neugebauer model) matches the image color as closely as possible. 0% calculates like the standalone app.":
    "Passt die Rasterdeckungen so an, dass die gedruckte Mischung überlagerter Rasterpunkte (Neugebauer-Modell) die Bildfarbe möglichst genau trifft. 0 % rechnet wie die Standalone-App.",
  "Values above 1 enlarge the dots in the midtones. Minimum and maximum dot limit dots that cannot be printed reliably and open areas respectively.":
    "Werte über 1 vergrößern die Rasterpunkte in den Mitteltönen. Minimal- und Maximalpunkt begrenzen nicht stabil druckbare Punkte beziehungsweise offene Flächen.",
  "Halftone dots: the masks contain finished dots at document resolution. Grayscale: the masks contain the coverage; screening happens later in the RIP or during film output.":
    "Rasterpunkte: die Masken enthalten fertige Punkte in Dokumentauflösung. Graustufen: die Masken enthalten die Deckung, gerastert wird erst im RIP bzw. bei der Filmausgabe.",
  "Rotates this ink's halftone screen. Different angles reduce visible interference patterns; check the result for the specific mesh and motif.":
    "Dreht das Raster dieser Druckfarbe. Unterschiedliche Winkel reduzieren auffällige Überlagerungsmuster; das Ergebnis sollte für das konkrete Gewebe und Motiv geprüft werden.",
  "Smooths the assigned color classes with a majority filter. Without smoothing all pixels stay unchanged; larger filters remove small isolated specks but may lose detail. In halftone mode the coverages are blurred.":
    "Glättet die fertig zugeordneten Farbklassen mit einem Mehrheitsfilter. Ohne Glättung bleiben alle Pixel unverändert; größere Filter entfernen kleine isolierte Punkte, können aber Details verlieren. Im Rastermodus werden die Deckungen weichgezeichnet.",
  "Expands each separation by the chosen physical amount, so neighboring colors overlap slightly and small registration errors leave no white gaps. 0 mm disables trapping. 0.05 to 0.3 mm is usually enough. Disabled in halftone mode.":
    "Verbreitert jeden Farbauszug um das gewählte physische Maß. So überlappen benachbarte Farben leicht und kleine Passerungenauigkeiten erzeugen keine weißen Blitzer. 0 mm deaktiviert das Trapping. Meist reichen 0,05 bis 0,3 mm. Im Rastermodus deaktiviert.",
  "Area share: what percentage of the image area this overprint state covers (for halftones, the average share of overlapping dots).":
    "Flächenanteil: wie viel Prozent der Bildfläche dieser Überdruckzustand einnimmt (im Raster der mittlere Anteil der überlagerten Punkte).",
};
