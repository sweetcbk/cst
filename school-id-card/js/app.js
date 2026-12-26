/**
 * app.js
 * Main Application Controller for Computer Science Teacher IDCard Pro — School ID Card Generator & Bulk Printing Portal.
 * Coordinates IndexedDB storage, Excel import/validation, Photo Manager, Local Photo Editor,
 * 6-Theme Live Designer, Bulk Generator, Vector CR80 PDF & A4 Duplex Print Sheet Generator.
 */

(function () {
  'use strict';

  const VIEW_TITLES = {
    'dashboard': 'Dashboard',
    'school-profile': 'School Profile & Branding',
    'excel-upload': 'Excel Upload & Embedded Photo Extractor',
    'students': 'Student Management',
    'photos': 'Student Photos & Local Editor',
    'designer': 'ID Card Designer (6 Themes)',
    'bulk-generate': 'Bulk ID Card Generator',
    'pdf-printing': 'PDF Download & A4 Duplex Printing',
    'backup': 'Backup & Restore',
    'settings': 'Settings & Privacy'
  };

  const FIELD_TOGGLES = [
    { key: 'fatherName', label: "Father's Name" },
    { key: 'motherName', label: "Mother's Name" },
    { key: 'dob', label: 'Date of Birth' },
    { key: 'gender', label: 'Gender' },
    { key: 'bloodGroup', label: 'Blood Group' },
    { key: 'rollNo', label: 'Roll Number' },
    { key: 'mobile', label: 'Mobile Number' },
    { key: 'address', label: 'Address (Back)' },
    { key: 'emergencyContact', label: 'Emergency Contact' },
    { key: 'session', label: 'Academic Session' },
    { key: 'validity', label: 'Card Validity' },
    { key: 'signature', label: 'Principal Signature' },
    { key: 'stamp', label: 'School Stamp' },
    { key: 'motto', label: 'School Motto' }
  ];

  // Global Application State
  const state = {
    activeView: 'dashboard',
    students: [],
    unmatchedPhotos: [],
    selectedIds: new Set(),
    assets: { logo: '', signature: '', stamp: '' },
    settings: PortalStorage.loadSettings(),
    // Temporary Excel staging state
    excelParsed: null,
    excelMapping: null,
    excelPreviewRecords: [],
    excelUnmatchedImages: [],
    // Preview & Printing state
    previewStudentId: '',
    a4PreviewSide: 'front',
    singleReplaceTargetId: '',
    generationCancelled: false
  };

  let photoEditor = null;

  // ---- DOM Helper ----
  const $ = (id) => document.getElementById(id);

  function showToast(message, type = 'info') {
    const container = $('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 3600);
  }

  function escHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function persistSettings() {
    PortalStorage.saveSettings(state.settings);
  }

  // ---- Navigation ----
  function switchView(viewId) {
    if (!VIEW_TITLES[viewId]) return;
    state.activeView = viewId;
    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewId}`);
    });
    document.querySelectorAll('#sidebarNav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewId);
    });
    $('pageHeading').textContent = VIEW_TITLES[viewId];
    closeMobileSidebar();

    // Refresh view-specific dynamic content
    if (viewId === 'dashboard') renderDashboard();
    if (viewId === 'students') renderStudentTable();
    if (viewId === 'photos') renderPhotoSection();
    if (viewId === 'designer') renderDesignerView();
    if (viewId === 'bulk-generate') renderBulkView();
    if (viewId === 'pdf-printing') renderPdfPrintView();
    if (viewId === 'backup') updateStorageEstimate();
  }

  function closeMobileSidebar() {
    $('sidebar').classList.remove('open');
    $('sidebarOverlay').classList.remove('open');
  }

  // ---- Dashboard & Global Stats ----
  function getUniqueClasses() {
    return Array.from(new Set(state.students.map((s) => String(s.className || '').trim()).filter(Boolean))).sort();
  }

  function getUniqueSections(classFilter = '') {
    return Array.from(new Set(
      state.students
        .filter((s) => !classFilter || String(s.className || '').trim() === classFilter)
        .map((s) => String(s.section || '').trim())
        .filter(Boolean)
    )).sort();
  }

  function getSampleOrFirstStudent() {
    if (state.students.length > 0) {
      const found = state.students.find((s) => s.id === state.previewStudentId);
      return found || state.students[0];
    }
    return {
      id: 'sample',
      admissionNo: 'ADM2026001',
      studentName: 'Aarav Kumar Sharma',
      fatherName: 'Rajesh Kumar Sharma',
      motherName: 'Sunita Sharma',
      dob: '2012-04-15',
      gender: 'Male',
      className: 'VIII',
      section: 'A',
      rollNo: '01',
      bloodGroup: 'B+',
      mobile: '9000000001',
      address: 'House No. 12, Sample Colony, Demo City',
      emergencyContact: '9000000009',
      photo: ''
    };
  }

  function updateAllCounters() {
    const total = state.students.length;
    const withPhoto = state.students.filter((s) => Boolean(s.photo)).length;
    const missingPhoto = total - withPhoto;
    const selected = state.selectedIds.size;
    const ready = state.students.filter((s) => Boolean(s.admissionNo && s.studentName && s.photo)).length;

    $('statTotalStudents').textContent = total;
    $('statPhotosUploaded').textContent = withPhoto;
    $('statMissingPhotos').textContent = missingPhoto;
    $('statSelectedStudents').textContent = selected;
    $('statCardsReady').textContent = ready;
    $('statTotalDesigns').textContent = IDCardDesigner.THEMES.length;

    $('navStudentCount').textContent = total;
    $('navMissingPhotoCount').textContent = missingPhoto;
    $('selectedCountBadge').textContent = `${selected} Selected`;

    $('photoStatMatched').textContent = withPhoto;
    $('photoStatUnmatched').textContent = state.unmatchedPhotos.length;
    $('photoStatMissing').textContent = missingPhoto;
  }

  function renderDashboard() {
    updateAllCounters();
    const stu = getSampleOrFirstStudent();
    $('dashboardLivePreview').innerHTML = IDCardDesigner.renderCardHTML(
      'front',
      stu,
      state.settings.schoolProfile,
      state.assets,
      state.settings.designConfig
    );
  }

  // ---- School Profile ----
  function populateSchoolProfileForm() {
    const sp = state.settings.schoolProfile;
    $('spSchoolName').value = sp.schoolName || '';
    $('spAcademicSession').value = sp.academicSession || '';
    $('spSchoolAddress').value = sp.schoolAddress || '';
    $('spUdiseCode').value = sp.udiseCode || '';
    $('spPhone').value = sp.phone || '';
    $('spEmail').value = sp.email || '';
    $('spWebsite').value = sp.website || '';
    $('spPrincipalName').value = sp.principalName || '';
    $('spValidity').value = sp.validity || '';
    $('spEmergency').value = sp.emergencyContact || '';
    $('spMotto').value = sp.motto || '';
    $('spFooterText').value = sp.footerText || '';
    $('spSchoolRules').value = (sp.schoolRules || []).join('\n');
    $('spLostCardText').value = sp.lostCardText || '';
    renderSchoolAssetPreviews();
  }

  function renderSchoolAssetPreviews() {
    $('previewSchoolLogo').src = state.assets.logo || './assets/logos/default-school-crest.svg';
    if (state.assets.signature) {
      $('previewSchoolSig').src = state.assets.signature;
      $('previewSchoolSig').style.display = 'block';
      $('sigPlaceholderTxt').style.display = 'none';
    } else {
      $('previewSchoolSig').style.display = 'none';
      $('sigPlaceholderTxt').style.display = 'block';
    }
    if (state.assets.stamp) {
      $('previewSchoolStamp').src = state.assets.stamp;
      $('previewSchoolStamp').style.display = 'block';
      $('stampPlaceholderTxt').style.display = 'none';
    } else {
      $('previewSchoolStamp').style.display = 'none';
      $('stampPlaceholderTxt').style.display = 'block';
    }
  }

  async function handleSchoolAssetUpload(file, assetKey) {
    if (!file) return;
    try {
      const processed = await PhotoManager.processImageFile(file, 480, 0.94);
      state.assets[assetKey] = processed.dataUrl;
      await PortalStorage.saveAsset(assetKey, processed.dataUrl);
      renderSchoolAssetPreviews();
      renderDashboard();
      showToast(`School ${assetKey} saved locally.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // ---- Excel Upload, Mapping, Inline Validation & Import ----
  async function handleExcelFileSelected(file) {
    if (!file) return;
    try {
      showToast(`Reading ${file.name} locally...`, 'info');
      const parsed = await ExcelEngine.parseExcelFile(file);
      state.excelParsed = parsed;
      state.excelMapping = Object.assign({}, parsed.mapping);
      renderExcelMappingUI();
      rebuildExcelPreview();
      $('excelWorkflowContainer').hidden = false;
      showToast(`Parsed ${parsed.dataRows.length} rows from "${parsed.sheetName}".`, 'success');
    } catch (err) {
      showToast(`Excel Error: ${err.message}`, 'error');
    }
  }

  function renderExcelMappingUI() {
    const parsed = state.excelParsed;
    if (!parsed) return;
    const extStats = parsed.imageExtraction.stats;
    $('excelFileSummaryText').textContent =
      `File: ${parsed.fileName} | Sheet: ${parsed.sheetName} | Data Rows: ${parsed.dataRows.length} | Embedded Images Found: ${extStats.totalMedia} (${extStats.matchedByRow} matched by row)`;

    const warnBox = $('excelExtractionWarnings');
    const warnings = parsed.imageExtraction.warnings || [];
    warnBox.innerHTML = warnings.map((w) => `<div class="alert alert-warning">${escHtml(w)}</div>`).join('');

    const grid = $('columnMappingGrid');
    grid.innerHTML = ExcelEngine.TEMPLATE_COLUMNS.map((col) => {
      const currentIdx = state.excelMapping[col.key] ?? -1;
      const options = [`<option value="-1">-- Not Mapped --</option>`]
        .concat(parsed.headers.map((h, idx) =>
          `<option value="${idx}" ${idx === currentIdx ? 'selected' : ''}>Col ${String.fromCharCode(65 + (idx % 26))}: ${escHtml(h)}</option>`
        )).join('');
      return `
        <div class="form-group">
          <label>${escHtml(col.label)} ${col.required ? '<span style="color:var(--danger)">*</span>' : ''}</label>
          <select class="select excel-map-select" data-key="${col.key}">${options}</select>
        </div>
      `;
    }).join('');
  }

  function rebuildExcelPreview() {
    if (!state.excelParsed) return;
    const built = ExcelEngine.buildValidatedRecords(state.excelParsed, state.excelMapping, state.students);
    state.excelPreviewRecords = built.records;
    state.excelUnmatchedImages = built.unmatchedImages;
    renderExcelPreviewTable(built.summary);
  }

  function renderExcelPreviewTable(summary) {
    $('excelValidationSummary').textContent =
      `Total: ${summary.totalRows} | Valid: ${summary.validRows} | Errors: ${summary.errorRows} | Warnings: ${summary.warningRows} | Embedded Photos Matched: ${summary.embeddedPhotosMatched}`;

    const tbody = $('excelPreviewTableBody');
    tbody.innerHTML = state.excelPreviewRecords.map((rec, idx) => {
      const rowCls = rec.errors.length > 0 ? 'row-error' : (rec.warnings.length > 0 ? 'row-warning' : '');
      const statusHtml = rec.errors.length > 0
        ? `<span class="badge badge-danger">${escHtml(rec.errors.join('; '))}</span>`
        : (rec.warnings.length > 0
          ? `<span class="badge badge-warning">${escHtml(rec.warnings.join('; '))}</span>`
          : `<span class="badge badge-success">Ready</span>`);
      const photoCell = rec.photo
        ? `<img src="${rec.photo}" class="table-thumb" alt="Extracted" title="${escHtml(rec.photoSource)}" />`
        : `<span class="card-subtitle">None</span>`;
      return `
        <tr class="${rowCls}" data-idx="${idx}">
          <td>${rec.excelRowNumber}</td>
          <td>${photoCell}</td>
          <td><input class="input btn-sm excel-inline-edit" data-idx="${idx}" data-field="admissionNo" value="${escHtml(rec.admissionNo)}" style="min-width:110px;" /></td>
          <td><input class="input btn-sm excel-inline-edit" data-idx="${idx}" data-field="studentName" value="${escHtml(rec.studentName)}" style="min-width:140px;" /></td>
          <td><input class="input btn-sm excel-inline-edit" data-idx="${idx}" data-field="fatherName" value="${escHtml(rec.fatherName)}" style="min-width:120px;" /></td>
          <td><input class="input btn-sm excel-inline-edit" data-idx="${idx}" data-field="dob" value="${escHtml(rec.dob)}" style="min-width:105px;" /></td>
          <td><input class="input btn-sm excel-inline-edit" data-idx="${idx}" data-field="className" value="${escHtml(rec.className)}" style="min-width:64px;" /></td>
          <td><input class="input btn-sm excel-inline-edit" data-idx="${idx}" data-field="section" value="${escHtml(rec.section)}" style="min-width:52px;" /></td>
          <td><input class="input btn-sm excel-inline-edit" data-idx="${idx}" data-field="rollNo" value="${escHtml(rec.rollNo)}" style="min-width:56px;" /></td>
          <td><input class="input btn-sm excel-inline-edit" data-idx="${idx}" data-field="bloodGroup" value="${escHtml(rec.bloodGroup)}" style="min-width:56px;" /></td>
          <td>${statusHtml}</td>
        </tr>
      `;
    }).join('');

    const unmatchedCard = $('excelUnmatchedCard');
    if (state.excelUnmatchedImages.length > 0) {
      unmatchedCard.hidden = false;
      $('excelUnmatchedGrid').innerHTML = state.excelUnmatchedImages.map((img) => `
        <div class="photo-card">
          <div class="photo-card-img-wrap"><img src="${img.dataUrl}" alt="${escHtml(img.filename)}" /></div>
          <div class="photo-card-body">
            <div class="photo-card-title">${escHtml(img.filename)}</div>
            <div class="photo-card-meta">${escHtml(img.reason)}</div>
          </div>
        </div>
      `).join('');
    } else {
      unmatchedCard.hidden = true;
    }
  }

  async function confirmExcelImport() {
    const validRecords = state.excelPreviewRecords.filter((r) => r.errors.length === 0);
    if (validRecords.length === 0) {
      showToast('No valid rows to import. Please fix highlighted errors first.', 'error');
      return;
    }

    const existingByAdm = new Map();
    for (const s of state.students) {
      existingByAdm.set(String(s.admissionNo || '').trim().toLowerCase(), s);
    }

    const toSave = [];
    for (const rec of validRecords) {
      const key = String(rec.admissionNo).trim().toLowerCase();
      const existing = existingByAdm.get(key);
      const stu = {
        id: existing ? existing.id : PortalStorage.generateId('stu'),
        admissionNo: rec.admissionNo,
        studentName: rec.studentName,
        fatherName: rec.fatherName,
        motherName: rec.motherName,
        dob: rec.dob,
        gender: rec.gender,
        className: rec.className,
        section: rec.section,
        rollNo: rec.rollNo,
        bloodGroup: rec.bloodGroup,
        mobile: rec.mobile,
        address: rec.address,
        emergencyContact: rec.emergencyContact,
        photo: rec.photo || (existing ? existing.photo : '')
      };
      toSave.push(stu);
    }

    await PortalStorage.saveStudentsBulk(toSave);

    // Save any unmatched embedded Excel images to Unmatched Photos store
    for (const uImg of state.excelUnmatchedImages) {
      await PortalStorage.saveUnmatchedPhoto({
        id: PortalStorage.generateId('uphoto'),
        filename: uImg.filename,
        dataUrl: uImg.dataUrl,
        reason: uImg.reason
      });
    }

    await reloadFromDB();
    $('excelWorkflowContainer').hidden = true;
    $('excelFileInput').value = '';
    state.excelParsed = null;
    showToast(`Imported ${toSave.length} students successfully!`, 'success');
    switchView('students');
  }

  async function loadDemoStudentsDirectly() {
    const demoObjs = ExcelEngine.DEMO_STUDENTS.map((row) => ({
      id: PortalStorage.generateId('stu'),
      admissionNo: row[0],
      studentName: row[1],
      fatherName: row[2],
      motherName: row[3],
      dob: row[4],
      gender: row[5],
      className: row[6],
      section: row[7],
      rollNo: row[8],
      bloodGroup: row[9],
      mobile: row[10],
      address: row[11],
      emergencyContact: row[12],
      photo: ''
    }));
    await PortalStorage.saveStudentsBulk(demoObjs);
    await reloadFromDB();
    showToast('Loaded 8 demo students into local IndexedDB!', 'success');
    renderDashboard();
  }

  // ---- Student Management Table ----
  function populateFilterDropdowns() {
    const classes = getUniqueClasses();
    const classSel = $('filterClassSelect');
    const curCls = classSel.value;
    classSel.innerHTML = `<option value="">All Classes</option>` + classes.map((c) => `<option value="${escHtml(c)}" ${c === curCls ? 'selected' : ''}>Class ${escHtml(c)}</option>`).join('');

    const sections = getUniqueSections(classSel.value);
    const secSel = $('filterSectionSelect');
    const curSec = secSel.value;
    secSel.innerHTML = `<option value="">All Sections</option>` + sections.map((s) => `<option value="${escHtml(s)}" ${s === curSec ? 'selected' : ''}>Section ${escHtml(s)}</option>`).join('');
  }

  function getFilteredStudents() {
    const q = ($('studentSearchInput').value || '').trim().toLowerCase();
    const cls = $('filterClassSelect').value;
    const sec = $('filterSectionSelect').value;
    const sortBy = $('sortStudentsSelect').value;

    let list = state.students.filter((s) => {
      if (cls && String(s.className || '').trim() !== cls) return false;
      if (sec && String(s.section || '').trim() !== sec) return false;
      if (q) {
        const hay = `${s.admissionNo} ${s.studentName} ${s.fatherName} ${s.className} ${s.section} ${s.mobile}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => String(a[sortBy] || '').localeCompare(String(b[sortBy] || ''), undefined, { numeric: true }));
    return list;
  }

  function renderStudentTable() {
    populateFilterDropdowns();
    const list = getFilteredStudents();
    const tbody = $('studentTableBody');

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10"><div class="empty-state"><h4>No students found</h4><p>Upload an Excel sheet, load demo students from Dashboard, or click "+ Add Student".</p></div></td></tr>`;
      updateAllCounters();
      return;
    }

    tbody.innerHTML = list.map((s) => {
      const checked = state.selectedIds.has(s.id) ? 'checked' : '';
      const hasPhoto = Boolean(s.photo);
      const isReady = Boolean(s.admissionNo && s.studentName && hasPhoto);
      const thumb = hasPhoto
        ? `<img src="${s.photo}" class="table-thumb" alt="${escHtml(s.studentName)}" />`
        : `<div class="table-thumb" style="display:flex;align-items:center;justify-content:center;font-size:11px;color:#94a3b8;">No Img</div>`;
      return `
        <tr>
          <td><input type="checkbox" class="stu-row-chk" data-id="${s.id}" ${checked} /></td>
          <td>${thumb}</td>
          <td><strong>${escHtml(s.admissionNo)}</strong></td>
          <td>
            <div style="font-weight:600;color:var(--navy-900);">${escHtml(s.studentName)}</div>
            <div class="card-subtitle">${escHtml(s.fatherName || '')}</div>
          </td>
          <td>${escHtml(s.className)}</td>
          <td>${escHtml(s.section)}</td>
          <td>${escHtml(s.rollNo)}</td>
          <td>${hasPhoto ? '<span class="badge badge-success">Uploaded</span>' : '<span class="badge badge-warning">Missing</span>'}</td>
          <td>${isReady ? '<span class="badge badge-navy">Ready</span>' : '<span class="badge badge-warning">Needs Photo</span>'}</td>
          <td>
            <div class="btn-group" style="gap:5px;">
              <button class="btn btn-outline btn-sm act-edit-stu" data-id="${s.id}">Edit</button>
              <button class="btn btn-outline btn-sm act-photo-stu" data-id="${s.id}">${hasPhoto ? 'Edit Photo' : 'Add Photo'}</button>
              <button class="btn btn-outline btn-sm act-qr-stu" data-id="${s.id}" title="Download Student QR PNG">QR</button>
              <button class="btn btn-outline btn-sm act-pdf-stu" data-id="${s.id}">PDF</button>
              <button class="btn btn-ghost btn-sm act-del-stu" data-id="${s.id}" style="color:var(--danger);">✕</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    $('masterCheckbox').checked = list.length > 0 && list.every((s) => state.selectedIds.has(s.id));
    updateAllCounters();
  }

  function openStudentModal(student = null) {
    $('studentEditTitle').textContent = student ? `Edit Student — ${student.studentName}` : 'Add New Student';
    $('editStuId').value = student ? student.id : '';
    $('editAdmNo').value = student ? (student.admissionNo || '') : '';
    $('editStuName').value = student ? (student.studentName || '') : '';
    $('editFatherName').value = student ? (student.fatherName || '') : '';
    $('editMotherName').value = student ? (student.motherName || '') : '';
    $('editDob').value = student ? (student.dob || '') : '';
    $('editGender').value = student ? (student.gender || '') : '';
    $('editClass').value = student ? (student.className || '') : '';
    $('editSection').value = student ? (student.section || '') : '';
    $('editRollNo').value = student ? (student.rollNo || '') : '';
    $('editBloodGroup').value = student ? (student.bloodGroup || '') : '';
    $('editMobile').value = student ? (student.mobile || '') : '';
    $('editEmergency').value = student ? (student.emergencyContact || '') : '';
    $('editAddress').value = student ? (student.address || '') : '';
    $('studentEditModal').classList.add('open');
  }

  // ---- Photos & Local Photo Editor ----
  async function handleBulkPhotoUpload(files) {
    if (!files || files.length === 0) return;
    if (state.students.length === 0) {
      showToast('Please import or add students first so photos can auto-match.', 'warning');
    }
    const { matched, unmatched, skipped } = await PhotoManager.processBulkPhotos(
      files,
      state.students,
      state.settings.appSettings
    );

    if (matched.length > 0) {
      const updates = [];
      for (const m of matched) {
        const stu = state.students.find((s) => s.id === m.studentId);
        if (stu) {
          stu.photo = m.dataUrl;
          updates.push(stu);
        }
      }
      await PortalStorage.saveStudentsBulk(updates);
    }

    for (const u of unmatched) {
      await PortalStorage.saveUnmatchedPhoto(u);
    }

    await reloadFromDB();
    renderPhotoSection();

    let msg = `Matched ${matched.length} photo(s)`;
    if (unmatched.length > 0) msg += `, ${unmatched.length} unmatched (assign manually below)`;
    if (skipped.length > 0) msg += `, ${skipped.length} skipped`;
    showToast(msg, matched.length > 0 ? 'success' : 'warning');
  }

  function renderPhotoSection() {
    updateAllCounters();

    // Unmatched photos card
    const unmatchedCard = $('unmatchedPhotosCard');
    if (state.unmatchedPhotos.length > 0) {
      unmatchedCard.hidden = false;
      const studentOptions = `<option value="">-- Assign to Student --</option>` +
        state.students.map((s) => `<option value="${s.id}">${escHtml(s.admissionNo)} — ${escHtml(s.studentName)} (${escHtml(s.className)})</option>`).join('');

      $('unmatchedPhotosGrid').innerHTML = state.unmatchedPhotos.map((u) => `
        <div class="photo-card">
          <div class="photo-card-img-wrap"><img src="${u.dataUrl}" alt="${escHtml(u.filename)}" /></div>
          <div class="photo-card-body">
            <div class="photo-card-title" title="${escHtml(u.filename)}">${escHtml(u.filename)}</div>
            <select class="select btn-sm unmatched-assign-select" data-uid="${u.id}">${studentOptions}</select>
            <div class="btn-group" style="gap:6px;">
              <button class="btn btn-primary btn-sm act-assign-unmatched" data-uid="${u.id}" style="flex:1;">Assign</button>
              <button class="btn btn-ghost btn-sm act-del-unmatched" data-uid="${u.id}" style="color:var(--danger);">✕</button>
            </div>
          </div>
        </div>
      `).join('');
    } else {
      unmatchedCard.hidden = true;
    }

    // Student photo roster
    const filter = $('photoFilterSelect').value;
    const filtered = state.students.filter((s) => {
      if (filter === 'missing') return !s.photo;
      if (filter === 'present') return Boolean(s.photo);
      return true;
    });

    const grid = $('studentPhotosGrid');
    if (filtered.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><h4>No students in this filter</h4></div>`;
      return;
    }

    grid.innerHTML = filtered.map((s) => {
      const hasPhoto = Boolean(s.photo);
      return `
        <div class="photo-card">
          <div class="photo-card-img-wrap">
            ${hasPhoto
              ? `<img src="${s.photo}" alt="${escHtml(s.studentName)}" />`
              : `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:12px;flex-direction:column;gap:4px;"><span>⚠️</span><span>Missing Photo</span></div>`}
          </div>
          <div class="photo-card-body">
            <div class="photo-card-title">${escHtml(s.studentName)}</div>
            <div class="photo-card-meta">${escHtml(s.admissionNo)} • Class ${escHtml(s.className)} ${escHtml(s.section)}</div>
            <div class="btn-group" style="gap:6px;margin-top:4px;">
              <button class="btn btn-outline btn-sm act-replace-photo" data-id="${s.id}" style="flex:1;">${hasPhoto ? 'Replace' : 'Upload'}</button>
              ${hasPhoto ? `<button class="btn btn-primary btn-sm act-open-editor" data-id="${s.id}" style="flex:1;">Edit / BG</button>` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function openPhotoEditorForStudent(studentId) {
    const stu = state.students.find((s) => s.id === studentId);
    if (!stu) return;
    if (!stu.photo) {
      state.singleReplaceTargetId = studentId;
      $('singlePhotoReplaceInput').click();
      return;
    }
    photoEditor.open(stu.photo, `${stu.studentName} (${stu.admissionNo})`, async (editedDataUrl) => {
      stu.photo = editedDataUrl;
      await PortalStorage.saveStudent(stu);
      await reloadFromDB();
      if (state.activeView === 'photos') renderPhotoSection();
      if (state.activeView === 'students') renderStudentTable();
      if (state.activeView === 'designer') renderLiveCardPreview();
      showToast(`Saved edited photo for ${stu.studentName}.`, 'success');
    });
  }

  // ---- ID Card Designer ----
  function renderDesignerView() {
    const cfg = state.settings.designConfig;

    // 6-Theme Gallery
    $('themeGalleryGrid').innerHTML = IDCardDesigner.THEMES.map((t) => {
      const swatchStyle = t.id === 'premium-gradient'
        ? `background:linear-gradient(120deg,${t.primary},${t.secondary},${t.accent})`
        : (t.id === 'minimal-white'
          ? `background:#ffffff;border-top:4px solid ${t.accent}`
          : `background:linear-gradient(125deg,${t.primary} 62%,${t.secondary} 62.2%);border-bottom:3px solid ${t.accent}`);
      return `
        <button class="theme-thumb-card ${cfg.themeId === t.id ? 'active' : ''}" data-theme="${t.id}">
          <div class="theme-mini-swatch" style="${swatchStyle}"></div>
          <div class="theme-thumb-name">${escHtml(t.name)}</div>
          <div class="theme-thumb-sub">${escHtml(t.subtitle)}</div>
        </button>
      `;
    }).join('');

    // Orientation buttons
    $('orientLandscapeBtn').classList.toggle('btn-navy', cfg.orientation === 'landscape');
    $('orientLandscapeBtn').classList.toggle('btn-outline', cfg.orientation !== 'landscape');
    $('orientPortraitBtn').classList.toggle('btn-navy', cfg.orientation === 'portrait');
    $('orientPortraitBtn').classList.toggle('btn-outline', cfg.orientation !== 'portrait');

    // Colors
    $('customColorsToggle').checked = Boolean(cfg.customColors.enabled);
    $('customColorsPanel').hidden = !cfg.customColors.enabled;
    const pal = IDCardDesigner.resolvePalette(cfg);
    $('colorPrimaryInput').value = pal.primary;
    $('colorSecondaryInput').value = pal.secondary;
    $('colorAccentInput').value = pal.accent;
    $('colorTextInput').value = pal.text;

    // Sliders
    $('fontScaleRange').value = cfg.fontScale;
    $('fontScaleVal').textContent = `${Math.round(cfg.fontScale * 100)}%`;
    $('logoSizeRange').value = cfg.logoSize;
    $('logoSizeVal').textContent = `${cfg.logoSize}px`;
    $('photoShapeSelect').value = cfg.photoShape;
    $('photoOffsetRange').value = cfg.photoOffsetY;
    $('photoOffsetVal').textContent = `${cfg.photoOffsetY}px`;

    // Field Toggles
    $('fieldTogglesGrid').innerHTML = FIELD_TOGGLES.map((f) => `
      <label class="checkbox-label">
        <input type="checkbox" class="field-vis-chk" data-key="${f.key}" ${cfg.visibleFields[f.key] !== false ? 'checked' : ''} />
        <span>${escHtml(f.label)}</span>
      </label>
    `).join('');

    // QR Code Controls
    const qrCfg = cfg.qrConfig || PortalStorage.DEFAULT_DESIGN_CONFIG.qrConfig;
    $('qrEnabledToggle').checked = Boolean(qrCfg.enabled);
    $('qrControlsPanel').hidden = !qrCfg.enabled;
    $('qrPlacementSelect').value = qrCfg.placement || 'back';
    $('qrPositionSelect').value = qrCfg.position || 'bottom-right';
    $('qrSizeRange').value = qrCfg.sizeMm || 16;
    $('qrSizeVal').textContent = `${qrCfg.sizeMm || 16}mm`;
    $('qrEcSelect').value = qrCfg.errorCorrection || 'L';

    // Preview student selector
    const sel = $('previewStudentSelect');
    if (state.students.length > 0) {
      if (!state.previewStudentId || !state.students.some((s) => s.id === state.previewStudentId)) {
        state.previewStudentId = state.students[0].id;
      }
      sel.innerHTML = state.students.map((s) =>
        `<option value="${s.id}" ${s.id === state.previewStudentId ? 'selected' : ''}>${escHtml(s.admissionNo)} — ${escHtml(s.studentName)}</option>`
      ).join('');
    } else {
      sel.innerHTML = `<option value="sample">Sample Student Preview</option>`;
    }

    renderLiveCardPreview();
  }

  function renderLiveCardPreview() {
    const stu = getSampleOrFirstStudent();
    $('livePreviewFront').innerHTML = IDCardDesigner.renderCardHTML('front', stu, state.settings.schoolProfile, state.assets, state.settings.designConfig);
    $('livePreviewBack').innerHTML = IDCardDesigner.renderCardHTML('back', stu, state.settings.schoolProfile, state.assets, state.settings.designConfig);
    const payloadBox = $('qrPayloadPreviewBox');
    if (payloadBox && typeof QRCodeEngine !== 'undefined') {
      payloadBox.textContent = QRCodeEngine.buildStudentQrPayload(stu, state.settings.schoolProfile);
    }
  }

  // ---- Bulk Generation ----
  function populateScopeDropdowns() {
    const classes = getUniqueClasses();
    const classOpts = classes.length
      ? classes.map((c) => `<option value="${escHtml(c)}">Class ${escHtml(c)}</option>`).join('')
      : `<option value="">No classes</option>`;

    ['bulkClassSelect', 'cr80ClassSelect'].forEach((id) => {
      const el = $(id);
      if (el) {
        const prev = el.value;
        el.innerHTML = classOpts;
        if (prev && classes.includes(prev)) el.value = prev;
      }
    });

    const updateSecSelect = (clsId, secId) => {
      const clsVal = $(clsId)?.value || '';
      const secs = getUniqueSections(clsVal);
      const el = $(secId);
      if (el) {
        el.innerHTML = secs.length
          ? secs.map((s) => `<option value="${escHtml(s)}">Section ${escHtml(s)}</option>`).join('')
          : `<option value="">No sections</option>`;
      }
    };
    updateSecSelect('bulkClassSelect', 'bulkSectionSelect');
    updateSecSelect('cr80ClassSelect', 'cr80SectionSelect');

    const indSel = $('bulkIndividualSelect');
    if (indSel) {
      indSel.innerHTML = state.students.length
        ? state.students.map((s) => `<option value="${s.id}">${escHtml(s.admissionNo)} — ${escHtml(s.studentName)}</option>`).join('')
        : `<option value="">No students imported</option>`;
    }
  }

  function resolveStudentsForScope(scope, classVal, sectionVal, individualId) {
    if (scope === 'all') return state.students.slice();
    if (scope === 'selected') return state.students.filter((s) => state.selectedIds.has(s.id));
    if (scope === 'class') return state.students.filter((s) => String(s.className || '').trim() === classVal);
    if (scope === 'section') return state.students.filter((s) => String(s.className || '').trim() === classVal && String(s.section || '').trim() === sectionVal);
    if (scope === 'individual') return state.students.filter((s) => s.id === individualId);
    return [];
  }

  function renderBulkView() {
    populateScopeDropdowns();
    const scope = $('bulkScopeSelect').value;
    $('bulkClassWrap').hidden = !(scope === 'class' || scope === 'section');
    $('bulkSectionWrap').hidden = scope !== 'section';
    $('bulkIndividualWrap').hidden = scope !== 'individual';

    const matched = resolveStudentsForScope(
      scope,
      $('bulkClassSelect').value,
      $('bulkSectionSelect').value,
      $('bulkIndividualSelect').value
    );
    $('bulkTargetCountBadge').textContent = `${matched.length} Student(s) Matched`;
  }

  function generateBulkLivePreview() {
    const scope = $('bulkScopeSelect').value;
    const sideMode = $('bulkSideModeSelect').value;
    const list = resolveStudentsForScope(
      scope,
      $('bulkClassSelect').value,
      $('bulkSectionSelect').value,
      $('bulkIndividualSelect').value
    );
    const grid = $('bulkCardsPreviewGrid');
    if (list.length === 0) {
      grid.innerHTML = `<div class="empty-state"><h4>No students matched this scope</h4><p>Import students or select records in Student Management.</p></div>`;
      $('bulkPreviewStatusText').textContent = '0 cards generated';
      return;
    }

    const previewCap = 24;
    const shown = list.slice(0, previewCap);
    grid.innerHTML = shown.map((stu) => {
      const front = (sideMode === 'front' || sideMode === 'both')
        ? IDCardDesigner.renderCardHTML('front', stu, state.settings.schoolProfile, state.assets, state.settings.designConfig)
        : '';
      const back = (sideMode === 'back' || sideMode === 'both')
        ? IDCardDesigner.renderCardHTML('back', stu, state.settings.schoolProfile, state.assets, state.settings.designConfig)
        : '';
      return `
        <div style="background:#f8fafc;border:1px solid var(--border);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px;align-items:center;">
          <div style="font-size:12px;font-weight:700;color:var(--navy-900);">${escHtml(stu.admissionNo)} — ${escHtml(stu.studentName)}</div>
          <div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:center;">${front}${back}</div>
        </div>
      `;
    }).join('');

    $('bulkPreviewStatusText').textContent = list.length > previewCap
      ? `Showing first ${previewCap} of ${list.length} students in live preview (PDF export includes all ${list.length}).`
      : `Generated live front & back cards for ${list.length} student(s).`;
  }

  // ---- PDF & A4 Printing ----
  function renderPdfPrintView() {
    populateScopeDropdowns();
    const pc = state.settings.printConfig;
    $('a4ColsInput').value = pc.cols;
    $('a4RowsInput').value = pc.rows;
    $('a4MarginInput').value = pc.marginMm;
    $('a4GapXInput').value = pc.gapXmm;
    $('a4GapYInput').value = pc.gapYmm;
    $('a4SideModeSelect').value = pc.sideMode;
    $('a4DuplexFlipSelect').value = pc.duplexFlip;
    $('a4CropMarksChk').checked = Boolean(pc.cropMarks);
    $('a4CutGuidesChk').checked = Boolean(pc.cutGuides);
    refreshA4Preview();
  }

  function readPrintConfigFromInputs() {
    const pc = state.settings.printConfig;
    pc.cols = Math.max(1, Number($('a4ColsInput').value) || 2);
    pc.rows = Math.max(1, Number($('a4RowsInput').value) || 5);
    pc.marginMm = Math.max(3, Number($('a4MarginInput').value) || 8);
    pc.gapXmm = Math.max(0, Number($('a4GapXInput').value) || 6);
    pc.gapYmm = Math.max(0, Number($('a4GapYInput').value) || 4);
    pc.sideMode = $('a4SideModeSelect').value;
    pc.duplexFlip = $('a4DuplexFlipSelect').value;
    pc.cropMarks = $('a4CropMarksChk').checked;
    pc.cutGuides = $('a4CutGuidesChk').checked;
    persistSettings();
    return pc;
  }

  function refreshA4Preview() {
    const pc = readPrintConfigFromInputs();
    const list = resolveStudentsForScope(
      $('a4ScopeSelect').value,
      $('cr80ClassSelect').value,
      $('cr80SectionSelect').value,
      ''
    );
    const grid = PDFGenerator.renderA4PreviewCanvas(
      $('a4PreviewCanvas'),
      list,
      state.settings.designConfig,
      pc,
      state.a4PreviewSide
    );
    if (grid) {
      $('a4GridInfoText').textContent =
        `Layout: ${grid.cols} cols × ${grid.rows} rows = ${grid.cardsPerPage} CR80 cards/A4 page (max fit: ${grid.maxCols}×${grid.maxRows}) • Centered margins: X=${grid.startX.toFixed(1)}mm, Y=${grid.startY.toFixed(1)}mm for exact duplex alignment.`;
    }
    $('a4PrevFrontBtn').classList.toggle('btn-navy', state.a4PreviewSide === 'front');
    $('a4PrevFrontBtn').classList.toggle('btn-outline', state.a4PreviewSide !== 'front');
    $('a4PrevBackBtn').classList.toggle('btn-navy', state.a4PreviewSide === 'back');
    $('a4PrevBackBtn').classList.toggle('btn-outline', state.a4PreviewSide !== 'back');
  }

  async function runWithProgressModal(title, taskFn) {
    state.generationCancelled = false;
    $('progressModalTitle').textContent = title;
    $('progressModalMessage').textContent = 'Starting...';
    $('progressModalFill').style.width = '5%';
    $('progressModalCount').textContent = '';
    $('progressModal').classList.add('open');

    try {
      const res = await taskFn(
        (cur, tot, msg) => {
          const pct = tot > 0 ? Math.round((cur / tot) * 100) : 50;
          $('progressModalMessage').textContent = msg;
          $('progressModalFill').style.width = `${pct}%`;
          $('progressModalCount').textContent = `${cur} / ${tot} (${pct}%)`;
        },
        () => state.generationCancelled
      );
      $('progressModal').classList.remove('open');
      if (res && res.cancelled) {
        showToast('PDF generation cancelled.', 'warning');
      } else if (res && res.filename) {
        showToast(`Downloaded ${res.filename}`, 'success');
      }
    } catch (err) {
      $('progressModal').classList.remove('open');
      showToast(`PDF Error: ${err.message}`, 'error');
    }
  }

  async function triggerCR80Download(students, sideMode, label = 'Bulk') {
    if (!students || students.length === 0) {
      showToast('No students matched for PDF download.', 'warning');
      return;
    }
    const safeLabel = String(label).replace(/[^a-z0-9_-]/gi, '_');
    const filename = `ID_Cards_CR80_${safeLabel}_${sideMode}_${students.length}.pdf`;
    await runWithProgressModal('Generating High-Resolution CR80 PDF', (onProgress, isCancelled) =>
      PDFGenerator.generateCR80Pdf(students, state.settings.schoolProfile, state.assets, state.settings.designConfig, {
        sideMode,
        filename,
        onProgress,
        isCancelled
      })
    );
  }

  async function triggerA4Download(students) {
    if (!students || students.length === 0) {
      showToast('No students matched for A4 Print Sheet.', 'warning');
      return;
    }
    const pc = readPrintConfigFromInputs();
    await runWithProgressModal('Generating A4 Duplex Print Sheet PDF', (onProgress, isCancelled) =>
      PDFGenerator.generateA4PrintSheetPdf(students, state.settings.schoolProfile, state.assets, state.settings.designConfig, pc, {
        onProgress,
        isCancelled
      })
    );
  }

  // ---- Backup & Settings ----
  async function updateStorageEstimate() {
    const est = await PortalStorage.estimateStorageUsage();
    const el = $('storageEstimateText');
    if (est && est.quotaBytes > 0) {
      const usedMb = (est.usageBytes / (1024 * 1024)).toFixed(2);
      const quotaMb = Math.round(est.quotaBytes / (1024 * 1024));
      el.textContent = `Local IndexedDB usage: ~${usedMb} MB used of ${quotaMb} MB available browser quota.`;
    } else {
      el.textContent = `Students stored locally: ${state.students.length}`;
    }
  }

  function populateAppSettingsForm() {
    const s = state.settings.appSettings;
    $('setMaxPhotoDim').value = String(s.maxPhotoDim || 720);
    $('setImageQuality').value = String(s.imageQuality || 0.92);
    $('setBgModelPath').value = s.bgRemovalPublicPath || '';
  }

  // ---- Reload Data From IndexedDB ----
  async function reloadFromDB() {
    const [students, assets, unmatched] = await Promise.all([
      PortalStorage.getAllStudents(),
      PortalStorage.getAllAssets(),
      PortalStorage.getUnmatchedPhotos()
    ]);
    state.students = students;
    state.assets = Object.assign({ logo: '', signature: '', stamp: '' }, assets);
    state.unmatchedPhotos = unmatched;

    // Prune stale selected IDs
    const validIds = new Set(students.map((s) => s.id));
    for (const id of Array.from(state.selectedIds)) {
      if (!validIds.has(id)) state.selectedIds.delete(id);
    }
    updateAllCounters();
  }

  // ---- Event Wiring ----
  function bindEvents() {
    // Sidebar navigation
    $('sidebarNav').addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-item');
      if (btn && btn.dataset.view) switchView(btn.dataset.view);
    });

    document.body.addEventListener('click', (e) => {
      const gotoBtn = e.target.closest('[data-goto]');
      if (gotoBtn) switchView(gotoBtn.dataset.goto);
    });

    $('menuToggleBtn').addEventListener('click', () => {
      $('sidebar').classList.toggle('open');
      $('sidebarOverlay').classList.toggle('open');
    });
    $('sidebarOverlay').addEventListener('click', closeMobileSidebar);

    $('topbarQuickPdfBtn').addEventListener('click', () => switchView('pdf-printing'));

    // Dashboard actions
    $('dashDownloadDemoBtn').addEventListener('click', () => {
      try {
        const f = ExcelEngine.downloadExcelTemplate(true);
        showToast(`Downloaded ${f}`, 'success');
      } catch (err) { showToast(err.message, 'error'); }
    });
    $('dashLoadSampleInAppBtn').addEventListener('click', loadDemoStudentsDirectly);

    // School Profile
    $('inputSchoolLogo').addEventListener('change', (e) => handleSchoolAssetUpload(e.target.files[0], 'logo'));
    $('inputSchoolSig').addEventListener('change', (e) => handleSchoolAssetUpload(e.target.files[0], 'signature'));
    $('inputSchoolStamp').addEventListener('change', (e) => handleSchoolAssetUpload(e.target.files[0], 'stamp'));

    $('clearSchoolLogoBtn').addEventListener('click', async () => {
      state.assets.logo = '';
      await PortalStorage.saveAsset('logo', null);
      renderSchoolAssetPreviews();
      showToast('School logo reset to default crest.', 'info');
    });
    $('clearSchoolSigBtn').addEventListener('click', async () => {
      state.assets.signature = '';
      await PortalStorage.saveAsset('signature', null);
      renderSchoolAssetPreviews();
      showToast('Principal signature cleared.', 'info');
    });
    $('clearSchoolStampBtn').addEventListener('click', async () => {
      state.assets.stamp = '';
      await PortalStorage.saveAsset('stamp', null);
      renderSchoolAssetPreviews();
      showToast('School stamp cleared.', 'info');
    });

    $('schoolProfileForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.settings.schoolProfile = {
        schoolName: $('spSchoolName').value.trim(),
        academicSession: $('spAcademicSession').value.trim(),
        schoolAddress: $('spSchoolAddress').value.trim(),
        udiseCode: $('spUdiseCode').value.trim(),
        phone: $('spPhone').value.trim(),
        email: $('spEmail').value.trim(),
        website: $('spWebsite').value.trim(),
        principalName: $('spPrincipalName').value.trim(),
        validity: $('spValidity').value.trim(),
        emergencyContact: $('spEmergency').value.trim(),
        motto: $('spMotto').value.trim(),
        footerText: $('spFooterText').value.trim(),
        schoolRules: $('spSchoolRules').value.split('\n').map((r) => r.trim()).filter(Boolean),
        lostCardText: $('spLostCardText').value.trim()
      };
      persistSettings();
      renderDashboard();
      showToast('School profile saved locally! All ID cards updated.', 'success');
    });

    $('resetSchoolProfileBtn').addEventListener('click', () => {
      state.settings.schoolProfile = Object.assign({}, PortalStorage.DEFAULT_SCHOOL_PROFILE);
      persistSettings();
      populateSchoolProfileForm();
      showToast('School profile reset to defaults.', 'info');
    });

    // Excel Upload
    $('btnDownloadBlankTemplate').addEventListener('click', () => {
      try {
        const f = ExcelEngine.downloadExcelTemplate(false);
        showToast(`Downloaded blank template: ${f}`, 'success');
      } catch (err) { showToast(err.message, 'error'); }
    });
    $('btnDownloadDemoTemplate').addEventListener('click', () => {
      try {
        const f = ExcelEngine.downloadExcelTemplate(true);
        showToast(`Downloaded demo student Excel: ${f}`, 'success');
      } catch (err) { showToast(err.message, 'error'); }
    });

    const excelDz = $('excelDropzone');
    excelDz.addEventListener('click', () => $('excelFileInput').click());
    excelDz.addEventListener('dragover', (e) => { e.preventDefault(); excelDz.classList.add('dragover'); });
    excelDz.addEventListener('dragleave', () => excelDz.classList.remove('dragover'));
    excelDz.addEventListener('drop', (e) => {
      e.preventDefault();
      excelDz.classList.remove('dragover');
      if (e.dataTransfer.files[0]) handleExcelFileSelected(e.dataTransfer.files[0]);
    });
    $('excelFileInput').addEventListener('change', (e) => {
      if (e.target.files[0]) handleExcelFileSelected(e.target.files[0]);
    });

    $('reapplyMappingBtn').addEventListener('click', () => {
      document.querySelectorAll('.excel-map-select').forEach((sel) => {
        state.excelMapping[sel.dataset.key] = parseInt(sel.value, 10);
      });
      rebuildExcelPreview();
      showToast('Column mapping updated.', 'info');
    });

    $('excelPreviewTableBody').addEventListener('change', (e) => {
      const inp = e.target.closest('.excel-inline-edit');
      if (!inp) return;
      const idx = parseInt(inp.dataset.idx, 10);
      const field = inp.dataset.field;
      if (state.excelPreviewRecords[idx]) {
        state.excelPreviewRecords[idx][field] = inp.value.trim();
        const summary = ExcelEngine.revalidateRecords(state.excelPreviewRecords, state.students);
        renderExcelPreviewTable(summary);
      }
    });

    $('cancelExcelImportBtn').addEventListener('click', () => {
      $('excelWorkflowContainer').hidden = true;
      $('excelFileInput').value = '';
      state.excelParsed = null;
    });
    $('confirmExcelImportBtn').addEventListener('click', confirmExcelImport);

    // Student Management
    ['studentSearchInput', 'filterClassSelect', 'filterSectionSelect', 'sortStudentsSelect'].forEach((id) => {
      $(id).addEventListener('input', renderStudentTable);
      $(id).addEventListener('change', renderStudentTable);
    });

    $('masterCheckbox').addEventListener('change', (e) => {
      const list = getFilteredStudents();
      if (e.target.checked) list.forEach((s) => state.selectedIds.add(s.id));
      else list.forEach((s) => state.selectedIds.delete(s.id));
      renderStudentTable();
    });

    $('selectAllFilteredBtn').addEventListener('click', () => {
      getFilteredStudents().forEach((s) => state.selectedIds.add(s.id));
      renderStudentTable();
    });
    $('selectClassBtn').addEventListener('click', () => {
      const cls = $('filterClassSelect').value;
      if (!cls) { showToast('Choose a Class in the filter dropdown first.', 'warning'); return; }
      state.students.filter((s) => String(s.className || '').trim() === cls).forEach((s) => state.selectedIds.add(s.id));
      renderStudentTable();
      showToast(`Selected entire Class ${cls}.`, 'info');
    });
    $('selectSectionBtn').addEventListener('click', () => {
      const cls = $('filterClassSelect').value;
      const sec = $('filterSectionSelect').value;
      if (!sec) { showToast('Choose a Section in the filter dropdown first.', 'warning'); return; }
      state.students
        .filter((s) => (!cls || String(s.className || '').trim() === cls) && String(s.section || '').trim() === sec)
        .forEach((s) => state.selectedIds.add(s.id));
      renderStudentTable();
      showToast(`Selected Section ${sec}.`, 'info');
    });
    $('clearSelectionBtn').addEventListener('click', () => {
      state.selectedIds.clear();
      renderStudentTable();
    });

    $('deleteSelectedStudentsBtn').addEventListener('click', async () => {
      if (state.selectedIds.size === 0) { showToast('No students selected.', 'warning'); return; }
      if (!confirm(`Delete ${state.selectedIds.size} selected student record(s)?`)) return;
      for (const id of Array.from(state.selectedIds)) {
        await PortalStorage.deleteStudent(id);
      }
      state.selectedIds.clear();
      await reloadFromDB();
      renderStudentTable();
      showToast('Selected students deleted.', 'info');
    });

    $('studentTableBody').addEventListener('click', async (e) => {
      const chk = e.target.closest('.stu-row-chk');
      if (chk) {
        if (chk.checked) state.selectedIds.add(chk.dataset.id);
        else state.selectedIds.delete(chk.dataset.id);
        updateAllCounters();
        return;
      }
      const editBtn = e.target.closest('.act-edit-stu');
      if (editBtn) {
        const stu = state.students.find((s) => s.id === editBtn.dataset.id);
        if (stu) openStudentModal(stu);
        return;
      }
      const photoBtn = e.target.closest('.act-photo-stu');
      if (photoBtn) {
        openPhotoEditorForStudent(photoBtn.dataset.id);
        return;
      }
      const qrBtn = e.target.closest('.act-qr-stu');
      if (qrBtn) {
        const stu = state.students.find((s) => s.id === qrBtn.dataset.id);
        if (stu) {
          try {
            const fname = QRCodeEngine.downloadSingleQrPng(stu, state.settings.schoolProfile, {
              errorCorrection: state.settings.designConfig.qrConfig?.errorCorrection || 'L'
            });
            showToast(`Downloaded QR PNG: ${fname}`, 'success');
          } catch (err) { showToast(`QR Error: ${err.message}`, 'error'); }
        }
        return;
      }
      const pdfBtn = e.target.closest('.act-pdf-stu');
      if (pdfBtn) {
        const stu = state.students.find((s) => s.id === pdfBtn.dataset.id);
        if (stu) triggerCR80Download([stu], 'both', stu.admissionNo || stu.studentName);
        return;
      }
      const delBtn = e.target.closest('.act-del-stu');
      if (delBtn) {
        if (!confirm('Delete this student record?')) return;
        await PortalStorage.deleteStudent(delBtn.dataset.id);
        await reloadFromDB();
        renderStudentTable();
        showToast('Student deleted.', 'info');
      }
    });

    $('addSingleStudentBtn').addEventListener('click', () => openStudentModal(null));
    $('closeStudentModalBtn').addEventListener('click', () => $('studentEditModal').classList.remove('open'));
    $('cancelStudentModalBtn').addEventListener('click', () => $('studentEditModal').classList.remove('open'));

    $('studentEditForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('editStuId').value || PortalStorage.generateId('stu');
      const existing = state.students.find((s) => s.id === id);
      const record = {
        id,
        admissionNo: $('editAdmNo').value.trim(),
        studentName: $('editStuName').value.trim(),
        fatherName: $('editFatherName').value.trim(),
        motherName: $('editMotherName').value.trim(),
        dob: $('editDob').value,
        gender: $('editGender').value,
        className: $('editClass').value.trim(),
        section: $('editSection').value.trim(),
        rollNo: $('editRollNo').value.trim(),
        bloodGroup: $('editBloodGroup').value.trim().toUpperCase(),
        mobile: $('editMobile').value.trim(),
        emergencyContact: $('editEmergency').value.trim(),
        address: $('editAddress').value.trim(),
        photo: existing ? existing.photo : ''
      };
      await PortalStorage.saveStudent(record);
      await reloadFromDB();
      $('studentEditModal').classList.remove('open');
      renderStudentTable();
      showToast(`Saved ${record.studentName}.`, 'success');
    });

    // Photos Section
    const photoDz = $('bulkPhotoDropzone');
    photoDz.addEventListener('click', () => $('bulkPhotoInput').click());
    photoDz.addEventListener('dragover', (e) => { e.preventDefault(); photoDz.classList.add('dragover'); });
    photoDz.addEventListener('dragleave', () => photoDz.classList.remove('dragover'));
    photoDz.addEventListener('drop', (e) => {
      e.preventDefault();
      photoDz.classList.remove('dragover');
      handleBulkPhotoUpload(e.dataTransfer.files);
    });
    $('bulkPhotoInput').addEventListener('change', (e) => {
      handleBulkPhotoUpload(e.target.files);
      e.target.value = '';
    });

    $('photoFilterSelect').addEventListener('change', renderPhotoSection);

    $('clearUnmatchedBtn').addEventListener('click', async () => {
      await PortalStorage.clearUnmatchedPhotos();
      await reloadFromDB();
      renderPhotoSection();
      showToast('Cleared unmatched photos.', 'info');
    });

    $('unmatchedPhotosGrid').addEventListener('click', async (e) => {
      const assignBtn = e.target.closest('.act-assign-unmatched');
      if (assignBtn) {
        const uid = assignBtn.dataset.uid;
        const select = $('unmatchedPhotosGrid').querySelector(`.unmatched-assign-select[data-uid="${uid}"]`);
        const stuId = select ? select.value : '';
        if (!stuId) { showToast('Select a student from the dropdown first.', 'warning'); return; }
        const up = state.unmatchedPhotos.find((x) => x.id === uid);
        const stu = state.students.find((s) => s.id === stuId);
        if (up && stu) {
          stu.photo = up.dataUrl;
          await PortalStorage.saveStudent(stu);
          await PortalStorage.deleteUnmatchedPhoto(uid);
          await reloadFromDB();
          renderPhotoSection();
          showToast(`Assigned photo to ${stu.studentName}.`, 'success');
        }
        return;
      }
      const delBtn = e.target.closest('.act-del-unmatched');
      if (delBtn) {
        await PortalStorage.deleteUnmatchedPhoto(delBtn.dataset.uid);
        await reloadFromDB();
        renderPhotoSection();
      }
    });

    $('studentPhotosGrid').addEventListener('click', (e) => {
      const repBtn = e.target.closest('.act-replace-photo');
      if (repBtn) {
        state.singleReplaceTargetId = repBtn.dataset.id;
        $('singlePhotoReplaceInput').click();
        return;
      }
      const edBtn = e.target.closest('.act-open-editor');
      if (edBtn) openPhotoEditorForStudent(edBtn.dataset.id);
    });

    $('singlePhotoReplaceInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file || !state.singleReplaceTargetId) return;
      const stu = state.students.find((s) => s.id === state.singleReplaceTargetId);
      if (!stu) return;
      try {
        const processed = await PhotoManager.processImageFile(
          file,
          state.settings.appSettings.maxPhotoDim,
          state.settings.appSettings.imageQuality
        );
        stu.photo = processed.dataUrl;
        await PortalStorage.saveStudent(stu);
        await reloadFromDB();
        if (state.activeView === 'photos') renderPhotoSection();
        if (state.activeView === 'students') renderStudentTable();
        showToast(`Photo updated for ${stu.studentName}.`, 'success');
      } catch (err) { showToast(err.message, 'error'); }
    });

    // Local Photo Editor Modal
    photoEditor = new BackgroundRemovalEngine.LocalPhotoEditor({
      modal: $('photoEditorModal'),
      image: $('editorCropperImage'),
      previewCanvas: $('editorPreviewCanvas'),
      studentLabel: $('editorStudentLabel'),
      statusBar: $('editorStatusBar'),
      statusText: $('editorStatusText'),
      progressWrap: $('editorProgressWrap'),
      progressFill: $('editorProgressFill'),
      fineRotateInput: $('edFineRotateRange'),
      fineRotateValue: $('edFineRotateVal'),
      customColorInput: $('edCustomBgColor'),
      bgSwatches: document.querySelectorAll('.bg-swatch-btn'),
      aspectBtns: document.querySelectorAll('[data-aspect]')
    });

    $('closePhotoEditorBtn').addEventListener('click', () => photoEditor.close());
    $('cancelPhotoEditorBtn').addEventListener('click', () => photoEditor.close());
    $('savePhotoEditorBtn').addEventListener('click', () => photoEditor.save());
    $('edZoomInBtn').addEventListener('click', () => photoEditor.zoom(0.12));
    $('edZoomOutBtn').addEventListener('click', () => photoEditor.zoom(-0.12));
    $('edRotLeftBtn').addEventListener('click', () => photoEditor.rotateStep(-90));
    $('edRotRightBtn').addEventListener('click', () => photoEditor.rotateStep(90));
    $('edFlipBtn').addEventListener('click', () => photoEditor.flipHorizontal());
    $('edResetBtn').addEventListener('click', () => photoEditor.reset());
    $('edFineRotateRange').addEventListener('input', (e) => photoEditor.setFineRotation(e.target.value));
    $('edAiRemoveBgBtn').addEventListener('click', () =>
      photoEditor.runAiBackgroundRemoval(state.settings.appSettings.bgRemovalPublicPath)
    );
    $('edOfflineRemoveBgBtn').addEventListener('click', () => photoEditor.runOfflineBackdropRemoval());
    document.querySelectorAll('.bg-swatch-btn').forEach((btn) => {
      btn.addEventListener('click', () => photoEditor.setBgColor(btn.dataset.bg));
    });
    $('edCustomBgColor').addEventListener('input', (e) => photoEditor.setBgColor(e.target.value));
    document.querySelectorAll('[data-aspect]').forEach((btn) => {
      btn.addEventListener('click', () => photoEditor.setAspect(btn.dataset.aspect));
    });

    // ID Card Designer Controls
    $('themeGalleryGrid').addEventListener('click', (e) => {
      const card = e.target.closest('.theme-thumb-card');
      if (!card) return;
      state.settings.designConfig.themeId = card.dataset.theme;
      state.settings.designConfig.customColors.enabled = false;
      persistSettings();
      renderDesignerView();
    });

    ['orientLandscapeBtn', 'orientPortraitBtn'].forEach((id) => {
      $(id).addEventListener('click', (e) => {
        state.settings.designConfig.orientation = e.currentTarget.dataset.orient;
        // Adjust default A4 cols/rows neatly for orientation
        if (state.settings.designConfig.orientation === 'portrait') {
          state.settings.printConfig.cols = 3;
          state.settings.printConfig.rows = 3;
        } else {
          state.settings.printConfig.cols = 2;
          state.settings.printConfig.rows = 5;
        }
        persistSettings();
        renderDesignerView();
      });
    });

    $('customColorsToggle').addEventListener('change', (e) => {
      state.settings.designConfig.customColors.enabled = e.target.checked;
      $('customColorsPanel').hidden = !e.target.checked;
      persistSettings();
      renderLiveCardPreview();
    });

    [
      ['colorPrimaryInput', 'primary'],
      ['colorSecondaryInput', 'secondary'],
      ['colorAccentInput', 'accent'],
      ['colorTextInput', 'text']
    ].forEach(([id, prop]) => {
      $(id).addEventListener('input', (e) => {
        state.settings.designConfig.customColors[prop] = e.target.value;
        persistSettings();
        renderLiveCardPreview();
      });
    });

    $('fontScaleRange').addEventListener('input', (e) => {
      state.settings.designConfig.fontScale = parseFloat(e.target.value);
      $('fontScaleVal').textContent = `${Math.round(state.settings.designConfig.fontScale * 100)}%`;
      persistSettings();
      renderLiveCardPreview();
    });

    $('logoSizeRange').addEventListener('input', (e) => {
      state.settings.designConfig.logoSize = parseInt(e.target.value, 10);
      $('logoSizeVal').textContent = `${state.settings.designConfig.logoSize}px`;
      persistSettings();
      renderLiveCardPreview();
    });

    $('photoShapeSelect').addEventListener('change', (e) => {
      state.settings.designConfig.photoShape = e.target.value;
      persistSettings();
      renderLiveCardPreview();
    });

    $('photoOffsetRange').addEventListener('input', (e) => {
      state.settings.designConfig.photoOffsetY = parseInt(e.target.value, 10);
      $('photoOffsetVal').textContent = `${state.settings.designConfig.photoOffsetY}px`;
      persistSettings();
      renderLiveCardPreview();
    });

    $('fieldTogglesGrid').addEventListener('change', (e) => {
      const chk = e.target.closest('.field-vis-chk');
      if (!chk) return;
      state.settings.designConfig.visibleFields[chk.dataset.key] = chk.checked;
      persistSettings();
      renderLiveCardPreview();
    });

    $('previewStudentSelect').addEventListener('change', (e) => {
      state.previewStudentId = e.target.value;
      renderLiveCardPreview();
    });

    $('prevPreviewStudentBtn').addEventListener('click', () => {
      if (state.students.length === 0) return;
      const idx = state.students.findIndex((s) => s.id === state.previewStudentId);
      const nextIdx = (idx - 1 + state.students.length) % state.students.length;
      state.previewStudentId = state.students[nextIdx].id;
      $('previewStudentSelect').value = state.previewStudentId;
      renderLiveCardPreview();
    });

    $('nextPreviewStudentBtn').addEventListener('click', () => {
      if (state.students.length === 0) return;
      const idx = state.students.findIndex((s) => s.id === state.previewStudentId);
      const nextIdx = (idx + 1) % state.students.length;
      state.previewStudentId = state.students[nextIdx].id;
      $('previewStudentSelect').value = state.previewStudentId;
      renderLiveCardPreview();
    });

    // Embedded QR Code Controls
    $('qrEnabledToggle').addEventListener('change', (e) => {
      state.settings.designConfig.qrConfig.enabled = e.target.checked;
      $('qrControlsPanel').hidden = !e.target.checked;
      persistSettings();
      renderLiveCardPreview();
    });
    $('qrPlacementSelect').addEventListener('change', (e) => {
      state.settings.designConfig.qrConfig.placement = e.target.value;
      persistSettings();
      renderLiveCardPreview();
    });
    $('qrPositionSelect').addEventListener('change', (e) => {
      state.settings.designConfig.qrConfig.position = e.target.value;
      persistSettings();
      renderLiveCardPreview();
    });
    $('qrSizeRange').addEventListener('input', (e) => {
      state.settings.designConfig.qrConfig.sizeMm = parseInt(e.target.value, 10);
      $('qrSizeVal').textContent = `${state.settings.designConfig.qrConfig.sizeMm}mm`;
      persistSettings();
      renderLiveCardPreview();
    });
    $('qrEcSelect').addEventListener('change', (e) => {
      state.settings.designConfig.qrConfig.errorCorrection = e.target.value;
      persistSettings();
      renderLiveCardPreview();
    });

    $('designerDownloadQrPngBtn').addEventListener('click', () => {
      const stu = getSampleOrFirstStudent();
      try {
        const fname = QRCodeEngine.downloadSingleQrPng(stu, state.settings.schoolProfile, {
          errorCorrection: state.settings.designConfig.qrConfig?.errorCorrection || 'L'
        });
        showToast(`Downloaded QR PNG: ${fname}`, 'success');
      } catch (err) { showToast(`QR Error: ${err.message}`, 'error'); }
    });

    $('designerDownloadSinglePdfBtn').addEventListener('click', () => {
      const stu = getSampleOrFirstStudent();
      triggerCR80Download([stu], 'both', stu.admissionNo || 'Student');
    });

    // Bulk Generation Events
    ['bulkScopeSelect', 'bulkClassSelect', 'bulkSectionSelect', 'bulkIndividualSelect'].forEach((id) => {
      $(id).addEventListener('change', renderBulkView);
    });
    $('bulkPreviewBtn').addEventListener('click', generateBulkLivePreview);
    $('bulkDownloadCR80Btn').addEventListener('click', () => {
      const scope = $('bulkScopeSelect').value;
      const list = resolveStudentsForScope(scope, $('bulkClassSelect').value, $('bulkSectionSelect').value, $('bulkIndividualSelect').value);
      triggerCR80Download(list, $('bulkSideModeSelect').value, scope);
    });
    $('bulkDownloadA4Btn').addEventListener('click', () => {
      const scope = $('bulkScopeSelect').value;
      const list = resolveStudentsForScope(scope, $('bulkClassSelect').value, $('bulkSectionSelect').value, $('bulkIndividualSelect').value);
      triggerA4Download(list);
    });
    $('bulkDownloadQrZipBtn').addEventListener('click', () => {
      const scope = $('bulkScopeSelect').value;
      const list = resolveStudentsForScope(scope, $('bulkClassSelect').value, $('bulkSectionSelect').value, $('bulkIndividualSelect').value);
      if (list.length === 0) { showToast('No students matched for QR ZIP export.', 'warning'); return; }
      runWithProgressModal('Packaging Student QR Codes (.zip)', (onProgress, isCancelled) =>
        QRCodeEngine.downloadBulkQrZip(list, state.settings.schoolProfile, {
          errorCorrection: state.settings.designConfig.qrConfig?.errorCorrection || 'L',
          filename: `Student_QR_Codes_${scope}_${list.length}.zip`,
          onProgress,
          isCancelled
        })
      );
    });

    // PDF & A4 Printing Events
    $('cr80ClassSelect').addEventListener('change', () => {
      populateScopeDropdowns();
      refreshA4Preview();
    });
    $('dlPdfAllBtn').addEventListener('click', () => triggerCR80Download(state.students, $('cr80SideSelect').value, 'All'));
    $('dlPdfSelectedBtn').addEventListener('click', () =>
      triggerCR80Download(resolveStudentsForScope('selected'), $('cr80SideSelect').value, 'Selected')
    );
    $('dlPdfClassBtn').addEventListener('click', () => {
      const cls = $('cr80ClassSelect').value;
      triggerCR80Download(resolveStudentsForScope('class', cls), $('cr80SideSelect').value, `Class_${cls}`);
    });
    $('dlPdfSectionBtn').addEventListener('click', () => {
      const cls = $('cr80ClassSelect').value;
      const sec = $('cr80SectionSelect').value;
      triggerCR80Download(resolveStudentsForScope('section', cls, sec), $('cr80SideSelect').value, `Class_${cls}_Sec_${sec}`);
    });
    $('dlAllQrZipBtn').addEventListener('click', () => {
      if (state.students.length === 0) { showToast('No students imported for QR ZIP export.', 'warning'); return; }
      runWithProgressModal('Packaging All Student QR Codes (.zip)', (onProgress, isCancelled) =>
        QRCodeEngine.downloadBulkQrZip(state.students, state.settings.schoolProfile, {
          errorCorrection: state.settings.designConfig.qrConfig?.errorCorrection || 'L',
          filename: `All_Student_QR_Codes_${state.students.length}.zip`,
          onProgress,
          isCancelled
        })
      );
    });

    ['a4ScopeSelect', 'a4ColsInput', 'a4RowsInput', 'a4MarginInput', 'a4GapXInput', 'a4GapYInput', 'a4SideModeSelect', 'a4DuplexFlipSelect', 'a4CropMarksChk', 'a4CutGuidesChk'].forEach((id) => {
      $(id).addEventListener('input', refreshA4Preview);
      $(id).addEventListener('change', refreshA4Preview);
    });
    $('a4PrevFrontBtn').addEventListener('click', () => { state.a4PreviewSide = 'front'; refreshA4Preview(); });
    $('a4PrevBackBtn').addEventListener('click', () => { state.a4PreviewSide = 'back'; refreshA4Preview(); });
    $('downloadA4SheetBtn').addEventListener('click', () => {
      const list = resolveStudentsForScope($('a4ScopeSelect').value, $('cr80ClassSelect').value, $('cr80SectionSelect').value, '');
      triggerA4Download(list);
    });

    $('cancelGenerationBtn').addEventListener('click', () => {
      state.generationCancelled = true;
    });

    // Backup & Restore
    $('exportBackupBtn').addEventListener('click', async () => {
      try {
        const backup = await PortalStorage.exportFullBackup();
        const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `School_ID_Portal_Backup_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast(`Backup exported (${backup.students.length} students).`, 'success');
      } catch (err) { showToast(`Backup failed: ${err.message}`, 'error'); }
    });

    $('importBackupInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        const mode = $('restoreModeSelect').value;
        const res = await PortalStorage.importFullBackup(data, mode);
        state.settings = PortalStorage.loadSettings();
        await reloadFromDB();
        populateSchoolProfileForm();
        populateAppSettingsForm();
        renderDashboard();
        showToast(`Restored ${res.studentCount} students & settings successfully!`, 'success');
      } catch (err) { showToast(`Restore failed: ${err.message}`, 'error'); }
    });

    $('clearAllDataBtn').addEventListener('click', async () => {
      if (!confirm('Are you sure you want to permanently delete ALL students, photos, and settings from this browser?')) return;
      await PortalStorage.clearAllData();
      state.settings = PortalStorage.loadSettings();
      state.selectedIds.clear();
      await reloadFromDB();
      populateSchoolProfileForm();
      populateAppSettingsForm();
      renderDashboard();
      showToast('All local portal data cleared.', 'info');
    });

    // App Settings
    $('saveAppSettingsBtn').addEventListener('click', () => {
      state.settings.appSettings.maxPhotoDim = parseInt($('setMaxPhotoDim').value, 10) || 720;
      state.settings.appSettings.imageQuality = parseFloat($('setImageQuality').value) || 0.92;
      state.settings.appSettings.bgRemovalPublicPath = $('setBgModelPath').value.trim();
      persistSettings();
      showToast('Settings saved locally.', 'success');
    });
  }

  // ---- Boot Application ----
  async function init() {
    try {
      await PortalStorage.openDB();
      await reloadFromDB();
    } catch (err) {
      showToast(`Storage initialization warning: ${err.message}`, 'warning');
    }
    populateSchoolProfileForm();
    populateAppSettingsForm();
    bindEvents();
    renderDashboard();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
