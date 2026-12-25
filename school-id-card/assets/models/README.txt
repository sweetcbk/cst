AI Background Removal Model Hosting Notes
=========================================
By default, js/background-removal.js loads @imgly/background-removal and its ONNX/WASM model assets (~40 MB on first use) from jsDelivr CDN and caches them locally in the browser.

To self-host model assets for offline/intranet or custom GitHub Releases hosting:
1. Download the @imgly/background-removal-data package assets (onnx + wasm files).
2. Upload them to a GitHub Release or place them in this directory (assets/models/).
3. Enter the base URL (e.g., "./assets/models/" or your GitHub Releases asset URL) in Portal Settings -> AI Background Removal Model Path.
