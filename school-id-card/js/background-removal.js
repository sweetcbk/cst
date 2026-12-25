/**
 * background-removal.js
 * Local browser-only Photo Editor combining Cropper.js, HTML5 Canvas,
 * and fast, reliable local AI Portrait Background Removal powered by
 * Google MediaPipe Tasks Vision (ImageSegmenter + selfie_segmenter, ~250 KB, runs 100% in-browser).
 * Also supports optional self-hosted @imgly/background-removal models if configured in Settings,
 * plus an instant offline studio backdrop cutout.
 * Zero server uploads — all student photographs remain strictly on the user's device.
 */

(function (global) {
  'use strict';

  const MEDIAPIPE_BUNDLE_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
  const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
  const SELFIE_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

  let segmenterPromise = null;

  async function getMediaPipeSegmenter(onProgress) {
    if (!segmenterPromise) {
      segmenterPromise = (async () => {
        onProgress({ stage: 'loading', percent: 20, message: 'Loading MediaPipe AI Vision runtime (local WASM)...' });
        const visionMod = await import(MEDIAPIPE_BUNDLE_URL);
        const { FilesetResolver, ImageSegmenter } = visionMod;
        if (!FilesetResolver || !ImageSegmenter) {
          throw new Error('MediaPipe Vision bundle did not export ImageSegmenter.');
        }

        onProgress({ stage: 'loading', percent: 50, message: 'Loading portrait segmentation model (~250 KB, cached locally)...' });
        const wasmFileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

        // Try GPU delegate first for speed, fall back gracefully to CPU WASM
        try {
          return await ImageSegmenter.createFromOptions(wasmFileset, {
            baseOptions: {
              modelAssetPath: SELFIE_MODEL_URL,
              delegate: 'GPU'
            },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true
          });
        } catch (_) {
          return await ImageSegmenter.createFromOptions(wasmFileset, {
            baseOptions: {
              modelAssetPath: SELFIE_MODEL_URL,
              delegate: 'CPU'
            },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true
          });
        }
      })().catch((err) => {
        segmenterPromise = null;
        throw err;
      });
    }
    return segmenterPromise;
  }

  function loadImageElement(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode image for background removal.'));
      img.src = src;
    });
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  /**
   * Determine average confidence in portrait center vs top corners to guarantee
   * we always select the PERSON mask and never accidentally invert foreground/background.
   */
  function scoreMaskAsPerson(floatArr, w, h) {
    let centerSum = 0, centerCnt = 0;
    const cx0 = Math.floor(w * 0.35), cx1 = Math.floor(w * 0.65);
    const cy0 = Math.floor(h * 0.30), cy1 = Math.floor(h * 0.70);
    for (let y = cy0; y < cy1; y += 2) {
      for (let x = cx0; x < cx1; x += 2) {
        centerSum += floatArr[y * w + x];
        centerCnt++;
      }
    }
    let cornerSum = 0, cornerCnt = 0;
    const padX = Math.max(2, Math.floor(w * 0.12));
    const padY = Math.max(2, Math.floor(h * 0.12));
    for (let y = 0; y < padY; y += 2) {
      for (let x = 0; x < padX; x += 2) {
        cornerSum += floatArr[y * w + x] + floatArr[y * w + (w - 1 - x)];
        cornerCnt += 2;
      }
    }
    const centerAvg = centerCnt ? centerSum / centerCnt : 0.5;
    const cornerAvg = cornerCnt ? cornerSum / cornerCnt : 0.5;
    return { centerAvg, cornerAvg, diff: centerAvg - cornerAvg };
  }

  /**
   * Run real AI portrait background removal 100% locally in the browser using MediaPipe ImageSegmenter.
   */
  async function removeBackgroundMediaPipe(imageDataUrl, onProgress) {
    const segmenter = await getMediaPipeSegmenter(onProgress);
    onProgress({ stage: 'processing', percent: 75, message: 'Segmenting student portrait locally...' });

    const img = await loadImageElement(imageDataUrl);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    const result = segmenter.segment(canvas);
    try {
      const masks = result.confidenceMasks;
      if (!masks || masks.length === 0) {
        throw new Error('AI segmenter returned no confidence masks.');
      }

      let chosenArr = null;
      let invertMask = false;

      if (masks.length >= 2) {
        const arr0 = masks[0].getAsFloat32Array();
        const arr1 = masks[1].getAsFloat32Array();
        const s0 = scoreMaskAsPerson(arr0, masks[0].width, masks[0].height);
        const s1 = scoreMaskAsPerson(arr1, masks[1].width, masks[1].height);
        chosenArr = s1.diff >= s0.diff ? arr1 : arr0;
      } else {
        const arr0 = masks[0].getAsFloat32Array();
        const s0 = scoreMaskAsPerson(arr0, masks[0].width, masks[0].height);
        chosenArr = arr0;
        invertMask = s0.diff < 0;
      }

      const maskW = masks[0].width;
      const maskH = masks[0].height;

      // Build alpha mask on an offscreen canvas (handles any mask-to-image dimension scaling smoothly)
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = maskW;
      maskCanvas.height = maskH;
      const mCtx = maskCanvas.getContext('2d');
      const maskImgData = mCtx.createImageData(maskW, maskH);
      const mData = maskImgData.data;

      for (let i = 0; i < chosenArr.length; i++) {
        let p = chosenArr[i];
        if (invertMask) p = 1.0 - p;
        // Crisp yet softly feathered edge alpha
        const alpha = Math.round(smoothstep(0.28, 0.72, p) * 255);
        const idx = i * 4;
        mData[idx] = 255;
        mData[idx + 1] = 255;
        mData[idx + 2] = 255;
        mData[idx + 3] = alpha;
      }
      mCtx.putImageData(maskImgData, 0, 0);

      // Apply smooth mask to full-resolution portrait using destination-in compositing
      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const outCtx = outCanvas.getContext('2d');
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';
      outCtx.drawImage(canvas, 0, 0, w, h);
      outCtx.globalCompositeOperation = 'destination-in';
      outCtx.drawImage(maskCanvas, 0, 0, w, h);
      outCtx.globalCompositeOperation = 'source-over';

      onProgress({ stage: 'done', percent: 100, message: 'AI Background removed locally!' });
      return outCanvas.toDataURL('image/png');
    } finally {
      if (result && typeof result.close === 'function') {
        result.close();
      }
    }
  }

  /**
   * Optional custom self-hosted @imgly/background-removal runner (only used when user explicitly sets publicPath in Settings)
   */
  async function removeBackgroundImglyCustom(imageDataUrl, publicPath, onProgress) {
    onProgress({ stage: 'loading', percent: 15, message: 'Loading custom self-hosted AI model...' });
    const mod = await import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.4.5/+esm');
    const removeBgFn = mod.removeBackground || mod.default;
    const parts = imageDataUrl.split(',');
    const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/png';
    const bstr = atob(parts[1]);
    const u8 = new Uint8Array(bstr.length);
    for (let i = 0; i < bstr.length; i++) u8[i] = bstr.charCodeAt(i);
    const blob = new Blob([u8], { type: mime });

    const outBlob = await removeBgFn(blob, {
      model: 'medium',
      publicPath,
      output: { format: 'image/png', quality: 0.95 },
      progress: (key, cur, tot) => {
        const pct = tot > 0 ? Math.min(95, Math.max(15, Math.round((cur / tot) * 100))) : 50;
        onProgress({ stage: 'processing', percent: pct, message: `Removing background locally (${pct}%)...` });
      }
    });

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        onProgress({ stage: 'done', percent: 100, message: 'AI Background removed locally!' });
        resolve(reader.result);
      };
      reader.onerror = () => reject(new Error('Failed to read AI result blob.'));
      reader.readAsDataURL(outBlob);
    });
  }

  /**
   * Public AI background removal entry point
   */
  async function removeBackgroundAI(imageDataUrl, options = {}) {
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
    if (options.publicPath && options.publicPath.trim()) {
      return removeBackgroundImglyCustom(imageDataUrl, options.publicPath.trim(), onProgress);
    }
    return removeBackgroundMediaPipe(imageDataUrl, onProgress);
  }

  /**
   * Fast offline fallback: Edge-connected flood-fill backdrop removal for uniform studio walls.
   */
  function removeBackdropOffline(imageDataUrl, tolerance = 38) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode image for offline backdrop removal.'));
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        const corners = [
          0,
          (w - 1) * 4,
          (Math.min(10, h - 1) * w) * 4,
          (Math.min(10, h - 1) * w + (w - 1)) * 4
        ];
        let sr = 0, sg = 0, sb = 0;
        for (const idx of corners) {
          sr += data[idx];
          sg += data[idx + 1];
          sb += data[idx + 2];
        }
        sr /= corners.length;
        sg /= corners.length;
        sb /= corners.length;

        const visited = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let head = 0, tail = 0;

        function enqueue(x, y) {
          const p = y * w + x;
          if (!visited[p]) {
            visited[p] = 1;
            queue[tail++] = p;
          }
        }

        for (let x = 0; x < w; x++) enqueue(x, 0);
        for (let y = 0; y < h; y++) { enqueue(0, y); enqueue(w - 1, y); }

        const tolSq = tolerance * tolerance * 3;
        while (head < tail) {
          const p = queue[head++];
          const i = p * 4;
          const dr = data[i] - sr;
          const dg = data[i + 1] - sg;
          const db = data[i + 2] - sb;
          if (dr * dr + dg * dg + db * db <= tolSq) {
            data[i + 3] = 0;
            const x = p % w;
            const y = (p - x) / w;
            if (x > 0) enqueue(x - 1, y);
            if (x < w - 1) enqueue(x + 1, y);
            if (y > 0) enqueue(x, y - 1);
            if (y < h - 1) enqueue(x, y + 1);
          }
        }

        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = imageDataUrl;
    });
  }

  function compositeBackground(sourceCanvasOrImg, bgColor, outputWidth = 420, outputHeight = 540) {
    const out = document.createElement('canvas');
    out.width = outputWidth;
    out.height = outputHeight;
    const ctx = out.getContext('2d');
    if (bgColor && bgColor !== 'transparent') {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, outputWidth, outputHeight);
    }
    ctx.drawImage(sourceCanvasOrImg, 0, 0, outputWidth, outputHeight);
    return out;
  }

  class LocalPhotoEditor {
    constructor(elements) {
      this.el = elements;
      this.cropper = null;
      this.originalDataUrl = '';
      this.workingDataUrl = '';
      this.bgColor = '#ffffff';
      this.aspectRatio = 35 / 45;
      this.scaleX = 1;
      this.fineAngle = 0;
      this.baseAngle = 0;
      this.onSaveCallback = null;
      this.isProcessing = false;
    }

    open(imageDataUrl, studentLabel, onSave) {
      if (!imageDataUrl) return;
      this.originalDataUrl = imageDataUrl;
      this.workingDataUrl = imageDataUrl;
      this.bgColor = '#ffffff';
      this.aspectRatio = 35 / 45;
      this.scaleX = 1;
      this.fineAngle = 0;
      this.baseAngle = 0;
      this.onSaveCallback = onSave;

      if (this.el.studentLabel) this.el.studentLabel.textContent = studentLabel || 'Student Photo';
      if (this.el.fineRotateInput) this.el.fineRotateInput.value = '0';
      if (this.el.fineRotateValue) this.el.fineRotateValue.textContent = '0°';
      if (this.el.customColorInput) this.el.customColorInput.value = '#ffffff';
      this.setStatus('');
      this.setBgSwatchActive('#ffffff');
      this.setAspectActive('passport');

      this.el.modal.classList.add('open');
      this.mountCropper(this.workingDataUrl);
    }

    close() {
      this.destroyCropper();
      this.el.modal.classList.remove('open');
    }

    destroyCropper() {
      if (this.cropper) {
        this.cropper.destroy();
        this.cropper = null;
      }
    }

    mountCropper(dataUrl) {
      this.destroyCropper();
      const img = this.el.image;
      img.onload = () => {
        if (!global.Cropper) {
          this.setStatus('Cropper.js failed to load. Check network connection.', 'error');
          return;
        }
        this.cropper = new global.Cropper(img, {
          aspectRatio: this.aspectRatio,
          viewMode: 1,
          dragMode: 'move',
          autoCropArea: 0.88,
          restore: false,
          guides: true,
          center: true,
          highlight: false,
          cropBoxMovable: true,
          cropBoxResizable: true,
          toggleDragModeOnDblclick: false,
          ready: () => this.updatePreview(),
          crop: () => this.updatePreview()
        });
      };
      img.src = dataUrl;
    }

    setStatus(msg, type = 'info', percent = null) {
      if (!this.el.statusBar) return;
      if (!msg) {
        this.el.statusBar.hidden = true;
        return;
      }
      this.el.statusBar.hidden = false;
      this.el.statusBar.className = `editor-status-bar status-${type}`;
      this.el.statusText.textContent = msg;
      if (this.el.progressFill) {
        this.el.progressWrap.hidden = percent === null;
        if (percent !== null) {
          this.el.progressFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
        }
      }
    }

    setBgColor(color) {
      this.bgColor = color;
      this.setBgSwatchActive(color);
      this.updatePreview();
    }

    setBgSwatchActive(color) {
      if (!this.el.bgSwatches) return;
      this.el.bgSwatches.forEach((btn) => btn.classList.toggle('active', btn.dataset.bg === color));
    }

    setAspect(mode) {
      if (mode === 'passport') this.aspectRatio = 35 / 45;
      else if (mode === 'square') this.aspectRatio = 1;
      else this.aspectRatio = NaN;
      this.setAspectActive(mode);
      if (this.cropper) {
        this.cropper.setAspectRatio(this.aspectRatio);
        this.updatePreview();
      }
    }

    setAspectActive(mode) {
      if (!this.el.aspectBtns) return;
      this.el.aspectBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.aspect === mode));
    }

    zoom(delta) { if (this.cropper) this.cropper.zoom(delta); }

    rotateStep(deg) {
      if (!this.cropper) return;
      this.baseAngle = (this.baseAngle + deg) % 360;
      this.cropper.rotateTo(this.baseAngle + this.fineAngle);
      this.updatePreview();
    }

    setFineRotation(angle) {
      this.fineAngle = Number(angle) || 0;
      if (this.el.fineRotateValue) this.el.fineRotateValue.textContent = `${this.fineAngle}°`;
      if (this.cropper) {
        this.cropper.rotateTo(this.baseAngle + this.fineAngle);
        this.updatePreview();
      }
    }

    flipHorizontal() {
      if (!this.cropper) return;
      this.scaleX = this.scaleX === 1 ? -1 : 1;
      this.cropper.scaleX(this.scaleX);
      this.updatePreview();
    }

    reset() {
      this.workingDataUrl = this.originalDataUrl;
      this.bgColor = '#ffffff';
      this.scaleX = 1;
      this.baseAngle = 0;
      this.fineAngle = 0;
      if (this.el.fineRotateInput) this.el.fineRotateInput.value = '0';
      if (this.el.fineRotateValue) this.el.fineRotateValue.textContent = '0°';
      this.setBgSwatchActive('#ffffff');
      this.setStatus('Photo reset to original.', 'info');
      this.mountCropper(this.workingDataUrl);
    }

    async runAiBackgroundRemoval(publicPath = '') {
      if (this.isProcessing) return;
      this.isProcessing = true;
      try {
        const resultDataUrl = await removeBackgroundAI(this.workingDataUrl, {
          publicPath,
          onProgress: ({ percent, message }) => this.setStatus(message, 'info', percent)
        });
        this.workingDataUrl = resultDataUrl;
        this.mountCropper(this.workingDataUrl);
        this.setStatus('AI Background removed locally! Choose a passport background color below.', 'success', 100);
      } catch (err) {
        this.setStatus(
          `AI model could not load (${err.message}). Check your internet connection for first-time model download, or use Instant Studio Backdrop Cutout.`,
          'error'
        );
      } finally {
        this.isProcessing = false;
      }
    }

    async runOfflineBackdropRemoval() {
      if (this.isProcessing) return;
      this.isProcessing = true;
      try {
        this.setStatus('Running instant local backdrop removal...', 'info', 40);
        const resultDataUrl = await removeBackdropOffline(this.workingDataUrl, 40);
        this.workingDataUrl = resultDataUrl;
        this.mountCropper(this.workingDataUrl);
        this.setStatus('Local backdrop cutout complete! Select your background color below.', 'success', 100);
      } catch (err) {
        this.setStatus(`Backdrop removal failed: ${err.message}`, 'error');
      } finally {
        this.isProcessing = false;
      }
    }

    renderFinalCanvas(targetWidth = 420) {
      if (!this.cropper) return null;
      const cropData = this.cropper.getData(true);
      const ratio = (cropData.width > 0 && cropData.height > 0)
        ? (cropData.height / cropData.width)
        : (45 / 35);
      const outW = targetWidth;
      const outH = Math.max(120, Math.round(outW * ratio));
      const croppedCanvas = this.cropper.getCroppedCanvas({
        width: outW,
        height: outH,
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high'
      });
      if (!croppedCanvas) return null;
      return compositeBackground(croppedCanvas, this.bgColor, outW, outH);
    }

    updatePreview() {
      if (!this.el.previewCanvas || !this.cropper) return;
      const finalCanvas = this.renderFinalCanvas(210);
      if (!finalCanvas) return;
      const prev = this.el.previewCanvas;
      prev.width = finalCanvas.width;
      prev.height = finalCanvas.height;
      const ctx = prev.getContext('2d');
      ctx.clearRect(0, 0, prev.width, prev.height);
      ctx.drawImage(finalCanvas, 0, 0);
    }

    save() {
      const finalCanvas = this.renderFinalCanvas(420);
      if (!finalCanvas) return;
      const mime = this.bgColor === 'transparent' ? 'image/png' : 'image/jpeg';
      const dataUrl = finalCanvas.toDataURL(mime, 0.94);
      if (typeof this.onSaveCallback === 'function') this.onSaveCallback(dataUrl);
      this.close();
    }
  }

  global.BackgroundRemovalEngine = {
    removeBackgroundAI,
    removeBackdropOffline,
    compositeBackground,
    LocalPhotoEditor
  };
})(typeof window !== 'undefined' ? window : globalThis);
