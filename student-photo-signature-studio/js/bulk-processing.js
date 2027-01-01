/* ==========================================================================
   Bulk Processing Module — One-Click Auto Process All Students,
   Resize All/Selected, Smart Background Detection, Confirmation Summary Modal,
   Live Processing Dashboard & Controlled Browser Queue
   ========================================================================== */

(function () {
  const queueState = {
    running: false,
    paused: false,
    cancelled: false,
    pendingConfirmMode: null, // 'all' | 'selected' | 'pending' | 'failed' | 'auto-all'
    pendingTargets: []
  };

  function stripExt(filename) {
    return String(filename || '').replace(/\.[^/.]+$/, '');
  }

  function normalizeKey(str) {
    return String(str || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function isImageFilename(name) {
    return /\.(jpe?g|png|webp)$/i.test(name) && !name.startsWith('__MACOSX/') && !name.split('/').pop().startsWith('.');
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[m]);
  }

  function statusBadge(status) {
    const map = {
      'Processed': 'badge-success',
      'Completed': 'badge-success',
      'Ready': 'badge-success',
      'Approved': 'badge-info',
      'Pending': 'badge-warning',
      'Needs Review': 'badge-warning',
      'Review Required': 'badge-warning',
      'Processing': 'badge-info',
      'Failed': 'badge-danger',
      'Missing': 'badge-neutral',
      'Incomplete': 'badge-neutral'
    };
    const label = status === 'Processed' ? 'Completed' : status;
    return `<span class="badge ${map[status] || 'badge-neutral'}">${escapeHtml(label)}</span>`;
  }

  // Check whether an already-processed photo or signature already satisfies current Advanced Settings
  // so we do not unnecessarily reprocess compliant files during Auto Process All Students.
  function fileMeetsCurrentSpec(stu, kind, settings) {
    if (kind === 'photo') {
      if (stu.photoStatus !== 'Processed' || !stu.processedPhotoBlob || !stu.processedPhotoMeta) return false;
      const pDims = window.BSEBStudio.Settings.getPhotoPixelDims(settings);
      const m = stu.processedPhotoMeta;
      return (
        m.width === pDims.width &&
        m.height === pDims.height &&
        m.format === settings.photo.format &&
        m.sizeKB >= settings.photo.minKB &&
        m.sizeKB <= settings.photo.maxKB
      );
    } else {
      if (stu.sigStatus !== 'Processed' || !stu.processedSigBlob || !stu.processedSigMeta) return false;
      const sDims = window.BSEBStudio.Settings.getSignaturePixelDims(settings);
      const m = stu.processedSigMeta;
      return (
        m.width === sDims.width &&
        m.height === sDims.height &&
        m.format === settings.signature.format &&
        m.sizeKB >= settings.signature.minKB &&
        m.sizeKB <= settings.signature.maxKB
      );
    }
  }

  function selectBatchSize(size) {
    window.BSEBStudio.state.selectedBatchSize = size;
    document.querySelectorAll('.batch-size-card[data-batch-size]').forEach((card) => {
      card.classList.toggle('selected', Number(card.getAttribute('data-batch-size')) === size);
    });
    renderBatchDistribution();
    renderBulkStudentTable();
    updateActionButtons();
    window.BSEBStudio.logActivity(`Selected bulk batch size: ${size} students per batch.`);
  }

  function renderBatchDistribution() {
    const box = document.getElementById('bulkBatchDistribution');
    if (!box) return;
    const size = window.BSEBStudio.state.selectedBatchSize;
    const total = window.BSEBStudio.state.students.length;

    if (!size) {
      box.innerHTML = `<div class="alert-box alert-warning">Please select a mandatory batch size above (<strong>40</strong>, <strong>80</strong>, or <strong>120 STUDENTS</strong>) before starting bulk processing.</div>`;
      return;
    }

    if (total === 0) {
      box.innerHTML = `<div class="alert-box alert-info">Batch size locked at <strong>${size} STUDENTS</strong>. Upload Excel/CSV, ZIP, or multiple photos &amp; signatures to form batches automatically.</div>`;
      return;
    }

    const batches = window.BSEBStudio.computeBatches(window.BSEBStudio.state.students, size);
    const chips = batches.map((b) => `<span class="batch-chip">Batch ${b.index}: ${b.students.length} Students</span>`).join('');
    box.innerHTML = `
      <div class="flex-between">
        <div><strong>Automatic Batch Distribution:</strong> ${total} total students split into ${batches.length} batch${batches.length > 1 ? 'es' : ''} (max ${size}/batch)</div>
      </div>
      <div class="batch-chip-list">${chips}</div>
    `;
  }

  // Strict matching: 1) Excel expected filename 2) Exact Student ID 3) Clean filename stem
  function matchIncomingFiles(files, kind) {
    const students = window.BSEBStudio.state.students;
    let matchedCount = 0;
    let createdCount = 0;
    let uncertainCount = 0;

    for (const file of files) {
      const baseName = file.name.split('/').pop();
      const baseLower = baseName.toLowerCase();
      const stem = stripExt(baseName);
      const normStem = normalizeKey(stem);

      let matchedStu = null;

      matchedStu = students.find((s) => {
        const expected = kind === 'photo' ? s.expectedPhotoName : s.expectedSigName;
        if (!expected) return false;
        return expected.toLowerCase() === baseLower || stripExt(expected).toLowerCase() === stem.toLowerCase();
      });

      if (!matchedStu) {
        const idMatches = students.filter((s) => {
          const sid = normalizeKey(s.studentId);
          if (!sid) return false;
          return normStem === sid || normStem.startsWith(sid + 'photo') || normStem.startsWith(sid + 'sign') || baseLower.startsWith(s.studentId.toLowerCase() + '_');
        });
        if (idMatches.length === 1) {
          matchedStu = idMatches[0];
        } else if (idMatches.length > 1) {
          if (kind === 'photo') window.BSEBStudio.state.unmatchedPhotos.push({ name: baseName, file });
          else window.BSEBStudio.state.unmatchedSignatures.push({ name: baseName, file });
          uncertainCount++;
          continue;
        }
      }

      if (!matchedStu && students.every((s) => !s.expectedPhotoName && !s.expectedSigName)) {
        const cleanId = stem.replace(/[_-]?(photo|pic|img|sign|signature)$/i, '').trim() || stem;
        matchedStu = students.find((s) => normalizeKey(s.studentId) === normalizeKey(cleanId));
        if (!matchedStu) {
          matchedStu = window.BSEBStudio.createStudentRecord({
            studentId: cleanId,
            studentName: cleanId
          });
          students.push(matchedStu);
          createdCount++;
        }
      }

      if (matchedStu) {
        if (kind === 'photo') window.BSEBStudio.setStudentOriginalPhoto(matchedStu, file);
        else window.BSEBStudio.setStudentOriginalSig(matchedStu, file);
        matchedCount++;
      } else {
        if (kind === 'photo') window.BSEBStudio.state.unmatchedPhotos.push({ name: baseName, file });
        else window.BSEBStudio.state.unmatchedSignatures.push({ name: baseName, file });
        uncertainCount++;
      }
    }

    renderUnmatchedPanel();
    window.BSEBStudio.notifyDataChanged();
    return { matchedCount, createdCount, uncertainCount };
  }

  function renderUnmatchedPanel() {
    const panel = document.getElementById('bulkUnmatchedPanel');
    const body = document.getElementById('bulkUnmatchedList');
    if (!panel || !body) return;

    const uPhotos = window.BSEBStudio.state.unmatchedPhotos;
    const uSigs = window.BSEBStudio.state.unmatchedSignatures;
    if (uPhotos.length === 0 && uSigs.length === 0) {
      panel.style.display = 'none';
      return;
    }

    panel.style.display = 'block';
    const studentOptions = window.BSEBStudio.state.students.map(
      (s) => `<option value="${s.uid}">${escapeHtml(s.studentId)} — ${escapeHtml(s.studentName)}</option>`
    ).join('');

    const rows = [
      ...uPhotos.map((item, idx) => ({ kind: 'photo', idx, name: item.name })),
      ...uSigs.map((item, idx) => ({ kind: 'signature', idx, name: item.name }))
    ];

    body.innerHTML = rows.map((r) => `
      <div class="flex-between" style="padding:8px 0; border-bottom:1px solid var(--cst-border);">
        <div>
          <span class="badge ${r.kind === 'photo' ? 'badge-info' : 'badge-warning'}">${r.kind.toUpperCase()}</span>
          <strong>${escapeHtml(r.name)}</strong>
        </div>
        <div class="flex-row">
          <select class="form-select" style="width:220px;" data-manual-select="${r.kind}:${r.idx}">
            <option value="">-- Select Student --</option>
            ${studentOptions}
          </select>
          <button class="btn btn-primary btn-sm" data-manual-assign="${r.kind}:${r.idx}" type="button">Assign</button>
        </div>
      </div>
    `).join('');

    body.querySelectorAll('[data-manual-assign]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-manual-assign');
        const [kind, idxStr] = key.split(':');
        const idx = Number(idxStr);
        const sel = body.querySelector(`[data-manual-select="${key}"]`);
        const uid = sel ? sel.value : '';
        if (!uid) {
          window.BSEBStudio.showToast('Choose a student to assign this file.', 'warning');
          return;
        }
        const stu = window.BSEBStudio.state.students.find((s) => s.uid === uid);
        if (!stu) return;
        if (kind === 'photo') {
          const item = window.BSEBStudio.state.unmatchedPhotos.splice(idx, 1)[0];
          window.BSEBStudio.setStudentOriginalPhoto(stu, item.file);
        } else {
          const item = window.BSEBStudio.state.unmatchedSignatures.splice(idx, 1)[0];
          window.BSEBStudio.setStudentOriginalSig(stu, item.file);
        }
        renderUnmatchedPanel();
        window.BSEBStudio.notifyDataChanged();
        window.BSEBStudio.showToast(`Manually matched ${kind} to ${stu.studentId}.`, 'success');
      });
    });
  }

  async function handleExcelUpload(file) {
    if (!file) return;
    if (typeof XLSX === 'undefined') {
      window.BSEBStudio.showToast('SheetJS library not loaded.', 'danger');
      return;
    }
    try {
      const data = await file.arrayBuffer();
      const wb = XLSX.read(data, { type: 'array' });
      const sheetName = wb.SheetNames[0];
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });

      if (!rows.length) {
        window.BSEBStudio.showToast('Excel/CSV file has no student rows.', 'warning');
        return;
      }

      let added = 0;
      for (const r of rows) {
        const getCol = (...keys) => {
          for (const k of keys) {
            for (const rk of Object.keys(r)) {
              if (rk.trim().toLowerCase() === k.toLowerCase()) return String(r[rk] || '').trim();
            }
          }
          return '';
        };
        const studentId = getCol('Student ID', 'StudentID', 'ID', 'Roll No', 'Registration No');
        const studentName = getCol('Student Name', 'StudentName', 'Name');
        const photoFilename = getCol('Photo Filename', 'PhotoFilename', 'Photo');
        const sigFilename = getCol('Signature Filename', 'SignatureFilename', 'Signature');
        const stream = getCol('Stream', 'Faculty');
        const className = getCol('Class', 'Grade');

        if (!studentId && !studentName) continue;

        let existing = window.BSEBStudio.state.students.find(
          (s) => s.studentId.toLowerCase() === studentId.toLowerCase()
        );
        if (existing) {
          if (studentName) existing.studentName = studentName;
          if (photoFilename) existing.expectedPhotoName = photoFilename;
          if (sigFilename) existing.expectedSigName = sigFilename;
          if (stream) existing.stream = stream;
          if (className) existing.className = className;
        } else {
          window.BSEBStudio.state.students.push(window.BSEBStudio.createStudentRecord({
            studentId: studentId || `STU${String(window.BSEBStudio.state.students.length + 1).padStart(3, '0')}`,
            studentName: studentName || 'Unnamed Student',
            expectedPhotoName: photoFilename,
            expectedSigName: sigFilename,
            stream,
            className
          }));
          added++;
        }
      }

      if (window.BSEBStudio.state.unmatchedPhotos.length) {
        const retryP = window.BSEBStudio.state.unmatchedPhotos.splice(0).map((x) => x.file);
        matchIncomingFiles(retryP, 'photo');
      }
      if (window.BSEBStudio.state.unmatchedSignatures.length) {
        const retryS = window.BSEBStudio.state.unmatchedSignatures.splice(0).map((x) => x.file);
        matchIncomingFiles(retryS, 'signature');
      }

      window.BSEBStudio.notifyDataChanged();
      window.BSEBStudio.logActivity(`Imported ${rows.length} rows (${added} new students) from "${file.name}".`);
      window.BSEBStudio.showToast(`Imported ${rows.length} student rows from ${file.name}.`, 'success');
    } catch (err) {
      window.BSEBStudio.showToast('Failed to parse Excel/CSV: ' + err.message, 'danger');
    }
  }

  async function handleZipUpload(file) {
    if (!file) return;
    if (typeof JSZip === 'undefined') {
      window.BSEBStudio.showToast('JSZip library not loaded.', 'danger');
      return;
    }
    try {
      const zip = await JSZip.loadAsync(file);
      const photoFiles = [];
      const sigFiles = [];
      let excelFile = null;

      const entries = Object.values(zip.files).filter((f) => !f.dir);
      for (const entry of entries) {
        const pathLower = entry.name.toLowerCase();
        const baseName = entry.name.split('/').pop();
        if (/\.(xlsx|xls|csv)$/i.test(baseName) && !baseName.startsWith('~$')) {
          const blob = await entry.async('blob');
          excelFile = new File([blob], baseName);
          continue;
        }
        if (!isImageFilename(entry.name)) continue;

        const blob = await entry.async('blob');
        const ext = baseName.split('.').pop().toLowerCase();
        const mime = ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : 'image/jpeg');
        const imgFile = new File([blob], baseName, { type: mime });

        if (pathLower.includes('sign') || pathLower.includes('sig/')) sigFiles.push(imgFile);
        else photoFiles.push(imgFile);
      }

      if (excelFile) await handleExcelUpload(excelFile);
      const pRes = photoFiles.length ? matchIncomingFiles(photoFiles, 'photo') : { matchedCount: 0, uncertainCount: 0 };
      const sRes = sigFiles.length ? matchIncomingFiles(sigFiles, 'signature') : { matchedCount: 0, uncertainCount: 0 };

      window.BSEBStudio.logActivity(`Extracted ZIP "${file.name}": ${photoFiles.length} photos, ${sigFiles.length} signatures.`);
      window.BSEBStudio.showToast(
        `ZIP imported: ${pRes.matchedCount} photos & ${sRes.matchedCount} signatures matched` +
        ((pRes.uncertainCount + sRes.uncertainCount) > 0 ? ` (${pRes.uncertainCount + sRes.uncertainCount} need manual confirmation)` : '.'),
        'success'
      );
    } catch (err) {
      window.BSEBStudio.showToast('Failed to extract ZIP archive: ' + err.message, 'danger');
    }
  }

  function downloadDemoTemplate() {
    if (typeof XLSX !== 'undefined') {
      const wsData = [
        ['Student ID', 'Student Name', 'Photo Filename', 'Signature Filename', 'Stream', 'Class'],
        ['BSEB2026001', 'Aarav Kumar (Demo)', 'BSEB2026001_photo.jpg', 'BSEB2026001_sign.jpg', 'Science', '12th'],
        ['BSEB2026002', 'Ananya Kumari (Demo)', 'BSEB2026002_photo.jpg', 'BSEB2026002_sign.jpg', 'Arts', '12th'],
        ['BSEB2026003', 'Rohan Sharma (Demo)', 'BSEB2026003_photo.jpg', 'BSEB2026003_sign.jpg', 'Commerce', '12th']
      ];
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(wsData);
      XLSX.utils.book_append_sheet(wb, ws, 'Students');
      XLSX.writeFile(wb, 'student-upload-template.xlsx');
      window.BSEBStudio.logActivity('Downloaded demo Excel upload template.');
    }
  }

  // =========================================================================
  // SMART SINGLE-STUDENT AUTOMATIC PHOTO & SIGNATURE PROCESSORS
  // Always reads from original uploaded file; never fabricates face/signature.
  // =========================================================================

  function getConfiguredPhotoBg() {
    const settings = window.BSEBStudio.Settings.get();
    const overrideEl = document.getElementById('bulkPhotoBgMode');
    const mode = overrideEl ? overrideEl.value : settings.photo.bgMode;
    if (mode === 'lightgreen') return { mode: 'lightgreen', color: settings.photo.lightGreenColor || '#e0f5e9', label: 'Light Green (#E0F5E9)' };
    if (mode === 'custom') return { mode: 'custom', color: settings.photo.bgColor || '#ffffff', label: `Custom (${settings.photo.bgColor})` };
    return { mode: 'white', color: '#ffffff', label: 'White (#FFFFFF)' };
  }

  async function processSingleStudentPhoto(stu, allowAi = true) {
    if (!stu.originalPhotoFile) {
      stu.photoStatus = 'Missing';
      stu.photoBgStatus = 'Missing File';
      return { ok: false, skipped: true };
    }

    const settings = window.BSEBStudio.Settings.get();
    const pDims = window.BSEBStudio.Settings.getPhotoPixelDims(settings);
    const bgCfg = getConfiguredPhotoBg();
    const IP = window.BSEBStudio.ImageProcessor;

    stu.photoStatus = 'Processing';
    stu.photoError = '';

    try {
      const img = await IP.loadImageFromBlob(stu.originalPhotoFile);
      const bgAnalysis = IP.analyzePhotoBackground(img, bgCfg.color);
      let drawable = img;
      let finalStatus = 'Processed';
      let bgStatusLabel = '';

      if (bgAnalysis.status === 'suitable') {
        bgStatusLabel = `Retained (Matched ${bgCfg.mode === 'lightgreen' ? 'Light Green' : 'Configured'} BG)`;
      } else {
        if (allowAi && settings.ai.enabled) {
          try {
            const cutout = await window.BSEBStudio.AI.removePhotoBackground(img);
            const sanity = IP.checkCutoutSanity(cutout);
            if (!sanity.ok) {
              drawable = cutout;
              finalStatus = 'Needs Review';
              bgStatusLabel = `Needs Review (Uncertain AI Mask: ${Math.round(sanity.foregroundRatio * 100)}% FG)`;
              stu.photoError = 'Automatic AI segmentation mask appeared unusual; inspect in Photo Studio.';
            } else {
              drawable = cutout;
              bgStatusLabel = `AI Replaced (${bgCfg.mode === 'lightgreen' ? 'Light Green' : 'White'})`;
            }
          } catch (aiErr) {
            drawable = img;
            finalStatus = 'Needs Review';
            bgStatusLabel = 'Needs Review (AI Unavailable/Failed)';
            stu.photoError = `Unsuitable background detected (${bgAnalysis.reason}), and local AI failed: ${aiErr.message}. Open Photo Studio to adjust manually.`;
          }
        } else {
          finalStatus = 'Needs Review';
          bgStatusLabel = `Needs Review (${bgAnalysis.reason}; AI Off)`;
          stu.photoError = 'Background may not match configured setting (AI removal disabled).';
        }
      }

      // Compute clean passport crop with natural headroom (clamped so image covers frame cleanly)
      const center = IP.detectPortraitCenter(img);
      const baseScale = Math.max(pDims.width / img.naturalWidth, pDims.height / img.naturalHeight);
      const scaledW = img.naturalWidth * baseScale;
      const scaledH = img.naturalHeight * baseScale;
      const maxOffX = Math.max(0, (scaledW - pDims.width) / 2);
      const maxOffY = Math.max(0, (scaledH - pDims.height) / 2);
      const rawOffX = Math.round((0.5 - center.cx) * scaledW);
      const rawOffY = Math.round((0.46 - center.cy) * scaledH);
      const offsetX = Math.max(-maxOffX, Math.min(maxOffX, rawOffX));
      const offsetY = Math.max(-maxOffY, Math.min(maxOffY, rawOffY));

      const composed = IP.composePhotoCanvas(drawable, pDims.width, pDims.height, {
        zoom: 1, offsetX, offsetY, rotation: 0, bgMode: bgCfg.mode, bgColor: bgCfg.color
      });

      const exported = await IP.exportCanvasToSpec(composed, settings.photo);
      window.BSEBStudio.setStudentProcessedPhoto(stu, exported.blob, {
        width: exported.width, height: exported.height, sizeKB: exported.sizeKB, format: exported.format
      }, finalStatus, bgStatusLabel);

      return { ok: finalStatus === 'Processed', needsReview: finalStatus === 'Needs Review' };
    } catch (err) {
      stu.photoStatus = 'Failed';
      stu.photoBgStatus = 'Processing Failed';
      stu.photoError = err.message || 'Photo processing error';
      return { ok: false, failed: true };
    }
  }

  async function processSingleStudentSig(stu, allowClean = true) {
    if (!stu.originalSigFile) {
      stu.sigStatus = 'Missing';
      stu.sigBgStatus = 'Missing File';
      return { ok: false, skipped: true };
    }

    const settings = window.BSEBStudio.Settings.get();
    const sDims = window.BSEBStudio.Settings.getSignaturePixelDims(settings);
    const IP = window.BSEBStudio.ImageProcessor;

    stu.sigStatus = 'Processing';
    stu.sigError = '';

    try {
      const img = await IP.loadImageFromBlob(stu.originalSigFile);
      const sigAnalysis = IP.analyzeSignatureBackground(img);
      const shouldClean = allowClean && sigAnalysis.needsCleaning;

      const cleaned = await IP.cleanSignatureImage(img, {
        cleanBackground: shouldClean,
        preserveBlue: true,
        shadowRemoval: 0.78,
        inkDarkness: shouldClean ? 1.15 : 1.0,
        brightness: 0,
        contrast: shouldClean ? 12 : 0
      });

      let finalStatus = 'Processed';
      let bgStatusLabel = shouldClean ? 'Cleaned (Ink Preserved, White BG)' : 'Retained (Already Clean White BG)';

      if (!cleaned.hasInk) {
        finalStatus = 'Needs Review';
        bgStatusLabel = 'Needs Review (Low Ink Contrast)';
        stu.sigError = 'Signature ink contrast is very faint; review in Signature Studio.';
      }

      const composed = IP.composeSignatureCanvas(cleaned.canvas, sDims.width, sDims.height, {
        crop: cleaned.autoBounds, zoom: 1, offsetX: 0, offsetY: 0, rotation: 0, bgColor: settings.signature.bgColor || '#ffffff'
      });

      const exported = await IP.exportCanvasToSpec(composed, settings.signature);
      window.BSEBStudio.setStudentProcessedSig(stu, exported.blob, {
        width: exported.width, height: exported.height, sizeKB: exported.sizeKB, format: exported.format
      }, finalStatus, bgStatusLabel);

      return { ok: finalStatus === 'Processed', needsReview: finalStatus === 'Needs Review' };
    } catch (err) {
      stu.sigStatus = 'Failed';
      stu.sigBgStatus = 'Processing Failed';
      stu.sigError = err.message || 'Signature processing error';
      return { ok: false, failed: true };
    }
  }

  // =========================================================================
  // PROCESSING CONFIRMATION SUMMARY MODAL & DIRECT ONE-CLICK AUTO PROCESS
  // =========================================================================

  function getTargetsForMode(mode) {
    const all = window.BSEBStudio.state.students;
    if (mode === 'all' || mode === 'auto-all') return all.slice();
    if (mode === 'selected') return all.filter((s) => s.selected);
    if (mode === 'pending') return all.filter((s) => s.photoStatus === 'Pending' || s.sigStatus === 'Pending');
    if (mode === 'failed') return all.filter((s) => s.photoStatus === 'Failed' || s.sigStatus === 'Failed' || s.photoStatus === 'Needs Review' || s.sigStatus === 'Needs Review');
    return [];
  }

  function openConfirmModal(mode) {
    if (!window.BSEBStudio.state.selectedBatchSize) {
      window.BSEBStudio.showToast('Please select a batch size (40, 80, or 120 STUDENTS) first.', 'warning');
      return;
    }

    const targets = getTargetsForMode(mode);
    if (!targets.length) {
      const msg = mode === 'selected' ? 'No students are checked. Select at least one student.' :
                  mode === 'pending' ? 'No pending students remaining.' :
                  mode === 'failed' ? 'No failed or review-required students found.' :
                  'Upload or add students before starting automatic processing.';
      window.BSEBStudio.showToast(msg, 'warning');
      return;
    }

    queueState.pendingConfirmMode = mode;
    queueState.pendingTargets = targets;

    const settings = window.BSEBStudio.Settings.get();
    const pDims = window.BSEBStudio.Settings.getPhotoPixelDims(settings);
    const sDims = window.BSEBStudio.Settings.getSignaturePixelDims(settings);
    const bgCfg = getConfiguredPhotoBg();
    const photoCount = targets.filter((s) => !!s.originalPhotoFile).length;
    const sigCount = targets.filter((s) => !!s.originalSigFile).length;
    const batchSize = window.BSEBStudio.state.selectedBatchSize;
    const batches = window.BSEBStudio.computeBatches(targets, batchSize);

    const tbody = document.getElementById('bulkConfirmSummaryTbody');
    if (tbody) {
      tbody.innerHTML = `
        <tr><td>Mode</td><td>${mode === 'all' ? 'Resize All Students' : mode === 'selected' ? 'Resize Selected Students' : mode === 'pending' ? 'Process Pending Only' : 'Retry Failed / Review'}</td></tr>
        <tr><td>Total Selected Students</td><td>${targets.length} Students (${batches.length} Batch${batches.length > 1 ? 'es' : ''} of max ${batchSize})</td></tr>
        <tr><td>Photographs to Process</td><td>${photoCount}</td></tr>
        <tr><td>Signatures to Process</td><td>${sigCount}</td></tr>
        <tr><td>Photo Output Dimensions</td><td>${pDims.width} × ${pDims.height} px (${settings.photo.widthMm}×${settings.photo.heightMm} mm @ ${settings.photo.dpi} DPI)</td></tr>
        <tr><td>Signature Output Dimensions</td><td>${sDims.width} × ${sDims.height} px (${settings.signature.widthMm}×${settings.signature.heightMm} mm @ ${settings.signature.dpi} DPI)</td></tr>
        <tr><td>Photo Background Setting</td><td>Smart Detection → ${escapeHtml(bgCfg.label)}</td></tr>
        <tr><td>Signature Background Setting</td><td>Smart Document Cleaning → White (${escapeHtml(settings.signature.bgColor)})</td></tr>
        <tr><td>JPEG Quality</td><td>Photo ${Math.round(settings.photo.quality * 100)}% • Sign ${Math.round(settings.signature.quality * 100)}%</td></tr>
        <tr><td>File-Size Limits</td><td>Photo: ${settings.photo.minKB}–${settings.photo.maxKB} KB | Sign: ${settings.signature.minKB}–${settings.signature.maxKB} KB</td></tr>
      `;
    }

    document.getElementById('bulkConfirmModalBackdrop')?.classList.add('open');
  }

  function closeConfirmModal() {
    document.getElementById('bulkConfirmModalBackdrop')?.classList.remove('open');
  }

  // Direct One-Click "⚡ Auto Process All Students" — processes ALL students in the bulk list
  // in one click without requiring individual student selection, skipping already-compliant files.
  function runAutoProcessAllStudents() {
    const all = window.BSEBStudio.state.students;
    if (!all.length) {
      window.BSEBStudio.showToast('No students in the bulk list yet. Upload Excel/ZIP or photos & signatures first.', 'warning');
      return;
    }
    // Auto-select default 40 batch size if none was picked yet, while respecting 40 / 80 / 120 if already chosen
    if (!window.BSEBStudio.state.selectedBatchSize) {
      selectBatchSize(all.length > 80 ? 120 : (all.length > 40 ? 80 : 40));
    }
    queueState.pendingConfirmMode = 'auto-all';
    queueState.pendingTargets = all.slice();
    executeQueue({ skipAlreadyCompliant: true });
  }

  // Direct One-Click "⚡ Auto Reprocess All Students" — force-reprocesses ALL students
  // from their original uploaded files using current Advanced Settings, retaining previous valid output on failure.
  function runAutoReprocessAllStudents() {
    const all = window.BSEBStudio.state.students;
    if (!all.length) {
      window.BSEBStudio.showToast('No students in the bulk list yet. Upload Excel/ZIP or photos & signatures first.', 'warning');
      return;
    }
    if (!window.BSEBStudio.state.selectedBatchSize) {
      selectBatchSize(all.length > 80 ? 120 : (all.length > 40 ? 80 : 40));
    }
    queueState.pendingConfirmMode = 'auto-reprocess-all';
    queueState.pendingTargets = all.slice();
    executeQueue({ skipAlreadyCompliant: false, preservePreviousOnFailure: true });
  }

  // =========================================================================
  // CONTROLLED BROWSER-SIDE QUEUE & LIVE DASHBOARD
  // =========================================================================

  function updateLiveDashboard(metrics) {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    set('liveTotalStudentsVal', metrics.totalStudents);
    set('livePctVal', `${metrics.pct}%`);
    set('liveStudentsDoneVal', metrics.fullyProcessed);
    set('livePhotosDoneVal', metrics.photosDone);
    set('liveSigsDoneVal', metrics.sigsDone);
    set('livePendingVal', metrics.pendingStudents);
    set('liveFailedVal', metrics.failedOrReview);

    const bar = document.getElementById('bulkOverallProgressFill');
    if (bar) bar.style.width = `${metrics.pct}%`;
    const overallText = document.getElementById('bulkOverallProgressText');
    if (overallText) overallText.textContent = metrics.headline;
    const currentText = document.getElementById('bulkCurrentStudentText');
    if (currentText) currentText.textContent = metrics.currentDetail;
    const valProg = document.getElementById('valAutoProgressText');
    if (valProg) {
      valProg.style.display = 'block';
      valProg.textContent = `${metrics.headline} — ${metrics.currentDetail}`;
    }
  }

  async function waitIfPaused() {
    while (queueState.paused && !queueState.cancelled) {
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  async function executeQueue(options = {}) {
    closeConfirmModal();
    const skipAlreadyCompliant = !!options.skipAlreadyCompliant;
    const preservePreviousOnFailure = !!options.preservePreviousOnFailure;
    const targets = queueState.pendingTargets.slice();
    const mode = queueState.pendingConfirmMode;
    if (!targets.length) return;

    const isAutoAllMode = mode === 'auto-all' || mode === 'auto-reprocess-all';
    const batchSize = window.BSEBStudio.state.selectedBatchSize || 40;
    const totalBatches = Math.max(1, Math.ceil(targets.length / batchSize));
    const allowPhotoAi = isAutoAllMode ? true : (document.getElementById('bulkAiPhotoBg')?.checked ?? true);
    const allowSigClean = isAutoAllMode ? true : (document.getElementById('bulkAiSigClean')?.checked ?? true);
    const targetFilter = isAutoAllMode ? 'both' : (document.getElementById('bulkTargetSelect')?.value || 'both');
    const settings = window.BSEBStudio.Settings.get();

    queueState.running = true;
    queueState.paused = false;
    queueState.cancelled = false;
    updateActionButtons();
    const btnGoDlStart = document.getElementById('btnValGoToDownload');
    if (btnGoDlStart) btnGoDlStart.style.display = 'none';

    let visited = 0;
    let fullyProcessed = 0;
    let photosDone = 0;
    let sigsDone = 0;
    let failedOrReview = 0;
    let skippedCompliant = 0;

    // Preload AI model ONCE if any student photo actually needs processing
    const needsAnyPhotoWork = (targetFilter === 'both' || targetFilter === 'photos') &&
      targets.some((s) => s.originalPhotoFile && (!skipAlreadyCompliant || !fileMeetsCurrentSpec(s, 'photo', settings)));

    if (allowPhotoAi && settings.ai.enabled && needsAnyPhotoWork) {
      updateLiveDashboard({
        pct: 2, fullyProcessed: 0, totalStudents: targets.length, photosDone: 0, sigsDone: 0,
        pendingStudents: targets.length, failedOrReview: 0,
        headline: 'Preparing local AI model (reused across all students)...',
        currentDetail: `Batch 1 of ${totalBatches} — Checking cached ONNX model...`
      });
      try {
        await window.BSEBStudio.AI.ensureModelLoaded();
      } catch (err) {
        window.BSEBStudio.showToast('Local AI model unavailable (' + err.message + '). Unsuitable photo backgrounds will be marked "Needs Review".', 'warning');
      }
    }

    for (let i = 0; i < targets.length; i++) {
      await waitIfPaused();
      if (queueState.cancelled) break;

      const stu = targets[i];
      const currentBatchNum = Math.floor(i / batchSize) + 1;
      const pct = Math.round((i / targets.length) * 100);

      updateLiveDashboard({
        pct,
        fullyProcessed,
        totalStudents: targets.length,
        photosDone,
        sigsDone,
        pendingStudents: Math.max(0, targets.length - visited),
        failedOrReview,
        headline: `Processing student ${i + 1} of ${targets.length} (${pct}%)`,
        currentDetail: `Batch ${currentBatchNum} of ${totalBatches} • Current: ${stu.studentId} — ${stu.studentName}`
      });

      const onlyFailed = mode === 'failed';
      const onlyPending = mode === 'pending';

      // 1. Photo Processing (skip if already meets current configured spec in auto-all mode)
      if (targetFilter === 'both' || targetFilter === 'photos') {
        if (skipAlreadyCompliant && fileMeetsCurrentSpec(stu, 'photo', settings)) {
          photosDone++;
          skippedCompliant++;
        } else {
          const shouldRunPhoto = stu.originalPhotoFile && (
            (!onlyFailed && !onlyPending) ||
            (onlyFailed && (stu.photoStatus === 'Failed' || stu.photoStatus === 'Needs Review')) ||
            (onlyPending && stu.photoStatus === 'Pending')
          );
          if (shouldRunPhoto) {
            const prevValidPhoto = (preservePreviousOnFailure && stu.photoStatus === 'Processed' && stu.processedPhotoBlob)
              ? { blob: stu.processedPhotoBlob, meta: stu.processedPhotoMeta, bgStatus: stu.photoBgStatus, approved: stu.approved }
              : null;
            const pRes = await processSingleStudentPhoto(stu, allowPhotoAi);
            if (pRes.ok) {
              photosDone++;
            } else {
              if (prevValidPhoto) {
                window.BSEBStudio.setStudentProcessedPhoto(stu, prevValidPhoto.blob, prevValidPhoto.meta, 'Processed', prevValidPhoto.bgStatus + ' (Retained Previous)');
                stu.approved = prevValidPhoto.approved;
              }
              if (pRes.failed || pRes.needsReview) failedOrReview++;
            }
          }
        }
      }

      // 2. Signature Processing (skip if already meets current configured spec in auto-all mode)
      if (targetFilter === 'both' || targetFilter === 'signatures') {
        if (skipAlreadyCompliant && fileMeetsCurrentSpec(stu, 'signature', settings)) {
          sigsDone++;
          skippedCompliant++;
        } else {
          const shouldRunSig = stu.originalSigFile && (
            (!onlyFailed && !onlyPending) ||
            (onlyFailed && (stu.sigStatus === 'Failed' || stu.sigStatus === 'Needs Review')) ||
            (onlyPending && stu.sigStatus === 'Pending')
          );
          if (shouldRunSig) {
            const prevValidSig = (preservePreviousOnFailure && stu.sigStatus === 'Processed' && stu.processedSigBlob)
              ? { blob: stu.processedSigBlob, meta: stu.processedSigMeta, bgStatus: stu.sigBgStatus, approved: stu.approved }
              : null;
            const sRes = await processSingleStudentSig(stu, allowSigClean);
            if (sRes.ok) {
              sigsDone++;
            } else {
              if (prevValidSig) {
                window.BSEBStudio.setStudentProcessedSig(stu, prevValidSig.blob, prevValidSig.meta, 'Processed', prevValidSig.bgStatus + ' (Retained Previous)');
                stu.approved = prevValidSig.approved;
              }
              if (sRes.failed || sRes.needsReview) failedOrReview++;
            }
          }
        }
      }

      visited++;
      if (stu.photoStatus === 'Processed' && stu.sigStatus === 'Processed') {
        fullyProcessed++;
      }

      renderBulkStudentTable();
      window.BSEBStudio.notifyDataChanged();

      // Yield briefly to keep browser responsive and protect RAM
      await new Promise((r) => setTimeout(r, 20));
    }

    // Run final validation pass across all students
    if (window.BSEBStudio.Validation && window.BSEBStudio.Validation.runValidation) {
      window.BSEBStudio.Validation.runValidation();
    }

    const finalPct = queueState.cancelled ? Math.round((visited / targets.length) * 100) : 100;
    updateLiveDashboard({
      pct: finalPct,
      fullyProcessed,
      totalStudents: targets.length,
      photosDone,
      sigsDone,
      pendingStudents: Math.max(0, targets.length - visited),
      failedOrReview,
      headline: queueState.cancelled
        ? `Cancelled at ${visited}/${targets.length} students`
        : `Completed ${visited} students (${fullyProcessed} fully processed${skippedCompliant ? `, ${skippedCompliant} already compliant kept` : ''})`,
      currentDetail: queueState.cancelled
        ? 'Queue cancelled by user.'
        : `Finished ${totalBatches} batch${totalBatches > 1 ? 'es' : ''} — Outputs ready in Preview & Validation and Download Center.`
    });

    if (!queueState.cancelled && (photosDone > 0 || sigsDone > 0)) {
      window.BSEBStudio.state.completedBatches += totalBatches;
      const btnGoDlDone = document.getElementById('btnValGoToDownload');
      if (btnGoDlDone) btnGoDlDone.style.display = 'inline-flex';
    }

    queueState.running = false;
    queueState.paused = false;
    updateActionButtons();
    renderBulkStudentTable();
    window.BSEBStudio.notifyDataChanged();
    window.BSEBStudio.logActivity(`Auto bulk processing finished: ${fullyProcessed}/${targets.length} fully processed (${photosDone} photos, ${sigsDone} signatures, ${failedOrReview} review/failed).`);

    if (!queueState.cancelled) {
      window.BSEBStudio.showToast(
        failedOrReview > 0
          ? `Processing complete: ${fullyProcessed} fully processed, ${failedOrReview} item(s) marked Needs Review. Opening Preview & Validation.`
          : `All ${fullyProcessed} student(s) processed & validated! Opening Preview & Validation.`,
        failedOrReview > 0 ? 'warning' : 'success'
      );
      setTimeout(() => {
        window.BSEBStudio.Navigation.navigateTo('validation');
      }, 350);
    } else {
      window.BSEBStudio.showToast('Bulk processing cancelled.', 'info');
    }
  }

  // =========================================================================
  // BULK STUDENT RECORDS TABLE & SELECTION CONTROLS
  // =========================================================================

  function renderBulkStudentTable() {
    const tbody = document.getElementById('bulkStudentTbody');
    if (!tbody) return;
    const students = window.BSEBStudio.state.students;
    const batchSize = window.BSEBStudio.state.selectedBatchSize || 40;

    if (!students.length) {
      tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state" style="padding:24px;">
        <h4>No students loaded yet</h4>
        <p>Upload Excel/CSV, ZIP archive, or multiple photos &amp; signatures above (or add students in Student File Manager).</p>
      </div></td></tr>`;
      return;
    }

    tbody.innerHTML = students.map((s, idx) => {
      const batchNum = Math.floor(idx / batchSize) + 1;
      const overall = window.BSEBStudio.getOverallStudentStatus(s);
      const pThumb = s.processedPhotoUrl || s.originalPhotoUrl;
      const sThumb = s.processedSigUrl || s.originalSigUrl;
      return `
        <tr>
          <td><input type="checkbox" class="bulk-stu-cb" data-uid="${s.uid}" ${s.selected ? 'checked' : ''} ${queueState.running ? 'disabled' : ''} /></td>
          <td><strong>${escapeHtml(s.studentId)}</strong></td>
          <td>${escapeHtml(s.studentName)}</td>
          <td><span class="badge badge-neutral">Batch ${batchNum}</span></td>
          <td>${pThumb ? `<img class="thumb-photo" src="${pThumb}" alt="Photo" />` : `<span class="thumb-placeholder thumb-photo">None</span>`}</td>
          <td>${sThumb ? `<img class="thumb-sig" src="${sThumb}" alt="Sign" />` : `<span class="thumb-placeholder thumb-sig">None</span>`}</td>
          <td>${statusBadge(s.photoStatus)}</td>
          <td>${statusBadge(s.sigStatus)}</td>
          <td>${statusBadge(overall)}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.bulk-stu-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        const stu = window.BSEBStudio.state.students.find((x) => x.uid === cb.getAttribute('data-uid'));
        if (stu) stu.selected = cb.checked;
        updateActionButtons();
      });
    });
  }

  function updateActionButtons() {
    const students = window.BSEBStudio.state.students;
    const selectedCount = students.filter((s) => s.selected).length;
    const hasBatchSize = !!window.BSEBStudio.state.selectedBatchSize;
    const hasStudents = students.length > 0;
    const hasPending = students.some((s) => s.photoStatus === 'Pending' || s.sigStatus === 'Pending');
    const hasFailed = students.some((s) => s.photoStatus === 'Failed' || s.sigStatus === 'Failed' || s.photoStatus === 'Needs Review' || s.sigStatus === 'Needs Review');

    const btnAll = document.getElementById('btnBulkResizeAll');
    const btnSel = document.getElementById('btnBulkResizeSelected');
    const btnPend = document.getElementById('btnBulkProcessPending');
    const btnRetry = document.getElementById('btnBulkRetryFailed');
    const btnPause = document.getElementById('btnBulkPause');
    const btnResume = document.getElementById('btnBulkResume');
    const btnCancel = document.getElementById('btnBulkCancel');

    const btnValAuto = document.getElementById('btnValAutoProcessAll');
    if (btnValAuto) {
      btnValAuto.disabled = queueState.running || !hasStudents;
      btnValAuto.textContent = hasStudents ? `⚡ Auto Process All Students (${students.length})` : '⚡ Auto Process All Students';
    }
    const btnValReproc = document.getElementById('btnValAutoReprocessAll');
    if (btnValReproc) {
      btnValReproc.disabled = queueState.running || !hasStudents;
      btnValReproc.textContent = hasStudents ? `⚡ Auto Reprocess All Students (${students.length})` : '⚡ Auto Reprocess All Students';
    }
    if (btnAll) {
      btnAll.disabled = queueState.running || !hasBatchSize || !hasStudents;
      btnAll.textContent = hasStudents ? `⚡ Resize All Students (${students.length})` : '⚡ Resize All Students';
    }
    if (btnSel) {
      btnSel.disabled = queueState.running || !hasBatchSize || selectedCount === 0;
      btnSel.textContent = `✓ Resize Selected Students (${selectedCount})`;
    }
    if (btnPend) btnPend.disabled = queueState.running || !hasBatchSize || !hasPending;
    if (btnRetry) btnRetry.disabled = queueState.running || !hasBatchSize || !hasFailed;
    if (btnPause) btnPause.disabled = !queueState.running || queueState.paused;
    if (btnResume) btnResume.disabled = !queueState.running || !queueState.paused;
    if (btnCancel) btnCancel.disabled = !queueState.running;

    const selCountEl = document.getElementById('bulkSelectedCounter');
    if (selCountEl) selCountEl.textContent = `${selectedCount} of ${students.length} selected`;

    if (!hasStudents) {
      const btnGoDlEmpty = document.getElementById('btnValGoToDownload');
      if (btnGoDlEmpty) btnGoDlEmpty.style.display = 'none';
      const valProgEmpty = document.getElementById('valAutoProgressText');
      if (valProgEmpty) valProgEmpty.style.display = 'none';
    }

    // Keep Total Students stat synced when idle
    if (!queueState.running) {
      const totalEl = document.getElementById('liveTotalStudentsVal');
      if (totalEl) totalEl.textContent = String(students.length);
    }
  }

  function initBulkProcessing() {
    document.querySelectorAll('.batch-size-card[data-batch-size]').forEach((card) => {
      card.addEventListener('click', () => {
        selectBatchSize(Number(card.getAttribute('data-batch-size')));
      });
    });

    document.getElementById('bulkPhotosInput')?.addEventListener('change', (e) => {
      if (e.target.files?.length) {
        const res = matchIncomingFiles(Array.from(e.target.files), 'photo');
        window.BSEBStudio.logActivity(`Uploaded ${e.target.files.length} bulk photos (${res.matchedCount} matched).`);
        window.BSEBStudio.showToast(`Matched ${res.matchedCount} photos` + (res.uncertainCount ? `, ${res.uncertainCount} need confirmation.` : '.'), 'success');
      }
      e.target.value = '';
    });

    document.getElementById('bulkSigsInput')?.addEventListener('change', (e) => {
      if (e.target.files?.length) {
        const res = matchIncomingFiles(Array.from(e.target.files), 'signature');
        window.BSEBStudio.logActivity(`Uploaded ${e.target.files.length} bulk signatures (${res.matchedCount} matched).`);
        window.BSEBStudio.showToast(`Matched ${res.matchedCount} signatures` + (res.uncertainCount ? `, ${res.uncertainCount} need confirmation.` : '.'), 'success');
      }
      e.target.value = '';
    });

    document.getElementById('bulkExcelInput')?.addEventListener('change', (e) => {
      if (e.target.files?.[0]) handleExcelUpload(e.target.files[0]);
      e.target.value = '';
    });

    document.getElementById('bulkZipInput')?.addEventListener('change', (e) => {
      if (e.target.files?.[0]) handleZipUpload(e.target.files[0]);
      e.target.value = '';
    });

    document.getElementById('btnDownloadExcelTemplate')?.addEventListener('click', downloadDemoTemplate);

    // Preview & Validation One-Click Auto Process / Auto Reprocess buttons
    document.getElementById('btnValAutoProcessAll')?.addEventListener('click', runAutoProcessAllStudents);
    document.getElementById('btnValAutoReprocessAll')?.addEventListener('click', runAutoReprocessAllStudents);

    // Selection buttons
    document.getElementById('btnBulkSelectAll')?.addEventListener('click', () => {
      window.BSEBStudio.state.students.forEach((s) => { s.selected = true; });
      renderBulkStudentTable();
      updateActionButtons();
    });
    document.getElementById('btnBulkDeselectAll')?.addEventListener('click', () => {
      window.BSEBStudio.state.students.forEach((s) => { s.selected = false; });
      renderBulkStudentTable();
      updateActionButtons();
    });

    // Confirmation-backed Resize All / Selected / Pending / Retry
    document.getElementById('btnBulkResizeAll')?.addEventListener('click', () => openConfirmModal('all'));
    document.getElementById('btnBulkResizeSelected')?.addEventListener('click', () => openConfirmModal('selected'));
    document.getElementById('btnBulkProcessPending')?.addEventListener('click', () => openConfirmModal('pending'));
    document.getElementById('btnBulkRetryFailed')?.addEventListener('click', () => openConfirmModal('failed'));

    // Confirmation Modal Buttons
    document.getElementById('btnConfirmStartProcessing')?.addEventListener('click', () => executeQueue({ skipAlreadyCompliant: false }));
    document.getElementById('btnCancelConfirmModal')?.addEventListener('click', closeConfirmModal);
    document.getElementById('btnCloseConfirmModal')?.addEventListener('click', closeConfirmModal);

    // Queue Controls
    document.getElementById('btnBulkPause')?.addEventListener('click', () => {
      queueState.paused = true;
      updateActionButtons();
      window.BSEBStudio.showToast('Bulk queue paused.', 'info');
    });
    document.getElementById('btnBulkResume')?.addEventListener('click', () => {
      queueState.paused = false;
      updateActionButtons();
      window.BSEBStudio.showToast('Bulk queue resumed.', 'info');
    });
    document.getElementById('btnBulkCancel')?.addEventListener('click', () => {
      queueState.cancelled = true;
      queueState.paused = false;
      updateActionButtons();
    });

    window.addEventListener('studio:data-changed', () => {
      renderBatchDistribution();
      renderBulkStudentTable();
      updateActionButtons();
    });
    window.addEventListener('studio:module-activated', (e) => {
      if (e.detail.moduleId === 'bulk-processing') {
        renderBatchDistribution();
        renderBulkStudentTable();
        updateActionButtons();
      }
    });

    renderBatchDistribution();
    renderBulkStudentTable();
    updateActionButtons();
  }

  window.BSEBStudio = window.BSEBStudio || {};
  window.BSEBStudio.BulkProcessing = {
    init: initBulkProcessing,
    selectBatchSize,
    runAutoProcessAllStudents,
    runAutoReprocessAllStudents,
    fileMeetsCurrentSpec,
    processSingleStudentPhoto,
    processSingleStudentSig
  };
})();
