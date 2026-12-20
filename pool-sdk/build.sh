#!/bin/sh
set -eu
cd "$(dirname "$0")"
../Index/v4/node_modules/.bin/esbuild entry.mjs --bundle --inject:polyfill.js --format=esm --platform=browser '--define:process.env.NODE_ENV="production"' --define:process.browser=true --define:process.versions.node=undefined --minify --outfile=../site/solana-bundle.js
