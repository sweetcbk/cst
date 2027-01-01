/* ==========================================================================
   Image Processor Utility (Canvas API, JPEG DPI Injection, Auto-Crop,
   Smart Background Detection & Signature Worker Bridge)
   100% Client-Side | Zero Server Calls
   ========================================================================== */

(function () {
  let sigWorker = null;
  let workerReqId = 0;
  const workerCallbacks = new Map();

  function getSignatureWorker() {
    if (sigWorker) return sigWorker;
    try {
      if (typeof Worker !== 'undefined' && window.location.protocol !== 'file:') {
        sigWorker = new Worker('js/workers/signature-worker.js');
        sigWorker.onmessage = (e) => {
          const { id, ok, buffer, width, height, autoBounds, hasInk, error } = e.data;
          const cb = workerCallbacks.get(id);
          if (!cb) return;
          workerCallbacks.delete(id);
          if (ok) cb.resolve({ data: new Uint8ClampedArray(buffer), width, height, autoBounds, hasInk });
          else cb.reject(new Error(error || 'Worker error'));
        };
        sigWorker.onerror = () => {
          sigWorker = null;
        };
      }
    } catch (err) {
      sigWorker = null;
    }
    return sigWorker;
  }

  function hexToRgb(hex) {
    const clean = String(hex || '#ffffff').replace('#', '').trim();
    if (clean.length === 3) {
      return {
        r: parseInt(clean[0] + clean[0], 16),
        g: parseInt(clean[1] + clean[1], 16),
        b: parseInt(clean[2] + clean[2], 16)
      };
    }
    return {
      r: parseInt(clean.slice(0, 2), 16) || 255,
      g: parseInt(clean.slice(2, 4), 16) || 255,
      b: parseInt(clean.slice(4, 6), 16) || 255
    };
  }

  // Smart Photo Background Analyzer:
  // Inspects upper perimeter & corners (avoiding bottom shoulders/clothing) to decide whether
  // the existing background already matches the configured target background or needs AI replacement.
  function analyzePhotoBackground(img, targetBgHex = '#ffffff') {
    const sw = 120;
    const sh = Math.max(40, Math.round(((img.naturalHeight || img.height) / Math.max(1, img.naturalWidth || img.width)) * sw));
    const c = document.createElement('canvas');
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, sw, sh);
    const d = ctx.getImageData(0, 0, sw, sh).data;

    const target = hexToRgb(targetBgHex);
    const samples = [];
    const marginX = Math.max(4, Math.round(sw * 0.08));
    const marginY = Math.max(4, Math.round(sh * 0.08));
    const upperSideLimit = Math.round(sh * 0.55);

    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const isTopStrip = y < marginY;
        const isUpperSide = y < upperSideLimit && (x < marginX || x >= sw - marginX);
        if (!isTopStrip && !isUpperSide) continue;
        const p = (y * sw + x) * 4;
        samples.push([d[p], d[p + 1], d[p + 2]]);
      }
    }

    if (!samples.length) {
      return { status: 'uncertain', meanDistance: 999, variance: 999, reason: 'Unable to sample background' };
    }

    let sumR = 0, sumG = 0, sumB = 0, sumDist = 0;
    for (const [r, g, b] of samples) {
      sumR += r; sumG += g; sumB += b;
      sumDist += Math.hypot(r - target.r, g - target.g, b - target.b);
    }
    const n = samples.length;
    const meanR = sumR / n, meanG = sumG / n, meanB = sumB / n;
    const meanDistance = sumDist / n;

    let varSum = 0;
    for (const [r, g, b] of samples) {
      varSum += Math.pow(r - meanR, 2) + Math.pow(g - meanG, 2) + Math.pow(b - meanB, 2);
    }
    const stdDev = Math.sqrt(varSum / (n * 3));

    if (stdDev <= 17 && meanDistance <= 30) {
      return {
        status: 'suitable',
        meanDistance: +meanDistance.toFixed(1),
        variance: +stdDev.toFixed(1),
        reason: 'Existing background already matches configured colour'
      };
    }

    if (stdDev > 20 || meanDistance > 38) {
      return {
        status: 'unsuitable',
        meanDistance: +meanDistance.toFixed(1),
        variance: +stdDev.toFixed(1),
        reason: meanDistance > 38 ? 'Background colour differs from configured setting' : 'Uneven/textured background detected'
      };
    }

    return {
      status: 'uncertain',
      meanDistance: +meanDistance.toFixed(1),
      variance: +stdDev.toFixed(1),
      reason: 'Borderline background uniformity'
    };
  }

  // Sanity check after AI portrait segmentation:
  // Ensures foreground subject occupies a realistic portrait proportion (8%–95%)
  function checkCutoutSanity(cutoutCanvas) {
    const w = cutoutCanvas.width;
    const h = cutoutCanvas.height;
    const ctx = cutoutCanvas.getContext('2d', { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, w, h).data;
    let fg = 0;
    const step = 4; // sample every 4th pixel for speed
    let sampled = 0;
    for (let i = 3; i < d.length; i += 4 * step) {
      sampled++;
      if (d[i] > 128) fg++;
    }
    const ratio = fg / Math.max(1, sampled);
    return {
      ok: ratio >= 0.08 && ratio <= 0.96,
      foregroundRatio: +ratio.toFixed(3)
    };
  }

  // Smart Signature Background Analyzer
  function analyzeSignatureBackground(img) {
    const sw = 120;
    const sh = Math.max(24, Math.round(((img.naturalHeight || img.height) / Math.max(1, img.naturalWidth || img.width)) * sw));
    const c = document.createElement('canvas');
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(img, 0, 0, sw, sh);
    const d = ctx.getImageData(0, 0, sw, sh).data;

    let borderLumSum = 0, borderCount = 0;
    const borderLums = [];
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        if (y > 3 && y < sh - 4 && x > 3 && x < sw - 4) continue;
        const p = (y * sw + x) * 4;
        const lum = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
        borderLumSum += lum;
        borderLums.push(lum);
        borderCount++;
      }
    }
    const meanBorder = borderLumSum / Math.max(1, borderCount);
    let vSum = 0;
    for (const l of borderLums) vSum += Math.pow(l - meanBorder, 2);
    const stdDev = Math.sqrt(vSum / Math.max(1, borderLums.length));

    const alreadyCleanWhite = meanBorder >= 246 && stdDev <= 6;
    return {
      needsCleaning: !alreadyCleanWhite,
      meanBorderLum: +meanBorder.toFixed(1),
      stdDev: +stdDev.toFixed(1)
    };
  }

  // Main-thread fallback for file:// or restricted environments
  function processSignatureMainThread(data, width, height, options) {
    const shadowStrength = options.shadowRemoval != null ? options.shadowRemoval : 0.78;
    const inkDarkness = options.inkDarkness != null ? options.inkDarkness : 1.15;
    const brightness = options.brightness != null ? options.brightness : 0;
    const contrast = options.contrast != null ? options.contrast : 10;
    const preserveBlue = options.preserveBlue !== false;
    const cleanBg = options.cleanBackground !== false;

    const total = width * height;
    const lum = new Float32Array(total);
    for (let i = 0, p = 0; i < total; i++, p += 4) {
      lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    }

    const stride = width + 1;
    const integral = new Float64Array((width + 1) * (height + 1));
    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      const rowOff = (y + 1) * stride;
      const prevOff = y * stride;
      const lumOff = y * width;
      for (let x = 0; x < width; x++) {
        rowSum += lum[lumOff + x];
        integral[rowOff + x + 1] = integral[prevOff + x + 1] + rowSum;
      }
    }

    const radius = Math.max(12, Math.min(48, Math.round(Math.min(width, height) * 0.08)));
    const contrastFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));
    const out = new Uint8ClampedArray(data.length);
    let minX = width, minY = height, maxX = -1, maxY = -1;

    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height - 1, y + radius);
      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(width - 1, x + radius);
        const area = (x1 - x0 + 1) * (y1 - y0 + 1);
        const localMean = (
          integral[(y1 + 1) * stride + (x1 + 1)] -
          integral[y0 * stride + (x1 + 1)] -
          integral[(y1 + 1) * stride + x0] +
          integral[y0 * stride + x0]
        ) / area;

        const idx = y * width + x;
        const p = idx * 4;
        let r = data[p], g = data[p + 1], b = data[p + 2], a = data[p + 3];
        if (a < 20) {
          out[p] = 255; out[p + 1] = 255; out[p + 2] = 255; out[p + 3] = 255;
          continue;
        }
        const bgRef = Math.max(85, localMean);
        const pixelLum = lum[idx];
        const diffFromBg = bgRef - pixelLum;
        const blueChroma = b - Math.max(r, g * 0.92);
        const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
        const isBlueInk = preserveBlue && blueChroma > 16 && sat > 0.16 && pixelLum < bgRef * 0.96;
        const inkThreshold = Math.max(10, 34 - shadowStrength * 22);

        if (cleanBg) {
          const lumInkStrength = (diffFromBg - inkThreshold * 0.45) / Math.max(12, inkThreshold * 1.45);
          const blueInkStrength = isBlueInk ? Math.min(1, (blueChroma - 12) / 36) : 0;
          const inkAlpha = Math.max(0, Math.min(1, Math.max(lumInkStrength, blueInkStrength)));
          if (inkAlpha <= 0.03) {
            r = 255; g = 255; b = 255;
          } else {
            const normScale = 255 / bgRef;
            let nr = Math.min(255, r * normScale);
            let ng = Math.min(255, g * normScale);
            let nb = Math.min(255, b * normScale);
            const darkPow = Math.max(0.5, Math.min(2.4, inkDarkness));
            nr = 255 * Math.pow(nr / 255, darkPow);
            ng = 255 * Math.pow(ng / 255, darkPow);
            nb = 255 * Math.pow(nb / 255, darkPow);
            r = 255 * (1 - inkAlpha) + nr * inkAlpha;
            g = 255 * (1 - inkAlpha) + ng * inkAlpha;
            b = 255 * (1 - inkAlpha) + nb * inkAlpha;
          }
        }
        r = Math.max(0, Math.min(255, Math.round(contrastFactor * (r + brightness - 128) + 128)));
        g = Math.max(0, Math.min(255, Math.round(contrastFactor * (g + brightness - 128) + 128)));
        b = Math.max(0, Math.min(255, Math.round(contrastFactor * (b + brightness - 128) + 128)));
        out[p] = r; out[p + 1] = g; out[p + 2] = b; out[p + 3] = 255;
        if (x >= 2 && x < width - 2 && y >= 2 && y < height - 2) {
          if (r < 232 || g < 232 || b < 232) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
    const hasInk = maxX >= minX && maxY >= minY;
    const autoBounds = hasInk ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 } : { x: 0, y: 0, width, height };
    return { data: out, width, height, autoBounds, hasInk };
  }

  async function cleanSignatureImage(img, options = {}) {
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const w = Math.max(16, Math.round((img.naturalWidth || img.width) * scale));
    const h = Math.max(16, Math.round((img.naturalHeight || img.height) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);

    const worker = getSignatureWorker();
    let result;
    if (worker) {
      result = await new Promise((resolve, reject) => {
        const id = ++workerReqId;
        workerCallbacks.set(id, { resolve, reject });
        const copy = new Uint8ClampedArray(imgData.data);
        worker.postMessage({ id, buffer: copy.buffer, width: w, height: h, options }, [copy.buffer]);
      });
    } else {
      result = processSignatureMainThread(imgData.data, w, h, options);
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = w;
    outCanvas.height = h;
    const outCtx = outCanvas.getContext('2d');
    outCtx.putImageData(new ImageData(result.data, w, h), 0, 0);

    return {
      canvas: outCanvas,
      autoBounds: result.autoBounds,
      hasInk: result.hasInk
    };
  }

  function loadImageFromBlob(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Invalid or corrupted image file.'));
      };
      img.src = url;
    });
  }

  // Inject real JFIF APP0 DPI metadata into JPEG Blob
  async function injectJpegDpi(blob, dpi) {
    if (!blob || blob.type !== 'image/jpeg') return blob;
    const buf = new Uint8Array(await blob.arrayBuffer());
    if (buf.length < 20 || buf[0] !== 0xFF || buf[1] !== 0xD8) return blob;

    const dpiInt = Math.max(72, Math.min(1200, Math.round(dpi || 300)));
    const hi = (dpiInt >> 8) & 0xFF;
    const lo = dpiInt & 0xFF;

    if (buf[2] === 0xFF && buf[3] === 0xE0 && buf[6] === 0x4A && buf[7] === 0x46 && buf[8] === 0x49 && buf[9] === 0x46) {
      buf[13] = 1;
      buf[14] = hi; buf[15] = lo;
      buf[16] = hi; buf[17] = lo;
      return new Blob([buf], { type: 'image/jpeg' });
    }

    const jfif = new Uint8Array([
      0xFF, 0xE0, 0x00, 0x10,
      0x4A, 0x46, 0x49, 0x46, 0x00,
      0x01, 0x01, 0x01,
      hi, lo, hi, lo,
      0x00, 0x00
    ]);
    const merged = new Uint8Array(buf.length + jfif.length);
    merged[0] = 0xFF; merged[1] = 0xD8;
    merged.set(jfif, 2);
    merged.set(buf.subarray(2), 2 + jfif.length);
    return new Blob([merged], { type: 'image/jpeg' });
  }

  function canvasToBlob(canvas, mimeType, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) reject(new Error('Failed to encode image blob.'));
        else resolve(blob);
      }, mimeType, quality);
    });
  }

  async function exportCanvasToSpec(canvas, spec) {
    const mime = spec.format || 'image/jpeg';
    const maxBytes = (spec.maxKB || 50) * 1024;
    const minBytes = (spec.minKB || 5) * 1024;
    let q = spec.quality || 0.90;

    let blob = await canvasToBlob(canvas, mime, q);
    if (mime === 'image/jpeg') {
      if (blob.size > maxBytes) {
        let low = 0.25, high = q;
        let best = blob;
        for (let i = 0; i < 8; i++) {
          const mid = (low + high) / 2;
          const testBlob = await canvasToBlob(canvas, mime, mid);
          if (testBlob.size <= maxBytes) {
            best = testBlob;
            low = mid;
          } else {
            high = mid;
          }
        }
        blob = best;
      } else if (blob.size < minBytes && q < 0.98) {
        const hiBlob = await canvasToBlob(canvas, mime, 0.98);
        if (hiBlob.size <= maxBytes) blob = hiBlob;
      }
      blob = await injectJpegDpi(blob, spec.dpi || 300);
    }

    return {
      blob,
      sizeKB: +(blob.size / 1024).toFixed(2),
      width: canvas.width,
      height: canvas.height,
      format: mime
    };
  }

  function detectPortraitCenter(img) {
    const sw = 120;
    const sh = Math.max(40, Math.round((img.naturalHeight / img.naturalWidth) * sw));
    const c = document.createElement('canvas');
    c.width = sw; c.height = sh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, sw, sh);
    const d = ctx.getImageData(0, 0, sw, sh).data;

    let sumX = 0, sumY = 0, count = 0;
    const yLimit = Math.floor(sh * 0.72);
    for (let y = Math.floor(sh * 0.06); y < yLimit; y++) {
      for (let x = Math.floor(sw * 0.12); x < Math.floor(sw * 0.88); x++) {
        const p = (y * sw + x) * 4;
        const r = d[p], g = d[p + 1], b = d[p + 2];
        if (r > 70 && g > 40 && b > 25 && r > g && r > b && (r - Math.min(g, b)) > 12) {
          sumX += x;
          sumY += y;
          count++;
        }
      }
    }

    if (count < 35) {
      return { cx: 0.5, cy: 0.38, found: false };
    }
    return {
      cx: Math.max(0.25, Math.min(0.75, (sumX / count) / sw)),
      cy: Math.max(0.20, Math.min(0.55, (sumY / count) / sh)),
      found: true
    };
  }

  function composePhotoCanvas(sourceDrawable, targetW, targetH, state) {
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');

    if (state.bgMode !== 'transparent') {
      ctx.fillStyle = state.bgColor || '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    } else {
      ctx.clearRect(0, 0, targetW, targetH);
    }

    const srcW = sourceDrawable.naturalWidth || sourceDrawable.width;
    const srcH = sourceDrawable.naturalHeight || sourceDrawable.height;

    const baseScale = Math.max(targetW / srcW, targetH / srcH);
    const scale = baseScale * (state.zoom || 1);

    ctx.save();
    ctx.translate(targetW / 2 + (state.offsetX || 0), targetH / 2 + (state.offsetY || 0));
    ctx.rotate(((state.rotation || 0) * Math.PI) / 180);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceDrawable, (-srcW * scale) / 2, (-srcH * scale) / 2, srcW * scale, srcH * scale);
    ctx.restore();

    return canvas;
  }

  function composeSignatureCanvas(cleanedCanvas, targetW, targetH, state) {
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = state.bgColor || '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);

    const crop = state.crop || { x: 0, y: 0, width: cleanedCanvas.width, height: cleanedCanvas.height };
    const padX = Math.round(targetW * 0.05);
    const padY = Math.round(targetH * 0.08);
    const availW = targetW - padX * 2;
    const availH = targetH - padY * 2;

    const baseScale = Math.min(availW / Math.max(1, crop.width), availH / Math.max(1, crop.height));
    const scale = baseScale * (state.zoom || 1);
    const drawW = crop.width * scale;
    const drawH = crop.height * scale;

    ctx.save();
    ctx.translate(targetW / 2 + (state.offsetX || 0), targetH / 2 + (state.offsetY || 0));
    ctx.rotate(((state.rotation || 0) * Math.PI) / 180);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      cleanedCanvas,
      crop.x, crop.y, crop.width, crop.height,
      -drawW / 2, -drawH / 2, drawW, drawH
    );
    ctx.restore();

    return canvas;
  }

  window.BSEBStudio = window.BSEBStudio || {};
  window.BSEBStudio.ImageProcessor = {
    loadImageFromBlob,
    injectJpegDpi,
    exportCanvasToSpec,
    detectPortraitCenter,
    analyzePhotoBackground,
    checkCutoutSanity,
    analyzeSignatureBackground,
    cleanSignatureImage,
    composePhotoCanvas,
    composeSignatureCanvas
  };
})();
