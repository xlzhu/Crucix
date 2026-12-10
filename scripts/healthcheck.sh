#!/bin/sh
# Container health probe.
#
# The old HEALTHCHECK requested http://localhost:3117/api/health unconditionally,
# while the app and compose both honour PORT. With PORT=3118 a perfectly healthy
# container was reported unhealthy. Keep the probe and the app on the same value.
# EXPOSE is build-time metadata only, so it is intentionally not used here.
export PORT="${PORT:-3117}"

# node is guaranteed in this image (and is what the app itself runs on), so the
# probe does not depend on busybox wget quirks. A hung /api/health must not outlive
# the HEALTHCHECK --timeout of 10s.
exec node -e '
const ac = new AbortController();
const timer = setTimeout(() => ac.abort(), 5000);
fetch("http://127.0.0.1:" + process.env.PORT + "/api/health", { signal: ac.signal })
  .then((r) => { clearTimeout(timer); process.exit(r.ok ? 0 : 1); })
  .catch(() => { clearTimeout(timer); process.exit(1); });
'
