/* ==========================================================================
   Photo Studio Module — Independent Individual Student Photo Workspace
   Supports Upload, Crop, Zoom, Pan, Rotate, Face Guides, Local AI BG Removal,
   White / Light Green / Custom / Transparent Preview, Comparison & JPEG Export
   ========================================================================== */

(function () {
  const editorState = {
    sourceFile: null,
    sourceImg: null,
    originalPreviewUrl: null,
    aiCutoutCanvas: null,
    useAiCutout: false,
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
    showGuides: true,
    bgMode: 'white', // 'white' | 'lightgreen' | 'custom' | 'transparent'
    bgColor: '#ffffff',
    customColor: '#dbeafe',
    lastExport: null,
    linkedStudentUid: null
  };

  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let startOffsetX = 0;
  let startOffsetY = 0;
  let renderTimer = null;

  function getTargetDims() {
    return window.BSEBStudio.Settings.getPhotoPixelDims();
  }

  function getEffectiveBgColor() {
    if (editorState.bgMode === 'white') return '#ffffff';
    if (editorState.bgMode === 'lightgreen') return '#e0f5e9';
    if (editorState.bgMode === 'custom') return editorState.customColor;
    return '#ffffff';
  }

  function updateSpecDisplay() {
    const s = window.BSEBStudio.Settings.get().photo;
    const dims = getTargetDims();
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('photoSpecDims', `${dims.width} × ${dims.height} px`);
    set('photoSpecPhysical', `${s.widthMm} × ${s.heightMm} mm @ ${s.dpi} DPI`);
    set('photoSpecRange', `${s.minKB} KB – ${s.maxKB} KB (JPEG)`);
  }

  function drawStage() {
    const canvas = document.getElementById('photoEditorCanvas');
    if (!canvas) return;
    const dims = getTargetDims();
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');

    if (!editorState.sourceImg) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, dims.width, dims.height);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 16px Work Sans, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Upload a Student Photo', dims.width / 2, dims.height / 2 - 8);
      ctx.font = '13px Work Sans, sans-serif';
      ctx.fillText(`Target: ${dims.width} × ${dims.height} px`, dims.width / 2, dims.height / 2 + 16);
      return;
    }

    const drawable = (editorState.useAiCutout && editorState.aiCutoutCanvas)
      ? editorState.aiCutoutCanvas
      : editorState.sourceImg;

    const composed = window.BSEBStudio.ImageProcessor.composePhotoCanvas(drawable, dims.width, dims.height, {
      zoom: editorState.zoom,
      offsetX: editorState.offsetX,
      offsetY: editorState.offsetY,
      rotation: editorState.rotation,
      bgMode: editorState.bgMode,
      bgColor: getEffectiveBgColor()
    });

    ctx.clearRect(0, 0, dims.width, dims.height);
    ctx.drawImage(composed, 0, 0);

    // Draw face positioning guides overlay (preview only, never exported)
    if (editorState.showGuides) {
      ctx.save();
      ctx.strokeStyle = 'rgba(30, 170, 241, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);

      // Head oval guide
      ctx.beginPath();
      ctx.ellipse(dims.width * 0.5, dims.height * 0.42, dims.width * 0.23, dims.height * 0.30, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Eye level line
      ctx.strokeStyle = 'rgba(253, 166, 56, 0.85)';
      ctx.beginPath();
      ctx.moveTo(dims.width * 0.15, dims.height * 0.38);
      ctx.lineTo(dims.width * 0.85, dims.height * 0.38);
      ctx.stroke();

      // Center vertical axis
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(dims.width * 0.5, 0);
      ctx.lineTo(dims.width * 0.5, dims.height);
      ctx.stroke();
      ctx.restore();
    }

    scheduleLiveExport();
  }

  function scheduleLiveExport() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(updateLiveOutputPreview, 140);
  }

  async function updateLiveOutputPreview() {
    if (!editorState.sourceImg) return;
    const dims = getTargetDims();
    const s = window.BSEBStudio.Settings.get().photo;
    const drawable = (editorState.useAiCutout && editorState.aiCutoutCanvas)
      ? editorState.aiCutoutCanvas
      : editorState.sourceImg;

    // For JPEG export, if user is viewing Transparent Preview, composite configured solid bg for JPEG spec check
    const exportBgMode = (editorState.bgMode === 'transparent' && s.format === 'image/jpeg') ? 'white' : editorState.bgMode;
    const exportCanvas = window.BSEBStudio.ImageProcessor.composePhotoCanvas(drawable, dims.width, dims.height, {
      zoom: editorState.zoom,
      offsetX: editorState.offsetX,
      offsetY: editorState.offsetY,
      rotation: editorState.rotation,
      bgMode: exportBgMode,
      bgColor: getEffectiveBgColor()
    });

    try {
      const exported = await window.BSEBStudio.ImageProcessor.exportCanvasToSpec(exportCanvas, s);
      editorState.lastExport = exported;

      const outPreview = document.getElementById('photoProcessedPreviewImg');
      if (outPreview) {
        if (outPreview.dataset.blobUrl) URL.revokeObjectURL(outPreview.dataset.blobUrl);
        // Show transparent preview if selected, otherwise exact exported JPEG
        if (editorState.bgMode === 'transparent') {
          const previewCanvas = window.BSEBStudio.ImageProcessor.composePhotoCanvas(drawable, dims.width, dims.height, {
            zoom: editorState.zoom,
            offsetX: editorState.offsetX,
            offsetY: editorState.offsetY,
            rotation: editorState.rotation,
            bgMode: 'transparent',
            bgColor: '#ffffff'
          });
          outPreview.src = previewCanvas.toDataURL('image/png');
          outPreview.dataset.blobUrl = '';
        } else {
          const url = URL.createObjectURL(exported.blob);
          outPreview.src = url;
          outPreview.dataset.blobUrl = url;
        }
      }

      const sizeEl = document.getElementById('photoLiveSizeKB');
      if (sizeEl) {
        const ok = exported.sizeKB >= s.minKB && exported.sizeKB <= s.maxKB;
        sizeEl.innerHTML = `${exported.sizeKB} KB <span class="badge ${ok ? 'badge-success' : 'badge-warning'}">${ok ? 'Within Range' : 'Outside Target'}</span>`;
      }
    } catch (err) {
      console.error('Photo preview export error:', err);
    }
  }

  async function loadPhotoFile(file, studentUid = null) {
    if (!file) return;
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (file.type && !allowed.includes(file.type.toLowerCase())) {
      window.BSEBStudio.showToast('Unsupported format. Please upload JPG, JPEG, PNG, or WEBP.', 'danger');
      return;
    }

    try {
      const img = await window.BSEBStudio.ImageProcessor.loadImageFromBlob(file);
      if (editorState.originalPreviewUrl) URL.revokeObjectURL(editorState.originalPreviewUrl);

      editorState.sourceFile = file;
      editorState.sourceImg = img;
      editorState.originalPreviewUrl = URL.createObjectURL(file);
      editorState.aiCutoutCanvas = null;
      editorState.useAiCutout = false;
      editorState.zoom = 1;
      editorState.offsetX = 0;
      editorState.offsetY = 0;
      editorState.rotation = 0;
      editorState.linkedStudentUid = studentUid;

      const origImg = document.getElementById('photoOriginalPreviewImg');
      if (origImg) origImg.src = editorState.originalPreviewUrl;

      syncControlInputs();
      applyAutoCenter(false);
      drawStage();
      enableControls(true);

      const linkBanner = document.getElementById('photoLinkedStudentBanner');
      if (linkBanner) {
        if (studentUid) {
          const stu = window.BSEBStudio.state.students.find((x) => x.uid === studentUid);
          linkBanner.style.display = stu ? 'flex' : 'none';
          const nameEl = document.getElementById('photoLinkedStudentName');
          if (nameEl && stu) nameEl.textContent = `${stu.studentId} — ${stu.studentName}`;
        } else {
          linkBanner.style.display = 'none';
        }
      }

      window.BSEBStudio.logActivity(`Loaded photo "${file.name}" into Photo Studio.`);
    } catch (err) {
      window.BSEBStudio.showToast('Could not read image file: ' + err.message, 'danger');
    }
  }

  function applyAutoCenter(showNotice = true) {
    if (!editorState.sourceImg) return;
    const dims = getTargetDims();
    const img = editorState.sourceImg;
    const center = window.BSEBStudio.ImageProcessor.detectPortraitCenter(img);
    const baseScale = Math.max(dims.width / img.naturalWidth, dims.height / img.naturalHeight);
    const scaledW = img.naturalWidth * baseScale * editorState.zoom;
    const scaledH = img.naturalHeight * baseScale * editorState.zoom;

    // Align detected face centroid to (0.5, 0.40) inside target frame
    editorState.offsetX = Math.round((0.5 - center.cx) * scaledW);
    editorState.offsetY = Math.round((0.40 - center.cy) * scaledH);
    drawStage();
    if (showNotice) {
      window.BSEBStudio.showToast(
        center.found ? 'Face area centered automatically. Drag to fine-tune.' : 'Applied standard upper-center passport crop.',
        'info'
      );
    }
  }

  async function runAiBgRemoval() {
    if (!editorState.sourceImg) {
      window.BSEBStudio.showToast('Upload a student photograph first.', 'warning');
      return;
    }
    const btn = document.getElementById('btnPhotoAiRemoveBg');
    if (btn) btn.disabled = true;
    try {
      const cutout = await window.BSEBStudio.AI.removePhotoBackground(editorState.sourceImg);
      editorState.aiCutoutCanvas = cutout;
      editorState.useAiCutout = true;
      drawStage();
      window.BSEBStudio.logActivity('Completed local AI background removal in Photo Studio.');
      window.BSEBStudio.showToast('AI background removed locally. Choose White, Light Green, or Custom background.', 'success');
    } catch (err) {
      editorState.useAiCutout = false;
      window.BSEBStudio.showToast('AI Background Removal failed: ' + err.message + ' You can continue with manual crop.', 'danger');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function syncControlInputs() {
    const z = document.getElementById('photoZoomRange');
    const zv = document.getElementById('photoZoomVal');
    if (z) z.value = Math.round(editorState.zoom * 100);
    if (zv) zv.textContent = `${Math.round(editorState.zoom * 100)}%`;

    const r = document.getElementById('photoRotateRange');
    const rv = document.getElementById('photoRotateVal');
    if (r) r.value = editorState.rotation;
    if (rv) rv.textContent = `${editorState.rotation}°`;
  }

  function enableControls(enabled) {
    ['btnPhotoAiRemoveBg', 'btnPhotoAutoCrop', 'btnPhotoResetEdit', 'btnPhotoDownload', 'btnPhotoSaveStudent']
      .forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.disabled = !enabled;
      });
  }

  async function downloadCurrentPhoto() {
    if (!editorState.sourceImg) return;
    await updateLiveOutputPreview();
    if (!editorState.lastExport) return;

    const idInput = document.getElementById('photoQuickStudentId');
    const nameInput = document.getElementById('photoQuickStudentName');
    const sId = window.BSEBStudio.sanitizeFilenamePart(idInput && idInput.value ? idInput.value : 'STUDENT');
    const sName = window.BSEBStudio.sanitizeFilenamePart(nameInput && nameInput.value ? nameInput.value : 'PHOTO');
    const filename = `${sId}_${sName}_PHOTO.jpg`;

    const url = URL.createObjectURL(editorState.lastExport.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    window.BSEBStudio.logActivity(`Downloaded individual photo: ${filename} (${editorState.lastExport.sizeKB} KB).`);
    window.BSEBStudio.showToast(`Downloaded ${filename}`, 'success');
  }

  async function saveToStudentManager() {
    if (!editorState.sourceImg) return;
    await updateLiveOutputPreview();
    if (!editorState.lastExport) return;

    let stu = editorState.linkedStudentUid
      ? window.BSEBStudio.state.students.find((x) => x.uid === editorState.linkedStudentUid)
      : null;

    if (!stu) {
      const idVal = (document.getElementById('photoQuickStudentId')?.value || '').trim();
      const nameVal = (document.getElementById('photoQuickStudentName')?.value || '').trim();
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
      editorState.linkedStudentUid = stu.uid;
    }

    if (!stu.originalPhotoFile && editorState.sourceFile) {
      window.BSEBStudio.setStudentOriginalPhoto(stu, editorState.sourceFile);
    }
    window.BSEBStudio.setStudentProcessedPhoto(stu, editorState.lastExport.blob, {
      width: editorState.lastExport.width,
      height: editorState.lastExport.height,
      sizeKB: editorState.lastExport.sizeKB,
      format: editorState.lastExport.format
    });

    window.BSEBStudio.notifyDataChanged();
    window.BSEBStudio.logActivity(`Saved processed photo for ${stu.studentId} (${stu.studentName}).`);
    window.BSEBStudio.showToast(`Saved photo to Student File Manager (${stu.studentId}).`, 'success');
  }

  function openStudentInPhotoStudio(uid) {
    const stu = window.BSEBStudio.state.students.find((x) => x.uid === uid);
    if (!stu) return;
    window.BSEBStudio.Navigation.navigateTo('photo-studio');
    const idInput = document.getElementById('photoQuickStudentId');
    const nameInput = document.getElementById('photoQuickStudentName');
    if (idInput) idInput.value = stu.studentId;
    if (nameInput) nameInput.value = stu.studentName;
    if (stu.originalPhotoFile) {
      loadPhotoFile(stu.originalPhotoFile, stu.uid);
    } else {
      editorState.linkedStudentUid = stu.uid;
      window.BSEBStudio.showToast(`Upload a photograph for ${stu.studentId} — ${stu.studentName}.`, 'info');
    }
  }

  function resetWorkspace() {
    if (editorState.originalPreviewUrl) URL.revokeObjectURL(editorState.originalPreviewUrl);
    editorState.sourceFile = null;
    editorState.sourceImg = null;
    editorState.originalPreviewUrl = null;
    editorState.aiCutoutCanvas = null;
    editorState.useAiCutout = false;
    editorState.zoom = 1;
    editorState.offsetX = 0;
    editorState.offsetY = 0;
    editorState.rotation = 0;
    editorState.lastExport = null;
    editorState.linkedStudentUid = null;
    const orig = document.getElementById('photoOriginalPreviewImg');
    const proc = document.getElementById('photoProcessedPreviewImg');
    if (orig) orig.removeAttribute('src');
    if (proc) proc.removeAttribute('src');
    const banner = document.getElementById('photoLinkedStudentBanner');
    if (banner) banner.style.display = 'none';
    enableControls(false);
    drawStage();
  }

  function initPhotoStudio() {
    const dropzone = document.getElementById('photoDropzone');
    const fileInput = document.getElementById('photoFileInput');

    if (dropzone && fileInput) {
      dropzone.addEventListener('click', () => fileInput.click());
      dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        if (e.dataTransfer.files && e.dataTransfer.files[0]) loadPhotoFile(e.dataTransfer.files[0]);
      });
      fileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files[0]) loadPhotoFile(e.target.files[0]);
        e.target.value = '';
      });
    }

    // Zoom & Rotate sliders
    const zoomRange = document.getElementById('photoZoomRange');
    if (zoomRange) {
      zoomRange.addEventListener('input', () => {
        editorState.zoom = parseInt(zoomRange.value, 10) / 100;
        syncControlInputs();
        drawStage();
      });
    }

    const rotateRange = document.getElementById('photoRotateRange');
    if (rotateRange) {
      rotateRange.addEventListener('input', () => {
        editorState.rotation = parseInt(rotateRange.value, 10);
        syncControlInputs();
        drawStage();
      });
    }

    document.getElementById('btnPhotoRotLeft')?.addEventListener('click', () => {
      editorState.rotation = ((editorState.rotation - 90 + 540) % 360) - 180;
      syncControlInputs(); drawStage();
    });
    document.getElementById('btnPhotoRotRight')?.addEventListener('click', () => {
      editorState.rotation = ((editorState.rotation + 90 + 540) % 360) - 180;
      syncControlInputs(); drawStage();
    });

    // Face guides toggle
    const guidesCheck = document.getElementById('photoToggleGuides');
    if (guidesCheck) {
      guidesCheck.addEventListener('change', () => {
        editorState.showGuides = guidesCheck.checked;
        drawStage();
      });
    }

    // Background option buttons
    document.querySelectorAll('.bg-option-btn[data-photo-bg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.bg-option-btn[data-photo-bg]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        editorState.bgMode = btn.getAttribute('data-photo-bg');
        drawStage();
      });
    });

    const customColorInput = document.getElementById('photoCustomBgColor');
    if (customColorInput) {
      customColorInput.addEventListener('input', () => {
        editorState.customColor = customColorInput.value;
        editorState.bgMode = 'custom';
        document.querySelectorAll('.bg-option-btn[data-photo-bg]').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-photo-bg') === 'custom');
        });
        drawStage();
      });
    }

    // Action buttons
    document.getElementById('btnPhotoAiRemoveBg')?.addEventListener('click', runAiBgRemoval);
    document.getElementById('btnPhotoAutoCrop')?.addEventListener('click', () => applyAutoCenter(true));
    document.getElementById('btnPhotoResetEdit')?.addEventListener('click', () => {
      editorState.zoom = 1; editorState.offsetX = 0; editorState.offsetY = 0; editorState.rotation = 0;
      editorState.useAiCutout = false;
      syncControlInputs(); drawStage();
      window.BSEBStudio.showToast('Reset photo crop and restored original background.', 'info');
    });
    document.getElementById('btnPhotoDownload')?.addEventListener('click', downloadCurrentPhoto);
    document.getElementById('btnPhotoSaveStudent')?.addEventListener('click', saveToStudentManager);

    // Canvas drag-to-reposition (mouse & touch)
    const canvas = document.getElementById('photoEditorCanvas');
    if (canvas) {
      const startDrag = (clientX, clientY) => {
        if (!editorState.sourceImg) return;
        isDragging = true;
        dragStartX = clientX;
        dragStartY = clientY;
        startOffsetX = editorState.offsetX;
        startOffsetY = editorState.offsetY;
      };
      const moveDrag = (clientX, clientY) => {
        if (!isDragging) return;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / Math.max(1, rect.width);
        const scaleY = canvas.height / Math.max(1, rect.height);
        editorState.offsetX = Math.round(startOffsetX + (clientX - dragStartX) * scaleX);
        editorState.offsetY = Math.round(startOffsetY + (clientY - dragStartY) * scaleY);
        drawStage();
      };
      const endDrag = () => { isDragging = false; };

      canvas.addEventListener('mousedown', (e) => startDrag(e.clientX, e.clientY));
      window.addEventListener('mousemove', (e) => moveDrag(e.clientX, e.clientY));
      window.addEventListener('mouseup', endDrag);

      canvas.addEventListener('touchstart', (e) => {
        if (e.touches[0]) startDrag(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: true });
      canvas.addEventListener('touchmove', (e) => {
        if (isDragging && e.touches[0]) {
          e.preventDefault();
          moveDrag(e.touches[0].clientX, e.touches[0].clientY);
        }
      }, { passive: false });
      canvas.addEventListener('touchend', endDrag);
    }

    window.addEventListener('studio:settings-changed', () => {
      updateSpecDisplay();
      drawStage();
    });

    updateSpecDisplay();
    enableControls(false);
    drawStage();
  }

  window.BSEBStudio = window.BSEBStudio || {};
  window.BSEBStudio.PhotoStudio = {
    init: initPhotoStudio,
    openStudentInPhotoStudio,
    resetWorkspace
  };
})();
