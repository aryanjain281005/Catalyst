#!/bin/sh
# Builds GrowthLoop-Documentation.pdf from DOCUMENTATION.md. Needs pandoc and Google Chrome.
set -e
cd "$(dirname "$0")"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
trap 'rm -f .documentation.html' EXIT
pandoc DOCUMENTATION.md -f markdown+implicit_figures -s --css pdf.css -o .documentation.html
"$CHROME" --headless --no-pdf-header-footer --print-to-pdf=GrowthLoop-Documentation.pdf "file://$PWD/.documentation.html" 2>/dev/null
