# Docker

The tested Dockerfile and compose file land here. The hard constraints they must
satisfy (so an operator can add the oracle to a node they already run, with no new
box and no new stake):

- **Share the node container's network namespace** (`network_mode: "service:<node>"`).
  The node's admin RPC binds to `127.0.0.1` and is not published, and the sidecar
  accepts a plaintext daemon URL only on loopback, so the sidecar must sit inside
  the node's netns to reach it.
- **`rpc_url = http://127.0.0.1:9231`** for Dockerized nodes (the admin RPC port).
- **Persist the key volume** (`/etc/exiom-oracle`): it is the committee identity.
  Back it up; supply the passphrase via a secret, never baked into the image.
- **One sidecar container per node** on multi-node hosts.
- Image is **COPY-not-build** from the static-musl release binary, multi-arch
  (`amd64` + `aarch64`); no Boost/OpenSSL in the runtime image.
- No published ports; a small memory limit is fine (Argon2id at key unlock).

The image is published to `ghcr.io/xeqmlabs/exiom-oracle-sidecar`.
