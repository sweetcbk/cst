/* ==========================================================================
   Computer Science Teacher Certificate Pro — Student Records Manager
   Handles in-memory student records, validation, search, sort, selection,
   demo dataset, and optional consent-based local storage.
   ========================================================================== */

(function (global) {
  'use strict';

  const STORAGE_KEY_STUDENTS = 'cst_certpro_students_v1';
  const STORAGE_KEY_CONSENT  = 'cst_certpro_save_consent_v1';

  const DEVANAGARI_RE = /[\u0900-\u097F]/;

  const DEMO_STUDENTS = [
    {
      serialNumber: '1',
      studentName: 'Aarav Kumar Sharma',
      fatherName: 'Rajesh Kumar Sharma',
      motherName: 'Sunita Devi',
      schoolName: 'Govt. Senior Secondary School, Patna',
      udiseCode: '10280104502',
      className: 'Class 10',
      section: 'A',
      rollNumber: '101',
      dob: '2011-04-12',
      academicSession: '2026-27',
      certificateNumber: 'CST-2026-001',
      achievement: 'First Position in Annual Computer Science Olympiad'
    },
    {
      serialNumber: '2',
      studentName: 'Ananya Kumari',
      fatherName: 'Manoj Kumar Singh',
      motherName: 'Kavita Singh',
      schoolName: 'Govt. Senior Secondary School, Patna',
      udiseCode: '10280104502',
      className: 'Class 10',
      section: 'A',
      rollNumber: '102',
      dob: '2011-08-19',
      academicSession: '2026-27',
      certificateNumber: 'CST-2026-002',
      achievement: 'Outstanding Performance in Science & Robotics Exhibition'
    },
    {
      serialNumber: '3',
      studentName: 'आरव कुमार वर्मा',
      fatherName: 'संजय कुमार वर्मा',
      motherName: 'मीना देवी',
      schoolName: 'राजकीय उच्च माध्यमिक विद्यालय, पटना',
      udiseCode: '10280104502',
      className: 'कक्षा 10',
      section: 'अ',
      rollNumber: '103',
      dob: '2011-02-25',
      academicSession: '2026-27',
      certificateNumber: 'CST-2026-003',
      achievement: 'वार्षिक विज्ञान एवं कंप्यूटर प्रतियोगिता में प्रथम स्थान'
    },
    {
      serialNumber: '4',
      studentName: 'प्रिया कुमारी',
      fatherName: 'अशोक कुमार मिश्रा',
      motherName: 'रेखा मिश्रा',
      schoolName: 'राजकीय उच्च माध्यमिक विद्यालय, पटना',
      udiseCode: '10280104502',
      className: 'कक्षा 10',
      section: 'अ',
      rollNumber: '104',
      dob: '2011-06-14',
      academicSession: '2026-27',
      certificateNumber: 'CST-2026-004',
      achievement: 'उत्कृष्ट शैक्षणिक प्रदर्शन एवं अनुशासन हेतु विशेष सम्मान'
    },
    {
      serialNumber: '5',
      studentName: 'Rohan Raj',
      fatherName: 'Dinesh Prasad',
      motherName: 'Poonam Devi',
      schoolName: 'Govt. Senior Secondary School, Patna',
      udiseCode: '10280104502',
      className: 'Class 12',
      section: 'B',
      rollNumber: '201',
      dob: '2009-11-03',
      academicSession: '2026-27',
      certificateNumber: 'CST-2026-005',
      achievement: 'Best Coding Project Award in Python & Web Development'
    },
    {
      serialNumber: '6',
      studentName: 'Sneha Bharti',
      fatherName: 'Vinod Kumar',
      motherName: 'Suman Kumari',
      schoolName: 'Govt. Senior Secondary School, Patna',
      udiseCode: '10280104502',
      className: 'Class 12',
      section: 'B',
      rollNumber: '202',
      dob: '2009-09-21',
      academicSession: '2026-27',
      certificateNumber: 'CST-2026-006',
      achievement: '100% Attendance & Academic Excellence Award'
    },
    {
      serialNumber: '7',
      studentName: 'आदित्य राज',
      fatherName: 'रमेश प्रसाद यादव',
      motherName: 'सीता देवी',
      schoolName: 'राजकीय उच्च माध्यमिक विद्यालय, पटना',
      udiseCode: '10280104502',
      className: 'कक्षा 9',
      section: 'ब',
      rollNumber: '301',
      dob: '2012-01-18',
      academicSession: '2026-27',
      certificateNumber: 'CST-2026-007',
      achievement: 'अंतर-विद्यालय वाद-विवाद एवं प्रश्नोत्तरी प्रतियोगिता में विजेता'
    },
    {
      serialNumber: '8',
      studentName: 'Md. Zeeshan Alam',
      fatherName: 'Md. Irfan Alam',
      motherName: 'Shabana Parveen',
      schoolName: 'Govt. Senior Secondary School, Patna',
      udiseCode: '10280104502',
      className: 'Class 11',
      section: 'A',
      rollNumber: '401',
      dob: '2010-05-30',
      academicSession: '2026-27',
      certificateNumber: 'CST-2026-008',
      achievement: 'Excellence in Mathematics & Logical Reasoning Challenge'
    },
    {
      serialNumber: '9',
      studentName: 'Kritika Sinha',
      fatherName: 'Alok Kumar Sinha',
      motherName: 'Neha Sinha',
      schoolName: 'Govt. Senior Secondary School, Patna',
      udiseCode: '10280104502',
      className: 'Class 11',
      section: 'A',
      rollNumber: '402',
      dob: '2010-07-09',
      academicSession: '2026-27',
      certificateNumber: 'CST-2026-009',
      achievement: 'First Runner-Up in District Digital Poster Design Contest'
    },
    {
      serialNumber: '10',
      studentName: 'शुभम कुमार झा',
      fatherName: 'पंकज कुमार झा',
      motherName: 'अनिता झा',
      schoolName: 'राजकीय उच्च माध्यमिक विद्यालय, पटना',
      udiseCode: '10280104502',
      className: 'कक्षा 12',
      section: 'अ',
      rollNumber: '205',
      dob: '2009-03-15',
      academicSession: '2026-27',
      certificateNumber: 'CST-2026-010',
      achievement: 'राज्य स्तरीय कंप्यूटर विज्ञान एवं नवाचार सम्मान'
    }
  ];

  const state = {
    students: [],
    selectedIds: new Set(),
    activeStudentId: null,
    searchQuery: '',
    filterMode: 'all', // all | valid | issues | selected
    sortField: 'serialNumber',
    sortDir: 'asc',
    stats: {
      generated: 0,
      downloaded: 0
    },
    saveConsent: false,
    listeners: []
  };

  function makeId() {
    return 'stu_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
  }

  function cleanStr(v) {
    return v === null || v === undefined ? '' : String(v).trim();
  }

  function normalizeStudent(raw, idx) {
    return {
      id: raw.id || makeId(),
      serialNumber: cleanStr(raw.serialNumber || (idx + 1)),
      studentName: cleanStr(raw.studentName),
      fatherName: cleanStr(raw.fatherName),
      motherName: cleanStr(raw.motherName),
      schoolName: cleanStr(raw.schoolName),
      udiseCode: cleanStr(raw.udiseCode),
      className: cleanStr(raw.className),
      section: cleanStr(raw.section),
      rollNumber: cleanStr(raw.rollNumber),
      dob: cleanStr(raw.dob),
      academicSession: cleanStr(raw.academicSession),
      certificateNumber: cleanStr(raw.certificateNumber),
      achievement: cleanStr(raw.achievement),
      // computed
      isValid: true,
      isDuplicateCert: false,
      errors: [],
      hasHindi: false
    };
  }

  function revalidateAll() {
    const certCounts = Object.create(null);
    state.students.forEach((s) => {
      const key = s.certificateNumber.toLowerCase();
      if (key) certCounts[key] = (certCounts[key] || 0) + 1;
    });

    state.students.forEach((s) => {
      const errors = [];
      if (!s.studentName) errors.push('Missing Student Name');
      if (!s.schoolName) errors.push('Missing School Name');
      if (!s.className) errors.push('Missing Class');
      if (!s.certificateNumber) errors.push('Missing Certificate Number');

      const key = s.certificateNumber.toLowerCase();
      s.isDuplicateCert = Boolean(key && certCounts[key] > 1);
      if (s.isDuplicateCert) {
        errors.push('Duplicate Certificate Number');
      }

      s.errors = errors;
      s.isValid = errors.length === 0;
      s.hasHindi = DEVANAGARI_RE.test(
        `${s.studentName} ${s.fatherName} ${s.motherName} ${s.schoolName} ${s.achievement}`
      );
    });

    if (state.students.length > 0) {
      if (!state.activeStudentId || !state.students.some((s) => s.id === state.activeStudentId)) {
        state.activeStudentId = state.students[0].id;
      }
    } else {
      state.activeStudentId = null;
    }

    // Prune deleted IDs from selection
    const validIdSet = new Set(state.students.map((s) => s.id));
    state.selectedIds.forEach((id) => {
      if (!validIdSet.has(id)) state.selectedIds.delete(id);
    });

    persistIfConsented();
  }

  function persistIfConsented() {
    try {
      if (state.saveConsent) {
        localStorage.setItem(STORAGE_KEY_CONSENT, '1');
        localStorage.setItem(STORAGE_KEY_STUDENTS, JSON.stringify(state.students));
      } else {
        localStorage.removeItem(STORAGE_KEY_CONSENT);
        localStorage.removeItem(STORAGE_KEY_STUDENTS);
      }
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  function notify() {
    state.listeners.forEach((fn) => {
      try { fn(); } catch (e) { console.error(e); }
    });
  }

  function init() {
    try {
      const consent = localStorage.getItem(STORAGE_KEY_CONSENT) === '1';
      state.saveConsent = consent;
      if (consent) {
        const raw = localStorage.getItem(STORAGE_KEY_STUDENTS);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length) {
            state.students = parsed.map((item, idx) => normalizeStudent(item, idx));
            revalidateAll();
            state.students.forEach((s) => {
              if (s.isValid) state.selectedIds.add(s.id);
            });
          }
        }
      }
    } catch (_) {
      // Ignore parse errors
    }
  }

  function subscribe(fn) {
    state.listeners.push(fn);
  }

  function setStudents(rawList, autoSelectValid = true) {
    state.students = (rawList || []).map((item, idx) => normalizeStudent(item, idx));
    state.selectedIds.clear();
    revalidateAll();
    if (autoSelectValid) {
      state.students.forEach((s) => {
        if (s.isValid) state.selectedIds.add(s.id);
      });
    }
    notify();
  }

  function loadDemoStudents() {
    setStudents(DEMO_STUDENTS, true);
    return state.students;
  }

  function addStudent(raw) {
    const stu = normalizeStudent(raw, state.students.length);
    state.students.push(stu);
    revalidateAll();
    if (stu.isValid) state.selectedIds.add(stu.id);
    state.activeStudentId = stu.id;
    notify();
    return stu;
  }

  function updateStudent(id, patch) {
    const idx = state.students.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    state.students[idx] = normalizeStudent(Object.assign({}, state.students[idx], patch, { id }), idx);
    revalidateAll();
    notify();
    return state.students[idx];
  }

  function deleteStudent(id) {
    state.students = state.students.filter((s) => s.id !== id);
    state.selectedIds.delete(id);
    revalidateAll();
    notify();
  }

  function clearAllStudents() {
    state.students = [];
    state.selectedIds.clear();
    state.activeStudentId = null;
    revalidateAll();
    notify();
  }

  function toggleSelect(id, forceVal) {
    if (typeof forceVal === 'boolean') {
      if (forceVal) state.selectedIds.add(id);
      else state.selectedIds.delete(id);
    } else if (state.selectedIds.has(id)) {
      state.selectedIds.delete(id);
    } else {
      state.selectedIds.add(id);
    }
    notify();
  }

  function selectAll(onlyVisible = false) {
    const list = onlyVisible ? getFilteredStudents() : state.students;
    list.forEach((s) => state.selectedIds.add(s.id));
    notify();
  }

  function selectValidOnly() {
    state.selectedIds.clear();
    state.students.forEach((s) => {
      if (s.isValid) state.selectedIds.add(s.id);
    });
    notify();
  }

  function deselectAll() {
    state.selectedIds.clear();
    notify();
  }

  function setSearch(q) {
    state.searchQuery = cleanStr(q).toLowerCase();
    notify();
  }

  function setFilter(mode) {
    state.filterMode = mode || 'all';
    notify();
  }

  function setSort(field) {
    if (state.sortField === field) {
      state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      state.sortField = field;
      state.sortDir = 'asc';
    }
    notify();
  }

  function setActiveStudent(id) {
    if (state.students.some((s) => s.id === id)) {
      state.activeStudentId = id;
      notify();
    }
  }

  function stepActiveStudent(delta) {
    if (!state.students.length) return;
    const idx = state.students.findIndex((s) => s.id === state.activeStudentId);
    const next = (idx + delta + state.students.length) % state.students.length;
    state.activeStudentId = state.students[next].id;
    notify();
  }

  function getActiveStudent() {
    return state.students.find((s) => s.id === state.activeStudentId) || state.students[0] || DEMO_STUDENTS[0];
  }

  function getFilteredStudents() {
    let list = state.students.slice();
    if (state.filterMode === 'valid') {
      list = list.filter((s) => s.isValid);
    } else if (state.filterMode === 'issues') {
      list = list.filter((s) => !s.isValid);
    } else if (state.filterMode === 'selected') {
      list = list.filter((s) => state.selectedIds.has(s.id));
    }

    if (state.searchQuery) {
      const q = state.searchQuery;
      list = list.filter((s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.fatherName.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        s.section.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.certificateNumber.toLowerCase().includes(q) ||
        s.schoolName.toLowerCase().includes(q)
      );
    }

    const field = state.sortField;
    const dir = state.sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      const va = a[field] || '';
      const vb = b[field] || '';
      const na = Number(va);
      const nb = Number(vb);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && va !== '' && vb !== '') {
        return (na - nb) * dir;
      }
      return String(va).localeCompare(String(vb), 'en', { numeric: true, sensitivity: 'base' }) * dir;
    });

    return list;
  }

  function getValidStudents() {
    return state.students.filter((s) => s.isValid);
  }

  function getSelectedStudents(validOnly = true) {
    return state.students.filter((s) => state.selectedIds.has(s.id) && (!validOnly || s.isValid));
  }

  function getSummary() {
    const total = state.students.length;
    const valid = state.students.filter((s) => s.isValid).length;
    const invalid = total - valid;
    const duplicates = state.students.filter((s) => s.isDuplicateCert).length;
    const selected = state.selectedIds.size;
    const hindiCount = state.students.filter((s) => s.hasHindi).length;
    return {
      total,
      valid,
      invalid,
      duplicates,
      selected,
      hindiCount,
      generated: state.stats.generated,
      downloaded: state.stats.downloaded
    };
  }

  function recordGenerated(count) {
    state.stats.generated += Math.max(0, Number(count) || 0);
    notify();
  }

  function recordDownloaded(count) {
    state.stats.downloaded += Math.max(0, Number(count) || 0);
    notify();
  }

  function setSaveConsent(enabled) {
    state.saveConsent = Boolean(enabled);
    persistIfConsented();
    notify();
  }

  init();

  global.StudentManager = {
    DEMO_STUDENTS,
    subscribe,
    setStudents,
    loadDemoStudents,
    addStudent,
    updateStudent,
    deleteStudent,
    clearAllStudents,
    toggleSelect,
    selectAll,
    selectValidOnly,
    deselectAll,
    setSearch,
    setFilter,
    setSort,
    setActiveStudent,
    stepActiveStudent,
    getActiveStudent,
    getAllStudents: () => state.students,
    getFilteredStudents,
    getValidStudents,
    getSelectedStudents,
    isSelected: (id) => state.selectedIds.has(id),
    getStudentById: (id) => state.students.find((s) => s.id === id) || null,
    getSummary,
    recordGenerated,
    recordDownloaded,
    getSaveConsent: () => state.saveConsent,
    setSaveConsent
  };
})(window);
