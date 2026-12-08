"""Repo paths shared by the asset tools, so every script runs from any working directory.

art/source    the original painting and hand-made inputs; never written by a tool
art/masters   lossless PNG and JSON masters the build scripts write
assets        what the site loads; written only by optimize_assets.py
build/origin  scratch output of the one-time origin scripts (git-ignored); never read by the site
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ART_SOURCE = ROOT / "art" / "source"
ART_MASTERS = ROOT / "art" / "masters"
ASSETS = ROOT / "assets"
ORIGIN = ROOT / "build" / "origin"
