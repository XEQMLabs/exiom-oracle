# EXIOM Oracle sidecar

Distribution and operator documentation for the **EXIOM Oracle sidecar** — the
process a service-node operator runs alongside their node to participate in the
EXIOM Oracle committee.

The sidecar's source is maintained privately. Only built artifacts (release
binaries and the container image) are published here.

**Building on the EXIOM API?** See [`demos/`](demos) for working example apps —
a verifiable fair draw, a secret-ballot voting demo, and a guided API walkthrough.

## Who can run it

Downloading and running the sidecar is open, but **running it confers no
authority on its own.** To become a committee member that signs attestations you
must:

1. run the sidecar against a **registered, staked XEQM service node** you operate,
2. let it **enroll** with the platform (it proves possession of its signing key —
   you never send a key by hand), and
3. be **added to the on-chain committee** by the owner Safe.

Until those steps complete, the sidecar is inert. Membership is gated; the binary
is not.

## Get it

**Docker (recommended):**

```
docker pull ghcr.io/xeqmlabs/exiom-oracle-sidecar:latest
```

Run it alongside your node so it can read the node's admin RPC over the shared
network namespace (see [`docker/`](docker/)).

**Binary:**

Download the static build for your architecture (`x86_64` and `aarch64`), verify
its checksum against `SHA256SUMS`, and run it as a service. Each release ships
`x86_64` and `aarch64` static-musl tarballs; the installer selects, downloads,
and checksum-verifies the right one for you.

> Release binaries are published per [`RELEASING.md`](RELEASING.md). Until they
> are mirrored onto this repo's Releases, point the installer at the source repo
> with `EXIOM_ORACLE_REPO`.

## Configure

The sidecar reads a single TOML file (default `/etc/exiom-oracle/config.toml`).
A starter is written by `exiom-oracle --init`; replace its testnet values with the
current **mainnet** values below. See [`config/config.toml.example`](config/config.toml.example).

```toml
[daemon]
rpc_url = "http://127.0.0.1:9231"   # your node's admin RPC (Docker nodes: 9231)

[platform]
api_url = "https://api.exiom.network"

[chain]
gate_address = "0x2e1A26a55cB53AB4bA6d097f9f69de61E1efFA84"   # AttestationGate V5
chain_id     = 4663

[[mask_source]]
name   = "vellitas"
url    = "https://exiom.vellitas.com/v1/mask/current"
pubkey = "4dddf386a545ee35b531325bb51f09bc5a33862c36a713d14dc337ab618a14da"
```

Notes:
- These are the values to set inside the starter's sections; keep its other
  sections (`[identity]`, `[duty]`, `[relay]`). The full file is in the example.
- The gate is **V5** and is sealed. Do not use older gate addresses.
- The old single `mask_source_url` field is no longer accepted — use the
  `[[mask_source]]` block with the publisher pubkey shown above.
- `rpc_url` points at the node's admin RPC. Dockerized nodes expose it on `9231`;
  a bare-metal node started with defaults uses `18231`.

## Enroll

Point the sidecar at a node whose service node is registered and staked, then
run `exiom-oracle --enroll` once. It reads the node's identity over the admin RPC
and registers the oracle address with the platform (it proves possession of its
key; you never send a key by hand). Then start it. It begins answering duties
once the owner adds it to the committee. A sidecar started before enrolling exits
with `not enrolled`. Check status:

```
curl -s https://api.exiom.network/v1/oracle/config        # threshold and timings
curl -s https://api.exiom.network/v1/oracle/gate/members  # committee roster
```

## Support

Open an issue here for sidecar/operator questions. Security reports go to
legal@vellitas.com, not the issue tracker.
