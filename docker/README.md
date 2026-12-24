# Docker

Run the EXIOM Oracle sidecar in a container alongside a node you already operate,
with no new box and no new stake.

Files here:

- **`Dockerfile`** — COPY-not-build runtime image. Bakes the released static-musl
  binary into a minimal `alpine` image (ca-certificates + tini, non-root user, no
  Boost/OpenSSL/toolchain).
- **`docker-compose.yml`** — reference service to drop next to your node.
- **`entrypoint.sh`** — baked into the image. Restarts the container when the
  node container restarts (see [Node restarts](#node-restarts)).
- **`build.sh`** — fetches a release's binaries, verifies checksums, and builds
  the multi-arch image (maintainer tool; see [`../RELEASING.md`](../RELEASING.md)).

## Hard constraints

These are not optional; the sidecar does not work otherwise:

- **Share the node container's network namespace** (`network_mode: "service:<node>"`).
  The node's admin RPC binds to `127.0.0.1` and is not published, and the sidecar
  accepts a plaintext daemon URL only on loopback, so the sidecar must sit inside
  the node's netns to reach it.
- **`rpc_url = http://127.0.0.1:9231`** for Dockerized nodes (the admin RPC port).
- **Persist the key volume** (`/etc/exiom-oracle`): it holds `config.key.enc`, the
  committee identity. Back it up offline; supply the passphrase via a secret,
  never baked into the image.
- **One sidecar container per node** on multi-node hosts.
- No published ports; a small memory limit is fine (Argon2id at key unlock).

## Run it

1. Copy `docker-compose.yml` into your node's compose project and set
   `<your-node-service>` to your node's service name.

   If your node was started with `docker run` and is not a compose service, keep
   the file on its own, set `network_mode: "container:<your-node-container-name>"`
   and delete the `depends_on` block.

2. Create the key dir and the passphrase secret next to the compose file, and
   give both to uid 10001, the user the container runs as. Without the `chown`
   the next steps fail with `Permission denied`:

   ```
   mkdir -p exiom-oracle secrets
   printf '%s' 'your-key-passphrase' > secrets/exiom_oracle_passphrase
   chmod 600 secrets/exiom_oracle_passphrase
   sudo chown -R 10001:10001 exiom-oracle secrets/exiom_oracle_passphrase
   ```

3. Put the mainnet config in place. Copy
   [`../config/config.toml.example`](../config/config.toml.example) to
   `exiom-oracle/config.toml`, then:

   ```
   sudo chown 10001:10001 exiom-oracle/config.toml
   ```

4. Generate the committee key (one time):

   ```
   docker compose run --rm exiom-oracle --init --config /etc/exiom-oracle/config.toml
   ```

   This writes `exiom-oracle/config.key.enc`, sealed with your passphrase.

5. Enroll (one time). The node must be running, registered and staked:

   ```
   docker compose run --rm exiom-oracle --enroll --config /etc/exiom-oracle/config.toml
   ```

   This reads the node's identity once over the admin RPC, posts the oracle
   pubkey and its proof-of-possession (no key is sent by hand) and saves the
   platform's token into `config.toml`.

6. Start it:

   ```
   docker compose up -d exiom-oracle
   ```

The sidecar answers duties once the owner adds it to the on-chain committee. A
sidecar started before step 5 exits with `not enrolled` and restarts in a loop.

## Node restarts

The sidecar lives in the node container's network. When the node container
restarts, Docker leaves the sidecar in the old, dead network. The image's
entrypoint notices, logs `lost the node container's network` and exits, and
`restart: unless-stopped` starts it again in the node's new network. Nothing to
do by hand.

When the node container is **replaced** (a new image, `docker rm` and
`docker run`, or a compose change that recreates it), recreate the sidecar too:

```
docker compose up -d --force-recreate exiom-oracle
```

## Clock

Keep the host NTP-synced. Argon2id key unlock and signing timestamps both depend
on it.

The image is published to `ghcr.io/xeqmlabs/exiom-oracle-sidecar`.
