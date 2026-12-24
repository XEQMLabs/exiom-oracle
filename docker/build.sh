#!/usr/bin/env bash
# Build (and optionally push) the multi-arch EXIOM Oracle sidecar image.
#
# COPY-not-build: this does NOT compile the sidecar. It downloads the published
# static-musl release binaries, verifies their checksums, and bakes them into a
# minimal runtime image. Run it on the fernando build host (see RELEASING.md).
#
# Usage:
#   docker/build.sh <version>            # build host-arch image, load it locally (smoke test)
#   docker/build.sh <version> --push     # build amd64+arm64 manifest and push to GHCR
#
# Example:
#   docker/build.sh 0.1.7 --push
#
# Env overrides:
#   EXIOM_ORACLE_REPO   repo holding the release assets (default: XEQMLabs/exiom-platform)
#   IMAGE               image reference (default: ghcr.io/xeqmlabs/exiom-oracle-sidecar)
#
# Requires: docker (with buildx), gh (authenticated), sha256sum, tar.
set -euo pipefail

VERSION=${1:?usage: build.sh <version> [--push]}
PUSH=${2:-}
REPO=${EXIOM_ORACLE_REPO:-XEQMLabs/exiom-platform}
IMAGE=${IMAGE:-ghcr.io/xeqmlabs/exiom-oracle-sidecar}
TAG="sidecar-v${VERSION}"

HERE=$(cd "$(dirname "$0")" && pwd)
CTX="$HERE/dist"
rm -rf "$CTX"; mkdir -p "$CTX"

# docker arch -> the rust target triple used in the release asset names.
declare -A TRIPLE=( [amd64]=x86_64-unknown-linux-musl [arm64]=aarch64-unknown-linux-musl )

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

echo ">> fetching $TAG binaries from $REPO"
gh release download "$TAG" -R "$REPO" -D "$tmp" \
  -p 'exiom-oracle-*-unknown-linux-musl.tar.gz' -p 'SHA256SUMS*'

echo ">> verifying checksums"
( cd "$tmp" && { [ -f SHA256SUMS.binaries ] && sha256sum -c SHA256SUMS.binaries || sha256sum -c SHA256SUMS; } )

for arch in amd64 arm64; do
  triple=${TRIPLE[$arch]}
  tb="$tmp/exiom-oracle-${VERSION}-${triple}.tar.gz"
  [ -f "$tb" ] || { echo "!! missing release asset: $(basename "$tb")" >&2; exit 1; }
  mkdir -p "$CTX/$arch"
  tar -xzf "$tb" -C "$tmp"
  cp "$tmp/exiom-oracle-${VERSION}-${triple}/exiom-oracle" "$CTX/$arch/exiom-oracle"
done

echo ">> staged binaries:"
find "$CTX" -type f -name exiom-oracle -exec sha256sum {} \;

if [ "$PUSH" = "--push" ]; then
  echo ">> building + pushing multi-arch manifest to ${IMAGE}:${VERSION} and :latest"
  docker buildx build --platform linux/amd64,linux/arm64 \
    --build-arg "VERSION=${VERSION}" \
    -t "${IMAGE}:${VERSION}" -t "${IMAGE}:latest" \
    -f "$HERE/Dockerfile" --push "$HERE"
else
  echo ">> building host-arch image ${IMAGE}:${VERSION} (loaded locally, not pushed)"
  docker buildx build \
    --build-arg "VERSION=${VERSION}" \
    -t "${IMAGE}:${VERSION}" \
    -f "$HERE/Dockerfile" --load "$HERE"
  echo ">> smoke test: ${IMAGE}:${VERSION} --version"
  docker run --rm "${IMAGE}:${VERSION}" --version || true
fi
