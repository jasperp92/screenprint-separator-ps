"""Erzeugt Vergleichsdaten aus der Python-App (screenprint-separator).

Aufruf aus dem Python-Repo:
    .venv/Scripts/python ../screenprint-separator-ps/test/make_golden.py
"""
import json
import random
from pathlib import Path

import numpy as np

from screenprint_separator.models.ink import Ink
from screenprint_separator.processing.color_classifier import ColorClassifier
from screenprint_separator.processing.color_library import color_from_cmyk
from screenprint_separator.processing.palette import build_overprint_palette

random.seed(7)
colors = [[random.randrange(256) for _ in range(3)] for _ in range(300)]


def ink(name, cmyk, opacity=0.72, bias=0.0):
    rgb, lab = color_from_cmyk(cmyk)
    return Ink(name=name, lab=lab, rgb_preview=rgb, cmyk=cmyk, opacity=opacity, bias=bias)


cases = []
for case in [
    dict(name="drei Farben", inks=[("Gelb", (0, 5, 39, 0)), ("Blau", (22, 16, 0, 0)), ("Grün", (94, 0, 15, 81))], paper=(255, 255, 255)),
    dict(name="Biases und Papier ignoriert", inks=[("Rot", (0, 90, 80, 0), 0.6, 2.0), ("Blau", (90, 60, 0, 0), 0.9, -1.5)], paper=(238, 233, 215), ignore=True, paper_bias=3.0),
    dict(name="fünf Farben gemessen", inks=[("C", (100, 0, 0, 0)), ("M", (0, 100, 0, 0)), ("Y", (0, 0, 100, 0)), ("K", (0, 0, 0, 100)), ("O", (0, 50, 100, 0))], paper=(255, 255, 255), measured={6: (40.0, 10.0, -45.0)}),
]:
    inks = [ink(*spec) for spec in case["inks"]]
    palette = build_overprint_palette(
        inks, case["paper"], case.get("measured"),
        ignore_paper_in_mixing=case.get("ignore", False),
    )
    classifier = ColorClassifier(palette, [i.bias for i in inks], paper_bias=case.get("paper_bias", 0.0))
    from screenprint_separator.processing.color_converter import ColorConverter
    lab = ColorConverter.rgb_to_lab(np.asarray(colors, dtype=np.uint8))
    labels = classifier.classify(lab)
    cases.append({
        "name": case["name"],
        "inks": [{"cmyk": list(i.cmyk), "opacity": i.opacity, "bias": i.bias} for i in inks],
        "paper": list(case["paper"]),
        "ignorePaper": case.get("ignore", False),
        "paperBias": case.get("paper_bias", 0.0),
        "measured": {str(k): list(v) for k, v in (case.get("measured") or {}).items()},
        "paletteRgb": palette.rgb.tolist(),
        "paletteLab": palette.lab.round(4).tolist(),
        "labels": labels.tolist(),
    })

out = Path(__file__).parent / "fixtures" / "python-golden.json"
out.write_text(json.dumps({"colors": colors, "cases": cases}), encoding="utf-8")
print("geschrieben:", out)
