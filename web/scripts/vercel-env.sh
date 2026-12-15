#!/bin/sh
# Copies every NAME=value line of a settings file into the linked Vercel project's production
# environment. Run in web after `vercel link`. It prints names only, never values.
# Usage: sh scripts/vercel-env.sh [.env.production.local]
set -e
FILE="${1:-.env.production.local}"
[ -f "$FILE" ] || { echo "No $FILE here." >&2; exit 1; }
missing=$(grep -E '^[A-Z_]+=$' "$FILE" | cut -d= -f1 | tr '\n' ' ')
[ -z "$missing" ] || { echo "Fill these in first: $missing" >&2; exit 1; }
grep -E '^[A-Z_]+=.+' "$FILE" | while IFS='=' read -r name value; do
  vercel env rm "$name" production --yes >/dev/null 2>&1 || true
  printf '%s' "$value" | vercel env add "$name" production >/dev/null
  echo "set $name"
done
