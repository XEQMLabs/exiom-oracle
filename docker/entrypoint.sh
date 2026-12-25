#!/bin/sh
# EXIOM Oracle sidecar container entrypoint.
#
# The sidecar shares the node container's network. When the node container
# restarts, Docker gives the node a new network and leaves this container in the
# old, dead one. The sidecar keeps polling and never exits, so it would log
# errors and sign nothing until someone restarted it. This script notices the
# lost network and exits, and the restart policy brings the container back in
# the node's new network.
set -u

BIN=/usr/local/bin/exiom-oracle

# One-off commands run directly, with no watchdog.
for arg in "$@"; do
  case "$arg" in
    --init|--enroll|--help|-h|--version|-V) exec "$BIN" "$@" ;;
  esac
done

# True while any interface other than loopback exists.
has_network() {
  for dev in /sys/class/net/*; do
    [ -e "$dev" ] || continue
    [ "${dev##*/}" = "lo" ] || return 0
  done
  return 1
}

"$BIN" "$@" &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null' TERM INT

while kill -0 "$pid" 2>/dev/null; do
  if ! has_network; then
    echo "exiom-oracle: lost the node container's network (the node restarted); exiting so Docker restarts this container" >&2
    kill -TERM "$pid" 2>/dev/null
    wait "$pid" 2>/dev/null
    exit 75
  fi
  # Short sleeps so a stop request is acted on within a couple of seconds.
  sleep 2
done

wait "$pid"
exit $?
