/* ==========================================================================
   Computer Science Teacher Certificate Pro — Main Application Controller
   Official Portal: https://computerscienceteacher.in/certificate-pro/
   ========================================================================== */

(function () {
  'use strict';

  const SM = window.StudentManager;
  const EH = window.ExcelHandler;
  const CG = window.CertificateGenerator;
  const PE = window.PDFExport;

  const VIEW_META = {
    dashboard: { title: 'Dashboard Overview',       sub: 'Computer Science Teacher Certificate Pro — Bulk Student Certificate Portal' },
    upload:    { title: 'Excel & CSV Upload',        sub: 'Import student lists (.xlsx, .xls, .csv) locally in your browser' },
    students:  { title: 'Student Records',           sub: 'Search, validate, edit, select, and export corrected student data' },
    designer:  { title: 'Certificate Designer',      sub: 'Customize templates, fonts, Hindi/English text, borders, logos & signatures' },
    preview:   { title: 'Live Certificate Preview',  sub: 'Inspect exact A4 output across students before exporting or printing' },
    bulk:      { title: 'Bulk Certificate Generator',sub: 'Generate All, Selected, or Individual A4 PDF certificates in one click' },
    export:    { title: 'Download & Print Center',   sub: 'Print-ready A4 Portrait & Landscape PDF download and direct printing' }
  };

  let currentView = 'dashboard';
  let designerZoom = 56;
  let fullPreviewZoom = 72;
  let editingStudentId = null;
  let isBusy = false;
  let bulkSearchQuery = '';
  const activityLog = [];

  /* ==================== HELPERS ==================== */
  const $ = (id) => document.getElementById(id);

  function showToast(msg, type = 'info') {
    const container = $('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function addActivity(action, detail) {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    activityLog.unshift({ time, action, detail });
    if (activityLog.length > 15) activityLog.pop();
    renderActivityLog();
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Could not read image file.'));
      reader.readAsDataURL(file);
    });
  }

  /* ==================== NAVIGATION ==================== */
  function switchView(viewName) {
    if (!VIEW_META[viewName]) return;
    currentView = viewName;

    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === 'view-' + viewName);
    });
    document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });

    $('topbarTitle').textContent = VIEW_META[viewName].title;
    $('topbarSubtitle').textContent = VIEW_META[viewName].sub;

    closeMobileSidebar();

    if (viewName === 'designer' || viewName === 'preview') {
      renderAllPreviews();
    }
    if (viewName === 'bulk') {
      renderBulkTable();
    }
  }

  function closeMobileSidebar() {
    $('sidebar').classList.remove('open');
    $('sidebarOverlay').classList.remove('open');
  }

  /* ==================== STATS & SUMMARY SYNC ==================== */
  function renderStats() {
    const s = SM.getSummary();
    $('statTotalUploaded').textContent = s.total;
    $('statSelected').textContent = s.selected;
    $('statGenerated').textContent = s.generated;
    $('statDownloaded').textContent = s.downloaded;

    $('navBadgeStudents').textContent = s.total;
    $('navBadgeSelected').textContent = s.selected;

    // Update bulk & export counters
    const validCount = s.valid;
    const selValidCount = SM.getSelectedStudents(true).length;
    if ($('bulkAllCount')) $('bulkAllCount').textContent = validCount;
    if ($('bulkSelectedCount')) $('bulkSelectedCount').textContent = selValidCount;
    if ($('exportAllCount')) $('exportAllCount').textContent = validCount;
    if ($('exportSelectedCount')) $('exportSelectedCount').textContent = selValidCount;

    const cfg = CG.getDesign();
    const orientText = cfg.orientation === 'portrait'
      ? 'A4 Portrait (210 × 297 mm)'
      : 'A4 Landscape (297 × 210 mm)';
    if ($('exportOrientLabel')) $('exportOrientLabel').textContent = orientText;
    if ($('bulkOrientLabel')) $('bulkOrientLabel').textContent = orientText;
  }

  /* ==================== UPLOAD PREVIEW & VALIDATION ==================== */
  function renderUploadPreview() {
    const students = SM.getAllStudents();
    const box = $('uploadPreviewCard');
    if (!box) return;

    if (!students.length) {
      box.style.display = 'none';
      return;
    }

    box.style.display = 'block';
    const s = SM.getSummary();
    $('uploadValidationSummary').innerHTML = `
      <span><strong>Total Rows:</strong> ${s.total}</span>
      <span class="badge badge-valid">Valid: ${s.valid}</span>
      <span class="badge badge-invalid">Issues: ${s.invalid}</span>
      <span class="badge badge-dup">Duplicate Cert #: ${s.duplicates}</span>
      <span class="badge badge-hindi">Hindi Unicode Rows: ${s.hindiCount}</span>
    `;

    const tbody = $('uploadPreviewBody');
    const slice = students.slice(0, 12);
    tbody.innerHTML = slice.map((stu) => {
      const rowClass = stu.isDuplicateCert ? 'row-duplicate' : (!stu.isValid ? 'row-invalid' : '');
      const statusBadge = stu.isValid
        ? '<span class="badge badge-valid">Valid</span>'
        : `<span class="badge ${stu.isDuplicateCert ? 'badge-dup' : 'badge-invalid'}">${escapeHtml(stu.errors.join(', '))}</span>`;
      return `
        <tr class="${rowClass}">
          <td>${escapeHtml(stu.serialNumber)}</td>
          <td><strong>${escapeHtml(stu.studentName || '—')}</strong></td>
          <td>${escapeHtml(stu.fatherName || '—')}</td>
          <td>${escapeHtml(stu.className)} ${escapeHtml(stu.section)}</td>
          <td>${escapeHtml(stu.rollNumber || '—')}</td>
          <td><code>${escapeHtml(stu.certificateNumber || '—')}</code></td>
          <td>${statusBadge}</td>
        </tr>
      `;
    }).join('');

    $('uploadPreviewNote').textContent = students.length > 12
      ? `Showing first 12 of ${students.length} records. Open Student Records to view or edit all.`
      : `Showing all ${students.length} imported records.`;
  }

  /* ==================== STUDENT RECORDS TABLE ==================== */
  function renderStudentsTable() {
    const list = SM.getFilteredStudents();
    const summary = SM.getSummary();
    const tbody = $('studentsTableBody');

    $('recordsValidationBar').innerHTML = `
      <span><strong>Total:</strong> ${summary.total}</span>
      <span class="badge badge-valid">Valid: ${summary.valid}</span>
      <span class="badge badge-invalid">Invalid / Missing: ${summary.invalid}</span>
      <span class="badge badge-dup">Duplicate Cert #: ${summary.duplicates}</span>
      <span><strong>Selected:</strong> ${summary.selected}</span>
    `;

    if (!list.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="10" style="text-align:center; padding:32px; color:#64748b;">
            No student records found. Upload an Excel/CSV file or click <strong>Load Demo Students</strong>.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = list.map((stu) => {
      const checked = SM.isSelected(stu.id) ? 'checked' : '';
      const rowClass = stu.isDuplicateCert ? 'row-duplicate' : (!stu.isValid ? 'row-invalid' : '');
      const statusHtml = stu.isValid
        ? `<span class="badge badge-valid">Valid</span>${stu.hasHindi ? ' <span class="badge badge-hindi">हिन्दी</span>' : ''}`
        : `<span class="badge ${stu.isDuplicateCert ? 'badge-dup' : 'badge-invalid'}" title="${escapeHtml(stu.errors.join('; '))}">${escapeHtml(stu.errors[0])}</span>`;

      return `
        <tr class="${rowClass}">
          <td><input type="checkbox" class="stu-row-check" data-id="${stu.id}" ${checked} aria-label="Select ${escapeHtml(stu.studentName)}" /></td>
          <td>${escapeHtml(stu.serialNumber)}</td>
          <td>
            <strong>${escapeHtml(stu.studentName || '(Missing)')}</strong>
            <div style="font-size:0.74rem; color:#64748b;">${escapeHtml(stu.schoolName)}</div>
          </td>
          <td>${escapeHtml(stu.fatherName || '—')}</td>
          <td>${escapeHtml(stu.className)}${stu.section ? ' - ' + escapeHtml(stu.section) : ''}</td>
          <td>${escapeHtml(stu.rollNumber || '—')}</td>
          <td><code>${escapeHtml(stu.certificateNumber || '(Missing)')}</code></td>
          <td style="max-width:210px; font-size:0.78rem;">${escapeHtml(stu.achievement || '—')}</td>
          <td>${statusHtml}</td>
          <td>
            <div class="btn-group" style="gap:5px; flex-wrap:nowrap;">
              <button class="btn btn-outline btn-sm btn-stu-preview" data-id="${stu.id}" title="Preview Certificate">Preview</button>
              <button class="btn btn-primary btn-sm btn-stu-pdf" data-id="${stu.id}" title="Download Individual PDF">PDF</button>
              <button class="btn btn-outline btn-sm btn-stu-print" data-id="${stu.id}" title="Print Individual Certificate">Print</button>
              <button class="btn btn-outline btn-sm btn-stu-edit" data-id="${stu.id}" title="Edit Record">Edit</button>
              <button class="btn btn-danger-outline btn-sm btn-stu-del" data-id="${stu.id}" title="Delete Record">×</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  /* ==================== BULK SELECTION TABLE ==================== */
  function renderBulkTable() {
    const tbody = $('bulkTableBody');
    if (!tbody) return;
    const q = bulkSearchQuery.toLowerCase();
    const list = SM.getAllStudents().filter((s) => {
      if (!q) return true;
      return (
        s.studentName.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.certificateNumber.toLowerCase().includes(q)
      );
    });

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:#64748b;">No students loaded yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map((stu) => {
      const checked = SM.isSelected(stu.id) ? 'checked' : '';
      const status = stu.isValid
        ? '<span class="badge badge-valid">Ready</span>'
        : `<span class="badge badge-invalid">${escapeHtml(stu.errors[0])}</span>`;
      return `
        <tr class="${stu.isValid ? '' : 'row-invalid'}">
          <td><input type="checkbox" class="bulk-row-check" data-id="${stu.id}" ${checked} /></td>
          <td><strong>${escapeHtml(stu.studentName || '(Missing)')}</strong></td>
          <td>${escapeHtml(stu.className)} ${escapeHtml(stu.section)}</td>
          <td>${escapeHtml(stu.rollNumber || '—')}</td>
          <td><code>${escapeHtml(stu.certificateNumber || '—')}</code></td>
          <td>${status}</td>
          <td>
            <div class="btn-group" style="gap:6px;">
              <button class="btn btn-primary btn-sm btn-stu-pdf" data-id="${stu.id}">PDF</button>
              <button class="btn btn-outline btn-sm btn-stu-print" data-id="${stu.id}">Print</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  /* ==================== STUDENT DROPDOWNS & PREVIEWS ==================== */
  function renderStudentSelectors() {
    const students = SM.getAllStudents();
    const active = SM.getActiveStudent();
    const selectors = ['designerStudentSelect', 'previewStudentSelect', 'bulkIndividualSelect', 'exportIndividualSelect'];

    const optionsHtml = students.length
      ? students.map((s) => `<option value="${s.id}">${escapeHtml(s.studentName || 'Unnamed')} (${escapeHtml(s.certificateNumber || 'No Cert #')})</option>`).join('')
      : `<option value="">Demo Sample: ${escapeHtml(SM.DEMO_STUDENTS[0].studentName)}</option>`;

    selectors.forEach((id) => {
      const sel = $(id);
      if (!sel) return;
      sel.innerHTML = optionsHtml;
      if (active && students.length) {
        sel.value = active.id;
      }
    });
  }

  function renderAllPreviews() {
    const student = SM.getActiveStudent();
    CG.renderInto($('designerPreviewStage'), student, designerZoom);
    CG.renderInto($('fullPreviewStage'), student, fullPreviewZoom);

    const cfg = CG.getDesign();
    document.querySelectorAll('.orient-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.orient === cfg.orientation);
    });
    document.querySelectorAll('.template-card').forEach((card) => {
      card.classList.toggle('active', card.dataset.template === cfg.templateId);
    });
  }

  /* ==================== DESIGNER FORM SYNC ==================== */
  function syncDesignerControlsFromState() {
    const d = CG.getDesign();
    const setVal = (id, v) => { if ($(id)) $(id).value = v; };
    const setChk = (id, v) => { if ($(id)) $(id).checked = Boolean(v); };

    setVal('designTitle', d.title);
    setVal('designHeading', d.heading);
    setVal('designSchoolOverride', d.schoolNameOverride);
    setVal('designAchievementTpl', d.achievementTemplate);
    setVal('designIssueDate', d.issueDate);
    setVal('designPrincipalName', d.principalName);
    setVal('designPrincipalLabel', d.principalLabel);
    setVal('designTeacherName', d.teacherName);
    setVal('designTeacherLabel', d.teacherLabel);
    setVal('designStampLabel', d.stampLabel);

    setVal('designFontFamily', d.fontFamily);
    setVal('designNameFontFamily', d.nameFontFamily);
    setVal('designFontScale', d.fontScale);
    if ($('designFontScaleVal')) $('designFontScaleVal').textContent = d.fontScale + '%';
    setVal('designTextAlign', d.textAlign);

    setVal('designPrimaryColor', d.primaryColor);
    setVal('designAccentColor', d.accentColor);
    setVal('designTextColor', d.textColor);
    setVal('designBgColor', d.bgColor);
    setVal('designBorderStyle', d.borderStyle);
    setVal('designBgPattern', d.bgPattern);
    setVal('designWatermarkText', d.watermarkText);
    setVal('designWatermarkOpacity', Math.round(d.watermarkOpacity * 100));
    if ($('designWatermarkOpacityVal')) $('designWatermarkOpacityVal').textContent = Math.round(d.watermarkOpacity * 100) + '%';

    setChk('toggleSchoolLogo', d.showSchoolLogo);
    setChk('toggleUdise', d.showUdise);
    setChk('toggleFatherName', d.showFatherName);
    setChk('toggleMotherName', d.showMotherName);
    setChk('toggleClassSection', d.showClassSection);
    setChk('toggleRollNumber', d.showRollNumber);
    setChk('toggleDob', d.showDob);
    setChk('toggleCertNumber', d.showCertNumber);
    setChk('toggleSession', d.showSession);
    setChk('toggleIssueDate', d.showIssueDate);
    setChk('togglePrincipalSig', d.showPrincipalSig);
    setChk('toggleTeacherSig', d.showTeacherSig);
    setChk('toggleSchoolStamp', d.showSchoolStamp);
    setChk('toggleWatermark', d.showWatermark);
    setChk('toggleWatermarkLogo', d.watermarkUseLogo);
  }

  function renderTemplateCards() {
    const grid = $('templateGrid');
    if (!grid) return;
    const current = CG.getDesign().templateId;
    grid.innerHTML = Object.values(CG.TEMPLATES).map((t) => `
      <button type="button" class="template-card ${t.id === current ? 'active' : ''}" data-template="${t.id}">
        <div class="template-swatch" style="background:${t.swatch}"></div>
        <strong>${escapeHtml(t.name)}</strong>
        <span>${escapeHtml(t.tag)}</span>
      </button>
    `).join('');

    grid.querySelectorAll('.template-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        CG.applyTemplate(btn.dataset.template);
        syncDesignerControlsFromState();
        showToast(`Applied "${CG.TEMPLATES[btn.dataset.template].name}" template`, 'success');
      });
    });
  }

  function renderColumnSpecGrid() {
    const el = $('colSpecGrid');
    if (!el) return;
    el.innerHTML = EH.EXPECTED_COLUMNS.map((c) => `
      <div class="col-spec-item">
        <span class="col-letter">${c.col}</span>
        <span>${escapeHtml(c.header)} ${c.required ? '<span class="req-star" title="Required">*</span>' : ''}</span>
      </div>
    `).join('');
  }

  function renderActivityLog() {
    const list = $('exportActivityList');
    if (!list) return;
    if (!activityLog.length) {
      list.innerHTML = '<li style="color:#64748b; font-size:0.82rem;">No PDF exports or print jobs yet in this session.</li>';
      return;
    }
    list.innerHTML = activityLog.map((item) => `
      <li style="padding:7px 0; border-bottom:1px solid #e2e8f0; font-size:0.82rem;">
        <strong>${escapeHtml(item.action)}</strong> — ${escapeHtml(item.detail)}
        <span style="float:right; color:#64748b;">${item.time}</span>
      </li>
    `).join('');
  }

  /* ==================== PDF & PRINT RUNNERS ==================== */
  function setProgressUI(active, current, total, label) {
    const boxes = [$('bulkProgressBox'), $('exportProgressBox')];
    boxes.forEach((box) => {
      if (!box) return;
      box.classList.toggle('active', active);
      const fill = box.querySelector('.progress-bar-fill');
      const text = box.querySelector('.progress-status-text');
      const pct = total > 0 ? Math.round((current / total) * 100) : 0;
      if (fill) fill.style.width = pct + '%';
      if (text) text.textContent = label || `Generating ${current} of ${total}...`;
    });
  }

  async function runPDFBatch(students, label) {
    if (isBusy) {
      showToast('A PDF generation task is already running. Please wait.', 'warn');
      return;
    }
    if (!students || !students.length) {
      showToast('No valid students available for PDF export. Load demo students or upload an Excel file first.', 'warn');
      return;
    }

    isBusy = true;
    setProgressUI(true, 0, students.length, `Preparing ${students.length} A4 certificate(s)...`);

    try {
      const res = await PE.exportCertificatesPDF(students, {
        onProgress: (cur, tot, name) => {
          setProgressUI(true, cur, tot, `Rendering A4 page ${cur} of ${tot}: ${name}`);
        }
      });
      showToast(`Downloaded ${res.count} A4 certificate(s) → ${res.fileName}`, 'success');
      addActivity(`PDF Download (${label})`, `${res.count} page(s) — ${res.fileName}`);
    } catch (err) {
      console.error(err);
      showToast('PDF Export Error: ' + err.message, 'error');
    } finally {
      isBusy = false;
      setTimeout(() => setProgressUI(false, 0, 1, ''), 600);
    }
  }

  async function runPrintBatch(students, label) {
    if (!students || !students.length) {
      showToast('No valid students available to print.', 'warn');
      return;
    }
    try {
      addActivity(`Print Job (${label})`, `${students.length} A4 page(s)`);
      await PE.printCertificates(students);
    } catch (err) {
      console.error(err);
      showToast('Print Error: ' + err.message, 'error');
    }
  }

  /* ==================== STUDENT EDIT / ADD MODAL ==================== */
  function openStudentModal(studentId = null) {
    editingStudentId = studentId;
    const stu = studentId ? SM.getStudentById(studentId) : null;
    $('studentModalTitle').textContent = stu ? 'Edit Student Record' : 'Add New Student Record';

    const set = (id, val) => { $(id).value = val || ''; };
    set('editSerialNumber', stu ? stu.serialNumber : String(SM.getAllStudents().length + 1));
    set('editStudentName', stu ? stu.studentName : '');
    set('editFatherName', stu ? stu.fatherName : '');
    set('editMotherName', stu ? stu.motherName : '');
    set('editSchoolName', stu ? stu.schoolName : (SM.getAllStudents()[0]?.schoolName || ''));
    set('editUdiseCode', stu ? stu.udiseCode : (SM.getAllStudents()[0]?.udiseCode || ''));
    set('editClassName', stu ? stu.className : '');
    set('editSection', stu ? stu.section : '');
    set('editRollNumber', stu ? stu.rollNumber : '');
    set('editDob', stu ? stu.dob : '');
    set('editSession', stu ? stu.academicSession : '2026-27');
    set('editCertNumber', stu ? stu.certificateNumber : '');
    set('editAchievement', stu ? stu.achievement : '');

    $('studentModal').classList.add('open');
  }

  function closeStudentModal() {
    $('studentModal').classList.remove('open');
    editingStudentId = null;
  }

  function saveStudentModal(e) {
    e.preventDefault();
    const data = {
      serialNumber: $('editSerialNumber').value.trim(),
      studentName: $('editStudentName').value.trim(),
      fatherName: $('editFatherName').value.trim(),
      motherName: $('editMotherName').value.trim(),
      schoolName: $('editSchoolName').value.trim(),
      udiseCode: $('editUdiseCode').value.trim(),
      className: $('editClassName').value.trim(),
      section: $('editSection').value.trim(),
      rollNumber: $('editRollNumber').value.trim(),
      dob: $('editDob').value.trim(),
      academicSession: $('editSession').value.trim(),
      certificateNumber: $('editCertNumber').value.trim(),
      achievement: $('editAchievement').value.trim()
    };

    if (editingStudentId) {
      SM.updateStudent(editingStudentId, data);
      showToast(`Updated record for ${data.studentName || 'student'}`, 'success');
    } else {
      SM.addStudent(data);
      showToast(`Added ${data.studentName || 'new student'}`, 'success');
    }
    closeStudentModal();
  }

  /* ==================== FILE UPLOAD HANDLER ==================== */
  async function handleSpreadsheetFile(file) {
    if (!file) return;
    try {
      const result = await EH.parseSpreadsheetFile(file);
      SM.setStudents(result.records, true);
      const summary = SM.getSummary();
      showToast(`Imported ${summary.total} students from ${result.fileName} (${summary.valid} valid)`, 'success');
      addActivity('Excel Import', `${result.fileName} — ${summary.total} students`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  /* ==================== EVENT BINDING ==================== */
  function bindEvents() {
    // Sidebar navigation
    document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
    document.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.goto));
    });

    $('mobileMenuBtn').addEventListener('click', () => {
      $('sidebar').classList.toggle('open');
      $('sidebarOverlay').classList.toggle('open');
    });
    $('sidebarOverlay').addEventListener('click', closeMobileSidebar);

    // Demo & Template buttons (multiple locations via class hooks)
    document.querySelectorAll('.btn-load-demo').forEach((btn) => {
      btn.addEventListener('click', () => {
        SM.loadDemoStudents();
        showToast('Loaded 10 realistic English & Hindi demo student records!', 'success');
        addActivity('Demo Loaded', '10 sample students (English + Hindi)');
      });
    });

    document.querySelectorAll('.btn-dl-demo-xlsx').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          EH.downloadDemoExcel();
          showToast('Downloaded student-demo.xlsx', 'success');
        } catch (err) { showToast(err.message, 'error'); }
      });
    });

    document.querySelectorAll('.btn-dl-demo-csv').forEach((btn) => {
      btn.addEventListener('click', () => {
        EH.downloadDemoCSV();
        showToast('Downloaded student-demo.csv (UTF-8 Hindi compatible)', 'success');
      });
    });

    document.querySelectorAll('.btn-dl-blank-xlsx').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          EH.downloadBlankTemplate();
          showToast('Downloaded Blank Excel Template (.xlsx)', 'success');
        } catch (err) { showToast(err.message, 'error'); }
      });
    });

    document.querySelectorAll('.btn-preview-sample').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!SM.getAllStudents().length) SM.loadDemoStudents();
        switchView('preview');
      });
    });

    document.querySelectorAll('.btn-generate-sample-pdf').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!SM.getAllStudents().length) SM.loadDemoStudents();
        runPDFBatch([SM.getActiveStudent()], 'Sample Certificate');
      });
    });

    // Dropzone & File input
    const dropzone = $('excelDropzone');
    const fileInput = $('excelFileInput');
    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleSpreadsheetFile(e.dataTransfer.files[0]);
      }
    });
    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handleSpreadsheetFile(e.target.files[0]);
        e.target.value = '';
      }
    });

    // Student Records Controls
    $('studentSearchInput').addEventListener('input', (e) => SM.setSearch(e.target.value));
    document.querySelectorAll('.filter-pill[data-filter]').forEach((pill) => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.filter-pill[data-filter]').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        SM.setFilter(pill.dataset.filter);
      });
    });

    document.querySelectorAll('#studentsTable thead th[data-sort]').forEach((th) => {
      th.addEventListener('click', () => SM.setSort(th.dataset.sort));
    });

    $('btnSelectAllStudents').addEventListener('click', () => SM.selectAll(false));
    $('btnDeselectAllStudents').addEventListener('click', () => SM.deselectAll());
    $('btnSelectValidStudents').addEventListener('click', () => SM.selectValidOnly());
    $('btnAddStudent').addEventListener('click', () => openStudentModal(null));
    $('btnExportCorrectedExcel').addEventListener('click', () => {
      try {
        EH.exportCorrectedExcel(SM.getAllStudents());
        showToast('Exported corrected student spreadsheet (.xlsx)', 'success');
      } catch (err) { showToast(err.message, 'warn'); }
    });
    $('btnClearStudents').addEventListener('click', () => {
      if (!SM.getAllStudents().length) return;
      if (confirm('Clear all uploaded student records from this session?')) {
        SM.clearAllStudents();
        showToast('All student records cleared.', 'info');
      }
    });

    // Consent toggle for browser storage
    const consentChk = $('consentSaveLocal');
    if (consentChk) {
      consentChk.checked = SM.getSaveConsent();
      consentChk.addEventListener('change', (e) => {
        SM.setSaveConsent(e.target.checked);
        showToast(
          e.target.checked
            ? 'Browser local save enabled (stays strictly on your device).'
            : 'Browser local save disabled — records stay in temporary session memory only.',
          'info'
        );
      });
    }

    // Delegated row actions (Students table + Bulk table)
    document.addEventListener('change', (e) => {
      if (e.target.classList.contains('stu-row-check') || e.target.classList.contains('bulk-row-check')) {
        SM.toggleSelect(e.target.dataset.id, e.target.checked);
      }
    });

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const id = btn.dataset.id;

      if (btn.classList.contains('btn-stu-preview')) {
        SM.setActiveStudent(id);
        switchView('preview');
      } else if (btn.classList.contains('btn-stu-pdf')) {
        const stu = SM.getStudentById(id);
        if (stu) runPDFBatch([stu], stu.studentName);
      } else if (btn.classList.contains('btn-stu-print')) {
        const stu = SM.getStudentById(id);
        if (stu) runPrintBatch([stu], stu.studentName);
      } else if (btn.classList.contains('btn-stu-edit')) {
        openStudentModal(id);
      } else if (btn.classList.contains('btn-stu-del')) {
        const stu = SM.getStudentById(id);
        if (stu && confirm(`Delete record for "${stu.studentName || 'this student'}"?`)) {
          SM.deleteStudent(id);
          showToast('Student record deleted.', 'info');
        }
      }
    });

    // Modal handlers
    $('studentModalForm').addEventListener('submit', saveStudentModal);
    $('btnCloseStudentModal').addEventListener('click', closeStudentModal);
    $('btnCancelStudentModal').addEventListener('click', closeStudentModal);

    // Orientation buttons (synced across Designer & Preview)
    document.querySelectorAll('.orient-btn[data-orient]').forEach((btn) => {
      btn.addEventListener('click', () => {
        CG.updateDesign({ orientation: btn.dataset.orient });
        renderStats();
      });
    });

    // Designer text & style inputs
    const textBindings = [
      ['designTitle', 'title'],
      ['designHeading', 'heading'],
      ['designSchoolOverride', 'schoolNameOverride'],
      ['designAchievementTpl', 'achievementTemplate'],
      ['designIssueDate', 'issueDate'],
      ['designPrincipalName', 'principalName'],
      ['designPrincipalLabel', 'principalLabel'],
      ['designTeacherName', 'teacherName'],
      ['designTeacherLabel', 'teacherLabel'],
      ['designStampLabel', 'stampLabel'],
      ['designFontFamily', 'fontFamily'],
      ['designNameFontFamily', 'nameFontFamily'],
      ['designTextAlign', 'textAlign'],
      ['designPrimaryColor', 'primaryColor'],
      ['designAccentColor', 'accentColor'],
      ['designTextColor', 'textColor'],
      ['designBgColor', 'bgColor'],
      ['designBorderStyle', 'borderStyle'],
      ['designBgPattern', 'bgPattern'],
      ['designWatermarkText', 'watermarkText']
    ];
    textBindings.forEach(([id, key]) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => CG.updateDesign({ [key]: el.value }));
      el.addEventListener('change', () => CG.updateDesign({ [key]: el.value }));
    });

    $('designFontScale').addEventListener('input', (e) => {
      const val = Number(e.target.value);
      $('designFontScaleVal').textContent = val + '%';
      CG.updateDesign({ fontScale: val });
    });

    $('designWatermarkOpacity').addEventListener('input', (e) => {
      const val = Number(e.target.value);
      $('designWatermarkOpacityVal').textContent = val + '%';
      CG.updateDesign({ watermarkOpacity: val / 100 });
    });

    const toggleBindings = [
      ['toggleSchoolLogo', 'showSchoolLogo'],
      ['toggleUdise', 'showUdise'],
      ['toggleFatherName', 'showFatherName'],
      ['toggleMotherName', 'showMotherName'],
      ['toggleClassSection', 'showClassSection'],
      ['toggleRollNumber', 'showRollNumber'],
      ['toggleDob', 'showDob'],
      ['toggleCertNumber', 'showCertNumber'],
      ['toggleSession', 'showSession'],
      ['toggleIssueDate', 'showIssueDate'],
      ['togglePrincipalSig', 'showPrincipalSig'],
      ['toggleTeacherSig', 'showTeacherSig'],
      ['toggleSchoolStamp', 'showSchoolStamp'],
      ['toggleWatermark', 'showWatermark'],
      ['toggleWatermarkLogo', 'watermarkUseLogo']
    ];
    toggleBindings.forEach(([id, key]) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('change', () => CG.updateDesign({ [key]: el.checked }));
    });

    // Image Uploads (Logo, Principal Sig, Teacher Sig, Stamp, Custom BG)
    const uploadBindings = [
      ['uploadSchoolLogo', 'schoolLogoDataUrl', 'School logo updated'],
      ['uploadPrincipalSig', 'principalSigDataUrl', 'Principal signature uploaded'],
      ['uploadTeacherSig', 'teacherSigDataUrl', 'Teacher signature uploaded'],
      ['uploadSchoolStamp', 'stampDataUrl', 'School stamp uploaded'],
      ['uploadCustomBg', 'customBgDataUrl', 'Certificate background image uploaded']
    ];
    uploadBindings.forEach(([inputId, key, msg]) => {
      const el = $(inputId);
      if (!el) return;
      el.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const dataUrl = await readFileAsDataUrl(file);
          CG.updateDesign({ [key]: dataUrl });
          showToast(msg, 'success');
        } catch (err) { showToast(err.message, 'error'); }
        e.target.value = '';
      });
    });

    $('btnResetLogoDefault').addEventListener('click', () => {
      CG.updateDesign({ schoolLogoDataUrl: CG.DEFAULT_LOGO_PATH });
      showToast('Restored default Computer Science Teacher logo', 'info');
    });
    $('btnClearPrincipalSig').addEventListener('click', () => CG.updateDesign({ principalSigDataUrl: '' }));
    $('btnClearTeacherSig').addEventListener('click', () => CG.updateDesign({ teacherSigDataUrl: '' }));
    $('btnClearStamp').addEventListener('click', () => CG.updateDesign({ stampDataUrl: '' }));
    $('btnClearCustomBg').addEventListener('click', () => CG.updateDesign({ customBgDataUrl: '' }));
    $('btnResetDesign').addEventListener('click', () => {
      CG.resetDesign();
      syncDesignerControlsFromState();
      showToast('Certificate design reset to default.', 'info');
    });

    // Student switcher & Zoom controls (Designer & Full Preview)
    ['designerStudentSelect', 'previewStudentSelect'].forEach((id) => {
      $(id).addEventListener('change', (e) => {
        if (e.target.value) SM.setActiveStudent(e.target.value);
      });
    });
    $('btnDesignerPrevStu').addEventListener('click', () => SM.stepActiveStudent(-1));
    $('btnDesignerNextStu').addEventListener('click', () => SM.stepActiveStudent(1));
    $('btnPreviewPrevStu').addEventListener('click', () => SM.stepActiveStudent(-1));
    $('btnPreviewNextStu').addEventListener('click', () => SM.stepActiveStudent(1));

    $('designerZoomSlider').addEventListener('input', (e) => {
      designerZoom = Number(e.target.value);
      $('designerZoomVal').textContent = designerZoom + '%';
      renderAllPreviews();
    });

    $('fullPreviewZoomSlider').addEventListener('input', (e) => {
      fullPreviewZoom = Number(e.target.value);
      $('fullPreviewZoomVal').textContent = fullPreviewZoom + '%';
      renderAllPreviews();
    });

    // Preview action buttons
    $('btnPreviewDownloadPdf').addEventListener('click', () => {
      runPDFBatch([SM.getActiveStudent()], SM.getActiveStudent().studentName);
    });
    $('btnPreviewPrint').addEventListener('click', () => {
      runPrintBatch([SM.getActiveStudent()], SM.getActiveStudent().studentName);
    });

    // Bulk Generation controls
    $('bulkSearchInput').addEventListener('input', (e) => {
      bulkSearchQuery = e.target.value.trim();
      renderBulkTable();
    });
    $('btnBulkSelectAll').addEventListener('click', () => SM.selectAll(false));
    $('btnBulkDeselectAll').addEventListener('click', () => SM.deselectAll());

    // All 6 Required Download & Print Buttons (both in Bulk & Export sections)
    const bindAllClick = (selector, handler) => {
      document.querySelectorAll(selector).forEach((btn) => btn.addEventListener('click', handler));
    };

    bindAllClick('.btn-pdf-all', () => runPDFBatch(SM.getValidStudents(), 'All Valid Students'));
    bindAllClick('.btn-pdf-selected', () => runPDFBatch(SM.getSelectedStudents(true), 'Selected Students'));
    bindAllClick('.btn-pdf-individual', () => {
      const selId = currentView === 'bulk' ? $('bulkIndividualSelect').value : $('exportIndividualSelect').value;
      const stu = (selId && SM.getStudentById(selId)) || SM.getActiveStudent();
      runPDFBatch([stu], stu.studentName);
    });

    bindAllClick('.btn-print-all', () => runPrintBatch(SM.getValidStudents(), 'All Valid Students'));
    bindAllClick('.btn-print-selected', () => runPrintBatch(SM.getSelectedStudents(true), 'Selected Students'));
    bindAllClick('.btn-print-individual', () => {
      const selId = currentView === 'bulk' ? $('bulkIndividualSelect').value : $('exportIndividualSelect').value;
      const stu = (selId && SM.getStudentById(selId)) || SM.getActiveStudent();
      runPrintBatch([stu], stu.studentName);
    });
  }

  /* ==================== INIT ==================== */
  function init() {
    renderTemplateCards();
    renderColumnSpecGrid();
    syncDesignerControlsFromState();
    bindEvents();

    const refreshAll = () => {
      renderStats();
      renderUploadPreview();
      renderStudentsTable();
      renderBulkTable();
      renderStudentSelectors();
      renderAllPreviews();
    };

    SM.subscribe(refreshAll);
    CG.subscribe(() => {
      renderAllPreviews();
      renderStats();
    });

    refreshAll();
    renderActivityLog();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
