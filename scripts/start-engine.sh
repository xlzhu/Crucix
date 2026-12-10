#!/usr/bin/env bash
# Start the local llama.cpp translation engine used by the news ticker + OSINT panels.
#
# Idempotent: if something already answers /v1/models on the port, it exits 0
# without touching the running process. Safe to run before every `npm start`.
#
# Usage:
#   ./scripts/start-engine.sh              # start (or report already running)
#   ./scripts/start-engine.sh --status     # only report, never start
#
# Overrides (environment):
#   TRANSLATION_PORT   default 8082
#   TRANSLATION_GGUF   absolute path to the .gguf file (required, see below)
#   LLAMA_SERVER       absolute path to the llama-server binary (auto-detected)

set -euo pipefail

PORT="${TRANSLATION_PORT:-8082}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG="$ROOT/runs/engine-${PORT}.log"

# Find the binary on PATH first, then in the usual install prefixes. The previous
# version hardcoded /opt/homebrew/bin/llama-server, which only exists on one machine.
find_bin() {
  if [ -n "${LLAMA_SERVER:-}" ]; then
    [ -x "$LLAMA_SERVER" ] && printf '%s\n' "$LLAMA_SERVER"
    return 0
  fi
  command -v llama-server 2>/dev/null && return 0
  for candidate in /opt/homebrew/bin/llama-server /usr/local/bin/llama-server /usr/bin/llama-server; do
    [ -x "$candidate" ] && { printf '%s\n' "$candidate"; return 0; }
  done
  return 1
}

# A path to the weights, not a fixed default: the model file does not ship with the
# repository and every install keeps it somewhere different. Order:
#   1. TRANSLATION_GGUF
#   2. the first *.gguf under ./models (the documented place to drop it)
#   3. the directory the original author used, if it happens to exist
find_model() {
  if [ -n "${TRANSLATION_GGUF:-}" ]; then
    [ -f "$TRANSLATION_GGUF" ] && printf '%s\n' "$TRANSLATION_GGUF"
    return 0
  fi
  local dir
  for dir in "$ROOT/models" "$HOME/Documents/OLLAMA/tencent/Hy-MT2-7B-GGUF"; do
    [ -d "$dir" ] || continue
    local hit
    hit="$(find "$dir" -maxdepth 3 -name '*.gguf' -type f 2>/dev/null | head -n 1)"
    [ -n "$hit" ] && { printf '%s\n' "$hit"; return 0; }
  done
  return 1
}

BIN="$(find_bin || true)"
MODEL="$(find_model || true)"

probe() {
  curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:${PORT}/v1/models" 2>/dev/null || echo 000
}

status_line() {
  local code
  code="$(probe)"
  if [ "$code" = "200" ]; then
    echo "[engine] UP on :${PORT} (ready for translation)"
    return 0
  fi
  echo "[engine] DOWN on :${PORT} (translation would fall back to source text)"
  return 1
}

if [ "${1:-}" = "--status" ]; then
  status_line
  exit $?
fi

if status_line; then
  exit 0
fi

if [ -z "$BIN" ]; then
  echo "[engine] llama-server not found on PATH or in /opt/homebrew/bin, /usr/local/bin."
  echo "[engine] install it (brew install llama.cpp) or point LLAMA_SERVER at the binary."
  echo "[engine] any OpenAI-compatible server works instead — set TRANSLATION_BASE_URL."
  exit 1
fi

if [ -z "$MODEL" ]; then
  echo "[engine] no model file found."
  echo "[engine] put a .gguf under models/ or set TRANSLATION_GGUF=/path/to/model.gguf"
  echo "[engine] the benchmarked model is Tencent Hy-MT2-7B Q4_K_M (see docs/T6-model-benchmark-zh.md)."
  exit 1
fi

mkdir -p "$ROOT/runs"
echo "[engine] starting llama-server on :${PORT}"
echo "[engine] model: $MODEL"
echo "[engine] log:   $LOG"

# -ngl 99  : offload every layer to Metal (measured 9.3 tok/s vs 6.4 without it)
# -fa on   : flash attention, cheaper prefill on long prompts
# -np 1    : single slot — the translator sends one request at a time
# -t 4     : leave cores for the dashboard itself
nohup "$BIN" -m "$MODEL" \
  --host 127.0.0.1 --port "$PORT" \
  -c 4096 --jinja -ngl 99 -fa on -np 1 -t 4 \
  >"$LOG" 2>&1 &

echo "[engine] waiting for the model to load..."
for _ in $(seq 1 60); do
  if [ "$(probe)" = "200" ]; then
    echo "[engine] UP on :${PORT}"
    exit 0
  fi
  sleep 2
done

echo "[engine] did not become ready within 120s — last log lines:"
tail -n 15 "$LOG" 2>/dev/null || true
exit 1
