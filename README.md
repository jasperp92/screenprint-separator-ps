# Screenprint Separator for Photoshop

A Photoshop plugin (UXP) for screen-print color separations. From an image and
1–5 predefined inks, it calculates the separations and shows a live preview of
all overprints (up to 32 states) and the halftone. The result is created as a
layer group or as spot channels, and the film positives can be exported.

The logic comes from the standalone app
[screenprint-separator](https://github.com/jasperp92/screenprint-separator)
(German UI). Image preparation (cropping, size, resolution, corrections) is done
in Photoshop.

The plugin UI is available in English and German.

![Detail of a painting: original, solid separation and halftone dots](docs/images/overview.png)

*Example used throughout this README: a detail of the painting at 1:1 (300 ppi).
Left to right: original, solid separation with four inks (lemon yellow, sky
blue, petrol, dark green on white paper) and the AM halftone at 36 lpi with real
dots. Painting: Jasper Precht, “Späti P-West”, oil on canvas, 2026.*

## Workflow

1. Prepare the image in Photoshop. The **document resolution is the film
   resolution** (for AM halftones e.g. 600–1200 ppi at print size).
2. Open **Plugins → Screenprint Separator**. The panel works like Camera Raw,
   but Photoshop stays usable: you can keep editing the image (e.g. brightness
   and contrast) and watch the separation update. Floating or wide, the
   preview is on the left and the settings on the right; docked in a narrow
   column, the preview is on top.
3. Choose the **Source** at the top of the settings:
   - **All visible layers (without separation)** (default): separates what you
     see, including layer masks, filters and adjustment layers. The
     “Separation” group is hidden while the image is read. The source follows
     the active document automatically.
   - **Selected layer**: only the pixels of one layer, without its mask. Select
     the layer and click **Active layer**.

   The preview follows changes to the source automatically (Options → “Update
   preview when the document changes”). It shows the simulation or single
   film positives, either fitted to the panel or zoomed to 100–400 % with
   real halftone dots. Clicking the image zooms in or moves the view.
4. Set paper, inks, overprint colors, halftone, smoothing and trapping in the
   tabs. Changes apply immediately and are kept.
5. **Create layers** creates a group “Separation” (an existing one is
   replaced). The layers only change when you click it. Alternatively, the
   result can be created as spot channels (see
   [Layer group or spot channels](#layer-group-or-spot-channels)).
   - “Paper” (fill layer) at the bottom.
   - One fill layer per ink, in print order, with a layer mask (= film positive),
     blend mode Normal and opacity = overprint strength. The stack itself thus
     shows the automatically calculated overprint colors.
   - “Simulation” (exact overprint colors). It is only visible when the layer
     stack cannot show the mix exactly (measured overprint colors, special
     options).

   Everything is a single history step (Ctrl/Cmd+Z).

   ![Layer group created by the plugin](docs/images/layers.svg)

   *The group for the example: one fill layer per ink with its mask (white =
   ink) and opacity. The simulation stays hidden because the stack already
   shows the overprints exactly.*
6. Retouch the masks (or spot channels) in Photoshop if needed.
7. **Export film positives …**: one 1-bit TIFF per ink (ink = black) at document
   resolution, optionally mirrored. The masks (or spot channels, depending on
   the variant) are read back from Photoshop, so retouching is included.

   ![Film positives for the four inks](docs/images/films.png)

   *The four film positives of the example's solid separation (black = ink).*

## Layer group or spot channels

Under **Options → Create as** you choose what the **Create** button produces.
Both contain the same separation; only the place in Photoshop differs.

| | Layer group (default) | Spot channels |
|---|---|---|
| Result | Group “Separation” with one fill layer per ink; the mask is the film positive | One spot channel per ink in the Channels panel, with the ink color and solidity = overprint strength |
| Overprint colors in Photoshop | exact (opacity or the “Simulation” layer) | approximate (Photoshop's spot channel preview) |
| Retouching | in the layer masks | directly in the channels (brush, curves, filters) |
| Suited for | checking the result, export of film positives | channel-based workflows and output to a RIP (PSD, TIFF, DCS 2.0, PDF with spot channels) |

**The document stays RGB.** Spot channels do not convert the image to another
color mode; they are added below the RGB channels, one per ink, like one
screen per ink. Photoshop shows them on top of the RGB image. To see only the
inks, hide the RGB channel (eye icon) in the Channels panel.

Creating again replaces the spot channels of the separation (recognized by
their names, e.g. “Ink 1 · Yellow”); other channels and an existing layer group
are not touched. **Export film positives …** reads from the chosen variant, so
retouching in the masks or channels is included. The plugin's own preview is
always exact.

## Halftone output and RIP

In the **Halftone** tab, **Output** decides who creates the dots:

- **Halftone dots (binary)**: the plugin rasterizes. The masks or channels
  contain finished dots at document resolution; the film positives can be
  printed without further processing.
- **Grayscale (RIP screens)**: the masks or channels contain the coverage as
  gray values, and a RIP creates the dots.

A **RIP** (Raster Image Processor, e.g. AccuRIP, FilmMaker, Wasatch) is software
between Photoshop and the film printer. It rasterizes gray values with the set
screen ruling, angle and dot shape, prints each ink as its own film with dense
black, and adds mirroring or registration marks. With a RIP, *Grayscale* is
usually the better choice, because the RIP produces dots matched to the
printer; without one, use *Halftone dots*.

## Terms

- **Film positive**: the printed transparency for one ink, used to expose the
  screen. Black = ink.
- **Overprint strength**: how much an ink covers the color underneath (0–100 %).
  Becomes the layer opacity or the spot channel solidity.
- **Overprint color**: the color where several inks print on top of each other.
- **Spot channel**: an extra channel in Photoshop for one ink with its own
  color; it is output as a separate plate.
- **RIP**: see [Halftone output and RIP](#halftone-output-and-rip).

## Colors

- **Paper and inks**: from the library, as CMYK or as a Lab reference (D50).
- **Color picker …**: opens the Photoshop color picker, including its color
  libraries. The result is taken as a Lab value. **Add to library** saves the
  current color permanently.
- **Reference colors (RAL, HKS …)**: import them as JSON with Lab values:

  ```json
  { "colors": [{ "id": "ral-3020", "name": "RAL 3020", "lab": [L, a, b] }] }
  ```

  Only enter values from a licensed source or your own measurements. The most
  accurate values are measurements of the actual ink printed on the paper you
  use.
- **Overprint colors**: calculated automatically from overprint strength and
  print order, or set per combination as a Lab measurement or library color,
  each with its own bias.

## Differences from the standalone app

The workflow and logic are the same; the palette and the solid color
assignment are tested against the Python app. Some parts are improved:

- **Solid**: exact ΔE00 assignment per color instead of a coarse lookup table.
- **AM halftone**: coverages are interpolated trilinearly, so gradients show no
  steps. **Tone optimization** adjusts the coverages so that the printed mix of
  overlapping dots (Neugebauer model, mixed in XYZ) matches the image color.
  0 % behaves like the app.

  ![Halftone detail: original and simulated dots](docs/images/halftone-detail.png)

  *The example zoomed 3×: original and the overlapping halftone dots of all four
  inks as they print.*
- **Fit preview of halftones**: *Automatic* (default) shows the real dots as
  soon as a halftone cell is at least 4 px on screen, otherwise the *blended
  look*, the expected color impression without moiré. Both can also be chosen
  explicitly; zoomed views always show the real dots.
- **Smoothing and trapping** are scaled to the preview size, so preview and
  result match.
- **Quick preview**: while settings change, the preview first shows a fast
  draft (half size, coarse color table); the exact preview follows half a
  second after the last change.
- **Zoom views** read only the visible area at full resolution.
- **Live source**: the preview follows changes in the document; the source can
  be all visible layers, including masks, filters and adjustment layers.
- **Spot channels** as an additional output.

## Installation

Requires Photoshop 2024 (version 25) or later.

1. Download the `.ccx` file from the
   [latest release](https://github.com/jasperp92/screenprint-separator-ps/releases).
2. Double-click it. The Creative Cloud desktop app installs the plugin. It may
   warn that the plugin does not come from the Adobe marketplace; confirm to
   install.
3. In Photoshop, open **Plugins → Screenprint Separator**.

To uninstall, use **Plugins → Manage Plugins** in Photoshop or the Creative
Cloud app.

## Loading the plugin in Photoshop (development)

Requires Photoshop 2024 (version 25) or later.

1. In Photoshop, go to **Preferences → Plugins**, **enable developer mode** and
   restart Photoshop.
2. Install and start the **UXP Developer Tool** from the Creative Cloud app.
3. Choose **Add Plugin**, open `plugin/manifest.json`, then click **Load**.
4. The panel appears under **Plugins → Screenprint Separator**.

The panel shows errors at the bottom; details are in the UXP Developer Tool
under **Debug**.

## Languages

The plugin follows the language of the Photoshop UI: German if Photoshop runs
in German, otherwise English. The language can be set explicitly under
**Options → Language**.

Texts in the code are English and serve as keys. Translations live in
`plugin/locales/`, one file per language. To add a language, copy `de.js`,
translate the values and register the file in `plugin/i18n.js`. `npm test`
reports missing or unused entries. Contributions are welcome.

## Tests

The calculation code in `plugin/core/` does not depend on Photoshop and can be
tested with Node (version 18 or later):

```bash
npm test
```

This includes a completeness check of the translations and a smoke test
(`test/ui-smoke.js`) that builds the panel without Photoshop in both languages,
clicks through all tabs and creates layers.

`npm run package` builds the `.ccx` from the last commit.
`test/make_golden.py` regenerates the reference data from the Python app.
`scripts/make-readme-images.js` regenerates the images in `docs/images` from
`docs/images/source.png` with the plugin's own separation code.

## License

MIT, see [LICENSE](LICENSE). Free to use, modify and distribute.

The example images are an exception: the painting “Späti P-West” (oil on
canvas, 2026) and the images in `docs/images` derived from it are © Jasper
Precht and are not covered by the MIT license.
