# syntax=docker/dockerfile:1
# EXIOM Oracle sidecar — COPY-not-build runtime image.
#
# This does NOT compile the sidecar. It bakes the already-released static-musl
# binary into a minimal runtime image, so there is no Boost/OpenSSL/toolchain in
# the image. build.sh fetches the release artifacts and lays them out at
# dist/<targetarch>/exiom-oracle before invoking buildx.
FROM alpine:3.21

ARG TARGETARCH
ARG VERSION=unknown

LABEL org.opencontainers.image.title="exiom-oracle-sidecar" \
      org.opencontainers.image.description="EXIOM Oracle committee sidecar" \
      org.opencontainers.image.source="https://github.com/XEQMLabs/exiom-oracle" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.vendor="Vellitas LLC" \
      org.opencontainers.image.licenses="LicenseRef-Proprietary"

# ca-certificates: the sidecar makes HTTPS calls to the platform API and the mask
# source. tini: clean PID 1 signal handling and zombie reaping.
RUN apk add --no-cache ca-certificates tini \
 && addgroup -S -g 10001 exiom-oracle \
 && adduser  -S -u 10001 -G exiom-oracle -H -s /sbin/nologin exiom-oracle \
 && mkdir -p /etc/exiom-oracle \
 && chown exiom-oracle:exiom-oracle /etc/exiom-oracle

# Static-musl binary for this image's architecture (staged by build.sh).
COPY --chmod=0755 dist/${TARGETARCH}/exiom-oracle /usr/local/bin/exiom-oracle
# Exits when the node container's network goes away, so the restart policy rejoins it.
COPY --chmod=0755 entrypoint.sh /usr/local/bin/oracle-entrypoint

USER exiom-oracle:exiom-oracle

# config.toml + config.key.enc (the committee identity) live here. Mount a
# persistent, backed-up volume; never bake the key into the image.
VOLUME ["/etc/exiom-oracle"]

ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/oracle-entrypoint"]
CMD ["--config", "/etc/exiom-oracle/config.toml"]
