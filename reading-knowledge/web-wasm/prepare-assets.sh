#!/bin/sh
set -eu
cd "$(dirname "$0")"
base=public/models/Xenova/bge-m3
revision=4de13258303883538bd53b696b452bf8099f0858
mkdir -p "$base/onnx" public/ort
for name in config.json tokenizer.json tokenizer_config.json special_tokens_map.json onnx/model_quantized.onnx; do
  if [ ! -s "$base/$name" ]; then
    curl -fL --retry 3 -o "$base/$name.part" "https://huggingface.co/Xenova/bge-m3/resolve/$revision/$name?download=true"
    mv "$base/$name.part" "$base/$name"
  fi
done
echo "0826f8c1ab9edf1801db86c61919d4d108e8bfc0b809ec823ad366882ff0b77d  $base/onnx/model_quantized.onnx" | shasum -a 256 -c -
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded*.wasm public/ort/
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded*.mjs public/ort/
node export-corpus.mjs
