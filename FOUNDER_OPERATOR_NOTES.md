# EXIOM Oracle: Founder Operator Notes

These notes are for the founding operators we are inviting to run an EXIOM Oracle
node. They cover what the oracle is, what running it gets you, the two supported
ways to install it, and how a node becomes a committee member that signs.

There are two supported install paths, and they are equals. Pick whichever fits
how you run:

- **Installer** (service node + oracle sidecar, maintained by XEQMLabs):
  https://github.com/vellitas/xeqm-node-installer-script
- **Docker** (containerised sidecar): `ghcr.io/xeqmlabs/exiom-oracle-sidecar`

Oracle artifacts, operator docs, and the Docker compose file live at
https://github.com/XEQMLabs/exiom-oracle.

---

## What you are running

The EXIOM Oracle sidecar is a small process you run alongside your XEQM service
node. Committee members together produce a threshold BLS signature over each
attestation (for example the compliance jurisdiction mask), which a contract on
the RH chain verifies. No single member can produce a valid attestation alone; it
takes at least the on-chain threshold of the committee.

Running the sidecar confers no authority on its own. Downloading and starting it
does nothing until you complete enrollment and are added to the committee (below).
The binary is open to run; membership is gated.

## Before you start

You need:

1. A **registered, staked XEQM service node** that you operate. The oracle binds
   to that node's identity; it is not a standalone service. The installer below
   can set up the node itself if you do not have one yet.
2. The node's **admin RPC** reachable from the sidecar (both install paths wire
   this up for you when the sidecar runs on the same host).
3. A host that can keep the sidecar running continuously (it polls every 60s).

Two things we ask of founders specifically, because they are what makes the
committee stronger rather than just bigger:

- **One seat per operator.** A seat maps to a distinct operator identity. Ten
  sidecars from one operator count as one seat, not ten.
- **Diverse infrastructure.** Please run on infrastructure that is not already
  heavily represented in the committee (your own hardware, or a provider and
  region that is not already saturated). Seats are admitted with a per-facility
  limit, so concentration in one datacenter will be declined.
- **Self-hosted or your own VPS only.** Run the node and sidecar on hardware you
  control or a VPS you rent directly. Managed node-as-a-service platforms (for
  example NodeHub.io) are not eligible, because they place your seat on
  infrastructure you do not control and concentrate it with every other customer
  on that same platform, which is the opposite of the diversity a committee seat
  is meant to add.

## Install

Both paths fetch the exact same published binary and verify it against its
SHA-256 checksum. The binary is downloaded from the signed GitHub release, which
is the single source of truth for every component; the installer and the Docker
build both check it before running it.

### Option A: the XEQM node installer

The installer handles everything on a Linux (Ubuntu 22.04/24.04) host: the
service node, the oracle sidecar, its config, the systemd service, and firewall.
Pin to the tested release tag:

```bash
sudo apt -y install git
sudo git clone --branch v6.5 https://github.com/vellitas/xeqm-node-installer-script /opt/xeqm-node-installer-script
cd /opt/xeqm-node-installer-script
sudo bash xeqm-manager.sh
```

