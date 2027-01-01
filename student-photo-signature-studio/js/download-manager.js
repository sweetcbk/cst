/* ==========================================================================
   Download Center Module
   Reuses exact processed Blobs from session (Zero Reprocessing)
   Approved-Only ZIPs, Batch-Wise ZIPs, Combined ZIP, Individual Downloads & Reports
   ========================================================================== */

(function () {
  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  }

  function uniqueName(usedSet, baseStem, suffix, ext) {
    let candidate = `${baseStem}_${suffix}.${ext}`;
    let counter = 2;
    while (usedSet.has(candidate.toLowerCase())) {
      candidate = `${baseStem}_${suffix}_${counter}.${ext}`;
      counter++;
    }
    usedSet.add(candidate.toLowerCase());
    return candidate;
  }

  function buildReportsData(studentsList) {
    const reportRows = [
      ['Student ID', 'Student Name', 'Stream', 'Class', 'Approved', 'Photo Status', 'Photo BG Status', 'Photo Size (KB)', 'Photo Dims', 'Signature Status', 'Signature BG Status', 'Signature Size (KB)', 'Signature Dims']
    ];
    const failedRows = [
      ['Student ID', 'Student Name', 'File Type', 'Status', 'Reason']
    ];

    for (const s of studentsList) {
      reportRows.push([
        s.studentId,
        s.studentName,
        s.stream || '',
        s.className || '',
        s.approved ? 'Yes' : 'No',
        s.photoStatus,
        s.photoBgStatus || '',
        s.processedPhotoMeta ? s.processedPhotoMeta.sizeKB : '',
        s.processedPhotoMeta ? `${s.processedPhotoMeta.width}x${s.processedPhotoMeta.height}` : '',
        s.sigStatus,
        s.sigBgStatus || '',
        s.processedSigMeta ? s.processedSigMeta.sizeKB : '',
        s.processedSigMeta ? `${s.processedSigMeta.width}x${s.processedSigMeta.height}` : ''
      ]);

      if (s.photoStatus === 'Failed' || s.photoStatus === 'Missing' || s.photoStatus === 'Needs Review') {
        failedRows.push([s.studentId, s.studentName, 'Photo', s.photoStatus, s.photoError || s.photoBgStatus || 'Not processed or missing']);
      }
      if (s.sigStatus === 'Failed' || s.sigStatus === 'Missing' || s.sigStatus === 'Needs Review') {
        failedRows.push([s.studentId, s.studentName, 'Signature', s.sigStatus, s.sigError || s.sigBgStatus || 'Not processed or missing']);
      }
    }

    const toCsv = (rows) => rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    return {
      reportCsv: toCsv(reportRows),
      failedCsv: toCsv(failedRows),
      summaryJson: JSON.stringify({
        generatedAt: new Date().toISOString(),
        application: 'BSEB Student Photo & Signature Studio — Computer Science Teacher',
        totalStudents: studentsList.length,
        approvedStudents: studentsList.filter((s) => !!s.approved).length,
        photosIncluded: studentsList.filter((s) => !!s.processedPhotoBlob).length,
        signaturesIncluded: studentsList.filter((s) => !!s.processedSigBlob).length,
        failedOrReviewEntries: failedRows.length - 1
      }, null, 2)
    };
  }

  async function generateAndDownloadZip(studentsList, zipFilename) {
    if (typeof JSZip === 'undefined') {
      window.BSEBStudio.showToast('JSZip library not available.', 'danger');
      return;
    }
    if (!studentsList.length) {
      window.BSEBStudio.showToast('No students available for ZIP download.', 'warning');
      return;
    }

    const zip = new JSZip();
    const photosFolder = zip.folder('PHOTOS');
    const sigsFolder = zip.folder('SIGNATURES');
    const reportFolder = zip.folder('REPORT');

    const usedPhotoNames = new Set();
    const usedSigNames = new Set();
    let filesAdded = 0;

    for (const s of studentsList) {
      const stem = `${window.BSEBStudio.sanitizeFilenamePart(s.studentId)}_${window.BSEBStudio.sanitizeFilenamePart(s.studentName)}`;
      if (s.processedPhotoBlob) {
        const fname = uniqueName(usedPhotoNames, stem, 'PHOTO', 'jpg');
        photosFolder.file(fname, s.processedPhotoBlob);
        filesAdded++;
      }
      if (s.processedSigBlob) {
        const fname = uniqueName(usedSigNames, stem, 'SIGNATURE', 'jpg');
        sigsFolder.file(fname, s.processedSigBlob);
        filesAdded++;
      }
    }

    const reports = buildReportsData(studentsList);
    reportFolder.file('processing-report.csv', reports.reportCsv);
    reportFolder.file('failed-files-report.csv', reports.failedCsv);
    reportFolder.file('summary.json', reports.summaryJson);

    const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    triggerBlobDownload(zipBlob, zipFilename);

    window.BSEBStudio.logActivity(`Generated ZIP "${zipFilename}" with ${filesAdded} processed files + reports.`);
    window.BSEBStudio.showToast(`Downloaded ${zipFilename} (${filesAdded} images + reports).`, 'success');
  }

  function renderDownloadCenter() {
    const students = window.BSEBStudio.state.students;
    const approvedStudents = students.filter((s) => s.approved && s.photoStatus === 'Processed' && s.sigStatus === 'Processed');
    const batchGrid = document.getElementById('dlBatchCardsGrid');
    const indBody = document.getElementById('dlIndividualTbody');

    const btnApprovedZip = document.getElementById('btnDlApprovedZip');
    if (btnApprovedZip) {
      btnApprovedZip.disabled = approvedStudents.length === 0;
      btnApprovedZip.textContent = `✓ Download Approved Students ZIP (${approvedStudents.length})`;
    }

    const batches = window.BSEBStudio.computeBatches(students, window.BSEBStudio.state.selectedBatchSize || 40);
    if (batchGrid) {
      if (!batches.length) {
        batchGrid.innerHTML = `<div class="text-muted">No student batches yet. Process students in Photo Studio, Signature Studio, or Bulk Processing.</div>`;
      } else {
        batchGrid.innerHTML = batches.map((b) => {
          const pCount = b.students.filter((s) => !!s.processedPhotoBlob).length;
          const sCount = b.students.filter((s) => !!s.processedSigBlob).length;
          const appCount = b.students.filter((s) => s.approved && s.photoStatus === 'Processed' && s.sigStatus === 'Processed').length;
          return `
            <div class="download-batch-card">
              <strong>Batch ${b.index} (${b.students.length} Students)</strong>
              <div class="text-muted">Approved: ${appCount} • Photos: ${pCount} • Signs: ${sCount}</div>
              <div class="flex-row" style="gap:6px;">
                <button class="btn btn-success btn-sm" data-dl-batch-approved="${b.index}" ${appCount ? '' : 'disabled'}>Approved ZIP (${appCount})</button>
                <button class="btn btn-outline btn-sm" data-dl-batch-all="${b.index}">All Ready ZIP</button>
              </div>
            </div>
          `;
        }).join('');

        batchGrid.querySelectorAll('[data-dl-batch-approved]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-dl-batch-approved'));
            const batch = batches.find((x) => x.index === idx);
            if (!batch) return;
            const list = batch.students.filter((s) => s.approved && s.photoStatus === 'Processed' && s.sigStatus === 'Processed');
            generateAndDownloadZip(list, `BSEB_Batch_${idx}_Approved.zip`);
          });
        });

        batchGrid.querySelectorAll('[data-dl-batch-all]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-dl-batch-all'));
            const batch = batches.find((x) => x.index === idx);
            if (batch) generateAndDownloadZip(batch.students, `BSEB_Batch_${idx}_All.zip`);
          });
        });
      }
    }

    if (indBody) {
      if (!students.length) {
        indBody.innerHTML = `<tr><td colspan="6"><div class="empty-state" style="padding:20px;">No students in current session.</div></td></tr>`;
      } else {
        indBody.innerHTML = students.map((s) => `
          <tr>
            <td><strong>${s.studentId}</strong></td>
            <td>${s.studentName}</td>
            <td>${s.approved ? `<span class="badge badge-info">✓ Approved</span>` : `<span class="badge badge-neutral">Not Approved</span>`}</td>
            <td>${s.processedPhotoBlob ? `<span class="badge badge-success">${s.processedPhotoMeta?.sizeKB || ''} KB</span>` : `<span class="badge badge-neutral">Not Ready</span>`}</td>
            <td>${s.processedSigBlob ? `<span class="badge badge-success">${s.processedSigMeta?.sizeKB || ''} KB</span>` : `<span class="badge badge-neutral">Not Ready</span>`}</td>
            <td>
              <div class="flex-row" style="gap:6px;">
                <button class="btn btn-outline btn-sm" data-dl-photo="${s.uid}" ${s.processedPhotoBlob ? '' : 'disabled'}>Photo</button>
                <button class="btn btn-outline btn-sm" data-dl-sig="${s.uid}" ${s.processedSigBlob ? '' : 'disabled'}>Signature</button>
                <button class="btn btn-primary btn-sm" data-dl-both="${s.uid}" ${(s.processedPhotoBlob || s.processedSigBlob) ? '' : 'disabled'}>Both</button>
              </div>
            </td>
          </tr>
        `).join('');

        indBody.querySelectorAll('[data-dl-photo]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const s = students.find((x) => x.uid === btn.getAttribute('data-dl-photo'));
            if (!s?.processedPhotoBlob) return;
            const fname = `${window.BSEBStudio.sanitizeFilenamePart(s.studentId)}_${window.BSEBStudio.sanitizeFilenamePart(s.studentName)}_PHOTO.jpg`;
            triggerBlobDownload(s.processedPhotoBlob, fname);
          });
        });
        indBody.querySelectorAll('[data-dl-sig]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const s = students.find((x) => x.uid === btn.getAttribute('data-dl-sig'));
            if (!s?.processedSigBlob) return;
            const fname = `${window.BSEBStudio.sanitizeFilenamePart(s.studentId)}_${window.BSEBStudio.sanitizeFilenamePart(s.studentName)}_SIGNATURE.jpg`;
            triggerBlobDownload(s.processedSigBlob, fname);
          });
        });
        indBody.querySelectorAll('[data-dl-both]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const s = students.find((x) => x.uid === btn.getAttribute('data-dl-both'));
            if (!s) return;
            generateAndDownloadZip([s], `${window.BSEBStudio.sanitizeFilenamePart(s.studentId)}_${window.BSEBStudio.sanitizeFilenamePart(s.studentName)}.zip`);
          });
        });
      }
    }
  }

  function initDownloadManager() {
    document.getElementById('btnDlApprovedZip')?.addEventListener('click', () => {
      const approved = window.BSEBStudio.state.students.filter((s) => s.approved && s.photoStatus === 'Processed' && s.sigStatus === 'Processed');
      if (!approved.length) {
        window.BSEBStudio.showToast('Approve valid students in Preview & Validation first.', 'warning');
        return;
      }
      generateAndDownloadZip(approved, 'BSEB_All_Approved_Students.zip');
    });

    document.getElementById('btnDlCombinedZip')?.addEventListener('click', () => {
      generateAndDownloadZip(window.BSEBStudio.state.students, 'BSEB_Combined_All_Students.zip');
    });

    document.getElementById('btnDlProcessingReport')?.addEventListener('click', () => {
      const reports = buildReportsData(window.BSEBStudio.state.students);
      triggerBlobDownload(new Blob([reports.reportCsv], { type: 'text/csv;charset=utf-8;' }), 'BSEB_Processing_Report.csv');
      window.BSEBStudio.logActivity('Downloaded processing report CSV.');
    });

    document.getElementById('btnDlFailedReport')?.addEventListener('click', () => {
      const reports = buildReportsData(window.BSEBStudio.state.students);
      triggerBlobDownload(new Blob([reports.failedCsv], { type: 'text/csv;charset=utf-8;' }), 'BSEB_Failed_Files_Report.csv');
      window.BSEBStudio.logActivity('Downloaded failed files report CSV.');
    });

    window.addEventListener('studio:data-changed', renderDownloadCenter);
    window.addEventListener('studio:module-activated', (e) => {
      if (e.detail.moduleId === 'download-center') renderDownloadCenter();
    });

    renderDownloadCenter();
  }

  window.BSEBStudio = window.BSEBStudio || {};
  window.BSEBStudio.DownloadManager = {
    init: initDownloadManager,
    generateAndDownloadZip,
    triggerBlobDownload,
    renderDownloadCenter
  };
})();
