# Releasing

This repo ships **artifacts only**. The sidecar source is built in the private
platform repo; a release job publishes the results here. Nothing in this repo
should contain source or secrets.

## What ships per release

- Static-musl binaries, one per arch: `x86_64` and `aarch64`, each with a
  `.sha256`.
- A multi-arch container image to `ghcr.io/xeqmlabs/exiom-oracle-sidecar`
  (manifest list covering `amd64` + `arm64`), tagged with the exact version and
  `latest`.

## Principles (so this does not get redone later)

- **Independent versioning.** The sidecar has its own version line; it is never
  tied to a node (`core-*`) or platform release tag.
- **Pinned, reproducible builds.** The sidecar is consensus-adjacent (its crypto
  is pinned to cross-language test vectors). Builds pin the toolchain and the
  binary hash is recorded in the release notes.
- **Checksums on everything**, so operators can verify downloads.
- **Config example stays current.** When the attestation gate is cut over, update
  `config/config.toml.example` and the README in the same change.
- **Public distribution, gated membership.** Publishing a binary grants no
  authority; committee membership requires enrollment with a staked service node
  plus an owner-Safe add. Keep that distinction explicit in operator docs.

## Pipeline (to wire up)

A workflow in the private platform repo builds the musl binaries and the image on
a tagged sidecar release, then publishes the binaries to this repo's Releases and
pushes the image to GHCR. Until that is wired, releases are cut by hand from the
fernando build host.

## Licensing

Proprietary, binary-only (see `LICENSE`, `NOTICE`). Copyright Vellitas LLC. The
Software is distributed only as a compiled binary; the source is not published.
Operators are licensed to run the unmodified binary to operate an EXIOM Oracle on
the XEQM network; no modification, reverse-engineering, redistribution, or ownership.
The LICENSE is a draft pending legal review.
