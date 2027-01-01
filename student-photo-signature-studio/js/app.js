/* ==========================================================================
   BSEB Student Photo & Signature Studio — Core App State & Session Manager
   100% Browser-Side Temporary Session State | Automatic Object URL Cleanup
   ========================================================================== */

(function () {
  const Studio = (window.BSEBStudio = window.BSEBStudio || {});

  const state = {
    students: [], // Array of student records kept strictly in memory
    unmatchedPhotos: [], // { name, file }
    unmatchedSignatures: [], // { name, file }
    completedBatches: 0,
    selectedBatchSize: null, // Must be chosen: 40, 80, or 120
    activities: [], // Real session activity log
    activeModule: 'dashboard',
    editingStudentIdForPhoto: null,
    editingStudentIdForSig: null
  };

  let uidCounter = 1;

  function nextUid() {
    return 'stu_' + Date.now().toString(36) + '_' + (uidCounter++);
  }

  function createStudentRecord(partial = {}) {
    return {
      uid: partial.uid || nextUid(),
      studentId: String(partial.studentId || '').trim() || `STU${String(state.students.length + 1).padStart(3, '0')}`,
      studentName: String(partial.studentName || '').trim() || 'Unnamed Student',
      stream: String(partial.stream || '').trim() || '',
      className: String(partial.className || '').trim() || '',
      expectedPhotoName: String(partial.expectedPhotoName || '').trim() || '',
      expectedSigName: String(partial.expectedSigName || '').trim() || '',
      selected: partial.selected !== false,
      approved: !!partial.approved,
      mappingUncertain: !!partial.mappingUncertain,

      // Photo fields
      originalPhotoFile: partial.originalPhotoFile || null,
      originalPhotoUrl: partial.originalPhotoUrl || null,
      processedPhotoBlob: partial.processedPhotoBlob || null,
      processedPhotoUrl: partial.processedPhotoUrl || null,
      processedPhotoMeta: partial.processedPhotoMeta || null, // { width, height, sizeKB, format }
      photoStatus: partial.photoStatus || (partial.originalPhotoFile ? 'Pending' : 'Missing'), // Missing | Pending | Processing | Processed | Needs Review | Failed
      photoBgStatus: partial.photoBgStatus || 'Not Checked',
      photoError: partial.photoError || '',

      // Signature fields
      originalSigFile: partial.originalSigFile || null,
      originalSigUrl: partial.originalSigUrl || null,
      processedSigBlob: partial.processedSigBlob || null,
      processedSigUrl: partial.processedSigUrl || null,
      processedSigMeta: partial.processedSigMeta || null,
      sigStatus: partial.sigStatus || (partial.originalSigFile ? 'Pending' : 'Missing'),
      sigBgStatus: partial.sigBgStatus || 'Not Checked',
      sigError: partial.sigError || ''
    };
  }

  function safeRevoke(url) {
    if (url && typeof url === 'string' && url.startsWith('blob:')) {
      try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
    }
  }

  function revokeStudentUrls(stu) {
    if (!stu) return;
    safeRevoke(stu.originalPhotoUrl);
    safeRevoke(stu.processedPhotoUrl);
    safeRevoke(stu.originalSigUrl);
    safeRevoke(stu.processedSigUrl);
  }

  function setStudentOriginalPhoto(stu, file) {
    safeRevoke(stu.originalPhotoUrl);
    stu.originalPhotoFile = file || null;
    stu.originalPhotoUrl = file ? URL.createObjectURL(file) : null;
    if (file && (stu.photoStatus === 'Missing' || stu.photoStatus === 'Failed')) stu.photoStatus = 'Pending';
    if (!file) stu.photoStatus = 'Missing';
    stu.photoError = '';
    stu.approved = false;
  }

  function setStudentProcessedPhoto(stu, blob, meta, statusOverride = null, bgStatus = null) {
    safeRevoke(stu.processedPhotoUrl);
    stu.processedPhotoBlob = blob || null;
    stu.processedPhotoUrl = blob ? URL.createObjectURL(blob) : null;
    stu.processedPhotoMeta = meta || null;
    if (statusOverride) {
      stu.photoStatus = statusOverride;
    } else {
      stu.photoStatus = blob ? 'Processed' : (stu.originalPhotoFile ? 'Pending' : 'Missing');
    }
    if (bgStatus) stu.photoBgStatus = bgStatus;
    else if (blob && stu.photoBgStatus === 'Not Checked') stu.photoBgStatus = 'Manual / Edited';
    if (stu.photoStatus === 'Processed') stu.photoError = '';
    stu.approved = false;
  }

  function setStudentOriginalSig(stu, file) {
    safeRevoke(stu.originalSigUrl);
    stu.originalSigFile = file || null;
    stu.originalSigUrl = file ? URL.createObjectURL(file) : null;
    if (file && (stu.sigStatus === 'Missing' || stu.sigStatus === 'Failed')) stu.sigStatus = 'Pending';
    if (!file) stu.sigStatus = 'Missing';
    stu.sigError = '';
    stu.approved = false;
  }

  function setStudentProcessedSig(stu, blob, meta, statusOverride = null, bgStatus = null) {
    safeRevoke(stu.processedSigUrl);
    stu.processedSigBlob = blob || null;
    stu.processedSigUrl = blob ? URL.createObjectURL(blob) : null;
    stu.processedSigMeta = meta || null;
    if (statusOverride) {
      stu.sigStatus = statusOverride;
    } else {
      stu.sigStatus = blob ? 'Processed' : (stu.originalSigFile ? 'Pending' : 'Missing');
    }
    if (bgStatus) stu.sigBgStatus = bgStatus;
    else if (blob && stu.sigBgStatus === 'Not Checked') stu.sigBgStatus = 'Cleaned (White BG)';
    if (stu.sigStatus === 'Processed') stu.sigError = '';
    stu.approved = false;
  }

  function getOverallStudentStatus(stu) {
    if (stu.photoStatus === 'Processing' || stu.sigStatus === 'Processing') return 'Processing';
    if (stu.photoStatus === 'Failed' || stu.sigStatus === 'Failed') return 'Failed';
    if (stu.photoStatus === 'Needs Review' || stu.sigStatus === 'Needs Review') return 'Review Required';
    if (stu.photoStatus === 'Processed' && stu.sigStatus === 'Processed') {
      return stu.approved ? 'Approved' : 'Ready';
    }
    if (stu.photoStatus === 'Pending' || stu.sigStatus === 'Pending') return 'Pending';
    return 'Incomplete';
  }

  function notifyDataChanged() {
    window.dispatchEvent(new CustomEvent('studio:data-changed'));
  }

  function logActivity(message) {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    state.activities.unshift({ message, time: timeStr });
    if (state.activities.length > 80) state.activities.pop();
    window.dispatchEvent(new CustomEvent('studio:activity-logged'));
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 3600);
  }

  function sanitizeFilenamePart(str) {
    return String(str || 'UNKNOWN')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'STUDENT';
  }

  function clearSession() {
    state.students.forEach(revokeStudentUrls);
    state.students = [];
    state.unmatchedPhotos = [];
    state.unmatchedSignatures = [];
    state.completedBatches = 0;
    state.activities = [];
    state.editingStudentIdForPhoto = null;
    state.editingStudentIdForSig = null;

    if (Studio.PhotoStudio && Studio.PhotoStudio.resetWorkspace) Studio.PhotoStudio.resetWorkspace();
    if (Studio.SignatureStudio && Studio.SignatureStudio.resetWorkspace) Studio.SignatureStudio.resetWorkspace();

    notifyDataChanged();
    window.dispatchEvent(new CustomEvent('studio:activity-logged'));
    showToast('Session cleared. All temporary student files removed from browser memory.', 'info');
  }

  function computeBatches(studentsList = state.students, batchSize = state.selectedBatchSize) {
    const size = Number(batchSize) || 40;
    const batches = [];
    for (let i = 0; i < studentsList.length; i += size) {
      batches.push({
        index: batches.length + 1,
        students: studentsList.slice(i, i + size)
      });
    }
    return batches;
  }

  function getStats() {
    const totalStudents = state.students.length;
    let photosProcessed = 0;
    let sigsProcessed = 0;
    let pendingFiles = 0;
    let failedFiles = 0;

    for (const s of state.students) {
      if (s.photoStatus === 'Processed') photosProcessed++;
      else if (s.photoStatus === 'Pending' || s.photoStatus === 'Processing') pendingFiles++;
      else if (s.photoStatus === 'Failed' || s.photoStatus === 'Needs Review') failedFiles++;

      if (s.sigStatus === 'Processed') sigsProcessed++;
      else if (s.sigStatus === 'Pending' || s.sigStatus === 'Processing') pendingFiles++;
      else if (s.sigStatus === 'Failed' || s.sigStatus === 'Needs Review') failedFiles++;
    }

    return {
      totalStudents,
      photosProcessed,
      signaturesProcessed: sigsProcessed,
      completedBatches: state.completedBatches,
      pendingFiles,
      failedFiles
    };
  }

  Studio.state = state;
  Studio.createStudentRecord = createStudentRecord;
  Studio.revokeStudentUrls = revokeStudentUrls;
  Studio.setStudentOriginalPhoto = setStudentOriginalPhoto;
  Studio.setStudentProcessedPhoto = setStudentProcessedPhoto;
  Studio.setStudentOriginalSig = setStudentOriginalSig;
  Studio.setStudentProcessedSig = setStudentProcessedSig;
  Studio.getOverallStudentStatus = getOverallStudentStatus;
  Studio.notifyDataChanged = notifyDataChanged;
  Studio.logActivity = logActivity;
  Studio.showToast = showToast;
  Studio.sanitizeFilenamePart = sanitizeFilenamePart;
  Studio.clearSession = clearSession;
  Studio.computeBatches = computeBatches;
  Studio.getStats = getStats;

  document.addEventListener('DOMContentLoaded', () => {
    if (Studio.Settings) Studio.Settings.init();
    if (Studio.AI) Studio.AI.init();
    if (Studio.Navigation) Studio.Navigation.init();
    if (Studio.Dashboard) Studio.Dashboard.init();
    if (Studio.PhotoStudio) Studio.PhotoStudio.init();
    if (Studio.SignatureStudio) Studio.SignatureStudio.init();
    if (Studio.BulkProcessing) Studio.BulkProcessing.init();
    if (Studio.StudentManager) Studio.StudentManager.init();
    if (Studio.Validation) Studio.Validation.init();
    if (Studio.DownloadManager) Studio.DownloadManager.init();

    const clearBtn = document.getElementById('btnClearSession');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (state.students.length === 0 && state.activities.length === 0) {
          showToast('Session is already clean.', 'info');
          return;
        }
        if (confirm('Clear all temporary student photos, signatures, and session logs from browser memory? (Your saved size & AI preferences will be kept.)')) {
          clearSession();
        }
      });
    }

    notifyDataChanged();
  });
})();
