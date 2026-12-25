/* ==========================================================================
   Computer Science Teacher Marksheet Pro — Student Records Manager
   Manages student records, 10 realistic demo students (English + Hindi,
   High/Avg/Low/Fail-1/Practical/AB/EX), duplicate Roll No detection,
   search, class/section filters, sorting, and consent-gated local storage.
   ========================================================================== */

(function (global) {
  'use strict';

  const STORAGE_KEY_DATA    = 'cst_mspro_students_v1';
  const STORAGE_KEY_CONSENT = 'cst_mspro_consent_v1';
  const DEVANAGARI_RE       = /[\u0900-\u097F]/;

  const DEMO_STUDENTS = [
    {
      serialNumber: '1', studentName: 'Aarav Kumar Sharma', fatherName: 'Rajesh Kumar Sharma', motherName: 'Sunita Devi',
      schoolName: 'Govt. Senior Secondary School, Patna', udiseCode: '10280104502', className: 'Class 10', section: 'A',
      rollNumber: '101', regNumber: 'REG-2026-1001', dob: '2011-04-12', academicSession: '2026-27', examName: 'Annual Examination 2026-27',
      marks: {
        hindi: { theory: '88' }, english: { theory: '91' }, mathematics: { theory: '95' },
        science: { theory: '74', practical: '19' }, social_science: { theory: '89' },
        computer_science: { theory: '58', practical: '24', internal: '8' }
      }
    },
    {
      serialNumber: '2', studentName: 'Ananya Kumari', fatherName: 'Manoj Kumar Singh', motherName: 'Kavita Singh',
      schoolName: 'Govt. Senior Secondary School, Patna', udiseCode: '10280104502', className: 'Class 10', section: 'A',
      rollNumber: '102', regNumber: 'REG-2026-1002', dob: '2011-08-19', academicSession: '2026-27', examName: 'Annual Examination 2026-27',
      marks: {
        hindi: { theory: '84' }, english: { theory: '86' }, mathematics: { theory: '89' },
        science: { theory: '70', practical: '18' }, social_science: { theory: '82' },
        computer_science: { theory: '57', practical: '24', internal: '9' }
      }
    },
    {
      serialNumber: '3', studentName: 'आरव कुमार वर्मा', fatherName: 'संजय कुमार वर्मा', motherName: 'मीना देवी',
      schoolName: 'राजकीय उच्च माध्यमिक विद्यालय, पटना', udiseCode: '10280104502', className: 'कक्षा 10', section: 'अ',
      rollNumber: '103', regNumber: 'REG-2026-1003', dob: '2011-02-25', academicSession: '2026-27', examName: 'वार्षिक परीक्षा 2026-27',
      marks: {
        hindi: { theory: '78' }, english: { theory: '72' }, mathematics: { theory: '81' },
        science: { theory: '61', practical: '17' }, social_science: { theory: '74' },
        computer_science: { theory: '50', practical: '21', internal: '7' }
      }
    },
    {
      serialNumber: '4', studentName: 'प्रिया कुमारी', fatherName: 'अशोक कुमार मिश्रा', motherName: 'रेखा मिश्रा',
      schoolName: 'राजकीय उच्च माध्यमिक विद्यालय, पटना', udiseCode: '10280104502', className: 'कक्षा 10', section: 'अ',
      rollNumber: '104', regNumber: 'REG-2026-1004', dob: '2011-06-14', academicSession: '2026-27', examName: 'वार्षिक परीक्षा 2026-27',
      marks: {
        hindi: { theory: '62' }, english: { theory: '55' }, mathematics: { theory: '54' },
        science: { theory: '42', practical: '15' }, social_science: { theory: '58' },
        computer_science: { theory: '38', practical: '16', internal: '4' }
      }
    },
    {
      serialNumber: '5', studentName: 'Rohan Raj', fatherName: 'Dinesh Prasad', motherName: 'Poonam Devi',
      schoolName: 'Govt. Senior Secondary School, Patna', udiseCode: '10280104502', className: 'Class 10', section: 'B',
      rollNumber: '105', regNumber: 'REG-2026-1005', dob: '2011-11-03', academicSession: '2026-27', examName: 'Annual Examination 2026-27',
      marks: {
        hindi: { theory: '41' }, english: { theory: '38' }, mathematics: { theory: '36' },
        science: { theory: '26', practical: '12' }, social_science: { theory: '42' },
        computer_science: { theory: '24', practical: '13', internal: '5' }
      }
    },
    {
      serialNumber: '6', studentName: 'Vikram Kumar', fatherName: 'Suresh Prasad', motherName: 'Geeta Devi',
      schoolName: 'Govt. Senior Secondary School, Patna', udiseCode: '10280104502', className: 'Class 10', section: 'B',
      rollNumber: '106', regNumber: 'REG-2026-1006', dob: '2011-09-21', academicSession: '2026-27', examName: 'Annual Examination 2026-27',
      marks: {
        hindi: { theory: '72' }, english: { theory: '68' }, mathematics: { theory: '24' },
        science: { theory: '58', practical: '17' }, social_science: { theory: '69' },
        computer_science: { theory: '48', practical: '20', internal: '6' }
      }
    },
    {
      serialNumber: '7', studentName: 'Sneha Bharti', fatherName: 'Vinod Kumar', motherName: 'Suman Kumari',
      schoolName: 'Govt. Senior Secondary School, Patna', udiseCode: '10280104502', className: 'Class 10', section: 'A',
      rollNumber: '107', regNumber: 'REG-2026-1007', dob: '2011-01-18', academicSession: '2026-27', examName: 'Annual Examination 2026-27',
      marks: {
        hindi: { theory: '82' }, english: { theory: '85' }, mathematics: { theory: '92' },
        science: { theory: '76', practical: '20' }, social_science: { theory: '84' },
        computer_science: { theory: '60', practical: '25', internal: '6' }
      }
    },
    {
      serialNumber: '8', studentName: 'Md. Zeeshan Alam', fatherName: 'Md. Irfan Alam', motherName: 'Shabana Parveen',
      schoolName: 'Govt. Senior Secondary School, Patna', udiseCode: '10280104502', className: 'Class 10', section: 'B',
      rollNumber: '108', regNumber: 'REG-2026-1008', dob: '2011-05-30', academicSession: '2026-27', examName: 'Annual Examination 2026-27',
      marks: {
        hindi: { theory: '65' }, english: { theory: '64' }, mathematics: { theory: '70' },
        science: { theory: '52', practical: 'AB' }, social_science: { theory: '66' },
        computer_science: { theory: '44', practical: '19', internal: '6' }
      }
    },
    {
      serialNumber: '9', studentName: 'Kritika Sinha', fatherName: 'Alok Kumar Sinha', motherName: 'Neha Sinha',
      schoolName: 'Govt. Senior Secondary School, Patna', udiseCode: '10280104502', className: 'Class 10', section: 'A',
      rollNumber: '109', regNumber: 'REG-2026-1009', dob: '2011-07-09', academicSession: '2026-27', examName: 'Annual Examination 2026-27',
      marks: {
        hindi: { theory: 'EX' }, english: { theory: '82' }, mathematics: { theory: '86' },
        science: { theory: '68', practical: '18' }, social_science: { theory: '79' },
        computer_science: { theory: '54', practical: '22', internal: '8' }
      }
    },
    {
      serialNumber: '10', studentName: 'शुभम कुमार झा', fatherName: 'पंकज कुमार झा', motherName: 'अनिता झा',
      schoolName: 'राजकीय उच्च माध्यमिक विद्यालय, पटना', udiseCode: '10280104502', className: 'कक्षा 10', section: 'अ',
      rollNumber: '110', regNumber: 'REG-2026-1010', dob: '2011-03-15', academicSession: '2026-27', examName: 'वार्षिक परीक्षा 2026-27',
      marks: {
        hindi: { theory: '92' }, english: { theory: '89' }, mathematics: { theory: '96' },
        science: { theory: '75', practical: '20' }, social_science: { theory: '91' },
        computer_science: { theory: '61', practical: '24', internal: '9' }
      }
    }
  ];

  const state = {
    students: [],
    selectedIds: new Set(),
    activeStudentId: null,
    searchQuery: '',
    classFilter: '',
    sectionFilter: '',
    statusFilter: 'all', // all | PASS | FAIL | issues
    sortField: 'rollNumber',
    sortDir: 'asc',
    generatedCount: 0,
    saveConsent: false,
    listeners: []
  };

  function makeId() {
    return 'ms_' + Math.random().toString(36).slice(2, 9) + '_' + Date.now().toString(36);
  }
  function clean(v) { return v === null || v === undefined ? '' : String(v).trim(); }

  function normalizeStudent(raw, idx) {
    const marksCopy = {};
    if (raw.marks && typeof raw.marks === 'object') {
      for (const [k, v] of Object.entries(raw.marks)) {
        marksCopy[k] = {
          theory: clean(v?.theory),
          practical: clean(v?.practical),
          internal: clean(v?.internal)
        };
      }
    }
    return {
      id: raw.id || makeId(),
      serialNumber: clean(raw.serialNumber || (idx + 1)),
      studentName: clean(raw.studentName),
      fatherName: clean(raw.fatherName),
      motherName: clean(raw.motherName),
      schoolName: clean(raw.schoolName),
      udiseCode: clean(raw.udiseCode),
      className: clean(raw.className),
      section: clean(raw.section),
      rollNumber: clean(raw.rollNumber),
      regNumber: clean(raw.regNumber),
      dob: clean(raw.dob),
      academicSession: clean(raw.academicSession),
      examName: clean(raw.examName),
      marks: marksCopy,
      // computed
      calc: null,
      isDuplicateRoll: false,
      errors: [],
      isValid: true,
      hasHindi: false
    };
  }

  function recomputeAll() {
    const rollCounts = Object.create(null);
    state.students.forEach((s) => {
      const key = `${s.className.toLowerCase()}|${s.section.toLowerCase()}|${s.rollNumber.toLowerCase()}`;
      if (s.rollNumber) rollCounts[key] = (rollCounts[key] || 0) + 1;
    });

    state.students.forEach((s) => {
      const errs = [];
      if (!s.studentName) errs.push('Missing Student Name');
      if (!s.rollNumber)  errs.push('Missing Roll Number');
      const key = `${s.className.toLowerCase()}|${s.section.toLowerCase()}|${s.rollNumber.toLowerCase()}`;
      s.isDuplicateRoll = Boolean(s.rollNumber && rollCounts[key] > 1);
      if (s.isDuplicateRoll) errs.push('Duplicate Roll Number');

      s.calc = global.MarksCalculator.evaluateStudent(s);
      if (s.calc.errors.length) errs.push(...s.calc.errors);

      s.errors = errs;
      s.isValid = errs.length === 0;
      s.hasHindi = DEVANAGARI_RE.test(`${s.studentName} ${s.fatherName} ${s.schoolName}`);
    });

    if (state.students.length > 0) {
      if (!state.activeStudentId || !state.students.some((s) => s.id === state.activeStudentId)) {
        state.activeStudentId = state.students[0].id;
      }
    } else {
      state.activeStudentId = null;
    }

    const validIds = new Set(state.students.map((s) => s.id));
    state.selectedIds.forEach((id) => { if (!validIds.has(id)) state.selectedIds.delete(id); });

    persistIfConsented();
  }

  function persistIfConsented() {
    try {
      if (state.saveConsent) {
        localStorage.setItem(STORAGE_KEY_CONSENT, '1');
        localStorage.setItem(STORAGE_KEY_DATA, JSON.stringify(state.students.map((s) => {
          const copy = Object.assign({}, s);
          delete copy.calc;
          return copy;
        })));
      } else {
        localStorage.removeItem(STORAGE_KEY_CONSENT);
        localStorage.removeItem(STORAGE_KEY_DATA);
      }
    } catch (_) {}
  }

  function notify() {
    state.listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  }

  function init() {
    if (global.MarksCalculator) {
      global.MarksCalculator.subscribe(() => {
        recomputeAll();
        notify();
      });
    }
    try {
      state.saveConsent = localStorage.getItem(STORAGE_KEY_CONSENT) === '1';
      if (state.saveConsent) {
        const raw = localStorage.getItem(STORAGE_KEY_DATA);
        if (raw) {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr) && arr.length) {
            state.students = arr.map((r, i) => normalizeStudent(r, i));
            recomputeAll();
            state.students.forEach((s) => { if (s.isValid) state.selectedIds.add(s.id); });
          }
        }
      }
    } catch (_) {}
  }

  function setStudents(list, autoSelectValid = true) {
    state.students = (list || []).map((r, i) => normalizeStudent(r, i));
    state.selectedIds.clear();
    recomputeAll();
    if (autoSelectValid) {
      state.students.forEach((s) => { if (s.isValid) state.selectedIds.add(s.id); });
    }
    notify();
  }

  function loadDemoStudents() {
    global.MarksCalculator.resetSubjectsDefault();
    setStudents(DEMO_STUDENTS, true);
    return state.students;
  }

  function addStudent(raw) {
    const stu = normalizeStudent(raw, state.students.length);
    state.students.push(stu);
    recomputeAll();
    if (stu.isValid) state.selectedIds.add(stu.id);
    state.activeStudentId = stu.id;
    notify();
    return stu;
  }

  function updateStudent(id, patch) {
    const idx = state.students.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    state.students[idx] = normalizeStudent(Object.assign({}, state.students[idx], patch, { id }), idx);
    recomputeAll();
    notify();
    return state.students[idx];
  }

  function deleteStudent(id) {
    state.students = state.students.filter((s) => s.id !== id);
    state.selectedIds.delete(id);
    recomputeAll();
    notify();
  }

  function clearAll() {
    state.students = [];
    state.selectedIds.clear();
    state.activeStudentId = null;
    recomputeAll();
    notify();
  }

  function getFilteredStudents() {
    let list = state.students.slice();
    if (state.classFilter) list = list.filter((s) => s.className === state.classFilter);
    if (state.sectionFilter) list = list.filter((s) => s.section === state.sectionFilter);
    if (state.statusFilter === 'PASS') list = list.filter((s) => s.isValid && s.calc.resultStatus === 'PASS');
    else if (state.statusFilter === 'FAIL') list = list.filter((s) => s.isValid && s.calc.resultStatus === 'FAIL');
    else if (state.statusFilter === 'issues') list = list.filter((s) => !s.isValid);

    if (state.searchQuery) {
      const q = state.searchQuery;
      list = list.filter((s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.regNumber.toLowerCase().includes(q) ||
        s.fatherName.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q)
      );
    }

    const f = state.sortField;
    const dir = state.sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (f === 'grandObtained') return ((a.calc?.grandObtained || 0) - (b.calc?.grandObtained || 0)) * dir;
      if (f === 'percentage')    return ((a.calc?.percentage || 0) - (b.calc?.percentage || 0)) * dir;
      const va = a[f] || '';
      const vb = b[f] || '';
      const na = Number(va), nb = Number(vb);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && va !== '' && vb !== '') return (na - nb) * dir;
      return String(va).localeCompare(String(vb), 'en', { numeric: true, sensitivity: 'base' }) * dir;
    });
    return list;
  }

  function getSummary() {
    const total = state.students.length;
    const valid = state.students.filter((s) => s.isValid).length;
    const passed = state.students.filter((s) => s.isValid && s.calc?.resultStatus === 'PASS').length;
    const failed = state.students.filter((s) => s.isValid && s.calc?.resultStatus === 'FAIL').length;
    const issues = total - valid;
    const dupRolls = state.students.filter((s) => s.isDuplicateRoll).length;
    return {
      total,
      subjects: global.MarksCalculator.getSubjects().length,
      valid,
      passed,
      failed,
      issues,
      dupRolls,
      selected: state.selectedIds.size,
      generated: state.generatedCount
    };
  }

  function getDistinctClasses() {
    return Array.from(new Set(state.students.map((s) => s.className).filter(Boolean))).sort();
  }
  function getDistinctSections() {
    return Array.from(new Set(state.students.map((s) => s.section).filter(Boolean))).sort();
  }

  function getFallbackSampleStudent() {
    const sample = normalizeStudent(DEMO_STUDENTS[0], 0);
    sample.calc = global.MarksCalculator.evaluateStudent(sample);
    return sample;
  }

  init();

  global.StudentManager = {
    DEMO_STUDENTS,
    subscribe: (fn) => state.listeners.push(fn),
    setStudents,
    loadDemoStudents,
    addStudent,
    updateStudent,
    deleteStudent,
    clearAll,
    recomputeAll: () => { recomputeAll(); notify(); },
    toggleSelect: (id, v) => {
      if (typeof v === 'boolean') { if (v) state.selectedIds.add(id); else state.selectedIds.delete(id); }
      else if (state.selectedIds.has(id)) state.selectedIds.delete(id);
      else state.selectedIds.add(id);
      notify();
    },
    selectAll: () => { state.students.forEach((s) => state.selectedIds.add(s.id)); notify(); },
    selectValidOnly: () => { state.selectedIds.clear(); state.students.forEach((s) => { if (s.isValid) state.selectedIds.add(s.id); }); notify(); },
    deselectAll: () => { state.selectedIds.clear(); notify(); },
    isSelected: (id) => state.selectedIds.has(id),
    setSearch: (q) => { state.searchQuery = clean(q).toLowerCase(); notify(); },
    setClassFilter: (v) => { state.classFilter = v || ''; notify(); },
    setSectionFilter: (v) => { state.sectionFilter = v || ''; notify(); },
    setStatusFilter: (v) => { state.statusFilter = v || 'all'; notify(); },
    setSort: (f) => {
      if (state.sortField === f) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else { state.sortField = f; state.sortDir = (f === 'percentage' || f === 'grandObtained') ? 'desc' : 'asc'; }
      notify();
    },
    setActiveStudent: (id) => { if (state.students.some((s) => s.id === id)) { state.activeStudentId = id; notify(); } },
    stepActiveStudent: (delta) => {
      if (!state.students.length) return;
      const idx = state.students.findIndex((s) => s.id === state.activeStudentId);
      state.activeStudentId = state.students[(idx + delta + state.students.length) % state.students.length].id;
      notify();
    },
    getActiveStudent: () => state.students.find((s) => s.id === state.activeStudentId) || state.students[0] || getFallbackSampleStudent(),
    getAllStudents: () => state.students,
    getFilteredStudents,
    getValidStudents: () => state.students.filter((s) => s.isValid),
    getSelectedStudents: (validOnly = true) => state.students.filter((s) => state.selectedIds.has(s.id) && (!validOnly || s.isValid)),
    getStudentById: (id) => state.students.find((s) => s.id === id) || null,
    getDistinctClasses,
    getDistinctSections,
    getSummary,
    recordGenerated: (n) => { state.generatedCount += Math.max(0, Number(n) || 0); notify(); },
    getSaveConsent: () => state.saveConsent,
    setSaveConsent: (v) => { state.saveConsent = Boolean(v); persistIfConsented(); notify(); }
  };
})(window);
