/* ==========================================================================
   Preview & Validation Module
   Full Original-vs-Final Preview, Lightbox Zoom, Reprocess/Replace/Edit Actions,
   Strict Approval Gate & Direct Download from Preview
   ========================================================================== */

(function () {
  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[m]);
  }

  function validateStudent(stu, duplicateIds, settings) {
    const pDims = window.BSEBStudio.Settings.getPhotoPixelDims(settings);
    const sDims = window.BSEBStudio.Settings.getSignaturePixelDims(settings);
    const issues = [];
    let needsReview = false;

    if (duplicateIds.has(stu.studentId.toLowerCase())) {
      issues.push(`Duplicate Student ID detected: "${stu.studentId}"`);
    }

    // Photo checks
    if (!stu.originalPhotoFile && !stu.processedPhotoBlob) {
      issues.push('Missing student photograph.');
    } else if (stu.photoStatus === 'Failed') {
      issues.push(`Photo AI/processing failed: ${stu.photoError || 'Unknown error'}`);
    } else if (stu.photoStatus === 'Needs Review') {
      needsReview = true;
      issues.push(`Photo Needs Review: ${stu.photoError || stu.photoBgStatus}`);
    } else if (!stu.processedPhotoBlob || !stu.processedPhotoMeta) {
      issues.push('Photo uploaded but not yet processed to configured dimensions.');
    } else {
      const m = stu.processedPhotoMeta;
      if (m.width !== pDims.width || m.height !== pDims.height) {
        issues.push(`Photo size is ${m.width}×${m.height} px (expected ${pDims.width}×${pDims.height} px).`);
      }
      const expectedRatio = pDims.width / pDims.height;
      const actualRatio = m.width / Math.max(1, m.height);
      if (Math.abs(expectedRatio - actualRatio) > 0.03) {
        issues.push('Photo aspect ratio does not match configured mm ratio.');
      }
      if (m.format !== 'image/jpeg') {
        issues.push(`Photo format is ${m.format} (expected JPEG).`);
      }
      if (m.sizeKB < settings.photo.minKB || m.sizeKB > settings.photo.maxKB) {
        issues.push(`Photo file size is ${m.sizeKB} KB (configured: ${settings.photo.minKB}–${settings.photo.maxKB} KB).`);
      }
    }

    // Signature checks
    if (!stu.originalSigFile && !stu.processedSigBlob) {
      issues.push('Missing student signature.');
    } else if (stu.sigStatus === 'Failed') {
      issues.push(`Signature processing failed: ${stu.sigError || 'Unknown error'}`);
    } else if (stu.sigStatus === 'Needs Review') {
      needsReview = true;
      issues.push(`Signature Needs Review: ${stu.sigError || stu.sigBgStatus}`);
    } else if (!stu.processedSigBlob || !stu.processedSigMeta) {
      issues.push('Signature uploaded but not yet processed to configured dimensions.');
    } else {
      const m = stu.processedSigMeta;
      if (m.width !== sDims.width || m.height !== sDims.height) {
        issues.push(`Signature size is ${m.width}×${m.height} px (expected ${sDims.width}×${sDims.height} px).`);
      }
      if (m.format !== 'image/jpeg') {
        issues.push(`Signature format is ${m.format} (expected JPEG).`);
      }
      if (m.sizeKB < settings.signature.minKB || m.sizeKB > settings.signature.maxKB) {
        issues.push(`Signature file size is ${m.sizeKB} KB (configured: ${settings.signature.minKB}–${settings.signature.maxKB} KB).`);
      }
    }

    const canApprove = issues.length === 0 && !needsReview;
    // Automatically revoke approval if student now fails validation or needs review
    if (!canApprove && stu.approved) {
      stu.approved = false;
    }

    return {
      valid: canApprove,
      needsReview,
      issues
    };
  }

  function evaluateAll() {
    const students = window.BSEBStudio.state.students;
    const settings = window.BSEBStudio.Settings.get();
    const idCounts = new Map();
    students.forEach((s) => {
      const k = s.studentId.toLowerCase();
      idCounts.set(k, (idCounts.get(k) || 0) + 1);
    });
    const duplicateIds = new Set([...idCounts.entries()].filter(([, c]) => c > 1).map(([k]) => k));
    return students.map((stu) => ({ stu, ...validateStudent(stu, duplicateIds, settings) }));
  }

  function openLightbox(src, title) {
    const backdrop = document.getElementById('imageLightboxBackdrop');
    const img = document.getElementById('lightboxImg');
    const titleEl = document.getElementById('lightboxTitle');
    if (!backdrop || !img) return;
    img.src = src;
    if (titleEl) titleEl.textContent = title || 'Image Preview';
    backdrop.classList.add('open');
  }

  function closeLightbox() {
    document.getElementById('imageLightboxBackdrop')?.classList.remove('open');
  }

  function runValidation() {
    const results = evaluateAll();
    const validCount = results.filter((r) => r.valid).length;
    const approvedCount = results.filter((r) => r.stu.approved && r.valid).length;
    const errorCount = results.filter((r) => !r.valid).length;
    const unmatchedCount = window.BSEBStudio.state.unmatchedPhotos.length + window.BSEBStudio.state.unmatchedSignatures.length;

    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    set('valStatTotal', results.length);
    set('valStatValid', validCount);
    set('valStatApproved', approvedCount);
    set('valStatErrors', errorCount);
    set('valStatUnmatched', unmatchedCount);

    const btnDlApproved = document.getElementById('btnValDownloadApproved');
    if (btnDlApproved) {
      btnDlApproved.disabled = approvedCount === 0;
      btnDlApproved.textContent = `⬇ Download All Approved (${approvedCount})`;
    }

    const selectedApprovedOrReady = results.filter((r) => r.stu.selected && r.stu.approved && r.valid).length;
    const btnDlSel = document.getElementById('btnValDownloadSelected');
    if (btnDlSel) {
      btnDlSel.disabled = selectedApprovedOrReady === 0;
      btnDlSel.textContent = `⬇ Download Selected Approved (${selectedApprovedOrReady})`;
    }

    const container = document.getElementById('validationCardsList');
    if (!container) return;

    if (!results.length) {
      container.innerHTML = `<div class="panel-card"><div class="empty-state">
        <h4>No students to validate yet</h4>
        <p>Run One-Click Bulk Resize or edit students in Photo/Signature Studio to inspect previews, approve valid results, and download.</p>
      </div></div>`;
      return;
    }

    const filter = document.getElementById('valFilterSelect')?.value || 'all';
    const filtered = results.filter((r) => {
      if (filter === 'errors') return !r.valid;
      if (filter === 'valid') return r.valid;
      if (filter === 'approved') return r.stu.approved && r.valid;
      if (filter === 'unapproved') return !r.stu.approved;
      return true;
    });

    container.innerHTML = filtered.map(({ stu, valid, needsReview, issues }) => {
      const cardClass = stu.approved && valid ? 'is-approved' : (valid ? 'is-valid' : (needsReview ? 'needs-review' : 'has-errors'));
      const statusBadgeHtml = stu.approved && valid
        ? `<span class="badge badge-info">✓ Approved</span>`
        : (valid ? `<span class="badge badge-success">Valid — Ready to Approve</span>`
          : (needsReview ? `<span class="badge badge-warning">Needs Review</span>`
            : `<span class="badge badge-danger">${issues.length} Issue${issues.length > 1 ? 's' : ''}</span>`));

      return `
        <div class="val-card ${cardClass}">
          <div class="flex-between">
            <div class="flex-row">
              <input type="checkbox" class="val-stu-cb" data-uid="${stu.uid}" ${stu.selected ? 'checked' : ''} />
              <strong>${escapeHtml(stu.studentId)}</strong> — ${escapeHtml(stu.studentName)}
              ${statusBadgeHtml}
            </div>
            <div class="flex-row" style="gap:6px;">
              <button class="btn ${stu.approved ? 'btn-outline' : 'btn-success'} btn-sm" data-val-approve="${stu.uid}" ${valid ? '' : 'disabled'}>${stu.approved ? 'Unapprove' : '✓ Approve'}</button>
              <button class="btn btn-outline btn-sm" data-val-reproc-photo="${stu.uid}" ${stu.originalPhotoFile ? '' : 'disabled'}>↻ Reprocess Photo</button>
              <button class="btn btn-outline btn-sm" data-val-reproc-sig="${stu.uid}" ${stu.originalSigFile ? '' : 'disabled'}>↻ Reprocess Sign</button>
              <button class="btn btn-outline btn-sm" data-val-fix-photo="${stu.uid}">Edit Photo</button>
              <button class="btn btn-outline btn-sm" data-val-fix-sig="${stu.uid}">Edit Sign</button>
              <label class="btn btn-ghost btn-sm" style="margin:0; cursor:pointer;">Replace Photo<input type="file" accept=".jpg,.jpeg,.png,.webp" hidden data-val-replace-photo="${stu.uid}" /></label>
              <label class="btn btn-ghost btn-sm" style="margin:0; cursor:pointer;">Replace Sign<input type="file" accept=".jpg,.jpeg,.png,.webp" hidden data-val-replace-sig="${stu.uid}" /></label>
              ${stu.processedPhotoBlob ? `<button class="btn btn-ghost btn-sm" data-val-dl-photo="${stu.uid}" title="Download Photo">⬇ Photo</button>` : ''}
              ${stu.processedSigBlob ? `<button class="btn btn-ghost btn-sm" data-val-dl-sig="${stu.uid}" title="Download Signature">⬇ Sign</button>` : ''}
            </div>
          </div>

          <div class="val-preview-pair">
            <div class="val-img-box">
              ${stu.originalPhotoUrl ? `<img src="${stu.originalPhotoUrl}" alt="Original Photo" data-lightbox-title="${escapeHtml(stu.studentId)} — Original Photo" />` : `<div class="thumb-placeholder thumb-photo">Missing</div>`}
              Original Photo
            </div>
            <div class="val-img-box">
              ${stu.processedPhotoUrl ? `<img src="${stu.processedPhotoUrl}" alt="Final Photo" data-lightbox-title="${escapeHtml(stu.studentId)} — Final Processed Photo" />` : `<div class="thumb-placeholder thumb-photo">Not Ready</div>`}
              Final Photo
            </div>
            <div class="val-img-box">
              ${stu.originalSigUrl ? `<img src="${stu.originalSigUrl}" alt="Original Signature" data-lightbox-title="${escapeHtml(stu.studentId)} — Original Signature" />` : `<div class="thumb-placeholder thumb-sig">Missing</div>`}
              Original Sign
            </div>
            <div class="val-img-box">
              ${stu.processedSigUrl ? `<img src="${stu.processedSigUrl}" alt="Final Signature" data-lightbox-title="${escapeHtml(stu.studentId)} — Final Processed Signature" />` : `<div class="thumb-placeholder thumb-sig">Not Ready</div>`}
              Final Sign
            </div>
          </div>

          <div class="val-meta-grid">
            <div class="val-meta-item">
              <span>Photo Dims &amp; Size</span>
              <strong>${stu.processedPhotoMeta ? `${stu.processedPhotoMeta.width}×${stu.processedPhotoMeta.height} px • ${stu.processedPhotoMeta.sizeKB} KB` : '—'}</strong>
            </div>
            <div class="val-meta-item">
              <span>Photo Background Status</span>
              <strong>${escapeHtml(stu.photoBgStatus || 'Not Checked')}</strong>
            </div>
            <div class="val-meta-item">
              <span>Signature Dims &amp; Size</span>
              <strong>${stu.processedSigMeta ? `${stu.processedSigMeta.width}×${stu.processedSigMeta.height} px • ${stu.processedSigMeta.sizeKB} KB` : '—'}</strong>
            </div>
            <div class="val-meta-item">
              <span>Signature Background Status</span>
              <strong>${escapeHtml(stu.sigBgStatus || 'Not Checked')}</strong>
            </div>
          </div>

          ${issues.length ? `<ul class="val-issues-list">${issues.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>` : `<div class="text-muted" style="color:var(--cst-success);">Passed all configured dimension, JPEG format, background, and file-size checks.</div>`}
        </div>
      `;
    }).join('');

    // Wire events
    container.querySelectorAll('.val-stu-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        const stu = window.BSEBStudio.state.students.find((x) => x.uid === cb.getAttribute('data-uid'));
        if (stu) stu.selected = cb.checked;
        runValidation();
      });
    });

    container.querySelectorAll('img[data-lightbox-title]').forEach((img) => {
      img.addEventListener('click', () => openLightbox(img.src, img.getAttribute('data-lightbox-title')));
    });

    container.querySelectorAll('[data-val-approve]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stu = window.BSEBStudio.state.students.find((x) => x.uid === btn.getAttribute('data-val-approve'));
        if (!stu) return;
        stu.approved = !stu.approved;
        window.BSEBStudio.notifyDataChanged();
        window.BSEBStudio.logActivity(`${stu.approved ? 'Approved' : 'Unapproved'} student ${stu.studentId}.`);
      });
    });

    container.querySelectorAll('[data-val-reproc-photo]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const stu = window.BSEBStudio.state.students.find((x) => x.uid === btn.getAttribute('data-val-reproc-photo'));
        if (!stu) return;
        btn.disabled = true;
        btn.textContent = 'Processing...';
        await window.BSEBStudio.BulkProcessing.processSingleStudentPhoto(stu, true);
        window.BSEBStudio.notifyDataChanged();
        window.BSEBStudio.showToast(`Reprocessed photo for ${stu.studentId}.`, stu.photoStatus === 'Processed' ? 'success' : 'warning');
      });
    });

    container.querySelectorAll('[data-val-reproc-sig]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const stu = window.BSEBStudio.state.students.find((x) => x.uid === btn.getAttribute('data-val-reproc-sig'));
        if (!stu) return;
        btn.disabled = true;
        btn.textContent = 'Processing...';
        await window.BSEBStudio.BulkProcessing.processSingleStudentSig(stu, true);
        window.BSEBStudio.notifyDataChanged();
        window.BSEBStudio.showToast(`Reprocessed signature for ${stu.studentId}.`, stu.sigStatus === 'Processed' ? 'success' : 'warning');
      });
    });

    container.querySelectorAll('[data-val-fix-photo]').forEach((btn) => {
      btn.addEventListener('click', () => window.BSEBStudio.PhotoStudio.openStudentInPhotoStudio(btn.getAttribute('data-val-fix-photo')));
    });
    container.querySelectorAll('[data-val-fix-sig]').forEach((btn) => {
      btn.addEventListener('click', () => window.BSEBStudio.SignatureStudio.openStudentInSigStudio(btn.getAttribute('data-val-fix-sig')));
    });

    container.querySelectorAll('[data-val-replace-photo]').forEach((inp) => {
      inp.addEventListener('change', async () => {
        const file = inp.files?.[0];
        if (!file) return;
        const stu = window.BSEBStudio.state.students.find((x) => x.uid === inp.getAttribute('data-val-replace-photo'));
        if (!stu) return;
        window.BSEBStudio.setStudentOriginalPhoto(stu, file);
        await window.BSEBStudio.BulkProcessing.processSingleStudentPhoto(stu, true);
        window.BSEBStudio.notifyDataChanged();
        window.BSEBStudio.showToast(`Replaced & reprocessed photo for ${stu.studentId}.`, 'info');
      });
    });

    container.querySelectorAll('[data-val-replace-sig]').forEach((inp) => {
      inp.addEventListener('change', async () => {
        const file = inp.files?.[0];
        if (!file) return;
        const stu = window.BSEBStudio.state.students.find((x) => x.uid === inp.getAttribute('data-val-replace-sig'));
        if (!stu) return;
        window.BSEBStudio.setStudentOriginalSig(stu, file);
        await window.BSEBStudio.BulkProcessing.processSingleStudentSig(stu, true);
        window.BSEBStudio.notifyDataChanged();
        window.BSEBStudio.showToast(`Replaced & reprocessed signature for ${stu.studentId}.`, 'info');
      });
    });

    container.querySelectorAll('[data-val-dl-photo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stu = window.BSEBStudio.state.students.find((x) => x.uid === btn.getAttribute('data-val-dl-photo'));
        if (stu?.processedPhotoBlob) {
          const fname = `${window.BSEBStudio.sanitizeFilenamePart(stu.studentId)}_${window.BSEBStudio.sanitizeFilenamePart(stu.studentName)}_PHOTO.jpg`;
          window.BSEBStudio.DownloadManager.triggerBlobDownload(stu.processedPhotoBlob, fname);
        }
      });
    });

    container.querySelectorAll('[data-val-dl-sig]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stu = window.BSEBStudio.state.students.find((x) => x.uid === btn.getAttribute('data-val-dl-sig'));
        if (stu?.processedSigBlob) {
          const fname = `${window.BSEBStudio.sanitizeFilenamePart(stu.studentId)}_${window.BSEBStudio.sanitizeFilenamePart(stu.studentName)}_SIGNATURE.jpg`;
          window.BSEBStudio.DownloadManager.triggerBlobDownload(stu.processedSigBlob, fname);
        }
      });
    });
  }

  function approveAllValid() {
    const results = evaluateAll();
    let count = 0;
    let skipped = 0;
    results.forEach((r) => {
      if (r.valid) {
        r.stu.approved = true;
        count++;
      } else {
        skipped++;
      }
    });
    window.BSEBStudio.notifyDataChanged();
    window.BSEBStudio.logActivity(`Approved ${count} valid student(s) in Preview & Validation (${skipped} skipped due to issues/review).`);
    window.BSEBStudio.showToast(
      count > 0
        ? `Approved ${count} valid student(s).${skipped > 0 ? ` ${skipped} item(s) with issues were NOT approved.` : ''}`
        : 'No valid students eligible for approval. Resolve flagged issues first.',
      count > 0 ? 'success' : 'warning'
    );
  }

  function approveSelectedValid() {
    const results = evaluateAll().filter((r) => r.stu.selected);
    let count = 0;
    let skipped = 0;
    results.forEach((r) => {
      if (r.valid) {
        r.stu.approved = true;
        count++;
      } else {
        skipped++;
      }
    });
    window.BSEBStudio.notifyDataChanged();
    window.BSEBStudio.logActivity(`Approved ${count} selected valid student(s).`);
    window.BSEBStudio.showToast(
      count > 0
        ? `Approved ${count} selected student(s).${skipped > 0 ? ` ${skipped} selected with issues were skipped.` : ''}`
        : 'No valid selected students to approve.',
      count > 0 ? 'success' : 'warning'
    );
  }

  function initValidation() {
    document.getElementById('btnRevalidateAll')?.addEventListener('click', () => {
      runValidation();
      window.BSEBStudio.showToast('Validation checks refreshed against current settings.', 'info');
    });
    document.getElementById('valFilterSelect')?.addEventListener('change', runValidation);

    document.getElementById('btnValApproveAllValid')?.addEventListener('click', approveAllValid);
    document.getElementById('btnValApproveSelected')?.addEventListener('click', approveSelectedValid);

    document.getElementById('btnValDownloadApproved')?.addEventListener('click', () => {
      const approved = evaluateAll().filter((r) => r.valid && r.stu.approved).map((r) => r.stu);
      if (!approved.length) {
        window.BSEBStudio.showToast('No approved valid students to download yet.', 'warning');
        return;
      }
      window.BSEBStudio.DownloadManager.generateAndDownloadZip(approved, 'BSEB_Approved_Students.zip');
    });

    document.getElementById('btnValDownloadSelected')?.addEventListener('click', () => {
      const selApproved = evaluateAll().filter((r) => r.stu.selected && r.valid && r.stu.approved).map((r) => r.stu);
      if (!selApproved.length) {
        window.BSEBStudio.showToast('Select and approve valid students first.', 'warning');
        return;
      }
      window.BSEBStudio.DownloadManager.generateAndDownloadZip(selApproved, 'BSEB_Selected_Approved_Students.zip');
    });

    document.getElementById('btnCloseLightbox')?.addEventListener('click', closeLightbox);
    document.getElementById('imageLightboxBackdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'imageLightboxBackdrop') closeLightbox();
    });

    window.addEventListener('studio:data-changed', runValidation);
    window.addEventListener('studio:settings-changed', runValidation);
    window.addEventListener('studio:module-activated', (e) => {
      if (e.detail.moduleId === 'validation') runValidation();
    });

    runValidation();
  }

  window.BSEBStudio = window.BSEBStudio || {};
  window.BSEBStudio.Validation = {
    init: initValidation,
    runValidation,
    evaluateAll
  };
})();
