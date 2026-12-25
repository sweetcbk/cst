/* ==========================================================================
   Computer Science Teacher Marksheet Pro — Excel & CSV Handler
   Dynamic subject column detection (Theory / Practical / Internal or Total),
   UTF-8 Hindi CSV support, Blank/Demo templates, and Corrected Excel Export.
   ========================================================================== */

(function (global) {
  'use strict';

  const META_COLUMNS = [
    { col: 'A', key: 'serialNumber',    header: 'Serial Number',       required: false },
    { col: 'B', key: 'studentName',     header: 'Student Name',        required: true  },
    { col: 'C', key: 'fatherName',      header: "Father's Name",       required: false },
    { col: 'D', key: 'motherName',      header: "Mother's Name",       required: false },
    { col: 'E', key: 'schoolName',      header: 'School Name',         required: false },
    { col: 'F', key: 'udiseCode',       header: 'School UDISE Code',   required: false },
    { col: 'G', key: 'className',       header: 'Class',               required: false },
    { col: 'H', key: 'section',         header: 'Section',             required: false },
    { col: 'I', key: 'rollNumber',      header: 'Roll Number',         required: true  },
    { col: 'J', key: 'regNumber',       header: 'Registration Number', required: false },
    { col: 'K', key: 'dob',             header: 'Date of Birth',       required: false },
    { col: 'L', key: 'academicSession', header: 'Academic Session',    required: false },
    { col: 'M', key: 'examName',        header: 'Examination Name',    required: false }
  ];

  const META_ALIASES = {
    serialNumber:    ['serial number', 'serial no', 's.no', 'sno', 'sr no', 'sl no', '#'],
    studentName:     ['student name', 'name', 'full name', 'candidate name', 'छात्र का नाम', 'विद्यार्थी का नाम'],
    fatherName:      ["father's name", 'father name', 'fathers name', 'पिता का नाम'],
    motherName:      ["mother's name", 'mother name', 'mothers name', 'माता का नाम'],
    schoolName:      ['school name', 'school', 'institution', 'विद्यालय का नाम'],
    udiseCode:       ['school udise code', 'udise code', 'udise'],
    className:       ['class', 'grade', 'standard', 'कक्षा'],
    section:         ['section', 'sec', 'खंड'],
    rollNumber:      ['roll number', 'roll no', 'roll', 'क्रमांक'],
    regNumber:       ['registration number', 'registration no', 'reg no', 'reg. no', 'पंजीयन संख्या'],
    dob:             ['date of birth', 'dob', 'birth date', 'जन्म तिथि'],
    academicSession: ['academic session', 'session', 'academic year', 'सत्र'],
    examName:        ['examination name', 'exam name', 'exam', 'परीक्षा']
  };

  const IGNORE_SUMMARY_HEADERS = new Set([
    'total', 'grand total', 'total obtained', 'max marks', 'percentage', 'percent', 'grade', 'division', 'result', 'status'
  ]);

  function norm(s) {
    return String(s || '').trim().toLowerCase().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ');
  }

  function matchMetaKey(h) {
    const n = norm(h);
    for (const [key, list] of Object.entries(META_ALIASES)) {
      if (list.includes(n)) return key;
    }
    return null;
  }

  function parseSubjectHeader(rawHeader) {
    const h = String(rawHeader || '').trim();
    if (!h) return null;
    if (IGNORE_SUMMARY_HEADERS.has(norm(h))) return null;

    // Match "Subject (Theory)" / "Subject - Practical" / "Subject Internal"
    const paren = /^(.+?)\s*\((theory|practical|internal|int|prac|th)\)\s*$/i.exec(h);
    if (paren) {
      const name = paren[1].trim();
      const tag = paren[2].toLowerCase();
      const comp = tag.startsWith('prac') ? 'practical' : (tag.startsWith('int') ? 'internal' : 'theory');
      return { name, comp };
    }
    const suffix = /^(.+?)\s*[-–:]?\s*(theory|practical|internal)\s*$/i.exec(h);
    if (suffix) {
      return { name: suffix[1].trim(), comp: suffix[2].toLowerCase() };
    }
    return { name: h, comp: 'theory' };
  }

  function formatDateCell(val) {
    if (val === null || val === undefined || val === '') return '';
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      return `${val.getFullYear()}-${String(val.getMonth() + 1).padStart(2, '0')}-${String(val.getDate()).padStart(2, '0')}`;
    }
    if (typeof val === 'number' && val > 15000 && val < 70000) {
      const dt = new Date(Math.floor(val - 25569) * 86400 * 1000);
      if (!Number.isNaN(dt.getTime())) {
        return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
      }
    }
    return String(val).trim();
  }

  function parseSpreadsheetFile(file) {
    return new Promise((resolve, reject) => {
      if (!global.XLSX) {
        reject(new Error('SheetJS (XLSX) library is not loaded.'));
        return;
      }
      const reader = new FileReader();
      const isCSV = /\.csv$/i.test(file.name);

      reader.onload = (e) => {
        try {
          let wb;
          if (isCSV) {
            const text = new TextDecoder('utf-8').decode(new Uint8Array(e.target.result));
            wb = global.XLSX.read(text, { type: 'string', raw: false });
          } else {
            wb = global.XLSX.read(new Uint8Array(e.target.result), { type: 'array', cellDates: true });
          }

          const sheetName = wb.SheetNames.find((n) => n.toLowerCase() !== 'instructions') || wb.SheetNames[0];
          const ws = wb.Sheets[sheetName];
          const matrix = global.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
          if (!matrix || matrix.length < 2) {
            reject(new Error('Spreadsheet is empty or contains no student rows.'));
            return;
          }

          const headers = matrix[0];
          const metaMap = {};
          const subjectCols = []; // { colIdx, subjectId, subjectName, comp }
          const existingSubs = global.MarksCalculator.getSubjects();
          const subBySlug = {};
          existingSubs.forEach((s) => { subBySlug[s.id] = Object.assign({}, s); });
          const detectedOrder = [];

          headers.forEach((rawH, idx) => {
            const mk = matchMetaKey(rawH);
            if (mk && !(mk in metaMap)) {
              metaMap[mk] = idx;
              return;
            }
            const parsed = parseSubjectHeader(rawH);
            if (!parsed) return;
            const slug = global.MarksCalculator.slugify(parsed.name);
            if (!subBySlug[slug]) {
              subBySlug[slug] = {
                id: slug,
                name: parsed.name,
                maxTheory: 0,
                maxPractical: 0,
                maxInternal: 0,
                passingMarks: 33,
                compulsory: true,
                _isNew: true
              };
            }
            if (!detectedOrder.includes(slug)) detectedOrder.push(slug);
            subjectCols.push({ colIdx: idx, subjectId: slug, subjectName: parsed.name, comp: parsed.comp });
          });

          // Ensure newly discovered subjects have sensible default maxima
          detectedOrder.forEach((slug) => {
            const s = subBySlug[slug];
            if (s._isNew) {
              const comps = new Set(subjectCols.filter((c) => c.subjectId === slug).map((c) => c.comp));
              if (comps.has('practical') && comps.has('internal')) {
                s.maxTheory = 65; s.maxPractical = 25; s.maxInternal = 10;
              } else if (comps.has('practical')) {
                s.maxTheory = 80; s.maxPractical = 20; s.maxInternal = 0;
              } else {
                s.maxTheory = 100; s.maxPractical = 0; s.maxInternal = 0;
              }
              delete s._isNew;
            }
          });

          if (detectedOrder.length > 0) {
            const nextSubjects = detectedOrder.map((slug) => subBySlug[slug]);
            global.MarksCalculator.setSubjects(nextSubjects);
          }

          const records = [];
          for (let r = 1; r < matrix.length; r++) {
            const row = matrix[r];
            if (!Array.isArray(row)) continue;
            if (!row.some((c) => String(c === null || c === undefined ? '' : c).trim() !== '')) continue;

            const rec = { marks: {} };
            META_COLUMNS.forEach((spec) => {
              const idx = metaMap[spec.key];
              const rawVal = idx !== undefined ? row[idx] : '';
              rec[spec.key] = spec.key === 'dob' ? formatDateCell(rawVal) : String(rawVal === null || rawVal === undefined ? '' : rawVal).trim();
            });
            if (!rec.serialNumber) rec.serialNumber = String(records.length + 1);

            subjectCols.forEach((sc) => {
              if (!rec.marks[sc.subjectId]) rec.marks[sc.subjectId] = {};
              const val = row[sc.colIdx];
              rec.marks[sc.subjectId][sc.comp] = val === null || val === undefined ? '' : String(val).trim();
            });

            records.push(rec);
          }

          if (!records.length) {
            reject(new Error('No valid student rows found below the header row.'));
            return;
          }

          resolve({
            fileName: file.name,
            sheetName,
            detectedSubjects: detectedOrder.length,
            records
          });
        } catch (err) {
          reject(new Error('Failed to parse spreadsheet: ' + err.message));
        }
      };
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsArrayBuffer(file);
    });
  }

  function getSubjectHeadersFromConfig() {
    const subs = global.MarksCalculator.getSubjects();
    const cols = [];
    subs.forEach((s) => {
      if ((Number(s.maxTheory) || 0) > 0)    cols.push({ subId: s.id, comp: 'theory',    label: `${s.name} (Theory)` });
      if ((Number(s.maxPractical) || 0) > 0) cols.push({ subId: s.id, comp: 'practical', label: `${s.name} (Practical)` });
      if ((Number(s.maxInternal) || 0) > 0)  cols.push({ subId: s.id, comp: 'internal',  label: `${s.name} (Internal)` });
    });
    return cols;
  }

  function buildWorkbook(records, includeCalcSummary = false, includeInstructions = true) {
    if (!global.XLSX) throw new Error('SheetJS (XLSX) library is not loaded.');
    const subCols = getSubjectHeadersFromConfig();
    const headers = [
      ...META_COLUMNS.map((m) => m.header),
      ...subCols.map((c) => c.label)
    ];
    if (includeCalcSummary) {
      headers.push('Grand Total', 'Max Marks', 'Percentage', 'Grade', 'Division', 'Result');
    }

    const aoa = [headers];
    (records || []).forEach((stu, idx) => {
      const row = [
        stu.serialNumber || String(idx + 1),
        stu.studentName || '',
        stu.fatherName || '',
        stu.motherName || '',
        stu.schoolName || '',
        stu.udiseCode || '',
        stu.className || '',
        stu.section || '',
        stu.rollNumber || '',
        stu.regNumber || '',
        stu.dob || '',
        stu.academicSession || '',
        stu.examName || ''
      ];
      subCols.forEach((c) => {
        const val = stu.marks && stu.marks[c.subId] ? (stu.marks[c.subId][c.comp] ?? '') : '';
        row.push(val);
      });
      if (includeCalcSummary && stu.calc) {
        row.push(
          stu.calc.grandObtained,
          stu.calc.grandMax,
          stu.calc.percentage + '%',
          stu.calc.overallGrade,
          stu.calc.division,
          stu.calc.resultStatus
        );
      }
      aoa.push(row);
    });

    const wb = global.XLSX.utils.book_new();
    const ws = global.XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map((_, i) => ({ wch: i < 13 ? 18 : 16 }));
    global.XLSX.utils.book_append_sheet(wb, ws, 'MarksData');

    if (includeInstructions) {
      const inst = [
        ['Computer Science Teacher Marksheet Pro — Excel Template Guide'],
        ['Official Portal: https://computerscienceteacher.in/marksheet-pro/'],
        [''],
        ['1. Enter one student per row in the "MarksData" sheet.'],
        ['2. Columns A to M hold student & exam information; Columns N onwards hold subject-wise marks.'],
        ['3. Enter numeric marks, or special codes: AB (Absent) or EX (Exempted).'],
        ['4. Do not exceed configured Maximum Marks for Theory, Practical, or Internal columns.'],
        ['5. Both English and Hindi (Unicode Devanagari) names are fully supported.']
      ];
      const wsInst = global.XLSX.utils.aoa_to_sheet(inst);
      wsInst['!cols'] = [{ wch: 92 }];
      global.XLSX.utils.book_append_sheet(wb, wsInst, 'Instructions');
    }

    return wb;
  }

  function downloadBlankTemplate() {
    const wb = buildWorkbook([], false, true);
    global.XLSX.writeFile(wb, 'CST-Marksheet-Pro-Blank-Template.xlsx');
  }

  function downloadDemoExcel() {
    global.MarksCalculator.resetSubjectsDefault();
    const wb = buildWorkbook(global.StudentManager.DEMO_STUDENTS, false, true);
    global.XLSX.writeFile(wb, 'student-demo.xlsx');
  }

  function csvEscape(v) {
    const s = String(v === null || v === undefined ? '' : v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function downloadDemoCSV() {
    global.MarksCalculator.resetSubjectsDefault();
    const subCols = getSubjectHeadersFromConfig();
    const headers = [...META_COLUMNS.map((m) => m.header), ...subCols.map((c) => c.label)];
    const lines = [headers.map(csvEscape).join(',')];

    global.StudentManager.DEMO_STUDENTS.forEach((stu, idx) => {
      const row = [
        stu.serialNumber || String(idx + 1),
        stu.studentName, stu.fatherName, stu.motherName, stu.schoolName,
        stu.udiseCode, stu.className, stu.section, stu.rollNumber,
        stu.regNumber, stu.dob, stu.academicSession, stu.examName,
        ...subCols.map((c) => (stu.marks[c.subId] ? (stu.marks[c.subId][c.comp] ?? '') : ''))
      ];
      lines.push(row.map(csvEscape).join(','));
    });

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'student-demo.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportCorrectedExcel(students) {
    if (!students || !students.length) throw new Error('No student records to export.');
    const wb = buildWorkbook(students, true, false);
    const stamp = new Date().toISOString().slice(0, 10);
    global.XLSX.writeFile(wb, `CST-Marksheet-Results-${stamp}.xlsx`);
  }

  global.ExcelHandler = {
    META_COLUMNS,
    parseSpreadsheetFile,
    downloadBlankTemplate,
    downloadDemoExcel,
    downloadDemoCSV,
    exportCorrectedExcel
  };
})(window);
