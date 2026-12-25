/* ==========================================================================
   Computer Science Teacher Certificate Pro — High-Quality A4 PDF & Print Engine
   Guarantees exact 1 A4 page per student (Portrait 210x297mm / Landscape 297x210mm),
   crisp Devanagari/Hindi + English typography, zero white margins, zero cropping,
   and 100% taint-free canvas export on both file:// and GitHub Pages HTTPS.
   ========================================================================== */

(function (global) {
  'use strict';

  async function waitForAssets(rootEl) {
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (_) {}
    }
    const imgs = Array.from(rootEl.querySelectorAll('img'));
    await Promise.all(
      imgs.map((img) => {
        if (img.complete && img.naturalWidth > 0) return Promise.resolve();
        return new Promise((resolve) => {
          img.onload = () => resolve();
          img.onerror = () => resolve();
          setTimeout(resolve, 2500);
        });
      })
    );
  }

  async function toSafeDataUrl(src) {
    if (!src || /^data:/i.test(src) || /^blob:/i.test(src)) return src;
    try {
      const resp = await fetch(src, { mode: 'cors' });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      return await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch (_) {
      return null;
    }
  }

  async function sanitizeImagesForCanvas(rootEl) {
    const imgs = Array.from(rootEl.querySelectorAll('img'));
    for (const img of imgs) {
      const src = img.getAttribute('src') || '';
      if (!src || /^data:/i.test(src)) continue;

      // Convert relative/remote URLs into taint-free data URLs; fallback cleanly on file://
      const safe = await toSafeDataUrl(img.src);
      if (safe) {
        img.src = safe;
      } else if (src.includes('logo.png') && global.CertificateGenerator?.DEFAULT_LOGO_PATH) {
        img.src = global.CertificateGenerator.DEFAULT_LOGO_PATH;
      } else {
        // Remove untrusted image that would taint canvas.toDataURL()
        img.remove();
      }
    }
  }

  function sanitizeFilename(name) {
    return String(name || 'certificate')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 60) || 'certificate';
  }

  function getRenderStage() {
    let stage = document.getElementById('pdf-render-stage');
    if (!stage) {
      stage = document.createElement('div');
      stage.id = 'pdf-render-stage';
      document.body.appendChild(stage);
    }
    return stage;
  }

  async function exportCertificatesPDF(students, options = {}) {
    if (!students || !students.length) {
      throw new Error('No students selected for PDF generation.');
    }
    if (!global.jspdf || !global.jspdf.jsPDF) {
      throw new Error('jsPDF library is not loaded.');
    }
    if (!global.html2canvas) {
      throw new Error('html2canvas library is not loaded.');
    }

    const cfg = global.CertificateGenerator.getDesign();
    const isPortrait = cfg.orientation === 'portrait';
    const orientation = isPortrait ? 'portrait' : 'landscape';
    const pageW = isPortrait ? 210 : 297;
    const pageH = isPortrait ? 297 : 210;
    const targetPxW = isPortrait ? 794 : 1123;
    const targetPxH = isPortrait ? 1123 : 794;

    const renderScale = Number(options.scale) || (students.length > 30 ? 2 : 2.5);

    const { jsPDF } = global.jspdf;
    const pdf = new jsPDF({
      orientation,
      unit: 'mm',
      format: 'a4',
      compress: true
    });

    const stage = getRenderStage();
    const total = students.length;

    try {
      for (let i = 0; i < total; i++) {
        const stu = students[i];
        if (typeof options.onProgress === 'function') {
          options.onProgress(i + 1, total, stu.studentName || `Student ${i + 1}`);
        }

        stage.innerHTML = global.CertificateGenerator.renderCertificateHTML(stu, cfg);
        const sheetEl = stage.querySelector('.cert-sheet');
        sheetEl.style.transform = 'none';

        await sanitizeImagesForCanvas(stage);
        await waitForAssets(stage);
        await new Promise((r) => setTimeout(r, 15));

        const canvas = await global.html2canvas(sheetEl, {
          scale: renderScale,
          width: targetPxW,
          height: targetPxH,
          windowWidth: targetPxW,
          windowHeight: targetPxH,
          useCORS: true,
          allowTaint: false,
          backgroundColor: cfg.bgColor || '#ffffff',
          logging: false
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.96);

        if (i > 0) {
          pdf.addPage('a4', orientation);
        }
        pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
      }

      const fileName = options.fileName || (
        total === 1
          ? `Certificate_${sanitizeFilename(students[0].studentName)}_${sanitizeFilename(students[0].certificateNumber)}.pdf`
          : `CST_Certificates_${total}_Students_${orientation}_${new Date().toISOString().slice(0, 10)}.pdf`
      );

      pdf.save(fileName);

      if (global.StudentManager) {
        global.StudentManager.recordGenerated(total);
        global.StudentManager.recordDownloaded(total);
      }

      return { count: total, fileName };
    } finally {
      stage.innerHTML = '';
    }
  }

  function injectPrintPageRule(orientation) {
    let styleEl = document.getElementById('dynamic-print-page-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'dynamic-print-page-style';
      document.head.appendChild(styleEl);
    }
    const sizeRule = orientation === 'portrait' ? 'A4 portrait' : 'A4 landscape';
    styleEl.textContent = `@page { size: ${sizeRule}; margin: 0; }`;
  }

  async function printCertificates(students) {
    if (!students || !students.length) {
      throw new Error('No students selected for printing.');
    }

    const cfg = global.CertificateGenerator.getDesign();
    injectPrintPageRule(cfg.orientation);

    let printStage = document.getElementById('print-stage');
    if (!printStage) {
      printStage = document.createElement('div');
      printStage.id = 'print-stage';
      document.body.appendChild(printStage);
    }

    printStage.innerHTML = students
      .map((stu) => `<div class="print-cert-page">${global.CertificateGenerator.renderCertificateHTML(stu, cfg)}</div>`)
      .join('');

    await waitForAssets(printStage);

    if (global.StudentManager) {
      global.StudentManager.recordGenerated(students.length);
    }

    const cleanup = () => {
      printStage.innerHTML = '';
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    setTimeout(() => {
      window.print();
    }, 120);
  }

  global.PDFExport = {
    exportCertificatesPDF,
    printCertificates
  };
})(window);
