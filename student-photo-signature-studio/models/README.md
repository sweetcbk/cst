# Local AI Models — BSEB Student Photo & Signature Studio

This application runs **100% local browser-side AI** using **Transformers.js (ONNX Runtime Web)** with **WebGPU** acceleration and automatic **WebAssembly (WASM)** CPU fallback.

## Why Model Weights Are Downloaded on First Use
- Portrait segmentation ONNX weights (`Xenova/modnet` ~25 MB, `briaai/RMBG-1.4` ~44 MB) are too large to bundle cleanly in a lightweight GitHub Pages repository ZIP.
- On the first AI background removal request (or when clicking **Preload Model** in *Advanced Size & AI Settings*), your browser downloads the quantized ONNX model directly from Hugging Face CDN and stores it in the browser's **Cache Storage**.
- Subsequent photo edits and bulk batches reuse the cached model instance in memory without re-downloading.
- **No student photograph or signature is ever uploaded to any server.**

## Signature Cleaning Engine
- Signature processing uses a dedicated local **Web Worker** (`js/workers/signature-worker.js`) implementing adaptive illumination normalization and HSV black/blue ink preservation.
- It requires **zero external model downloads** and works immediately offline.

## Clearing Cached Models
Open **Advanced Size & AI Settings → AI Engine & Model Cache → Clear Cached Models** to remove cached model files from browser storage at any time.
