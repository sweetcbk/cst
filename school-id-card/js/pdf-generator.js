/**
 * pdf-generator.js
 * High-resolution VECTOR-based CR80 PDF & A4 Duplex Print Sheet Generator using jsPDF.
 * - All shapes, borders, geometric theme headers, badges, and text are pure PDF vectors.
 * - High-resolution raster images are used strictly for photographs, logos, signatures, and stamps.
 * - Exact CR80 physical dimensions: 85.60 mm x 53.98 mm (Landscape) or 53.98 mm x 85.60 mm (Portrait).
 * - A4 Print Sheet (210 x 297 mm) with crop marks, cutting guides, margins, spacing,
 *   and mathematically aligned Duplex printing (Long-Edge Flip & Short-Edge Flip).
 */

(function (global) {
  'use strict';

  const A4_WIDTH_MM = 210;
  const A4_HEIGHT_MM = 297;

  function hexToRgb(hex) {
    const clean = String(hex || '#0f294a').replace('#', '').trim();
    const full = clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean.padEnd(6, '0').slice(0, 6);
    const num = parseInt(full, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  function blendRgb(rgb1, rgb2, ratio) {
    return [
      Math.round(rgb1[0] * (1 - ratio) + rgb2[0] * ratio),
      Math.round(rgb1[1] * (1 - ratio) + rgb2[1] * ratio),
      Math.round(rgb1[2] * (1 - ratio) + rgb2[2] * ratio)
    ];
  }

  /**
   * Convert any image URL/DataURL (including SVG or WEBP) into a crisp PNG/JPEG DataURL for jsPDF
   */
  const rasterCache = new Map();
  function prepareRasterImage(src, targetPx = 400, shape = 'rect') {
    if (!src) return Promise.resolve(null);
    const cacheKey = `${src.slice(0, 80)}_${src.length}_${targetPx}_${shape}`;
    if (rasterCache.has(cacheKey)) return Promise.resolve(rasterCache.get(cacheKey));

    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const natW = img.naturalWidth || img.width || targetPx;
          const natH = img.naturalHeight || img.height || targetPx;
          const scale = Math.min(1, targetPx / Math.max(natW, natH));
          const w = Math.max(60, Math.round(natW * scale));
          const h = Math.max(60, Math.round(natH * scale));

          const canvas = document.createElement('canvas');
          if (shape === 'circle') {
            const side = Math.min(w, h);
            canvas.width = side;
            canvas.height = side;
            const ctx = canvas.getContext('2d');
            ctx.beginPath();
            ctx.arc(side / 2, side / 2, side / 2, 0, Math.PI * 2);
            ctx.closePath();
            ctx.clip();
            const sx = (natW - Math.min(natW, natH)) / 2;
            const sy = (natH - Math.min(natW, natH)) / 2;
            const sSide = Math.min(natW, natH);
            ctx.drawImage(img, sx, sy, sSide, sSide, 0, 0, side, side);
          } else {
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
          }

          const isTransparent = shape === 'circle' || src.startsWith('data:image/png') || src.includes('.svg') || src.startsWith('data:image/svg');
          const mime = isTransparent ? 'image/png' : 'image/jpeg';
          const out = {
            dataUrl: canvas.toDataURL(mime, 0.94),
            format: isTransparent ? 'PNG' : 'JPEG',
            width: canvas.width,
            height: canvas.height
          };
          if (rasterCache.size > 150) rasterCache.clear();
          rasterCache.set(cacheKey, out);
          resolve(out);
        } catch (_) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  /**
   * Fit a single line of text within maxWidthMm by shrinking font size slightly if needed
   */
  function drawFittedText(doc, text, x, y, maxWidthMm, basePt, minPt = 4.5, align = 'left') {
    const str = String(text || '').trim();
    if (!str) return;
    let pt = basePt;
    doc.setFontSize(pt);
    while (pt > minPt && doc.getTextWidth(str) > maxWidthMm) {
      pt -= 0.35;
      doc.setFontSize(pt);
    }
    let finalStr = str;
    if (doc.getTextWidth(finalStr) > maxWidthMm) {
      while (finalStr.length > 3 && doc.getTextWidth(finalStr + '…') > maxWidthMm) {
        finalStr = finalStr.slice(0, -1);
      }
      finalStr += '…';
    }
    doc.text(finalStr, x, y, { align });
  }

  /**
   * Draw an image centered and aspect-preserved (object-fit: cover or contain) inside a box
   */
  function drawImageFit(doc, imgObj, x, y, boxW, boxH, mode = 'contain') {
    if (!imgObj || !imgObj.dataUrl) return;
    const imgRatio = imgObj.width / imgObj.height;
    const boxRatio = boxW / boxH;
    let drawW = boxW;
    let drawH = boxH;
    let drawX = x;
    let drawY = y;

    if (mode === 'contain') {
      if (imgRatio > boxRatio) {
        drawW = boxW;
        drawH = boxW / imgRatio;
        drawY = y + (boxH - drawH) / 2;
      } else {
        drawH = boxH;
        drawW = boxH * imgRatio;
        drawX = x + (boxW - drawW) / 2;
      }
    }
    doc.addImage(imgObj.dataUrl, imgObj.format, drawX, drawY, drawW, drawH, undefined, 'FAST');
  }

  /**
   * Draw a razor-sharp PURE VECTOR QR Code with quiet zone and "SCAN FOR DETAILS" caption
   */
  function drawVectorQrCode(doc, side, student, schoolProfile, designConfig, ox, oy, cardW, cardH) {
    const qrCfg = designConfig?.qrConfig;
    if (!qrCfg || !qrCfg.enabled) return;
    const placement = qrCfg.placement || 'back';
    if (placement !== 'both' && placement !== side) return;
    if (!global.QRCodeEngine) return;

    let matrix;
    try {
      const text = global.QRCodeEngine.buildStudentQrPayload(student, schoolProfile);
      matrix = global.QRCodeEngine.createQrMatrix(text, qrCfg.errorCorrection || 'L');
    } catch (_) {
      return;
    }

    const isPortrait = designConfig.orientation === 'portrait';
    const maxAllowed = isPortrait ? 20 : 19;
    const qrSizeMm = Math.min(maxAllowed, Math.max(10, Number(qrCfg.sizeMm || 16)));
    const padMm = 0.85;
    const captionH = 2.6;
    const boxW = qrSizeMm + padMm * 2;
    const boxH = qrSizeMm + padMm * 2 + captionH;

    const pos = qrCfg.position || 'bottom-right';
    const headerClearance = side === 'front' ? (isPortrait ? 20.5 : 15.2) : (isPortrait ? 12.2 : 9.6);
    const footerClearance = side === 'front' ? 7.0 : 12.0;

    let bx, by;
    if (pos === 'bottom-left') {
      bx = ox + 3.2;
      by = oy + cardH - footerClearance - boxH;
    } else if (pos === 'top-right') {
      bx = ox + cardW - 3.0 - boxW;
      by = oy + headerClearance + 1.0;
    } else {
      // bottom-right (default)
      bx = ox + cardW - 3.0 - boxW;
      by = oy + cardH - footerClearance - boxH;
    }

    // Crisp white quiet-zone container with hairline border
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.18);
    doc.roundedRect(bx, by, boxW, boxH, 0.9, 0.9, 'FD');

    // Pure vector QR modules (with 1-module internal quiet margin)
    const quiet = 1;
    const totalMods = matrix.count + quiet * 2;
    const modMm = qrSizeMm / totalMods;
    const startX = bx + padMm + quiet * modMm;
    const startY = by + padMm + quiet * modMm;

    doc.setFillColor(0, 0, 0);
    for (let r = 0; r < matrix.count; r++) {
      for (let c = 0; c < matrix.count; c++) {
        if (matrix.isDark(r, c)) {
          // Slight 0.015mm overlap eliminates PDF viewer subpixel hairline gaps between adjacent modules
          doc.rect(startX + c * modMm, startY + r * modMm, modMm + 0.015, modMm + 0.015, 'F');
        }
      }
    }

    // Caption: SCAN FOR DETAILS
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(3.9);
    doc.setTextColor(15, 41, 74);
    const caption = String(qrCfg.caption || 'SCAN FOR DETAILS').toUpperCase();
    doc.text(caption, bx + boxW / 2, by + boxH - 0.85, { align: 'center' });
  }

  /**
   * Draw ONE vector ID card (front or back) at arbitrary (ox, oy) coordinates on any jsPDF document
   */
  async function drawVectorCard(doc, side, student, schoolProfile, preparedAssets, designConfig, ox, oy) {
    const designer = global.IDCardDesigner;
    const theme = designer.resolvePalette(designConfig);
    const isPortrait = designConfig.orientation === 'portrait';
    const cardW = isPortrait ? 53.98 : 85.60;
    const cardH = isPortrait ? 85.60 : 53.98;
    const fontScale = Number(designConfig.fontScale || 1.0);
    const vis = designConfig.visibleFields || {};

    const primaryRgb = hexToRgb(theme.primary);
    const secondaryRgb = hexToRgb(theme.secondary);
    const accentRgb = hexToRgb(theme.accent);
    const textRgb = hexToRgb(theme.text);
    const mutedRgb = hexToRgb(theme.muted);
    const tintRgb = hexToRgb(theme.tintedBg);

    // Base card background & subtle outer border
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(210, 218, 228);
    doc.setLineWidth(0.2);
    doc.roundedRect(ox, oy, cardW, cardH, 2.2, 2.2, 'FD');

    if (side === 'front') {
      const headerH = isPortrait ? 19.5 : 14.2;

      // ---- Theme-specific vector header & structural geometry ----
      if (theme.id === 'minimal-white') {
        doc.setFillColor(...accentRgb);
        doc.rect(ox, oy, cardW, 1.6, 'F');
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.25);
        doc.line(ox + 3, oy + headerH, ox + cardW - 3, oy + headerH);
      } else if (theme.id === 'modern-navy') {
        doc.setFillColor(...primaryRgb);
        doc.rect(ox, oy, cardW, headerH, 'F');
        // Diagonal geometric accent wedge
        doc.setFillColor(...secondaryRgb);
        doc.triangle(ox + cardW * 0.62, oy, ox + cardW, oy, ox + cardW, oy + headerH, 'F');
        doc.setFillColor(...accentRgb);
        doc.rect(ox, oy + headerH - 0.9, cardW, 0.9, 'F');
      } else if (theme.id === 'royal-red') {
        doc.setFillColor(...secondaryRgb);
        doc.rect(ox, oy, cardW, headerH, 'F');
        // Vertical crimson left accent bar
        doc.setFillColor(...primaryRgb);
        doc.rect(ox, oy, 2.6, cardH, 'F');
        doc.setFillColor(...accentRgb);
        doc.rect(ox + 2.6, oy + headerH - 0.8, cardW - 2.6, 0.8, 'F');
      } else if (theme.id === 'green-education') {
        doc.setFillColor(...primaryRgb);
        doc.rect(ox, oy, cardW, headerH - 1.5, 'F');
        doc.setFillColor(...secondaryRgb);
        doc.rect(ox, oy + headerH - 1.5, cardW, 1.5, 'F');
        // Soft mint photo backdrop panel
        doc.setFillColor(...tintRgb);
        if (isPortrait) {
          doc.roundedRect(ox + 4, oy + headerH + 2, cardW - 8, 25, 2, 2, 'F');
        } else {
          doc.roundedRect(ox + 2.6, oy + headerH + 1.8, 23.5, cardH - headerH - 7.5, 1.8, 1.8, 'F');
        }
      } else if (theme.id === 'premium-gradient') {
        // Multi-band simulated vector gradient header
        const steps = 16;
        const bandW = cardW / steps;
        for (let s = 0; s < steps; s++) {
          const c = blendRgb(primaryRgb, secondaryRgb, s / (steps - 1));
          doc.setFillColor(...c);
          doc.rect(ox + s * bandW, oy, bandW + 0.15, headerH, 'F');
        }
        doc.setFillColor(...accentRgb);
        doc.rect(ox, oy + headerH - 0.8, cardW, 0.8, 'F');
        // Tinted info panel
        doc.setFillColor(...tintRgb);
        if (!isPortrait) {
          doc.roundedRect(ox + 26.5, oy + headerH + 2, cardW - 29.2, cardH - headerH - 8, 1.6, 1.6, 'F');
        }
      } else {
        // classic-blue
        doc.setFillColor(...primaryRgb);
        doc.rect(ox, oy, cardW, headerH, 'F');
        doc.setFillColor(...accentRgb);
        doc.rect(ox, oy + headerH, cardW, 0.9, 'F');
      }

      // ---- School Logo + School Name & Address ----
      const isMinimal = theme.id === 'minimal-white';
      const logoBox = Math.min(isPortrait ? 10.5 : 10, (Number(designConfig.logoSize || 34) / 34) * 9.5);
      const logoX = ox + (theme.id === 'royal-red' ? 4.2 : 3.0);
      const logoY = oy + (headerH - logoBox) / 2;
      if (preparedAssets.logo) {
        drawImageFit(doc, preparedAssets.logo, logoX, logoY, logoBox, logoBox, 'contain');
      }

      const textStartX = logoX + logoBox + 2.2;
      const textMaxW = (ox + cardW - 2.5) - textStartX;
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...(isMinimal ? primaryRgb : [255, 255, 255]));
      drawFittedText(
        doc,
        (schoolProfile.schoolName || 'SCHOOL NAME').toUpperCase(),
        textStartX,
        oy + (isPortrait ? 6.5 : 5.6),
        textMaxW,
        (isPortrait ? 7.6 : 8.2) * fontScale,
        5.2
      );

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...(isMinimal ? mutedRgb : [226, 232, 240]));
      drawFittedText(
        doc,
        schoolProfile.schoolAddress || '',
        textStartX,
        oy + (isPortrait ? 10.4 : 9.1),
        textMaxW,
        (isPortrait ? 5.1 : 5.3) * fontScale,
        4.0
      );

      if (vis.motto !== false && schoolProfile.motto) {
        doc.setFont('helvetica', 'italic');
        doc.setTextColor(...(isMinimal ? accentRgb : [254, 240, 138]));
        drawFittedText(
          doc,
          schoolProfile.motto,
          textStartX,
          oy + (isPortrait ? 14.0 : 12.1),
          textMaxW,
          4.7 * fontScale,
          3.8
        );
      }

      // ---- Student Photo ----
      const photoShape = designConfig.photoShape === 'circle' ? 'circle' : 'rect';
      const studentPhotoObj = student?.photo
        ? await prepareRasterImage(student.photo, 420, photoShape)
        : null;

      let photoX, photoY, photoW, photoH;
      if (isPortrait) {
        photoW = 20.5;
        photoH = photoShape === 'circle' ? 20.5 : 24.0;
        photoX = ox + (cardW - photoW) / 2;
        photoY = oy + headerH + 2.8;
      } else {
        photoW = 19.2;
        photoH = photoShape === 'circle' ? 19.2 : 23.2;
        photoX = ox + (theme.id === 'royal-red' ? 4.8 : 3.8);
        photoY = oy + headerH + 3.0;
      }

      // Photo frame
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(...primaryRgb);
      doc.setLineWidth(0.45);
      if (photoShape === 'circle') {
        doc.circle(photoX + photoW / 2, photoY + photoH / 2, photoW / 2 + 0.4, 'FD');
      } else {
        doc.roundedRect(photoX - 0.4, photoY - 0.4, photoW + 0.8, photoH + 0.8, 1.2, 1.2, 'FD');
      }

      if (studentPhotoObj) {
        doc.addImage(studentPhotoObj.dataUrl, studentPhotoObj.format, photoX, photoY, photoW, photoH, undefined, 'FAST');
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.5);
        doc.setTextColor(148, 163, 184);
        doc.text('NO PHOTO', photoX + photoW / 2, photoY + photoH / 2 + 1, { align: 'center' });
      }

      // Session pill below photo
      if (vis.session !== false && schoolProfile.academicSession) {
        const pillW = photoW + 1.4;
        const pillH = 3.8;
        const pillX = photoX - 0.7;
        const pillY = photoY + photoH + 1.8;
        doc.setFillColor(...primaryRgb);
        doc.roundedRect(pillX, pillY, pillW, pillH, 1.2, 1.2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(255, 255, 255);
        drawFittedText(doc, `Session ${schoolProfile.academicSession}`, pillX + pillW / 2, pillY + 2.65, pillW - 1.5, 4.9 * fontScale, 3.8, 'center');
      }

      // School Stamp (subtle overlay near photo bottom-right)
      if (vis.stamp !== false && preparedAssets.stamp) {
        const stampSize = 9.2;
        const sx = isPortrait ? (photoX + photoW - 3.5) : (photoX + photoW - 4.0);
        const sy = photoY + photoH - 5.2;
        drawImageFit(doc, preparedAssets.stamp, sx, sy, stampSize, stampSize, 'contain');
      }

      // ---- Student Name & Metadata Fields ----
      const fields = designer.getFrontFields(student || {}, designConfig);
      let infoX, infoY, infoW;
      if (isPortrait) {
        infoX = ox + (theme.id === 'royal-red' ? 5.2 : 4.2);
        infoY = photoY + photoH + (vis.session !== false ? 9.5 : 4.8);
        infoW = cardW - (theme.id === 'royal-red' ? 8.2 : 8.4);
      } else {
        infoX = photoX + photoW + 4.4;
        infoY = oy + headerH + 6.2;
        infoW = (ox + cardW - 3.5) - infoX;
      }

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...primaryRgb);
      drawFittedText(
        doc,
        (student?.studentName || 'STUDENT NAME').toUpperCase(),
        isPortrait ? ox + cardW / 2 : infoX,
        infoY,
        infoW,
        (isPortrait ? 8.2 : 8.5) * fontScale,
        5.5,
        isPortrait ? 'center' : 'left'
      );

      // Divider rule under name
      doc.setDrawColor(...accentRgb);
      doc.setLineWidth(0.35);
      doc.line(infoX, infoY + 1.3, infoX + infoW, infoY + 1.3);

      // Metadata rows
      const rowStartY = infoY + 4.5;
      const footerH = 6.2;
      const availableH = (oy + cardH - footerH - 1.5) - rowStartY;
      const maxRows = Math.min(fields.length, isPortrait ? 8 : 7);
      const rowStep = Math.min(isPortrait ? 3.85 : 3.55, availableH / Math.max(1, maxRows));
      const labelColW = isPortrait ? 14.5 : 15.8;

      for (let i = 0; i < maxRows; i++) {
        const f = fields[i];
        const ry = rowStartY + i * rowStep;
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...mutedRgb);
        drawFittedText(doc, `${f.label}:`, infoX, ry, labelColW - 0.8, 5.7 * fontScale, 4.2);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...textRgb);
        drawFittedText(doc, f.value, infoX + labelColW, ry, infoW - labelColW, 6.0 * fontScale, 4.4);
      }

      // ---- Footer Bar & Principal Signature ----
      const footerY = oy + cardH - footerH;
      if (isMinimal) {
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.25);
        doc.line(ox + 3, footerY, ox + cardW - 3, footerY);
      } else {
        doc.setFillColor(...primaryRgb);
        doc.rect(ox + (theme.id === 'royal-red' ? 2.6 : 0), footerY, cardW - (theme.id === 'royal-red' ? 2.6 : 0), footerH, 'F');
      }

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...(isMinimal ? mutedRgb : [255, 255, 255]));
      drawFittedText(
        doc,
        schoolProfile.footerText || 'Student Identity Card',
        ox + (theme.id === 'royal-red' ? 4.5 : 3.2),
        footerY + 3.9,
        cardW - 22,
        5.0 * fontScale,
        3.8
      );

      if (vis.signature !== false) {
        const sigW = 14.5;
        const sigX = ox + cardW - sigW - 2.5;
        if (preparedAssets.signature) {
          drawImageFit(doc, preparedAssets.signature, sigX, footerY - 5.2, sigW, 4.6, 'contain');
        }
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...(isMinimal ? primaryRgb : [254, 240, 138]));
        doc.setFontSize(4.6 * fontScale);
        doc.text('Principal', sigX + sigW / 2, footerY + 3.9, { align: 'center' });
      }
      drawVectorQrCode(doc, 'front', student, schoolProfile, designConfig, ox, oy, cardW, cardH);
      return;
    }

    // ==================== BACK SIDE VECTOR RENDER ====================
    const backHeaderH = isPortrait ? 11.5 : 8.8;
    const isMinimal = theme.id === 'minimal-white';

    if (isMinimal) {
      doc.setFillColor(...accentRgb);
      doc.rect(ox, oy, cardW, 1.4, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.line(ox + 3, oy + backHeaderH, ox + cardW - 3, oy + backHeaderH);
    } else if (theme.id === 'royal-red') {
      doc.setFillColor(...secondaryRgb);
      doc.rect(ox, oy, cardW, backHeaderH, 'F');
      doc.setFillColor(...primaryRgb);
      doc.rect(ox, oy, 2.6, cardH, 'F');
    } else {
      doc.setFillColor(...primaryRgb);
      doc.rect(ox, oy, cardW, backHeaderH, 'F');
      doc.setFillColor(...accentRgb);
      doc.rect(ox, oy + backHeaderH - 0.7, cardW, 0.7, 'F');
    }

    const padX = ox + (theme.id === 'royal-red' ? 5.0 : 3.6);
    const innerW = cardW - (theme.id === 'royal-red' ? 8.2 : 7.2);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...(isMinimal ? primaryRgb : [255, 255, 255]));
    drawFittedText(
      doc,
      'STUDENT ID — INSTRUCTIONS',
      padX,
      oy + (isPortrait ? 5.6 : 5.4),
      isPortrait ? innerW : innerW * 0.62,
      6.0 * fontScale,
      4.5
    );

    if (vis.validity !== false && schoolProfile.validity) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...(isMinimal ? accentRgb : [254, 240, 138]));
      drawFittedText(
        doc,
        schoolProfile.validity,
        isPortrait ? padX : (ox + cardW - 3.2),
        oy + (isPortrait ? 9.4 : 5.4),
        isPortrait ? innerW : innerW * 0.36,
        5.0 * fontScale,
        4.0,
        isPortrait ? 'left' : 'right'
      );
    }

    let curY = oy + backHeaderH + 4.2;

    // Student Address
    if (vis.address !== false && student?.address) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.4 * fontScale);
      doc.setTextColor(...primaryRgb);
      doc.text('RESIDENTIAL ADDRESS', padX, curY);
      curY += 2.6;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.6 * fontScale);
      doc.setTextColor(...textRgb);
      const addrLines = doc.splitTextToSize(String(student.address), innerW).slice(0, 2);
      doc.text(addrLines, padX, curY);
      curY += addrLines.length * 2.5 + 1.8;
    }

    // Emergency Contact highlight box
    const emgNum = student?.emergencyContact || schoolProfile.emergencyContact;
    if (vis.emergencyContact !== false && emgNum) {
      doc.setFillColor(...tintRgb);
      doc.setDrawColor(...primaryRgb);
      doc.setLineWidth(0.2);
      doc.roundedRect(padX, curY - 1.8, innerW, 5.4, 1.0, 1.0, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5 * fontScale);
      doc.setTextColor(...primaryRgb);
      doc.text(`Emergency Contact: ${emgNum}`, padX + 2.0, curY + 1.7);
      curY += 6.2;
    }

    // Rules & Guidelines
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.4 * fontScale);
    doc.setTextColor(...primaryRgb);
    doc.text('SCHOOL RULES & GUIDELINES', padX, curY);
    curY += 2.6;

    const rules = Array.isArray(schoolProfile.schoolRules) && schoolProfile.schoolRules.length
      ? schoolProfile.schoolRules
      : ['Carry this ID card daily inside the school campus.'];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.1 * fontScale);
    doc.setTextColor(...mutedRgb);
    for (let i = 0; i < Math.min(rules.length, 3); i++) {
      const lines = doc.splitTextToSize(`${i + 1}. ${rules[i]}`, innerW).slice(0, 2);
      doc.text(lines, padX, curY);
      curY += lines.length * 2.25 + 0.7;
    }

    if (schoolProfile.lostCardText && curY < oy + cardH - 14.5) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(4.9 * fontScale);
      doc.setTextColor(...primaryRgb);
      const lostLines = doc.splitTextToSize(schoolProfile.lostCardText, innerW).slice(0, 2);
      doc.text(lostLines, padX, curY + 0.5);
    }

    // Back Footer: School Contact + Principal Signature
    const backFooterY = oy + cardH - 11.2;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(padX, backFooterY, ox + cardW - 3.2, backFooterY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...primaryRgb);
    drawFittedText(doc, schoolProfile.schoolName || '', padX, backFooterY + 3.4, innerW - 20, 5.4 * fontScale, 4.2);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...mutedRgb);
    drawFittedText(
      doc,
      [schoolProfile.phone, schoolProfile.email].filter(Boolean).join(' • '),
      padX,
      backFooterY + 6.2,
      innerW - 20,
      4.7 * fontScale,
      3.8
    );
    if (schoolProfile.website) {
      doc.setTextColor(...secondaryRgb);
      drawFittedText(doc, schoolProfile.website, padX, backFooterY + 8.8, innerW - 20, 4.7 * fontScale, 3.8);
    }

    if (vis.signature !== false) {
      const sigW = 16;
      const sigX = ox + cardW - sigW - 3.0;
      if (preparedAssets.signature) {
        drawImageFit(doc, preparedAssets.signature, sigX, backFooterY + 0.6, sigW, 5.2, 'contain');
      } else {
        doc.setDrawColor(148, 163, 184);
        doc.line(sigX + 1, backFooterY + 5.8, sigX + sigW - 1, backFooterY + 5.8);
      }
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...textRgb);
      drawFittedText(doc, schoolProfile.principalName || 'Principal', sigX + sigW / 2, backFooterY + 8.4, sigW + 2, 4.5 * fontScale, 3.6, 'center');
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...mutedRgb);
      doc.setFontSize(4.1 * fontScale);
      doc.text('Authorized Signatory', sigX + sigW / 2, backFooterY + 10.3, { align: 'center' });
    }
    drawVectorQrCode(doc, 'back', student, schoolProfile, designConfig, ox, oy, cardW, cardH);
  }

  /**
   * Prepare shared school assets (logo, signature, stamp) once before batch rendering
   */
  async function prepareSharedAssets(assets) {
    const logoSrc = assets?.logo || './assets/logos/default-school-crest.svg';
    const [logo, signature, stamp] = await Promise.all([
      prepareRasterImage(logoSrc, 320, 'rect'),
      assets?.signature ? prepareRasterImage(assets.signature, 300, 'rect') : Promise.resolve(null),
      assets?.stamp ? prepareRasterImage(assets.stamp, 260, 'rect') : Promise.resolve(null)
    ]);
    return { logo, signature, stamp };
  }

  /**
   * Generate exact CR80 PDF (one card side per page: Front, Back, or Combined Front+Back)
   */
  async function generateCR80Pdf(students, schoolProfile, assets, designConfig, options = {}) {
    if (!global.jspdf || !global.jspdf.jsPDF) {
      throw new Error('jsPDF library is not loaded.');
    }
    if (!Array.isArray(students) || students.length === 0) {
      throw new Error('No students selected for PDF generation.');
    }

    const sideMode = options.sideMode || 'both'; // 'both' | 'front' | 'back'
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
    const isCancelled = typeof options.isCancelled === 'function' ? options.isCancelled : () => false;

    const isPortrait = designConfig.orientation === 'portrait';
    const cardW = isPortrait ? 53.98 : 85.60;
    const cardH = isPortrait ? 85.60 : 53.98;

    const { jsPDF } = global.jspdf;
    const doc = new jsPDF({
      orientation: isPortrait ? 'portrait' : 'landscape',
      unit: 'mm',
      format: [cardW, cardH],
      compress: true
    });

    const preparedAssets = await prepareSharedAssets(assets);
    let pageAdded = false;

    for (let i = 0; i < students.length; i++) {
      if (isCancelled()) return { cancelled: true };
      const stu = students[i];
      onProgress(i + 1, students.length, `Rendering CR80 card for ${stu.studentName || stu.admissionNo}...`);

      if (sideMode === 'front' || sideMode === 'both') {
        if (pageAdded) doc.addPage([cardW, cardH], isPortrait ? 'portrait' : 'landscape');
        await drawVectorCard(doc, 'front', stu, schoolProfile, preparedAssets, designConfig, 0, 0);
        pageAdded = true;
      }
      if (sideMode === 'back' || sideMode === 'both') {
        if (pageAdded) doc.addPage([cardW, cardH], isPortrait ? 'portrait' : 'landscape');
        await drawVectorCard(doc, 'back', stu, schoolProfile, preparedAssets, designConfig, 0, 0);
        pageAdded = true;
      }

      // Yield to browser UI thread for smooth progress updates
      if (i % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    const filename = options.filename || `School_ID_Cards_CR80_${sideMode}_${students.length}.pdf`;
    doc.save(filename);
    return { cancelled: false, filename, count: students.length };
  }

  /**
   * Compute exact A4 grid coordinates for cards + duplex mirrored back coordinates
   */
  function computeA4Grid(designConfig, printConfig) {
    const isPortrait = designConfig.orientation === 'portrait';
    const cardW = isPortrait ? 53.98 : 85.60;
    const cardH = isPortrait ? 85.60 : 53.98;

    const marginMm = Math.max(3, Number(printConfig.marginMm ?? 8));
    const gapXmm = Math.max(0, Number(printConfig.gapXmm ?? 6));
    const gapYmm = Math.max(0, Number(printConfig.gapYmm ?? 4));

    const maxCols = Math.max(1, Math.floor((A4_WIDTH_MM - 2 * marginMm + gapXmm) / (cardW + gapXmm)));
    const maxRows = Math.max(1, Math.floor((A4_HEIGHT_MM - 2 * marginMm + gapYmm) / (cardH + gapYmm)));

    const cols = Math.min(maxCols, Math.max(1, Number(printConfig.cols || maxCols)));
    const rows = Math.min(maxRows, Math.max(1, Number(printConfig.rows || maxRows)));

    const totalGridW = cols * cardW + (cols - 1) * gapXmm;
    const totalGridH = rows * cardH + (rows - 1) * gapYmm;

    // Center the grid symmetrically on A4 so long-edge and short-edge duplex flips align perfectly!
    const startX = (A4_WIDTH_MM - totalGridW) / 2;
    const startY = (A4_HEIGHT_MM - totalGridH) / 2;

    return {
      cardW,
      cardH,
      cols,
      rows,
      maxCols,
      maxRows,
      cardsPerPage: cols * rows,
      gapXmm,
      gapYmm,
      startX,
      startY
    };
  }

  function drawCropMarksAndGuides(doc, ox, oy, w, h, cropMarks, cutGuides) {
    if (cutGuides) {
      doc.setDrawColor(190, 200, 212);
      doc.setLineWidth(0.12);
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.rect(ox, oy, w, h, 'S');
      doc.setLineDashPattern([], 0);
    }
    if (cropMarks) {
      const tick = 2.6;
      const offset = 0.6;
      doc.setDrawColor(51, 65, 85);
      doc.setLineWidth(0.2);
      // Top-left
      doc.line(ox - offset - tick, oy, ox - offset, oy);
      doc.line(ox, oy - offset - tick, ox, oy - offset);
      // Top-right
      doc.line(ox + w + offset, oy, ox + w + offset + tick, oy);
      doc.line(ox + w, oy - offset - tick, ox + w, oy - offset);
      // Bottom-left
      doc.line(ox - offset - tick, oy + h, ox - offset, oy + h);
      doc.line(ox, oy + h + offset, ox, oy + h + offset + tick);
      // Bottom-right
      doc.line(ox + w + offset, oy + h, ox + w + offset + tick, oy + h);
      doc.line(ox + w, oy + h + offset, ox + w, oy + h + offset + tick);
    }
  }

  /**
   * Generate A4 Multi-Card Print Sheet PDF with Duplex Alignment (Long-Edge & Short-Edge Flip)
   */
  async function generateA4PrintSheetPdf(students, schoolProfile, assets, designConfig, printConfig, options = {}) {
    if (!global.jspdf || !global.jspdf.jsPDF) {
      throw new Error('jsPDF library is not loaded.');
    }
    if (!Array.isArray(students) || students.length === 0) {
      throw new Error('No students selected for A4 print sheet generation.');
    }

    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
    const isCancelled = typeof options.isCancelled === 'function' ? options.isCancelled : () => false;
    const grid = computeA4Grid(designConfig, printConfig);
    const sideMode = printConfig.sideMode || 'both';
    const duplexFlip = printConfig.duplexFlip || 'long-edge';

    const { jsPDF } = global.jspdf;
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true
    });

    const preparedAssets = await prepareSharedAssets(assets);
    const totalSheets = Math.ceil(students.length / grid.cardsPerPage);
    let pageCreated = false;
    let processedCount = 0;

    for (let sheetIdx = 0; sheetIdx < totalSheets; sheetIdx++) {
      if (isCancelled()) return { cancelled: true };
      const batch = students.slice(sheetIdx * grid.cardsPerPage, (sheetIdx + 1) * grid.cardsPerPage);

      // ---- Front Sheet ----
      if (sideMode === 'front' || sideMode === 'both') {
        if (pageCreated) doc.addPage('a4', 'portrait');
        pageCreated = true;

        // Subtle sheet header label in top margin
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        doc.text(`Sheet ${sheetIdx + 1}/${totalSheets} — FRONT (${grid.cols}×${grid.rows}, CR80 85.6×54mm)`, 8, 5);

        for (let idx = 0; idx < batch.length; idx++) {
          if (isCancelled()) return { cancelled: true };
          const r = Math.floor(idx / grid.cols);
          const c = idx % grid.cols;
          const ox = grid.startX + c * (grid.cardW + grid.gapXmm);
          const oy = grid.startY + r * (grid.cardH + grid.gapYmm);

          await drawVectorCard(doc, 'front', batch[idx], schoolProfile, preparedAssets, designConfig, ox, oy);
          drawCropMarksAndGuides(doc, ox, oy, grid.cardW, grid.cardH, printConfig.cropMarks, printConfig.cutGuides);

          processedCount++;
          onProgress(processedCount, students.length * (sideMode === 'both' ? 2 : 1), `A4 Sheet ${sheetIdx + 1} Front — ${batch[idx].studentName}`);
        }
      }

      // ---- Back Sheet (Mathematically Mirrored for Duplex Alignment) ----
      if (sideMode === 'back' || sideMode === 'both') {
        if (pageCreated) doc.addPage('a4', 'portrait');
        pageCreated = true;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        doc.text(`Sheet ${sheetIdx + 1}/${totalSheets} — BACK (Duplex: ${duplexFlip === 'long-edge' ? 'Long-Edge Flip' : 'Short-Edge Flip'})`, 8, 5);

        for (let idx = 0; idx < batch.length; idx++) {
          if (isCancelled()) return { cancelled: true };
          const r = Math.floor(idx / grid.cols);
          const c = idx % grid.cols;

          // Long-Edge Flip mirrors columns horizontally; Short-Edge Flip mirrors rows vertically
          const backC = duplexFlip === 'long-edge' ? (grid.cols - 1 - c) : c;
          const backR = duplexFlip === 'short-edge' ? (grid.rows - 1 - r) : r;

          const ox = grid.startX + backC * (grid.cardW + grid.gapXmm);
          const oy = grid.startY + backR * (grid.cardH + grid.gapYmm);

          await drawVectorCard(doc, 'back', batch[idx], schoolProfile, preparedAssets, designConfig, ox, oy);
          drawCropMarksAndGuides(doc, ox, oy, grid.cardW, grid.cardH, printConfig.cropMarks, printConfig.cutGuides);

          processedCount++;
          onProgress(processedCount, students.length * (sideMode === 'both' ? 2 : 1), `A4 Sheet ${sheetIdx + 1} Back — ${batch[idx].studentName}`);
        }
      }

      await new Promise((r) => setTimeout(r, 0));
    }

    const filename = options.filename || `A4_ID_Print_Sheet_${sideMode}_${duplexFlip}_${students.length}.pdf`;
    doc.save(filename);
    return { cancelled: false, filename, totalSheets, cardsPerPage: grid.cardsPerPage };
  }

  /**
   * Render an interactive visual preview of the A4 Print Sheet (Front & Mirrored Back) on Canvas
   */
  function renderA4PreviewCanvas(canvas, students, designConfig, printConfig, previewSide = 'front') {
    if (!canvas) return null;
    const grid = computeA4Grid(designConfig, printConfig);
    const scale = 2.0; // 2px per mm -> 420 x 594 px crisp preview
    canvas.width = Math.round(A4_WIDTH_MM * scale);
    canvas.height = Math.round(A4_HEIGHT_MM * scale);
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle page border
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, canvas.width - 1, canvas.height - 1);

    const theme = global.IDCardDesigner.resolvePalette(designConfig);
    const batch = (students && students.length > 0)
      ? students.slice(0, grid.cardsPerPage)
      : Array.from({ length: grid.cardsPerPage }, (_, i) => ({
          studentName: `Sample Student ${i + 1}`,
          admissionNo: `ADM00${i + 1}`
        }));

    for (let idx = 0; idx < batch.length; idx++) {
      const r = Math.floor(idx / grid.cols);
      const c = idx % grid.cols;
      const drawC = (previewSide === 'back' && printConfig.duplexFlip === 'long-edge') ? (grid.cols - 1 - c) : c;
      const drawR = (previewSide === 'back' && printConfig.duplexFlip === 'short-edge') ? (grid.rows - 1 - r) : r;

      const x = (grid.startX + drawC * (grid.cardW + grid.gapXmm)) * scale;
      const y = (grid.startY + drawR * (grid.cardH + grid.gapYmm)) * scale;
      const w = grid.cardW * scale;
      const h = grid.cardH * scale;

      // Card fill
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x, y, w, h);

      // Theme header bar
      ctx.fillStyle = theme.primary;
      ctx.fillRect(x, y, w, h * (previewSide === 'front' ? 0.25 : 0.16));

      // Student label inside card
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      const label = `#${idx + 1} ${(batch[idx].studentName || '').slice(0, 16)}`;
      ctx.fillText(label, x + w / 2, y + h * 0.58);
      ctx.fillStyle = '#64748b';
      ctx.font = '8px sans-serif';
      ctx.fillText(`${batch[idx].admissionNo || ''} (${previewSide.toUpperCase()})`, x + w / 2, y + h * 0.74);

      // Cut guide
      if (printConfig.cutGuides) {
        ctx.save();
        ctx.strokeStyle = '#94a3b8';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 0.8;
        ctx.strokeRect(x, y, w, h);
        ctx.restore();
      } else {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(x, y, w, h);
      }

      // Crop marks
      if (printConfig.cropMarks) {
        const tick = 5;
        const off = 2;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - off - tick, y); ctx.lineTo(x - off, y);
        ctx.moveTo(x, y - off - tick); ctx.lineTo(x, y - off);
        ctx.moveTo(x + w + off, y); ctx.lineTo(x + w + off + tick, y);
        ctx.moveTo(x + w, y - off - tick); ctx.lineTo(x + w, y - off);
        ctx.moveTo(x - off - tick, y + h); ctx.lineTo(x - off, y + h);
        ctx.moveTo(x, y + h + off); ctx.lineTo(x, y + h + off + tick);
        ctx.moveTo(x + w + off, y + h); ctx.lineTo(x + w + off + tick, y + h);
        ctx.moveTo(x + w, y + h + off); ctx.lineTo(x + w, y + h + off + tick);
        ctx.stroke();
      }
    }

    return grid;
  }

  global.PDFGenerator = {
    A4_WIDTH_MM,
    A4_HEIGHT_MM,
    computeA4Grid,
    generateCR80Pdf,
    generateA4PrintSheetPdf,
    renderA4PreviewCanvas
  };
})(typeof window !== 'undefined' ? window : globalThis);
