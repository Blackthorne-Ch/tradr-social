#!/bin/sh
set -eu
node ops/check-deployment.mjs
exec "$@"
