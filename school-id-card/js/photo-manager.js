/**
 * photo-manager.js
 * Bulk photo upload, client-side high-resolution normalization,
 * automatic filename-to-student matching (Admission Number or Student Name),
 * and manual photo assignment helpers.
 */

(function (global) {
  'use strict';

  const SUPPORTED_MIME = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

  function isSupportedImageFile(file) {
    if (!file) return false;
    if (SUPPORTED_MIME.includes((file.type || '').toLowerCase())) return true;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    return ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
  }

  /**
   * Read an image File and normalize/resize on Canvas while preserving aspect ratio
   * and transparency (PNG kept as PNG if transparent, JPEG otherwise for compact IndexedDB storage).
   */
  function processImageFile(file, maxDim = 720, quality = 0.92) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error(`Corrupt or unsupported image: ${file.name}`));
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          const isPng = (file.type || '').toLowerCase() === 'image/png' || /\.png$/i.test(file.name);
          if (!isPng) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
          }
          ctx.drawImage(img, 0, 0, w, h);
          const outMime = isPng ? 'image/png' : 'image/jpeg';
          const dataUrl = canvas.toDataURL(outMime, quality);
          resolve({
            filename: file.name,
            dataUrl,
            width: w,
            height: h
          });
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function normalizeToken(str) {
    return String(str || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function normalizeWords(str) {
    return String(str || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  /**
   * Match a single photo filename against the student roster.
   * Priority:
   *  1. Exact filename stem == Admission Number (e.g. 1001.jpg -> 1001, ADM2026001.png -> ADM2026001)
   *  2. Filename contains Admission Number as a distinct token (e.g. photo_1001_rahul.jpg -> 1001)
   *  3. Exact normalized Student Name match (only if unambiguous single student)
   * Returns matched student or null (never guesses ambiguously).
   */
  function matchFilenameToStudent(filename, students) {
    if (!filename || !Array.isArray(students) || students.length === 0) return null;
    const stem = filename.replace(/\.[^.]+$/, '').trim();
    const normStem = normalizeToken(stem);
    const wordStem = normalizeWords(stem);
    if (!normStem) return null;

    // 1. Exact Admission Number match
    const exactAdm = students.filter((s) => normalizeToken(s.admissionNo) === normStem && normalizeToken(s.admissionNo) !== '');
    if (exactAdm.length === 1) {
      return { student: exactAdm[0], method: 'Exact Admission Number' };
    }

    // 2. Tokenized / substring Admission Number match (longest admission number first to prevent 101 matching 1012)
    const tokenParts = wordStem.split(' ').filter(Boolean);
    const candidates = students
      .filter((s) => String(s.admissionNo || '').trim().length >= 2)
      .sort((a, b) => String(b.admissionNo).length - String(a.admissionNo).length);

    const tokenMatches = [];
    for (const s of candidates) {
      const admNorm = normalizeToken(s.admissionNo);
      const admRawLower = String(s.admissionNo).trim().toLowerCase();
      if (tokenParts.includes(admNorm) || tokenParts.includes(admRawLower)) {
        tokenMatches.push(s);
      } else if (admNorm.length >= 4 && normStem.includes(admNorm)) {
        tokenMatches.push(s);
      }
    }
    if (tokenMatches.length === 1) {
      return { student: tokenMatches[0], method: 'Admission Number in Filename' };
    }

    // 3. Exact Student Name match
    const nameMatches = students.filter((s) => {
      const stuNameNorm = normalizeToken(s.studentName);
      return stuNameNorm && stuNameNorm === normStem;
    });
    if (nameMatches.length === 1) {
      return { student: nameMatches[0], method: 'Student Name' };
    }

    return null;
  }

  /**
   * Process a FileList / Array of uploaded photo files and match them to students.
   */
  async function processBulkPhotos(files, students, options = {}) {
    const maxDim = options.maxPhotoDim || 720;
    const quality = options.imageQuality || 0.92;
    const matched = [];
    const unmatched = [];
    const skipped = [];

    for (const file of Array.from(files)) {
      if (!isSupportedImageFile(file)) {
        skipped.push({ filename: file.name, reason: 'Unsupported format (use JPG, PNG, or WEBP)' });
        continue;
      }
      try {
        const processed = await processImageFile(file, maxDim, quality);
        const match = matchFilenameToStudent(file.name, students);
        if (match) {
          matched.push({
            studentId: match.student.id,
            admissionNo: match.student.admissionNo,
            studentName: match.student.studentName,
            filename: processed.filename,
            dataUrl: processed.dataUrl,
            method: match.method
          });
        } else {
          unmatched.push({
            id: global.PortalStorage ? global.PortalStorage.generateId('uphoto') : `up_${Date.now()}_${Math.random()}`,
            filename: processed.filename,
            dataUrl: processed.dataUrl,
            reason: 'No matching Admission Number or unique Student Name found'
          });
        }
      } catch (err) {
        skipped.push({ filename: file.name, reason: err.message });
      }
    }

    return { matched, unmatched, skipped };
  }

  global.PhotoManager = {
    isSupportedImageFile,
    processImageFile,
    matchFilenameToStudent,
    processBulkPhotos
  };
})(typeof window !== 'undefined' ? window : globalThis);
