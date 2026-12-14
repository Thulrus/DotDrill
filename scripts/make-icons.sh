#!/bin/sh
# Renders the PNG app icons from the SVG sources. Needs Inkscape.
set -e
cd "$(dirname "$0")/../public/icons"
inkscape icon.svg -w 192 -h 192 -o icon-192.png
inkscape icon.svg -w 512 -h 512 -o icon-512.png
inkscape ../../scripts/maskable-icon.svg -w 512 -h 512 -o maskable-512.png
inkscape ../../scripts/maskable-icon.svg -w 180 -h 180 -o apple-touch-icon.png
