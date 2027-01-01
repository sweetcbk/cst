/* ==========================================================================
   Signature Document & Ink Extraction Web Worker
   100% Browser-Side | Adaptive Illumination Normalization + HSV Ink Preservation
   Never fabricates handwriting — preserves actual black & blue ink pixels.
   ========================================================================== */

function processSignaturePixels(data, width, height, options) {
  const shadowStrength = options.shadowRemoval != null ? options.shadowRemoval : 0.78;
  const inkDarkness = options.inkDarkness != null ? options.inkDarkness : 1.15;
  const brightness = options.brightness != null ? options.brightness : 0; // -50 to +50
  const contrast = options.contrast != null ? options.contrast : 10; // -50 to +80
  const preserveBlue = options.preserveBlue !== false;
  const cleanBg = options.cleanBackground !== false;

  const total = width * height;
  const lum = new Float32Array(total);
  for (let i = 0, p = 0; i < total; i++, p += 4) {
    lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }

  // Build integral image of luminance for O(W*H) local paper illumination estimate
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
      let r = data[p];
      let g = data[p + 1];
      let b = data[p + 2];
      const a = data[p + 3];

      if (a < 20) {
        out[p] = 255; out[p + 1] = 255; out[p + 2] = 255; out[p + 3] = 255;
        continue;
      }

      // Local background normalization (removes shadows & uneven paper lighting)
      const bgRef = Math.max(85, localMean);
      const pixelLum = lum[idx];
      const diffFromBg = bgRef - pixelLum;

      // Detect blue ink chroma (B distinctly higher than R and G)
      const blueChroma = b - Math.max(r, g * 0.92);
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      const isBlueInk = preserveBlue && blueChroma > 16 && sat > 0.16 && pixelLum < bgRef * 0.96;

      // Paper threshold adapts to shadowStrength
      const inkThreshold = Math.max(10, 34 - shadowStrength * 22);

      if (cleanBg) {
        // Soft ink matte: 0 = pure paper, 1 = definite ink
        const lumInkStrength = (diffFromBg - inkThreshold * 0.45) / Math.max(12, inkThreshold * 1.45);
        const blueInkStrength = isBlueInk ? Math.min(1, (blueChroma - 12) / 36) : 0;
        let inkAlpha = Math.max(lumInkStrength, blueInkStrength);
        inkAlpha = Math.max(0, Math.min(1, inkAlpha));

        if (inkAlpha <= 0.03) {
          r = 255; g = 255; b = 255;
        } else {
          // Normalize illumination of ink stroke relative to local paper
          const normScale = 255 / bgRef;
          let nr = Math.min(255, r * normScale);
          let ng = Math.min(255, g * normScale);
          let nb = Math.min(255, b * normScale);

          // Apply ink darkness enhancement without losing hue
          const darkPow = Math.max(0.5, Math.min(2.4, inkDarkness));
          nr = 255 * Math.pow(nr / 255, darkPow);
          ng = 255 * Math.pow(ng / 255, darkPow);
          nb = 255 * Math.pow(nb / 255, darkPow);

          // Blend onto pure white using inkAlpha so edges stay anti-aliased
          r = 255 * (1 - inkAlpha) + nr * inkAlpha;
          g = 255 * (1 - inkAlpha) + ng * inkAlpha;
          b = 255 * (1 - inkAlpha) + nb * inkAlpha;
        }
      }

      // User brightness & contrast adjustments
      r = contrastFactor * (r + brightness - 128) + 128;
      g = contrastFactor * (g + brightness - 128) + 128;
      b = contrastFactor * (b + brightness - 128) + 128;

      r = Math.max(0, Math.min(255, Math.round(r)));
      g = Math.max(0, Math.min(255, Math.round(g)));
      b = Math.max(0, Math.min(255, Math.round(b)));

      out[p] = r;
      out[p + 1] = g;
      out[p + 2] = b;
      out[p + 3] = 255;

      // Track non-white ink bounding box (ignore outer 2px border noise)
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
  const autoBounds = hasInk
    ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
    : { x: 0, y: 0, width, height };

  return { data: out, width, height, autoBounds, hasInk };
}

self.onmessage = function (e) {
  const { id, buffer, width, height, options } = e.data;
  try {
    const input = new Uint8ClampedArray(buffer);
    const result = processSignaturePixels(input, width, height, options || {});
    self.postMessage(
      { id, ok: true, buffer: result.data.buffer, width, height, autoBounds: result.autoBounds, hasInk: result.hasInk },
      [result.data.buffer]
    );
  } catch (err) {
    self.postMessage({ id, ok: false, error: err.message || 'Signature processing failed' });
  }
};
