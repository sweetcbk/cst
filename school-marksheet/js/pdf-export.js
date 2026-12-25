/* ==========================================================================
   Computer Science Teacher Marksheet Pro — High-Quality A4 PDF & Print Engine
   Exact 1 A4 page per student (Portrait 210x297mm / Landscape 297x210mm),
   taint-free canvas export on file:// & GitHub Pages, full Hindi Unicode.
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
        const r = new FileReader();
        r.onloadend = () => resolve(r.result);
        r.onerror = () => resolve(null);
        r.readAsDataURL(blob);
      });
    } catch (_) { return null; }
  }

  async function sanitizeImages(rootEl) {
    const imgs = Array.from(rootEl.querySelectorAll('img'));
    for (const img of imgs) {
      const src = img.getAttribute('src') || '';
      if (!src || /^data:/i.test(src)) continue;
      const safe = await toSafeDataUrl(img.src);
      if (safe) img.src = safe;
      else if (src.includes('logo.png') && global.MarksheetGenerator?.DEFAULT_LOGO_PATH) {
        img.src = global.MarksheetGenerator.DEFAULT_LOGO_PATH;
      } else {
        img.remove();
      }
    }
  }

  function sanitizeFilename(s) {
    return String(s || 'marksheet').trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_').slice(0, 60) || 'marksheet';
  }

  async function exportMarksheetsPDF(students, options = {}) {
    if (!students || !students.length) throw new Error('No valid students available for PDF export.');
    if (!global.jspdf?.jsPDF) throw new Error('jsPDF library is not loaded.');
    if (!global.html2canvas) throw new Error('html2canvas library is not loaded.');

    const cfg = global.MarksheetGenerator.getDesign();
    const isLand = cfg.orientation === 'landscape';
    const orientation = isLand ? 'landscape' : 'portrait';
    const pageW = isLand ? 297 : 210;
    const pageH = isLand ? 210 : 297;
    const pxW   = isLand ? 1123 : 794;
    const pxH   = isLand ? 794  : 1123;
    const scale = Number(options.scale) || (students.length > 30 ? 2 : 2.5);

    const { jsPDF } = global.jspdf;
    const pdf = new jsPDF({ orientation, unit: 'mm', format: 'a4', compress: true });

    let stage = document.getElementById('pdf-render-stage');
    if (!stage) {
      stage = document.createElement('div');
      stage.id = 'pdf-render-stage';
      document.body.appendChild(stage);
    }

    try {
      for (let i = 0; i < students.length; i++) {
        const stu = students[i];
        if (typeof options.onProgress === 'function') {
          options.onProgress(i + 1, students.length, stu.studentName || `Student ${i + 1}`);
        }
        stage.innerHTML = global.MarksheetGenerator.renderMarksheetHTML(stu, cfg);
        const sheetEl = stage.querySelector('.ms-sheet');
        sheetEl.style.transform = 'none';

        await sanitizeImages(stage);
        await waitForAssets(stage);
        await new Promise((r) => setTimeout(r, 15));

        const canvas = await global.html2canvas(sheetEl, {
          scale,
          width: pxW,
          height: pxH,
          windowWidth: pxW,
          windowHeight: pxH,
          useCORS: true,
          allowTaint: false,
          backgroundColor: cfg.bgColor || '#ffffff',
          logging: false
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.96);
        if (i > 0) pdf.addPage('a4', orientation);
        pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
      }

      const fileName = options.fileName || (
        students.length === 1
          ? `Marksheet_${sanitizeFilename(students[0].studentName)}_Roll_${sanitizeFilename(students[0].rollNumber)}.pdf`
          : `CST_Marksheets_${students.length}_Students_${orientation}_${new Date().toISOString().slice(0, 10)}.pdf`
      );
      pdf.save(fileName);

      if (global.StudentManager) global.StudentManager.recordGenerated(students.length);
      return { count: students.length, fileName };
    } finally {
      stage.innerHTML = '';
    }
  }

  function injectPrintRule(orientation) {
    let styleEl = document.getElementById('dynamic-print-page-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'dynamic-print-page-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@page { size: A4 ${orientation === 'landscape' ? 'landscape' : 'portrait'}; margin: 0; }`;
  }

  async function printMarksheets(students) {
    if (!students || !students.length) throw new Error('No valid students available to print.');
    const cfg = global.MarksheetGenerator.getDesign();
    injectPrintRule(cfg.orientation);

    let printStage = document.getElementById('print-stage');
    if (!printStage) {
      printStage = document.createElement('div');
      printStage.id = 'print-stage';
      document.body.appendChild(printStage);
    }

    printStage.innerHTML = students
      .map((s) => `<div class="print-ms-page">${global.MarksheetGenerator.renderMarksheetHTML(s, cfg)}</div>`)
      .join('');
    await waitForAssets(printStage);

    if (global.StudentManager) global.StudentManager.recordGenerated(students.length);

    const cleanup = () => {
      printStage.innerHTML = '';
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => window.print(), 120);
  }

  global.PDFExport = {
    exportMarksheetsPDF,
    printMarksheets
  };
})(window);
