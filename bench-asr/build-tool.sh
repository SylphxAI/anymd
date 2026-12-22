#!/usr/bin/env bash
set -euxo pipefail
case "$TOOL" in
  whisper) source_name=whisper.cpp; target=whisper-cli; extra="-DBUILD_SHARED_LIBS=OFF -DGGML_METAL=OFF -DWHISPER_BUILD_TESTS=OFF -DGGML_NATIVE=OFF" ;;
  transcribe-cpp) source_name=transcribe.cpp; target=transcribe-cli; extra="" ;;
esac
# Hosted runners of one label have different CPUs (EPYC 7763, 9V74, Xeon...); a binary
# tuned to the build machine dies with SIGILL on another. Pin an AVX2 floor instead.
if [ "$OSK" = linux ]; then
  extra="$extra -DGGML_AVX=ON -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON -DGGML_BMI2=ON"
  if [ "$TOOL" = transcribe-cpp ]; then extra="$extra -DTRANSCRIBE_X86_CONSERVATIVE=ON"; fi
fi
eval "$(python3 bench-asr/fetch_asset.py source "$source_name")"
git clone --recursive --depth 1 --branch "$TAG" "$REPO" "$RUNNER_TEMP/src"
test "$(git -C "$RUNNER_TEMP/src" rev-parse HEAD)" = "$COMMIT"
# shellcheck disable=SC2086
cmake -S "$RUNNER_TEMP/src" -B "$RUNNER_TEMP/src/build" -DCMAKE_BUILD_TYPE=Release $extra
cmake --build "$RUNNER_TEMP/src/build" -j 4 --target "$target"
mkdir -p "$RUNNER_TEMP/tool"
find "$RUNNER_TEMP/src/build" -name "$target" -type f -exec cp {} "$RUNNER_TEMP/tool/" \;
find "$RUNNER_TEMP/src/build" \( -name '*.so' -o -name '*.so.*' -o -name '*.dylib' \) -type f -exec cp -a {} "$RUNNER_TEMP/tool/" \;
ls -la "$RUNNER_TEMP/tool"
