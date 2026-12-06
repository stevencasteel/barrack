#!/bin/sh
# Upload the web build to itch.io with butler (https://itch.io/docs/butler/).
# GitHub Pages deploys automatically on every push to main.
set -e
cd "$(dirname "$0")"
VERSION="${1:-$(git rev-parse --short HEAD)}"
BUILD="$(mktemp -d)/bulwark"
mkdir -p "$BUILD"
cp -R index.html js assets "$BUILD/"
butler push "$BUILD" stevencasteel/bulwark:html5 --userversion "$VERSION"
