/* ==========================================================================
   Computer Science Teacher Marksheet Pro — Main Application Controller
   Official Portal: https://computerscienceteacher.in/marksheet-pro/
   ========================================================================== */

(function () {
  'use strict';

  const MC = window.MarksCalculator;
  const SM = window.StudentManager;
  const EH = window.ExcelHandler;
  const MG = window.MarksheetGenerator;
  const PE = window.PDFExport;

  const VIEW_META = {
    dashboard: { title: 'Dashboard Overview',            sub: 'Computer Science Teacher Marksheet Pro — Bulk School Result & Marksheet Portal' },
    upload:    { title: 'Excel & CSV Upload',            sub: 'Upload student marks (.xlsx, .xls, .csv) — 100% local browser processing' },
    students:  { title: 'Student Records & Results',     sub: 'Search, filter, sort by marks/percentage, edit scores & export Excel' },
    exam:      { title: 'Examination & Grading Settings',sub: 'Configure school header, exam dates, grading slabs, division rules & codes' },
    subjects:  { title: 'Subject & Marks Configuration', sub: 'Add, rename or remove subjects and configure Theory / Practical / Internal maxima' },
    designer:  { title: 'Marksheet Designer',            sub: 'Customize A4 Portrait/Landscape layout, themes, fonts, logos, signatures & seal' },
    preview:   { title: 'Live Marksheet Preview',        sub: 'Inspect exact calculated A4 report card across students before printing' },
    bulk:      { title: 'Bulk Marksheet Generation',     sub: 'Generate All, Selected, or Individual A4 marksheets in one click' },
    export:    { title: 'Download & Print Center',       sub: 'Print-ready A4 Portrait & Landscape PDF downloads and direct printing' }
  };

  let currentView = 'dashboard';
  let designerZoom = 56;
  let fullPreviewZoom = 70;
  let editingStudentId = null;
  let isBusy = false;
  let bulkSearch = '';
  const activityLog = [];

  const $ = (id) => document.getElementById(id);

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function showToast(msg, type = 'info') {
    const c = $('toastContainer');
    if (!c) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  function addActivity(action, detail) {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    activityLog.unshift({ time, action, detail });
    if (activityLog.length > 15) activityLog.pop();
    renderActivityLog();
  }

  function readDataUrl(file) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(new Error('Could not read file.'));
      r.readAsDataURL(file);
    });
  }

  function switchView(name) {
    if (!VIEW_META[name]) return;
    currentView = name;
    document.querySelectorAll('.view-section').forEach((s) => s.classList.toggle('active', s.id === 'view-' + name));
    document.querySelectorAll('.nav-item[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    $('topbarTitle').textContent = VIEW_META[name].title;
    $('topbarSubtitle').textContent = VIEW_META[name].sub;
    $('sidebar').classList.remove('open');
    $('sidebarOverlay').classList.remove('open');
    if (name === 'designer' || name === 'preview') renderAllPreviews();
    if (name === 'bulk') renderBulkTable();
  }

  /* ==================== STATS & DASHBOARD BREAKDOWN ==================== */
  function renderStats() {
    const s = SM.getSummary();
    $('statTotalStudents').textContent = s.total;
    $('statTotalSubjects').textContent = s.subjects;
    $('statPassedStudents').textContent = s.passed;
    $('statFailedStudents').textContent = s.failed;
    $('statGenerated').textContent = s.generated;

    $('navBadgeStudents').textContent = s.total;
    $('navBadgeSubjects').textContent = s.subjects;
    $('navBadgeSelected').textContent = s.selected;

    const selValid = SM.getSelectedStudents(true).length;
    if ($('bulkAllCount')) $('bulkAllCount').textContent = s.valid;
    if ($('bulkSelectedCount')) $('bulkSelectedCount').textContent = selValid;
    if ($('exportAllCount')) $('exportAllCount').textContent = s.valid;
    if ($('exportSelectedCount')) $('exportSelectedCount').textContent = selValid;

    const cfg = MG.getDesign();
    const oLabel = cfg.orientation === 'landscape' ? 'A4 Landscape (297 × 210 mm)' : 'A4 Portrait (210 × 297 mm)';
    if ($('bulkOrientLabel')) $('bulkOrientLabel').textContent = oLabel;
    if ($('exportOrientLabel')) $('exportOrientLabel').textContent = oLabel;

    // Dashboard calculation breakdown summary
    const bd = $('dashCalcBreakdown');
    if (bd) {
      const passRate = s.valid > 0 ? ((s.passed / s.valid) * 100).toFixed(1) : '0.0';
      const firstDiv = SM.getAllStudents().filter((x) => x.isValid && x.calc?.division === 'First Division').length;
      const secondDiv = SM.getAllStudents().filter((x) => x.isValid && x.calc?.division === 'Second Division').length;
      const thirdDiv = SM.getAllStudents().filter((x) => x.isValid && x.calc?.division === 'Third Division').length;
      bd.innerHTML = `
        <span><strong>Pass Rate:</strong> ${passRate}%</span>
        <span class="badge badge-pass">First Div: ${firstDiv}</span>
        <span class="badge badge-info">Second Div: ${secondDiv}</span>
        <span class="badge badge-warn">Third Div: ${thirdDiv}</span>
        <span class="badge badge-fail">Failed: ${s.failed}</span>
        <span><strong>Validation Issues:</strong> ${s.issues} (Dup Roll #: ${s.dupRolls})</span>
      `;
    }
  }

  /* ==================== UPLOAD PREVIEW ==================== */
  function renderUploadPreview() {
    const list = SM.getAllStudents();
    const card = $('uploadPreviewCard');
    if (!card) return;
    if (!list.length) { card.style.display = 'none'; return; }

    card.style.display = 'block';
    const s = SM.getSummary();
    $('uploadValidationSummary').innerHTML = `
      <span><strong>Rows:</strong> ${s.total}</span>
      <span class="badge badge-pass">Valid: ${s.valid}</span>
      <span class="badge badge-pass">PASS: ${s.passed}</span>
      <span class="badge badge-fail">FAIL: ${s.failed}</span>
      <span class="badge badge-warn">Issues / Invalid: ${s.issues}</span>
      <span class="badge badge-info">Subjects: ${s.subjects}</span>
    `;

    $('uploadPreviewBody').innerHTML = list.slice(0, 12).map((stu) => {
      const c = stu.calc;
      const rowCls = !stu.isValid ? 'row-warn' : (c.resultStatus === 'FAIL' ? 'row-fail' : '');
      const statusBadge = !stu.isValid
        ? `<span class="badge badge-warn" title="${esc(stu.errors.join('; '))}">${esc(stu.errors[0])}</span>`
        : `<span class="badge ${c.resultStatus === 'PASS' ? 'badge-pass' : 'badge-fail'}">${c.resultStatus} (${c.percentage.toFixed(1)}%)</span>`;
      return `
        <tr class="${rowCls}">
          <td>${esc(stu.rollNumber || '—')}</td>
          <td><strong>${esc(stu.studentName || '(Missing)')}</strong></td>
          <td>${esc(stu.className)} ${esc(stu.section)}</td>
          <td>${c.grandObtained} / ${c.grandMax}</td>
          <td>${c.hasDataIssue ? '—' : c.percentage.toFixed(2) + '%'}</td>
          <td><strong>${esc(c.overallGrade)}</strong></td>
          <td>${statusBadge}</td>
        </tr>
      `;
    }).join('');
  }

  /* ==================== STUDENT RECORDS TABLE ==================== */
  function renderFilterDropdowns() {
    const clsSel = $('filterClassSelect');
    const secSel = $('filterSectionSelect');
    if (clsSel) {
      const cur = clsSel.value;
      clsSel.innerHTML = '<option value="">All Classes</option>' +
        SM.getDistinctClasses().map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
      clsSel.value = cur;
    }
    if (secSel) {
      const cur = secSel.value;
      secSel.innerHTML = '<option value="">All Sections</option>' +
        SM.getDistinctSections().map((s) => `<option value="${esc(s)}">Sec ${esc(s)}</option>`).join('');
      secSel.value = cur;
    }
  }

  function renderStudentsTable() {
    renderFilterDropdowns();
    const list = SM.getFilteredStudents();
    const sum = SM.getSummary();
    $('recordsValidationBar').innerHTML = `
      <span><strong>Total:</strong> ${sum.total}</span>
      <span class="badge badge-pass">PASS: ${sum.passed}</span>
      <span class="badge badge-fail">FAIL: ${sum.failed}</span>
      <span class="badge badge-warn">Issues: ${sum.issues}</span>
      <span><strong>Selected:</strong> ${sum.selected}</span>
    `;

    const tbody = $('studentsTableBody');
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:28px; color:#64748b;">No student records found. Upload an Excel/CSV file or click <strong>Load Demo Students</strong>.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map((stu) => {
      const c = stu.calc;
      const checked = SM.isSelected(stu.id) ? 'checked' : '';
      const rowCls = !stu.isValid ? 'row-warn' : (c.resultStatus === 'FAIL' ? 'row-fail' : '');
      const resHtml = !stu.isValid
        ? `<span class="badge badge-warn" title="${esc(stu.errors.join('; '))}">${esc(stu.errors[0])}</span>`
        : `<span class="badge ${c.resultStatus === 'PASS' ? 'badge-pass' : 'badge-fail'}">${c.resultStatus}</span>`;
      return `
        <tr class="${rowCls}">
          <td><input type="checkbox" class="stu-row-check" data-id="${stu.id}" ${checked} /></td>
          <td><code>${esc(stu.rollNumber || '—')}</code></td>
          <td>
            <strong>${esc(stu.studentName || '(Missing)')}</strong>
            <div style="font-size:0.73rem; color:#64748b;">Reg: ${esc(stu.regNumber || '—')} | ${esc(stu.className)} ${esc(stu.section)}</div>
          </td>
          <td>${esc(stu.fatherName || '—')}</td>
          <td><strong>${c.grandObtained}</strong> / ${c.grandMax}</td>
          <td>${c.hasDataIssue ? '—' : c.percentage.toFixed(2) + '%'}</td>
          <td><strong>${esc(c.overallGrade)}</strong></td>
          <td style="font-size:0.78rem;">${esc(c.division)}</td>
          <td>${resHtml}</td>
          <td>
            <div class="btn-group" style="gap:5px; flex-wrap:nowrap;">
              <button class="btn btn-outline btn-sm btn-stu-preview" data-id="${stu.id}">Preview</button>
              <button class="btn btn-primary btn-sm btn-stu-pdf" data-id="${stu.id}">PDF</button>
              <button class="btn btn-outline btn-sm btn-stu-print" data-id="${stu.id}">Print</button>
              <button class="btn btn-outline btn-sm btn-stu-edit" data-id="${stu.id}">Edit</button>
              <button class="btn btn-danger-outline btn-sm btn-stu-del" data-id="${stu.id}">×</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  /* ==================== BULK TABLE ==================== */
  function renderBulkTable() {
    const tbody = $('bulkTableBody');
    if (!tbody) return;
    const q = bulkSearch.toLowerCase();
    const list = SM.getAllStudents().filter((s) => !q ||
      s.studentName.toLowerCase().includes(q) ||
      s.rollNumber.toLowerCase().includes(q) ||
      s.regNumber.toLowerCase().includes(q) ||
      s.className.toLowerCase().includes(q)
    );
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:22px; color:#64748b;">No students loaded yet.</td></tr>';
      return;
    }
    tbody.innerHTML = list.map((stu) => {
      const c = stu.calc;
      const checked = SM.isSelected(stu.id) ? 'checked' : '';
      const badge = !stu.isValid
        ? `<span class="badge badge-warn">${esc(stu.errors[0])}</span>`
        : `<span class="badge ${c.resultStatus === 'PASS' ? 'badge-pass' : 'badge-fail'}">${c.resultStatus} • ${c.percentage.toFixed(1)}%</span>`;
      return `
        <tr>
          <td><input type="checkbox" class="bulk-row-check" data-id="${stu.id}" ${checked} /></td>
          <td><strong>${esc(stu.studentName)}</strong></td>
          <td><code>${esc(stu.rollNumber)}</code> / ${esc(stu.regNumber || '—')}</td>
          <td>${esc(stu.className)} ${esc(stu.section)}</td>
          <td>${c.grandObtained} / ${c.grandMax} (${esc(c.overallGrade)})</td>
          <td>${badge}</td>
          <td>
            <div class="btn-group" style="gap:5px;">
              <button class="btn btn-primary btn-sm btn-stu-pdf" data-id="${stu.id}">PDF</button>
              <button class="btn btn-outline btn-sm btn-stu-print" data-id="${stu.id}">Print</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  /* ==================== SUBJECTS & GRADING TABLES ==================== */
  function renderSubjectsTable() {
    const tbody = $('subjectsConfigBody');
    if (!tbody) return;
    const subs = MC.getSubjects();
    tbody.innerHTML = subs.map((s) => {
      const totalMax = MC.getSubjectMaxTotal(s);
      return `
        <tr data-sub-id="${s.id}">
          <td><input type="text" class="sub-inp-name" value="${esc(s.name)}" style="padding:5px 7px; border:1px solid #cbd5e1; border-radius:4px; width:150px;" /></td>
          <td><input type="number" class="sub-inp-th" value="${s.maxTheory}" min="0" max="200" style="padding:5px; border:1px solid #cbd5e1; border-radius:4px; width:72px;" /></td>
          <td><input type="number" class="sub-inp-pr" value="${s.maxPractical}" min="0" max="200" style="padding:5px; border:1px solid #cbd5e1; border-radius:4px; width:72px;" /></td>
          <td><input type="number" class="sub-inp-in" value="${s.maxInternal}" min="0" max="200" style="padding:5px; border:1px solid #cbd5e1; border-radius:4px; width:72px;" /></td>
          <td><strong>${totalMax}</strong></td>
          <td><input type="number" class="sub-inp-pass" value="${s.passingMarks}" min="0" max="${totalMax}" style="padding:5px; border:1px solid #cbd5e1; border-radius:4px; width:72px;" /></td>
          <td><input type="checkbox" class="sub-inp-comp" ${s.compulsory ? 'checked' : ''} /></td>
          <td><button type="button" class="btn btn-danger-outline btn-sm btn-del-sub" data-sub-id="${s.id}">Remove</button></td>
        </tr>
      `;
    }).join('');
  }

  function renderGradingTable() {
    const tbody = $('gradingConfigBody');
    if (!tbody) return;
    const rules = MC.getExamSettings().grading;
    tbody.innerHTML = rules.map((g, idx) => `
      <tr data-grade-idx="${idx}">
        <td><input type="number" class="gr-min" value="${g.min}" step="0.01" style="padding:5px; border:1px solid #cbd5e1; border-radius:4px; width:78px;" /></td>
        <td><input type="number" class="gr-max" value="${g.max}" step="0.01" style="padding:5px; border:1px solid #cbd5e1; border-radius:4px; width:78px;" /></td>
        <td><input type="text" class="gr-code" value="${esc(g.grade)}" style="padding:5px; border:1px solid #cbd5e1; border-radius:4px; width:72px;" /></td>
        <td><input type="text" class="gr-rem" value="${esc(g.remark)}" style="padding:5px; border:1px solid #cbd5e1; border-radius:4px; width:150px;" /></td>
      </tr>
    `).join('');
  }

  function syncExamForm() {
    const e = MC.getExamSettings();
    const set = (id, v) => { if ($(id)) $(id).value = v ?? ''; };
    set('examSchoolName', e.schoolName);
    set('examSchoolAddress', e.schoolAddress);
    set('examUdiseCode', e.udiseCode);
    set('examNameInput', e.examName);
    set('examSessionInput', e.academicSession);
    set('examClassInput', e.defaultClass);
    set('examSectionInput', e.defaultSection);
    set('examDateInput', e.examDate);
    set('examResultDateInput', e.resultDate);
    set('examAbsentCode', e.absentCode);
    set('examExemptCode', e.exemptCode);
    set('divFirstMin', e.divisions.first);
    set('divSecondMin', e.divisions.second);
    set('divThirdMin', e.divisions.third);
    renderGradingTable();
  }

  /* ==================== DESIGNER & PREVIEWS ==================== */
  function renderThemeCards() {
    const grid = $('themeGrid');
    if (!grid) return;
    const activeId = MG.getDesign().themeId;
    grid.innerHTML = Object.values(MG.THEMES).map((t) => `
      <button type="button" class="template-card ${t.id === activeId ? 'active' : ''}" data-theme="${t.id}">
        <div class="template-swatch" style="background:${t.swatch}"></div>
        <strong>${esc(t.name)}</strong>
        <span>${esc(t.tag)}</span>
      </button>
    `).join('');
    grid.querySelectorAll('.template-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        MG.applyTheme(btn.dataset.theme);
        syncDesignerControls();
        showToast(`Applied "${MG.THEMES[btn.dataset.theme].name}" theme`, 'success');
      });
    });
  }

  function syncDesignerControls() {
    const d = MG.getDesign();
    const set = (id, v) => { if ($(id)) $(id).value = v ?? ''; };
    const chk = (id, v) => { if ($(id)) $(id).checked = Boolean(v); };
    set('designTitle', d.title);
    set('designFontFamily', d.fontFamily);
    set('designFontScale', d.fontScale);
    if ($('designFontScaleVal')) $('designFontScaleVal').textContent = d.fontScale + '%';
    set('designPrimaryColor', d.primaryColor);
    set('designAccentColor', d.accentColor);
    set('designTextColor', d.textColor);
    set('designBgColor', d.bgColor);
    set('designTeacherLabel', d.teacherLabel);
    set('designExamInchargeLabel', d.examInchargeLabel);
    set('designPrincipalLabel', d.principalLabel);
    set('designStampLabel', d.stampLabel);
    set('designRemarksPass', d.remarksPass);
    set('designRemarksFail', d.remarksFail);
    set('designWatermarkText', d.watermarkText);
    chk('toggleMsLogo', d.showLogo);
    chk('toggleMsStamp', d.showStamp);
    chk('toggleMsWatermark', d.showWatermark);
    chk('toggleMsRemarks', d.showRemarks);
  }

  function renderStudentSelectors() {
    const students = SM.getAllStudents();
    const active = SM.getActiveStudent();
    const opts = students.length
      ? students.map((s) => `<option value="${s.id}">Roll ${esc(s.rollNumber)} — ${esc(s.studentName)} (${s.calc?.resultStatus})</option>`).join('')
      : `<option value="">Demo Sample: Aarav Kumar Sharma (Roll 101)</option>`;
    ['designerStudentSelect', 'previewStudentSelect', 'bulkIndividualSelect', 'exportIndividualSelect'].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.innerHTML = opts;
      if (active && students.length) el.value = active.id;
    });
  }

  function renderAllPreviews() {
    const stu = SM.getActiveStudent();
    MG.renderInto($('designerPreviewStage'), stu, designerZoom);
    MG.renderInto($('fullPreviewStage'), stu, fullPreviewZoom);
    const cfg = MG.getDesign();
    document.querySelectorAll('.orient-btn').forEach((b) => b.classList.toggle('active', b.dataset.orient === cfg.orientation));
    document.querySelectorAll('.template-card').forEach((c) => c.classList.toggle('active', c.dataset.theme === cfg.themeId));
  }

  function renderColumnSpecGrid() {
    const el = $('colSpecGrid');
    if (!el) return;
    el.innerHTML = EH.META_COLUMNS.map((c) => `
      <div class="col-spec-item"><span class="col-letter">${c.col}</span><span>${esc(c.header)} ${c.required ? '<strong style="color:#dc2626">*</strong>' : ''}</span></div>
    `).join('') + `<div class="col-spec-item"><span class="col-letter">N+</span><span>Subject Marks (Theory / Practical / Internal)</span></div>`;
  }

  function renderActivityLog() {
    const ul = $('exportActivityList');
    if (!ul) return;
    ul.innerHTML = activityLog.length
      ? activityLog.map((a) => `<li style="padding:7px 0; border-bottom:1px solid #e2e8f0; font-size:0.81rem;"><strong>${esc(a.action)}</strong> — ${esc(a.detail)} <span style="float:right; color:#64748b;">${a.time}</span></li>`).join('')
      : '<li style="color:#64748b; font-size:0.81rem;">No PDF exports or print jobs yet in this session.</li>';
  }

  /* ==================== PDF & PRINT RUNNERS ==================== */
  function setProgress(active, cur, tot, label) {
    [$('bulkProgressBox'), $('exportProgressBox')].forEach((box) => {
      if (!box) return;
      box.classList.toggle('active', active);
      const fill = box.querySelector('.progress-bar-fill');
      const txt = box.querySelector('.progress-status-text');
      if (fill) fill.style.width = (tot > 0 ? Math.round((cur / tot) * 100) : 0) + '%';
      if (txt) txt.textContent = label || '';
    });
  }

  async function runPDF(students, label) {
    if (isBusy) { showToast('PDF generation is already running.', 'warn'); return; }
    if (!students || !students.length) { showToast('No valid students available. Load demo students or fix validation issues first.', 'warn'); return; }
    isBusy = true;
    setProgress(true, 0, students.length, `Preparing ${students.length} A4 marksheet(s)...`);
    try {
      const res = await PE.exportMarksheetsPDF(students, {
        onProgress: (c, t, name) => setProgress(true, c, t, `Rendering A4 page ${c} of ${t}: ${name}`)
      });
      showToast(`Downloaded ${res.count} marksheet(s) → ${res.fileName}`, 'success');
      addActivity(`PDF Download (${label})`, `${res.count} A4 page(s) — ${res.fileName}`);
    } catch (err) {
      console.error(err);
      showToast('PDF Export Error: ' + err.message, 'error');
    } finally {
      isBusy = false;
      setTimeout(() => setProgress(false, 0, 1, ''), 600);
    }
  }

  async function runPrint(students, label) {
    if (!students || !students.length) { showToast('No valid students available to print.', 'warn'); return; }
    try {
      addActivity(`Print Job (${label})`, `${students.length} A4 page(s)`);
      await PE.printMarksheets(students);
    } catch (err) { showToast('Print Error: ' + err.message, 'error'); }
  }

  /* ==================== STUDENT + MARKS EDIT MODAL ==================== */
  function openStudentModal(id = null) {
    editingStudentId = id;
    const stu = id ? SM.getStudentById(id) : null;
    const exam = MC.getExamSettings();
    $('studentModalTitle').textContent = stu ? `Edit Student & Marks — ${stu.studentName}` : 'Add New Student & Marks';

    const set = (elId, v) => { $(elId).value = v ?? ''; };
    set('editStudentName', stu ? stu.studentName : '');
    set('editFatherName', stu ? stu.fatherName : '');
    set('editMotherName', stu ? stu.motherName : '');
    set('editSchoolName', stu ? stu.schoolName : exam.schoolName);
    set('editUdiseCode', stu ? stu.udiseCode : exam.udiseCode);
    set('editClassName', stu ? stu.className : exam.defaultClass);
    set('editSection', stu ? stu.section : exam.defaultSection);
    set('editRollNumber', stu ? stu.rollNumber : '');
    set('editRegNumber', stu ? stu.regNumber : '');
    set('editDob', stu ? stu.dob : '');
    set('editSession', stu ? stu.academicSession : exam.academicSession);
    set('editExamName', stu ? stu.examName : exam.examName);

    const subs = MC.getSubjects();
    $('editMarksGrid').innerHTML = subs.map((sub) => {
      const m = (stu && stu.marks && stu.marks[sub.id]) || {};
      return `
        <div style="display:grid; grid-template-columns:1.5fr 1fr 1fr 1fr; gap:8px; align-items:center; padding:6px 0; border-bottom:1px solid #e2e8f0;" data-edit-sub="${sub.id}">
          <strong style="font-size:0.82rem;">${esc(sub.name)} <small style="color:#64748b;">(Max ${MC.getSubjectMaxTotal(sub)})</small></strong>
          <input type="text" class="em-th" placeholder="${sub.maxTheory ? 'Th /' + sub.maxTheory : '—'}" value="${esc(m.theory || '')}" ${sub.maxTheory ? '' : 'disabled'} style="padding:6px; border:1px solid #cbd5e1; border-radius:4px; font-size:0.82rem;" />
          <input type="text" class="em-pr" placeholder="${sub.maxPractical ? 'Pr /' + sub.maxPractical : '—'}" value="${esc(m.practical || '')}" ${sub.maxPractical ? '' : 'disabled'} style="padding:6px; border:1px solid #cbd5e1; border-radius:4px; font-size:0.82rem;" />
          <input type="text" class="em-in" placeholder="${sub.maxInternal ? 'In /' + sub.maxInternal : '—'}" value="${esc(m.internal || '')}" ${sub.maxInternal ? '' : 'disabled'} style="padding:6px; border:1px solid #cbd5e1; border-radius:4px; font-size:0.82rem;" />
        </div>
      `;
    }).join('');

    $('studentModal').classList.add('open');
  }

  function closeStudentModal() {
    $('studentModal').classList.remove('open');
    editingStudentId = null;
  }

  function saveStudentModal(e) {
    e.preventDefault();
    const marks = {};
    $('editMarksGrid').querySelectorAll('[data-edit-sub]').forEach((row) => {
      const sid = row.dataset.editSub;
      marks[sid] = {
        theory: row.querySelector('.em-th').value.trim(),
        practical: row.querySelector('.em-pr').value.trim(),
        internal: row.querySelector('.em-in').value.trim()
      };
    });
    const data = {
      studentName: $('editStudentName').value.trim(),
      fatherName: $('editFatherName').value.trim(),
      motherName: $('editMotherName').value.trim(),
      schoolName: $('editSchoolName').value.trim(),
      udiseCode: $('editUdiseCode').value.trim(),
      className: $('editClassName').value.trim(),
      section: $('editSection').value.trim(),
      rollNumber: $('editRollNumber').value.trim(),
      regNumber: $('editRegNumber').value.trim(),
      dob: $('editDob').value.trim(),
      academicSession: $('editSession').value.trim(),
      examName: $('editExamName').value.trim(),
      marks
    };
    if (editingStudentId) {
      SM.updateStudent(editingStudentId, data);
      showToast(`Updated marks & record for ${data.studentName}`, 'success');
    } else {
      SM.addStudent(data);
      showToast(`Added student ${data.studentName}`, 'success');
    }
    closeStudentModal();
  }

  /* ==================== EVENTS ==================== */
  function bindEvents() {
    document.querySelectorAll('.nav-item[data-view]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
    document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.goto)));
    $('mobileMenuBtn').addEventListener('click', () => {
      $('sidebar').classList.toggle('open');
      $('sidebarOverlay').classList.toggle('open');
    });
    $('sidebarOverlay').addEventListener('click', () => {
      $('sidebar').classList.remove('open');
      $('sidebarOverlay').classList.remove('open');
    });

    // Demo buttons
    document.querySelectorAll('.btn-load-demo').forEach((b) => b.addEventListener('click', () => {
      SM.loadDemoStudents();
      renderSubjectsTable();
      showToast('Loaded 10 realistic demo students (English + Hindi, High/Avg/Low/Fail/AB/EX)!', 'success');
      addActivity('Demo Loaded', '10 students across 6 subjects');
    }));
    document.querySelectorAll('.btn-dl-demo-xlsx').forEach((b) => b.addEventListener('click', () => {
      try { EH.downloadDemoExcel(); showToast('Downloaded student-demo.xlsx', 'success'); } catch (e) { showToast(e.message, 'error'); }
    }));
    document.querySelectorAll('.btn-dl-demo-csv').forEach((b) => b.addEventListener('click', () => {
      EH.downloadDemoCSV(); showToast('Downloaded student-demo.csv (UTF-8 Hindi compatible)', 'success');
    }));
    document.querySelectorAll('.btn-dl-blank-xlsx').forEach((b) => b.addEventListener('click', () => {
      try { EH.downloadBlankTemplate(); showToast('Downloaded Blank Excel Template (.xlsx)', 'success'); } catch (e) { showToast(e.message, 'error'); }
    }));
    document.querySelectorAll('.btn-preview-sample').forEach((b) => b.addEventListener('click', () => {
      if (!SM.getAllStudents().length) SM.loadDemoStudents();
      switchView('preview');
    }));
    document.querySelectorAll('.btn-generate-sample-pdf').forEach((b) => b.addEventListener('click', () => {
      if (!SM.getAllStudents().length) SM.loadDemoStudents();
      runPDF([SM.getActiveStudent()], 'Sample Marksheet');
    }));

    // Upload dropzone
    const dz = $('excelDropzone'), fi = $('excelFileInput');
    dz.addEventListener('click', () => fi.click());
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('dragover'); if (e.dataTransfer.files[0]) handleUpload(e.dataTransfer.files[0]); });
    fi.addEventListener('change', (e) => { if (e.target.files[0]) { handleUpload(e.target.files[0]); e.target.value = ''; } });

    async function handleUpload(file) {
      try {
        const res = await EH.parseSpreadsheetFile(file);
        SM.setStudents(res.records, true);
        renderSubjectsTable();
        const s = SM.getSummary();
        showToast(`Imported ${s.total} students & ${s.subjects} subjects from ${res.fileName}`, 'success');
        addActivity('Excel Import', `${res.fileName} — ${s.total} students`);
      } catch (err) { showToast(err.message, 'error'); }
    }

    // Student records search/filter/sort/actions
    $('studentSearchInput').addEventListener('input', (e) => SM.setSearch(e.target.value));
    $('filterClassSelect').addEventListener('change', (e) => SM.setClassFilter(e.target.value));
    $('filterSectionSelect').addEventListener('change', (e) => SM.setSectionFilter(e.target.value));
    $('filterStatusSelect').addEventListener('change', (e) => SM.setStatusFilter(e.target.value));
    document.querySelectorAll('#studentsTable thead th[data-sort]').forEach((th) => th.addEventListener('click', () => SM.setSort(th.dataset.sort)));

    $('btnSelectAllStudents').addEventListener('click', () => SM.selectAll());
    $('btnSelectValidStudents').addEventListener('click', () => SM.selectValidOnly());
    $('btnDeselectAllStudents').addEventListener('click', () => SM.deselectAll());
    $('btnAddStudent').addEventListener('click', () => openStudentModal(null));
    $('btnExportCorrectedExcel').addEventListener('click', () => {
      try { EH.exportCorrectedExcel(SM.getAllStudents()); showToast('Exported calculated results to Excel (.xlsx)', 'success'); } catch (e) { showToast(e.message, 'warn'); }
    });
    $('btnClearStudents').addEventListener('click', () => {
      if (SM.getAllStudents().length && confirm('Clear all student records from this session?')) { SM.clearAll(); showToast('Cleared all records.', 'info'); }
    });

    const consent = $('consentSaveLocal');
    if (consent) {
      consent.checked = SM.getSaveConsent();
      consent.addEventListener('change', (e) => SM.setSaveConsent(e.target.checked));
    }

    // Exam Settings save
    $('btnSaveExamSettings').addEventListener('click', () => {
      MC.updateExamSettings({
        schoolName: $('examSchoolName').value.trim(),
        schoolAddress: $('examSchoolAddress').value.trim(),
        udiseCode: $('examUdiseCode').value.trim(),
        examName: $('examNameInput').value.trim(),
        academicSession: $('examSessionInput').value.trim(),
        defaultClass: $('examClassInput').value.trim(),
        defaultSection: $('examSectionInput').value.trim(),
        examDate: $('examDateInput').value,
        resultDate: $('examResultDateInput').value,
        absentCode: $('examAbsentCode').value.trim().toUpperCase() || 'AB',
        exemptCode: $('examExemptCode').value.trim().toUpperCase() || 'EX'
      });
      MC.updateDivisions({
        first: $('divFirstMin').value,
        second: $('divSecondMin').value,
        third: $('divThirdMin').value
      });
      const newGrading = [];
      $('gradingConfigBody').querySelectorAll('tr').forEach((tr) => {
        newGrading.push({
          min: tr.querySelector('.gr-min').value,
          max: tr.querySelector('.gr-max').value,
          grade: tr.querySelector('.gr-code').value,
          remark: tr.querySelector('.gr-rem').value
        });
      });
      MC.updateGrading(newGrading);
      showToast('Examination, Grading & Division rules saved — all results recalculated!', 'success');
    });

    // Subjects config save/add/remove
    $('btnAddSubject').addEventListener('click', () => {
      const name = $('newSubName').value.trim();
      if (!name) { showToast('Enter a subject name first.', 'warn'); return; }
      MC.addSubject({
        name,
        maxTheory: $('newSubTh').value,
        maxPractical: $('newSubPr').value,
        maxInternal: $('newSubIn').value,
        passingMarks: $('newSubPass').value,
        compulsory: $('newSubComp').checked
      });
      $('newSubName').value = '';
      renderSubjectsTable();
      showToast(`Added subject "${name}"`, 'success');
    });

    $('btnSaveSubjects').addEventListener('click', () => {
      const next = [];
      $('subjectsConfigBody').querySelectorAll('tr').forEach((tr) => {
        next.push({
          id: tr.dataset.subId,
          name: tr.querySelector('.sub-inp-name').value.trim(),
          maxTheory: tr.querySelector('.sub-inp-th').value,
          maxPractical: tr.querySelector('.sub-inp-pr').value,
          maxInternal: tr.querySelector('.sub-inp-in').value,
          passingMarks: tr.querySelector('.sub-inp-pass').value,
          compulsory: tr.querySelector('.sub-inp-comp').checked
        });
      });
      MC.setSubjects(next);
      renderSubjectsTable();
      showToast('Subject marks structure updated & all student totals recalculated!', 'success');
    });

    $('btnResetSubjects').addEventListener('click', () => {
      MC.resetSubjectsDefault();
      renderSubjectsTable();
      showToast('Restored default 6 school subjects.', 'info');
    });

    // Delegated clicks & checkboxes
    document.addEventListener('change', (e) => {
      if (e.target.classList.contains('stu-row-check') || e.target.classList.contains('bulk-row-check')) {
        SM.toggleSelect(e.target.dataset.id, e.target.checked);
      }
    });

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const id = btn.dataset.id;
      if (btn.classList.contains('btn-stu-preview')) { SM.setActiveStudent(id); switchView('preview'); }
      else if (btn.classList.contains('btn-stu-pdf')) { const s = SM.getStudentById(id); if (s) runPDF([s], s.studentName); }
      else if (btn.classList.contains('btn-stu-print')) { const s = SM.getStudentById(id); if (s) runPrint([s], s.studentName); }
      else if (btn.classList.contains('btn-stu-edit')) { openStudentModal(id); }
      else if (btn.classList.contains('btn-stu-del')) {
        const s = SM.getStudentById(id);
        if (s && confirm(`Delete record for "${s.studentName}"?`)) { SM.deleteStudent(id); showToast('Record deleted.', 'info'); }
      } else if (btn.classList.contains('btn-del-sub')) {
        if (!MC.removeSubject(btn.dataset.subId)) showToast('At least one subject is required.', 'warn');
        else { renderSubjectsTable(); showToast('Subject removed.', 'info'); }
      }
    });

    // Modal
    $('studentModalForm').addEventListener('submit', saveStudentModal);
    $('btnCloseStudentModal').addEventListener('click', closeStudentModal);
    $('btnCancelStudentModal').addEventListener('click', closeStudentModal);

    // Orientation buttons
    document.querySelectorAll('.orient-btn[data-orient]').forEach((b) => b.addEventListener('click', () => {
      MG.updateDesign({ orientation: b.dataset.orient });
      renderStats();
    }));

    // Designer inputs
    [
      ['designTitle', 'title'], ['designFontFamily', 'fontFamily'],
      ['designPrimaryColor', 'primaryColor'], ['designAccentColor', 'accentColor'],
      ['designTextColor', 'textColor'], ['designBgColor', 'bgColor'],
      ['designTeacherLabel', 'teacherLabel'], ['designExamInchargeLabel', 'examInchargeLabel'],
      ['designPrincipalLabel', 'principalLabel'], ['designStampLabel', 'stampLabel'],
      ['designRemarksPass', 'remarksPass'], ['designRemarksFail', 'remarksFail'],
      ['designWatermarkText', 'watermarkText']
    ].forEach(([id, key]) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => MG.updateDesign({ [key]: el.value }));
      el.addEventListener('change', () => MG.updateDesign({ [key]: el.value }));
    });

    $('designFontScale').addEventListener('input', (e) => {
      $('designFontScaleVal').textContent = e.target.value + '%';
      MG.updateDesign({ fontScale: Number(e.target.value) });
    });

    [['toggleMsLogo', 'showLogo'], ['toggleMsStamp', 'showStamp'], ['toggleMsWatermark', 'showWatermark'], ['toggleMsRemarks', 'showRemarks']]
      .forEach(([id, key]) => $(id).addEventListener('change', (e) => MG.updateDesign({ [key]: e.target.checked })));

    [
      ['uploadMsLogo', 'schoolLogoDataUrl', 'School logo updated'],
      ['uploadTeacherSig', 'teacherSigDataUrl', 'Class Teacher signature uploaded'],
      ['uploadExamSig', 'examInchargeSigDataUrl', 'Exam In-charge signature uploaded'],
      ['uploadPrincipalSig', 'principalSigDataUrl', 'Principal signature uploaded'],
      ['uploadSchoolStamp', 'stampDataUrl', 'School seal uploaded']
    ].forEach(([id, key, msg]) => {
      $(id).addEventListener('change', async (e) => {
        if (!e.target.files[0]) return;
        try { MG.updateDesign({ [key]: await readDataUrl(e.target.files[0]) }); showToast(msg, 'success'); } catch (err) { showToast(err.message, 'error'); }
        e.target.value = '';
      });
    });

    $('btnResetLogoDefault').addEventListener('click', () => MG.updateDesign({ schoolLogoDataUrl: MG.DEFAULT_LOGO_PATH }));
    $('btnResetDesign').addEventListener('click', () => { MG.resetDesign(); syncDesignerControls(); showToast('Design reset to default.', 'info'); });

    // Student switcher & Zoom
    ['designerStudentSelect', 'previewStudentSelect'].forEach((id) => $(id).addEventListener('change', (e) => { if (e.target.value) SM.setActiveStudent(e.target.value); }));
    $('btnDesignerPrevStu').addEventListener('click', () => SM.stepActiveStudent(-1));
    $('btnDesignerNextStu').addEventListener('click', () => SM.stepActiveStudent(1));
    $('btnPreviewPrevStu').addEventListener('click', () => SM.stepActiveStudent(-1));
    $('btnPreviewNextStu').addEventListener('click', () => SM.stepActiveStudent(1));

    $('designerZoomSlider').addEventListener('input', (e) => { designerZoom = Number(e.target.value); $('designerZoomVal').textContent = designerZoom + '%'; renderAllPreviews(); });
    $('fullPreviewZoomSlider').addEventListener('input', (e) => { fullPreviewZoom = Number(e.target.value); $('fullPreviewZoomVal').textContent = fullPreviewZoom + '%'; renderAllPreviews(); });

    $('btnPreviewDownloadPdf').addEventListener('click', () => runPDF([SM.getActiveStudent()], SM.getActiveStudent().studentName));
    $('btnPreviewPrint').addEventListener('click', () => runPrint([SM.getActiveStudent()], SM.getActiveStudent().studentName));

    // Bulk controls
    $('bulkSearchInput').addEventListener('input', (e) => { bulkSearch = e.target.value.trim(); renderBulkTable(); });
    $('btnBulkSelectAll').addEventListener('click', () => SM.selectAll());
    $('btnBulkDeselectAll').addEventListener('click', () => SM.deselectAll());

    // All 6 Download & Print buttons
    document.querySelectorAll('.btn-pdf-all').forEach((b) => b.addEventListener('click', () => runPDF(SM.getValidStudents(), 'All Valid Students')));
    document.querySelectorAll('.btn-pdf-selected').forEach((b) => b.addEventListener('click', () => runPDF(SM.getSelectedStudents(true), 'Selected Students')));
    document.querySelectorAll('.btn-pdf-individual').forEach((b) => b.addEventListener('click', () => {
      const selId = currentView === 'bulk' ? $('bulkIndividualSelect').value : $('exportIndividualSelect').value;
      const stu = (selId && SM.getStudentById(selId)) || SM.getActiveStudent();
      runPDF([stu], stu.studentName);
    }));
    document.querySelectorAll('.btn-print-all').forEach((b) => b.addEventListener('click', () => runPrint(SM.getValidStudents(), 'All Valid Students')));
    document.querySelectorAll('.btn-print-selected').forEach((b) => b.addEventListener('click', () => runPrint(SM.getSelectedStudents(true), 'Selected Students')));
    document.querySelectorAll('.btn-print-individual').forEach((b) => b.addEventListener('click', () => {
      const selId = currentView === 'bulk' ? $('bulkIndividualSelect').value : $('exportIndividualSelect').value;
      const stu = (selId && SM.getStudentById(selId)) || SM.getActiveStudent();
      runPrint([stu], stu.studentName);
    }));
  }

  function init() {
    renderColumnSpecGrid();
    renderSubjectsTable();
    syncExamForm();
    renderThemeCards();
    syncDesignerControls();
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
    MG.subscribe(() => { renderAllPreviews(); renderStats(); });
    refreshAll();
    renderActivityLog();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
