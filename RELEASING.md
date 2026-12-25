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

## Cutting a release (current process)

The musl binaries are built in the private platform repo by the
`sidecar-release` workflow on a `sidecar-v*` tag; it publishes the per-arch
tarballs + `SHA256SUMS` as a GitHub Release there.

The container image is built from those binaries by [`docker/build.sh`](docker/build.sh)
on the fernando build host — COPY-not-build, so it never recompiles the sidecar:

```
# smoke test the host-arch image first
docker/build.sh 0.1.7
# then build + push the multi-arch manifest to GHCR
docker/build.sh 0.1.7 --push
```

`build.sh` downloads the release assets (default from `XEQMLabs/exiom-platform`,
override with `EXIOM_ORACLE_REPO`), verifies checksums, and pushes
`ghcr.io/xeqmlabs/exiom-oracle-sidecar:<version>` + `:latest`.

**Binary mirror.** The release binaries currently live on the platform repo's
Releases; the one-line installer resolves them via `EXIOM_ORACLE_REPO`. Mirroring
them onto this repo's Releases (so operators have a single public home) is the
remaining manual step. Keep the mirror and the GHCR push in lockstep with the
same version.

## Still to automate

A workflow in the private platform repo that, on a `sidecar-v*` tag, builds the
binaries, runs `docker/build.sh --push`, and mirrors the binaries onto this
repo's Releases — removing the hand steps above.

## Licensing

Proprietary, binary-only (see `LICENSE`, `NOTICE`). Copyright Vellitas LLC. The
Software is distributed only as a compiled binary; the source is not published.
Operators are licensed to run the unmodified binary to operate an EXIOM Oracle on
the XEQM network; no modification, reverse-engineering, redistribution, or ownership.
The LICENSE is a draft pending legal review.
