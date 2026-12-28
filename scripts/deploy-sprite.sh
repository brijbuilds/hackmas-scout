#!/usr/bin/env bash
# Deploy Sleigh Scout to a Fly.io Sprite. Run from the repo root with flyctl logged in (or SPRITE_TOKEN set).
# Usage: ./scripts/deploy-sprite.sh [sprite-name]
set -euo pipefail

SPRITE="${1:-sleigh-scout}"
FLY="${FLY:-$HOME/.fly/bin/fly}"

echo "==> Create Sprite (skip if it exists)"
"$FLY" sprites create --skip-console "$SPRITE" || true

echo "==> Copy project files into the Sprite"
tar --exclude=node_modules --exclude=.git --exclude=screenshots -cf - . \
  | "$FLY" sprites -s "$SPRITE" exec -- bash -c "mkdir -p /home/sprite/sleigh-scout && tar -xf - -C /home/sprite/sleigh-scout"
"$FLY" sprites -s "$SPRITE" exec -- bash -c "ls -la /home/sprite/sleigh-scout"

echo "==> Register the dashboard as a service on port 8080"
"$FLY" sprites -s "$SPRITE" exec -- sprite-env services delete scout 2>/dev/null || true
"$FLY" sprites -s "$SPRITE" exec -- sprite-env services create scout --restart always --http-port 8080 \
  -- /bin/sh -lc 'cd /home/sprite/sleigh-scout && exec node src/server.js'

echo "==> Make the demo URL public"
"$FLY" sprites -s "$SPRITE" config update --url-auth public --public-service scout || true

echo "==> Sprite info"
"$FLY" sprites -s "$SPRITE" info | sed -n '1,14p'

echo "==> Service URL (open this in a browser)"
"$FLY" sprites -s "$SPRITE" exec -- sprite-env services list