`xeqm-manager.sh` opens an interactive menu; choose the EXIOM Oracle sidecar
option. If your node is already running and you only want to add the sidecar,
run `sudo bash sidecar.sh` instead. Either way the installer discovers your
node, fetches and checksum-verifies the `exiom-oracle` binary for your
architecture from its GitHub release, writes the config, and installs the
`exiom-oracle` service. Full walk-through:
[`USER_GUIDE.md`](https://github.com/vellitas/xeqm-node-installer-script/blob/main/USER_GUIDE.md).

### Option B: Docker

If you prefer containers, run the sidecar from the published image alongside your
node so it can reach the node's admin RPC over a shared network namespace:

```
docker pull ghcr.io/xeqmlabs/exiom-oracle-sidecar:latest
```

The compose file, the exact run flags, and the config template are in the
artifacts repo under
[`docker/`](https://github.com/XEQMLabs/exiom-oracle/tree/main/docker).

## Enroll and get seated

Whichever install path you used, becoming a committee member is the same:

1. With the node running and the sidecar configured, enroll once. Point it at your
   node's own config file and run it as root (the installer writes the config
   root-owned):
   ```
   sudo exiom-oracle --config /etc/exiom-oracle/<your-node>.toml --enroll
   ```
   Use the config the installer created for your node — for example
   `/etc/exiom-oracle/snode-9251.toml`, named for your node's admin-RPC port. A bare
   `exiom-oracle --enroll` reads the *default* `/etc/exiom-oracle/config.toml`, which
   the installer did not create, and fails with
   `cannot read config /etc/exiom-oracle/config.toml: Permission denied (os error 13)`
   — that means it looked at the wrong file, not that your node's config has a
   permissions problem. (In Docker, run the same `--enroll` command inside the sidecar
   container, against the config path configured there.) Enrolling reads your node's
   identity over the admin RPC and registers your oracle with the platform; it proves
   possession of its signing key, so you never send a key by hand. A sidecar started
   before enrolling exits with `not enrolled`.
2. Start (or restart) the sidecar service. It will poll and wait.
3. We add your enrolled oracle to the on-chain committee from the owner Safe.
   There is a short on-chain timelock on an add, so it is not instant. **Until you are
   seated, your sidecar polls and logs that it is "enrolled but not yet seated" — this
   is expected and means it is healthy and waiting**, so a `403 … not a member
   registered with the gate` in the log before you are added is normal, not an error.
   Once you are added, your sidecar begins signing automatically.

Check status any time:

```
curl -s https://api.exiom.network/v1/oracle/config         # threshold and timings
curl -s https://api.exiom.network/v1/oracle/gate/members   # current committee roster
curl -s https://api.exiom.network/v1/oracle/readiness      # overall health
```

## Keeping the sidecar current

New releases are published to the oracle's GitHub release page. The installer
re-fetches the latest signed, checksum-verified binary when you re-run it, and
the Docker image's `:latest` tag tracks the newest release. We will let you know
when an upgrade matters; there is no forced auto-update on your host.

## What your seat means, and where this is going

The committee today is operated by XEQMLabs. That means the current trust model
is federated, not decentralized: until enough independent operators hold seats,
XEQMLabs could in principle act alone. Founders taking seats is exactly what
begins to change that, and it is the honest reason we are inviting you.

The committee grows as operators join, and the signing threshold scales with the
member count automatically. As independent operators come online and are seated
on diverse infrastructure, the point is reached where no single operator holds
enough seats to produce an attestation alone. That is the milestone that turns
"federated" into meaningfully decentralized for forgery, which is the property
that matters most for an oracle that holds no funds. A further milestone, with
more independents, removes any single operator's ability to stall the committee
as well.

We will keep the current state visible rather than claim more than is true. The
platform publishes a readiness and mode signal, and the committee flips from
setup to operational at the HF23 network upgrade, when the infrastructure
diversity signal the committee relies on becomes trustless. During this setup and
soak period the attestation path runs and is exercised, but we are not asking
anyone to place binding reliance on it yet.

## Why you can trust a binary you cannot rebuild

The sidecar is distributed as a binary; the source is proprietary. The trust
basis does not depend on you rebuilding it:

- The primary guarantee is **on-chain**. The gate verifies a threshold BLS
  aggregate, and the threshold is derived on-chain from the member count. A
  forged attestation would require collusion of at least the threshold of the
  committee, which you can audit by reading the gate and the roster yourself.
- Releases are **checksum-verifiable**. Every binary is published with a
  SHA-256 checksum; the installer and the Docker build both verify against it,
  so you can confirm you are running exactly what we published.
- An **independent third-party audit** of the implementation is planned, with the
  report published and bound on-chain to the released binary's hash.

The honest limit: this proves provenance and an audited build, it does not prove
the binary is free of bugs. That is a weaker guarantee than rebuilding from
source.

## Support

Open an issue at https://github.com/XEQMLabs/exiom-oracle for sidecar and operator
questions, or at the installer repo for install questions. Please send security
reports to legal@vellitas.com, not the public issue trackers.
