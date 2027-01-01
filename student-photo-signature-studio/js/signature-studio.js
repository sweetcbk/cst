/* ==========================================================================
   Signature Studio Module — Independent Student Signature Workspace
   Adaptive Document/Ink Cleaning (Black & Blue Ink Preserved, Zero Fabrication)
   ========================================================================== */

(function () {
  const sigState = {
    sourceFile: null,
    sourceImg: null,
    originalPreviewUrl: null,
    cleanedCanvas: null,
    autoBounds: null,
    useAutoMargin: true,
    cleanBackground: true,
    preserveBlue: true,
    shadowRemoval: 0.78,
    inkDarkness: 1.15,
    brightness: 0,
    contrast: 12,
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
    lastExport: null,
    linkedStudentUid: null
  };

  let isDragging = false;
  let dragStartX = 0, dragStartY = 0, startOffsetX = 0, startOffsetY = 0;
  let cleanTimer = null;
  let exportTimer = null;

  function getTargetDims() {
    return window.BSEBStudio.Settings.getSignaturePixelDims();
  }

  function updateSpecDisplay() {
    const s = window.BSEBStudio.Settings.get().signature;
    const dims = getTargetDims();
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('sigSpecDims', `${dims.width} × ${dims.height} px`);
    set('sigSpecPhysical', `${s.widthMm} × ${s.heightMm} mm @ ${s.dpi} DPI`);
    set('sigSpecRange', `${s.minKB} KB – ${s.maxKB} KB (JPEG)`);
  }

  async function runDocumentCleaning(showToastMsg = false) {
    if (!sigState.sourceImg) return;
    const statusEl = document.getElementById('sigCleanStatusText');
    if (statusEl) statusEl.textContent = 'Processing signature ink locally...';

    try {
      const res = await window.BSEBStudio.ImageProcessor.cleanSignatureImage(sigState.sourceImg, {
        cleanBackground: sigState.cleanBackground,
        preserveBlue: sigState.preserveBlue,
        shadowRemoval: sigState.shadowRemoval,
        inkDarkness: sigState.inkDarkness,
        brightness: sigState.brightness,
        contrast: sigState.contrast
      });
      sigState.cleanedCanvas = res.canvas;
      sigState.autoBounds = res.autoBounds;
      if (statusEl) {
        statusEl.textContent = res.hasInk
          ? 'Completed — Ink strokes preserved on clean white background.'
          : 'Completed — Low ink contrast detected; adjust Ink Darkness or Shadow Removal.';
      }
      drawStage();
      if (showToastMsg) {
        window.BSEBStudio.logActivity('Cleaned signature background locally in Signature Studio.');
        window.BSEBStudio.showToast('Signature background cleaned with ink preserved.', 'success');
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = 'Failed — ' + err.message;
      window.BSEBStudio.showToast('Signature cleaning failed: ' + err.message, 'danger');
    }
  }

  function scheduleClean() {
    clearTimeout(cleanTimer);
    cleanTimer = setTimeout(() => runDocumentCleaning(false), 120);
  }

  function drawStage() {
    const canvas = document.getElementById('sigEditorCanvas');
    if (!canvas) return;
    const dims = getTargetDims();
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');

    if (!sigState.cleanedCanvas) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, dims.width, dims.height);
      ctx.fillStyle = '#64748b';
      ctx.font = '600 15px Work Sans, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Upload Student Signature (Black or Blue Ink)', dims.width / 2, dims.height / 2 - 4);
      ctx.font = '12px Work Sans, sans-serif';
      ctx.fillText(`Target: ${dims.width} × ${dims.height} px`, dims.width / 2, dims.height / 2 + 16);
      return;
    }

    const crop = (sigState.useAutoMargin && sigState.autoBounds)
      ? sigState.autoBounds
      : { x: 0, y: 0, width: sigState.cleanedCanvas.width, height: sigState.cleanedCanvas.height };

    const composed = window.BSEBStudio.ImageProcessor.composeSignatureCanvas(sigState.cleanedCanvas, dims.width, dims.height, {
      crop,
      zoom: sigState.zoom,
      offsetX: sigState.offsetX,
      offsetY: sigState.offsetY,
      rotation: sigState.rotation,
      bgColor: window.BSEBStudio.Settings.get().signature.bgColor || '#ffffff'
    });

    ctx.clearRect(0, 0, dims.width, dims.height);
    ctx.drawImage(composed, 0, 0);

    clearTimeout(exportTimer);
    exportTimer = setTimeout(() => updateLiveOutputPreview(composed), 120);
  }

  async function updateLiveOutputPreview(composedCanvas) {
    if (!composedCanvas) return;
    const s = window.BSEBStudio.Settings.get().signature;
    try {
      const exported = await window.BSEBStudio.ImageProcessor.exportCanvasToSpec(composedCanvas, s);
      sigState.lastExport = exported;

      const procImg = document.getElementById('sigProcessedPreviewImg');
      if (procImg) {
        if (procImg.dataset.blobUrl) URL.revokeObjectURL(procImg.dataset.blobUrl);
        const url = URL.createObjectURL(exported.blob);
        procImg.src = url;
        procImg.dataset.blobUrl = url;
      }

      const sizeEl = document.getElementById('sigLiveSizeKB');
      if (sizeEl) {
        const ok = exported.sizeKB >= s.minKB && exported.sizeKB <= s.maxKB;
        sizeEl.innerHTML = `${exported.sizeKB} KB <span class="badge ${ok ? 'badge-success' : 'badge-warning'}">${ok ? 'Within Range' : 'Outside Target'}</span>`;
      }
    } catch (err) {
      console.error('Signature preview export error:', err);
    }
  }

  async function loadSignatureFile(file, studentUid = null) {
    if (!file) return;
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (file.type && !allowed.includes(file.type.toLowerCase())) {
      window.BSEBStudio.showToast('Unsupported format. Upload JPG, JPEG, PNG, or WEBP.', 'danger');
      return;
    }

    try {
      const img = await window.BSEBStudio.ImageProcessor.loadImageFromBlob(file);
      if (sigState.originalPreviewUrl) URL.revokeObjectURL(sigState.originalPreviewUrl);

      sigState.sourceFile = file;
      sigState.sourceImg = img;
      sigState.originalPreviewUrl = URL.createObjectURL(file);
      sigState.zoom = 1;
      sigState.offsetX = 0;
      sigState.offsetY = 0;
      sigState.rotation = 0;
      sigState.useAutoMargin = true;
      sigState.cleanBackground = true;
      sigState.linkedStudentUid = studentUid;

      const origImg = document.getElementById('sigOriginalPreviewImg');
      if (origImg) origImg.src = sigState.originalPreviewUrl;

      syncControls();
      enableControls(true);
      await runDocumentCleaning(false);

      const banner = document.getElementById('sigLinkedStudentBanner');
      if (banner) {
        if (studentUid) {
          const stu = window.BSEBStudio.state.students.find((x) => x.uid === studentUid);
          banner.style.display = stu ? 'flex' : 'none';
          const nameEl = document.getElementById('sigLinkedStudentName');
          if (nameEl && stu) nameEl.textContent = `${stu.studentId} — ${stu.studentName}`;
        } else {
          banner.style.display = 'none';
        }
      }

      window.BSEBStudio.logActivity(`Loaded signature "${file.name}" into Signature Studio.`);
    } catch (err) {
      window.BSEBStudio.showToast('Could not read signature image: ' + err.message, 'danger');
    }
  }

  function syncControls() {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = !!v; };

    set('sigShadowRange', Math.round(sigState.shadowRemoval * 100));
    setText('sigShadowVal', `${Math.round(sigState.shadowRemoval * 100)}%`);
    set('sigInkRange', Math.round(sigState.inkDarkness * 100));
    setText('sigInkVal', `${Math.round(sigState.inkDarkness * 100)}%`);
    set('sigBrightRange', sigState.brightness);
    setText('sigBrightVal', String(sigState.brightness));
    set('sigContrastRange', sigState.contrast);
    setText('sigContrastVal', String(sigState.contrast));
    set('sigZoomRange', Math.round(sigState.zoom * 100));
    setText('sigZoomVal', `${Math.round(sigState.zoom * 100)}%`);
    set('sigRotateRange', sigState.rotation);
    setText('sigRotateVal', `${sigState.rotation}°`);
    setChk('sigAutoMarginCheck', sigState.useAutoMargin);
    setChk('sigPreserveBlueCheck', sigState.preserveBlue);
    setChk('sigCleanBgCheck', sigState.cleanBackground);
  }

  function enableControls(enabled) {
    ['btnSigAiClean', 'btnSigAutoTrim', 'btnSigResetEdit', 'btnSigDownload', 'btnSigSaveStudent']
      .forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.disabled = !enabled;
      });
  }

  async function downloadCurrentSig() {
    if (!sigState.cleanedCanvas) return;
    const dims = getTargetDims();
    const crop = (sigState.useAutoMargin && sigState.autoBounds)
      ? sigState.autoBounds
      : { x: 0, y: 0, width: sigState.cleanedCanvas.width, height: sigState.cleanedCanvas.height };
    const composed = window.BSEBStudio.ImageProcessor.composeSignatureCanvas(sigState.cleanedCanvas, dims.width, dims.height, {
      crop, zoom: sigState.zoom, offsetX: sigState.offsetX, offsetY: sigState.offsetY, rotation: sigState.rotation, bgColor: '#ffffff'
    });
    await updateLiveOutputPreview(composed);
    if (!sigState.lastExport) return;

    const idInput = document.getElementById('sigQuickStudentId');
    const nameInput = document.getElementById('sigQuickStudentName');
    const sId = window.BSEBStudio.sanitizeFilenamePart(idInput && idInput.value ? idInput.value : 'STUDENT');
    const sName = window.BSEBStudio.sanitizeFilenamePart(nameInput && nameInput.value ? nameInput.value : 'SIGN');
    const filename = `${sId}_${sName}_SIGNATURE.jpg`;

    const url = URL.createObjectURL(sigState.lastExport.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    window.BSEBStudio.logActivity(`Downloaded individual signature: ${filename} (${sigState.lastExport.sizeKB} KB).`);
    window.BSEBStudio.showToast(`Downloaded ${filename}`, 'success');
  }

  async function saveToStudentManager() {
    if (!sigState.cleanedCanvas || !sigState.lastExport) return;

    let stu = sigState.linkedStudentUid
      ? window.BSEBStudio.state.students.find((x) => x.uid === sigState.linkedStudentUid)
      : null;

    if (!stu) {
      const idVal = (document.getElementById('sigQuickStudentId')?.value || '').trim();
      const nameVal = (document.getElementById('sigQuickStudentName')?.value || '').trim();
      if (idVal) {
        stu = window.BSEBStudio.state.students.find((x) => x.studentId.toLowerCase() === idVal.toLowerCase());
      }
      if (!stu) {
        stu = window.BSEBStudio.createStudentRecord({
          studentId: idVal || `STU${String(window.BSEBStudio.state.students.length + 1).padStart(3, '0')}`,
          studentName: nameVal || 'Individual Student'
        });
        window.BSEBStudio.state.students.push(stu);
      }
      sigState.linkedStudentUid = stu.uid;
    }

    if (!stu.originalSigFile && sigState.sourceFile) {
      window.BSEBStudio.setStudentOriginalSig(stu, sigState.sourceFile);
    }
    window.BSEBStudio.setStudentProcessedSig(stu, sigState.lastExport.blob, {
      width: sigState.lastExport.width,
      height: sigState.lastExport.height,
      sizeKB: sigState.lastExport.sizeKB,
      format: sigState.lastExport.format
    });

    window.BSEBStudio.notifyDataChanged();
    window.BSEBStudio.logActivity(`Saved cleaned signature for ${stu.studentId} (${stu.studentName}).`);
    window.BSEBStudio.showToast(`Saved signature to Student File Manager (${stu.studentId}).`, 'success');
  }

  function openStudentInSigStudio(uid) {
    const stu = window.BSEBStudio.state.students.find((x) => x.uid === uid);
    if (!stu) return;
    window.BSEBStudio.Navigation.navigateTo('signature-studio');
    const idInput = document.getElementById('sigQuickStudentId');
    const nameInput = document.getElementById('sigQuickStudentName');
    if (idInput) idInput.value = stu.studentId;
    if (nameInput) nameInput.value = stu.studentName;
    if (stu.originalSigFile) {
      loadSignatureFile(stu.originalSigFile, stu.uid);
    } else {
      sigState.linkedStudentUid = stu.uid;
      window.BSEBStudio.showToast(`Upload a signature for ${stu.studentId} — ${stu.studentName}.`, 'info');
    }
  }

  function resetWorkspace() {
    if (sigState.originalPreviewUrl) URL.revokeObjectURL(sigState.originalPreviewUrl);
    sigState.sourceFile = null;
    sigState.sourceImg = null;
    sigState.originalPreviewUrl = null;
    sigState.cleanedCanvas = null;
    sigState.autoBounds = null;
    sigState.lastExport = null;
    sigState.linkedStudentUid = null;
    const orig = document.getElementById('sigOriginalPreviewImg');
    const proc = document.getElementById('sigProcessedPreviewImg');
    if (orig) orig.removeAttribute('src');
    if (proc) proc.removeAttribute('src');
    const banner = document.getElementById('sigLinkedStudentBanner');
    if (banner) banner.style.display = 'none';
    enableControls(false);
    drawStage();
  }

  function initSignatureStudio() {
    const dropzone = document.getElementById('sigDropzone');
    const fileInput = document.getElementById('sigFileInput');

    if (dropzone && fileInput) {
      dropzone.addEventListener('click', () => fileInput.click());
      dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        if (e.dataTransfer.files && e.dataTransfer.files[0]) loadSignatureFile(e.dataTransfer.files[0]);
      });
      fileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files[0]) loadSignatureFile(e.target.files[0]);
        e.target.value = '';
      });
    }

    document.getElementById('sigShadowRange')?.addEventListener('input', (e) => {
      sigState.shadowRemoval = parseInt(e.target.value, 10) / 100;
      syncControls(); scheduleClean();
    });
    document.getElementById('sigInkRange')?.addEventListener('input', (e) => {
      sigState.inkDarkness = parseInt(e.target.value, 10) / 100;
      syncControls(); scheduleClean();
    });
    document.getElementById('sigBrightRange')?.addEventListener('input', (e) => {
      sigState.brightness = parseInt(e.target.value, 10);
      syncControls(); scheduleClean();
    });
    document.getElementById('sigContrastRange')?.addEventListener('input', (e) => {
      sigState.contrast = parseInt(e.target.value, 10);
      syncControls(); scheduleClean();
    });
    document.getElementById('sigZoomRange')?.addEventListener('input', (e) => {
      sigState.zoom = parseInt(e.target.value, 10) / 100;
      syncControls(); drawStage();
    });
    document.getElementById('sigRotateRange')?.addEventListener('input', (e) => {
      sigState.rotation = parseInt(e.target.value, 10);
      syncControls(); drawStage();
    });

    document.getElementById('sigAutoMarginCheck')?.addEventListener('change', (e) => {
      sigState.useAutoMargin = e.target.checked;
      drawStage();
    });
    document.getElementById('sigPreserveBlueCheck')?.addEventListener('change', (e) => {
      sigState.preserveBlue = e.target.checked;
      scheduleClean();
    });
    document.getElementById('sigCleanBgCheck')?.addEventListener('change', (e) => {
      sigState.cleanBackground = e.target.checked;
      scheduleClean();
    });

    document.getElementById('btnSigAiClean')?.addEventListener('click', () => {
      sigState.cleanBackground = true;
      syncControls();
      runDocumentCleaning(true);
    });
    document.getElementById('btnSigAutoTrim')?.addEventListener('click', () => {
      sigState.useAutoMargin = true;
      sigState.zoom = 1; sigState.offsetX = 0; sigState.offsetY = 0; sigState.rotation = 0;
      syncControls(); drawStage();
      window.BSEBStudio.showToast('Trimmed unnecessary blank margins around signature.', 'info');
    });
    document.getElementById('btnSigResetEdit')?.addEventListener('click', () => {
      sigState.shadowRemoval = 0.78; sigState.inkDarkness = 1.15;
      sigState.brightness = 0; sigState.contrast = 12;
      sigState.zoom = 1; sigState.offsetX = 0; sigState.offsetY = 0; sigState.rotation = 0;
      sigState.useAutoMargin = true; sigState.cleanBackground = true; sigState.preserveBlue = true;
      syncControls(); runDocumentCleaning(false);
    });

    document.getElementById('btnSigDownload')?.addEventListener('click', downloadCurrentSig);
    document.getElementById('btnSigSaveStudent')?.addEventListener('click', saveToStudentManager);

    const canvas = document.getElementById('sigEditorCanvas');
    if (canvas) {
      const startDrag = (cx, cy) => {
        if (!sigState.cleanedCanvas) return;
        isDragging = true; dragStartX = cx; dragStartY = cy;
        startOffsetX = sigState.offsetX; startOffsetY = sigState.offsetY;
      };
      const moveDrag = (cx, cy) => {
        if (!isDragging) return;
        const rect = canvas.getBoundingClientRect();
        const sx = canvas.width / Math.max(1, rect.width);
        const sy = canvas.height / Math.max(1, rect.height);
        sigState.offsetX = Math.round(startOffsetX + (cx - dragStartX) * sx);
        sigState.offsetY = Math.round(startOffsetY + (cy - dragStartY) * sy);
        drawStage();
      };
      const endDrag = () => { isDragging = false; };

      canvas.addEventListener('mousedown', (e) => startDrag(e.clientX, e.clientY));
      window.addEventListener('mousemove', (e) => moveDrag(e.clientX, e.clientY));
      window.addEventListener('mouseup', endDrag);
      canvas.addEventListener('touchstart', (e) => { if (e.touches[0]) startDrag(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
      canvas.addEventListener('touchmove', (e) => {
        if (isDragging && e.touches[0]) { e.preventDefault(); moveDrag(e.touches[0].clientX, e.touches[0].clientY); }
      }, { passive: false });
      canvas.addEventListener('touchend', endDrag);
    }

    window.addEventListener('studio:settings-changed', () => {
      updateSpecDisplay();
      drawStage();
    });

    syncControls();
    updateSpecDisplay();
    enableControls(false);
    drawStage();
  }

  window.BSEBStudio = window.BSEBStudio || {};
  window.BSEBStudio.SignatureStudio = {
    init: initSignatureStudio,
    openStudentInSigStudio,
    resetWorkspace
  };
})();
