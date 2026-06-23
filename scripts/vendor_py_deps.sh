#!/usr/bin/env bash
# Vendor Python wheels for Decky's embedded CPython 3.11 (linux x86_64).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/py_modules"
STAGING="$(mktemp -d)"

cleanup() { rm -rf "$STAGING"; }
trap cleanup EXIT

python3 -m pip download -d "$STAGING" \
  --platform manylinux2014_x86_64 \
  --python-version 311 \
  --only-binary=:all: \
  sherpa-onnx sherpa-onnx-core

rm -rf "$DEST"
mkdir -p "$DEST"
for wheel in "$STAGING"/*.whl; do
  unzip -q -o "$wheel" -d "$DEST"
done

echo "Vendored Python deps into $DEST"
