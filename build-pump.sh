#!/bin/sh
set -eu
cd "$(dirname "$0")/Index/v4"
./node_modules/.bin/esbuild pump-entry.js --bundle --inject:polyfill.js --format=esm --platform=browser '--define:process.env.NODE_ENV="production"' --define:process.browser=true --minify --outfile=../../site/pump-bundle.js
