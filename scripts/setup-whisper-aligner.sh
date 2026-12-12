#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TOOLS_DIR="${WHISPER_CPP_HOME:-${HOME}/.local/share/whisper.cpp}"
MODEL_NAME="${WHISPER_MODEL_NAME:-base}"

if ! command -v git >/dev/null 2>&1 || ! command -v cmake >/dev/null 2>&1 || ! command -v c++ >/dev/null 2>&1; then
  echo "Install git, CMake and a C++ compiler before running this setup."
  exit 1
fi

mkdir -p "$(dirname "$TOOLS_DIR")"
if [[ ! -d "$TOOLS_DIR/.git" ]]; then
  git clone --depth 1 https://github.com/ggml-org/whisper.cpp.git "$TOOLS_DIR"
else
  echo "Using existing whisper.cpp checkout at $TOOLS_DIR"
fi

cmake -S "$TOOLS_DIR" -B "$TOOLS_DIR/build" \
  -DWHISPER_BUILD_TESTS=OFF \
  -DWHISPER_BUILD_EXAMPLES=ON
cmake --build "$TOOLS_DIR/build" --config Release -j "$(nproc)"

bash "$TOOLS_DIR/models/download-ggml-model.sh" "$MODEL_NAME"

WHISPER_CLI="$TOOLS_DIR/build/bin/whisper-cli"
WHISPER_MODEL="$TOOLS_DIR/models/ggml-$MODEL_NAME.bin"

if [[ ! -x "$WHISPER_CLI" || ! -f "$WHISPER_MODEL" ]]; then
  echo "Whisper CLI or model download is missing."
  exit 1
fi

echo
echo "Offline voiceover alignment is ready. Add these values to apps/api/.env:"
echo "WHISPER_CPP_PATH=$WHISPER_CLI"
echo "WHISPER_MODEL_PATH=$WHISPER_MODEL"
echo "WHISPER_THREADS=2"
echo
echo "Restart the API/render worker after updating the environment."
