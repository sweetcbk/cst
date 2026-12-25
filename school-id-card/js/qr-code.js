/**
 * qr-code.js
 * Offline Student & School Details Embedded QR Code Engine.
 * Encodes complete student & school details directly as structured plain text
 * (NO URLs, NO external links, NO backend/database required).
 * Renders:
 *  1. Crisp inline SVG for live HTML ID card preview
 *  2. Raw module matrix for pure-vector jsPDF rendering (infinite DPI print clarity)
 *  3. High-resolution PNG DataURL for individual download & bulk JSZip export
 */

(function (global) {
  'use strict';

  function formatDob(dob) {
    if (!dob) return '';
    const m = String(dob).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return String(dob).trim();
  }

  /**
   * Build cleanly formatted plain-text payload containing all available student & school details.
   * Empty fields are skipped automatically. Zero URLs or external links.
   */
  function buildStudentQrPayload(student, schoolProfile) {
    const s = student || {};
    const sp = schoolProfile || {};

    const studentLines = [];
    const addStu = (label, val) => {
      const clean = String(val === undefined || val === null ? '' : val).trim();
      if (clean) studentLines.push(`${label}: ${clean}`);
    };

    addStu('Name', s.studentName);
    addStu("Father's Name", s.fatherName);
    addStu("Mother's Name", s.motherName);
    addStu('Admission No', s.admissionNo);
    addStu('Class', s.className);
    addStu('Section', s.section);
    addStu('Roll No', s.rollNo);
    addStu('DOB', formatDob(s.dob));
    addStu('Gender', s.gender);
    addStu('Blood Group', s.bloodGroup);
    addStu('Address', s.address);
    const contact = [s.mobile, s.emergencyContact && s.emergencyContact !== s.mobile ? `Emg: ${s.emergencyContact}` : '']
      .map((v) => String(v || '').trim())
      .filter(Boolean)
      .join(' / ');
    addStu('Contact', contact);
    addStu('Session', sp.academicSession);

    const schoolLines = [];
    const addSch = (label, val) => {
      const clean = String(val === undefined || val === null ? '' : val).trim();
      if (clean) schoolLines.push(`${label}: ${clean}`);
    };

    addSch('School', sp.schoolName);
    addSch('School Address', sp.schoolAddress);
    addSch('UDISE Code', sp.udiseCode);
    addSch('School Contact', sp.phone);
    addSch('Principal', sp.principalName);
    addSch('Email', sp.email);

    const sections = [];
    if (studentLines.length > 0) {
      sections.push('STUDENT DETAILS\n' + studentLines.join('\n'));
    }
    if (schoolLines.length > 0) {
      sections.push('SCHOOL DETAILS\n' + schoolLines.join('\n'));
    }
    return sections.join('\n\n') || 'STUDENT ID CARD';
  }

  /**
   * Create a qrcode-generator matrix for the given plain-text payload.
   * Uses automatic version sizing (typeNumber = 0) and UTF-8 Byte mode.
   */
  function createQrMatrix(text, errorCorrection = 'L') {
    if (typeof global.qrcode !== 'function') {
      throw new Error('QR Code library (qrcode-generator) is not loaded.');
    }
    const ecLevel = ['L', 'M', 'Q', 'H'].includes(errorCorrection) ? errorCorrection : 'L';
    // Try requested EC level first; fall back to 'L' if payload is unusually long
    let qr;
    try {
      qr = global.qrcode(0, ecLevel);
      qr.addData(text, 'Byte');
      qr.make();
    } catch (_) {
      qr = global.qrcode(0, 'L');
      qr.addData(text.slice(0, 2200), 'Byte');
      qr.make();
    }
    const count = qr.getModuleCount();
    return {
      count,
      isDark: (r, c) => qr.isDark(r, c),
      text
    };
  }

  /**
   * Generate a crisp, scalable inline SVG string for live ID card preview
   */
  function generateQrSvg(student, schoolProfile, errorCorrection = 'L') {
    const text = buildStudentQrPayload(student, schoolProfile);
    const matrix = createQrMatrix(text, errorCorrection);
    const quiet = 2;
    const size = matrix.count + quiet * 2;

    let rects = '';
    for (let r = 0; r < matrix.count; r++) {
      for (let c = 0; c < matrix.count; c++) {
        if (matrix.isDark(r, c)) {
          rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`;
        }
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="Student Embedded QR Code">` +
      `<rect width="${size}" height="${size}" fill="#ffffff"/>` +
      `<g fill="#000000">${rects}</g>` +
      `</svg>`;
  }

  /**
   * Render a high-resolution PNG DataURL (with quiet zone, student name header, and "SCAN FOR DETAILS" footer)
   * suitable for standalone PNG downloads and bulk ZIP packaging.
   */
  function generateQrPngDataUrl(student, schoolProfile, options = {}) {
    const text = buildStudentQrPayload(student, schoolProfile);
    const matrix = createQrMatrix(text, options.errorCorrection || 'L');
    const includeLabels = options.includeLabels !== false;
    const qrPixelSize = options.sizePx || 560;
    const quietModules = 4;
    const totalModules = matrix.count + quietModules * 2;
    const modulePx = Math.max(2, Math.floor(qrPixelSize / totalModules));
    const actualQrPx = modulePx * totalModules;

    const padX = 24;
    const topBand = includeLabels ? 56 : 16;
    const bottomBand = includeLabels ? 44 : 16;

    const canvas = document.createElement('canvas');
    canvas.width = actualQrPx + padX * 2;
    canvas.height = actualQrPx + topBand + bottomBand;
    const ctx = canvas.getContext('2d');

    // Crisp white background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle border
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

    if (includeLabels) {
      ctx.fillStyle = '#0f294a';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(student?.studentName || 'Student').slice(0, 32), canvas.width / 2, 28);

      ctx.fillStyle = '#475569';
      ctx.font = '600 14px sans-serif';
      const sub = [
        student?.admissionNo ? `Adm: ${student.admissionNo}` : '',
        student?.className ? `Class ${student.className}${student.section ? '-' + student.section : ''}` : ''
      ].filter(Boolean).join('  •  ');
      ctx.fillText(sub, canvas.width / 2, 48);
    }

    // Draw sharp pixel-aligned QR modules
    const startX = padX + quietModules * modulePx;
    const startY = topBand + quietModules * modulePx;
    ctx.fillStyle = '#000000';
    for (let r = 0; r < matrix.count; r++) {
      for (let c = 0; c < matrix.count; c++) {
        if (matrix.isDark(r, c)) {
          ctx.fillRect(startX + c * modulePx, startY + r * modulePx, modulePx, modulePx);
        }
      }
    }

    if (includeLabels) {
      ctx.fillStyle = '#0f294a';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SCAN FOR DETAILS', canvas.width / 2, topBand + actualQrPx + 26);
    }

    return canvas.toDataURL('image/png');
  }

  function sanitizeFilename(str) {
    return String(str || 'student').trim().replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '') || 'student';
  }

  /**
   * Download an individual student's QR Code as a high-res PNG
   */
  function downloadSingleQrPng(student, schoolProfile, options = {}) {
    const dataUrl = generateQrPngDataUrl(student, schoolProfile, options);
    const filename = `QR_${sanitizeFilename(student?.admissionNo)}_${sanitizeFilename(student?.studentName)}.png`;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    a.click();
    return filename;
  }

  /**
   * Bulk download QR Codes for all provided students in a single ZIP archive using JSZip
   */
  async function downloadBulkQrZip(students, schoolProfile, options = {}) {
    if (!global.JSZip) {
      throw new Error('JSZip library is not loaded.');
    }
    if (!Array.isArray(students) || students.length === 0) {
      throw new Error('No students available for QR Code ZIP export.');
    }
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
    const isCancelled = typeof options.isCancelled === 'function' ? options.isCancelled : () => false;

    const zip = new global.JSZip();
    const folder = zip.folder('Student_QR_Codes');

    for (let i = 0; i < students.length; i++) {
      if (isCancelled()) return { cancelled: true };
      const stu = students[i];
      onProgress(i + 1, students.length, `Generating QR PNG for ${stu.studentName || stu.admissionNo}...`);
      const dataUrl = generateQrPngDataUrl(stu, schoolProfile, options);
      const base64 = dataUrl.split(',')[1];
      const fname = `${sanitizeFilename(stu.admissionNo || `row_${i + 1}`)}_${sanitizeFilename(stu.studentName)}.png`;
      folder.file(fname, base64, { base64: true });
      if (i % 8 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    const blob = await zip.generateAsync({ type: 'blob' });
    const zipFilename = options.filename || `Student_QR_Codes_${students.length}.zip`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = zipFilename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);

    return { cancelled: false, filename: zipFilename, count: students.length };
  }

  global.QRCodeEngine = {
    buildStudentQrPayload,
    createQrMatrix,
    generateQrSvg,
    generateQrPngDataUrl,
    downloadSingleQrPng,
    downloadBulkQrZip
  };
})(typeof window !== 'undefined' ? window : globalThis);
