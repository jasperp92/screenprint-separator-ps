"use strict";

// Standardbibliothek, übernommen aus color_library.json der Python-App.
// Namen auf Englisch; die Übersetzung steht in locales/.
// Eigene Farben (z. B. RAL/HKS als Lab-Werte) lassen sich im Panel importieren.
module.exports = {
  "schema_version": 1,
  "description": "Lokale, benutzerverwaltete Druckfarben. Pantone-Werte nur aus einer lizenzierten oder gemessenen Quelle eintragen.",
  "colors": [
    {
      "id": "custom-green",
      "name": "Dark green",
      "system": "custom",
      "cmyk": [
        94.0,
        0.0,
        15.0,
        81.0
      ]
    },
    {
      "id": "custom-yellow",
      "name": "Light yellow",
      "system": "custom",
      "cmyk": [
        0.0,
        5.0,
        39.0,
        0.0
      ]
    },
    {
      "id": "custom-blue",
      "name": "Light blue",
      "system": "custom",
      "cmyk": [
        22.0,
        16.0,
        0.0,
        0.0
      ]
    },
    {
      "id": "paper-black",
      "name": "Black",
      "system": "paper",
      "rgb": [
        0,
        0,
        0
      ]
    },
    {
      "id": "paper-bright-white",
      "name": "Bright white",
      "system": "paper",
      "rgb": [
        255,
        255,
        255
      ]
    },
    {
      "id": "paper-natural-white",
      "name": "Natural white",
      "system": "paper",
      "rgb": [
        238,
        233,
        215
      ]
    },
    {
      "id": "paper-cream",
      "name": "Cream",
      "system": "paper",
      "rgb": [
        231,
        216,
        176
      ]
    },
    {
      "id": "paper-light-gray",
      "name": "Light gray",
      "system": "paper",
      "rgb": [
        205,
        205,
        200
      ]
    },
    {
      "id": "paper-warm-gray",
      "name": "Warm gray",
      "system": "paper",
      "rgb": [
        191,
        188,
        181
      ]
    },
    {
      "id": "paper-kraft",
      "name": "Kraft paper",
      "system": "paper",
      "rgb": [
        181,
        145,
        93
      ]
    }
  ]
};
