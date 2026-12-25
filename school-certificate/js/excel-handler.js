/* ==========================================================================
   Computer Science Teacher Certificate Pro — Excel & CSV Handler
   Powered by SheetJS (XLSX) — 100% local browser processing.
   ========================================================================== */

(function (global) {
  'use strict';

  const EXPECTED_COLUMNS = [
    { col: 'A', key: 'serialNumber',      header: 'Serial Number',          required: false },
    { col: 'B', key: 'studentName',       header: 'Student Name',           required: true  },
    { col: 'C', key: 'fatherName',        header: "Father's Name",          required: false },
    { col: 'D', key: 'motherName',        header: "Mother's Name",          required: false },
    { col: 'E', key: 'schoolName',        header: 'School Name',            required: true  },
    { col: 'F', key: 'udiseCode',         header: 'School UDISE Code',      required: false },
    { col: 'G', key: 'className',         header: 'Class',                  required: true  },
    { col: 'H', key: 'section',           header: 'Section',                required: false },
    { col: 'I', key: 'rollNumber',        header: 'Roll Number',            required: false },
    { col: 'J', key: 'dob',               header: 'Date of Birth',          required: false },
    { col: 'K', key: 'academicSession',   header: 'Academic Session',       required: false },
    { col: 'L', key: 'certificateNumber', header: 'Certificate Number',     required: true  },
    { col: 'M', key: 'achievement',       header: 'Achievement / Remarks',  required: false }
  ];

  const HEADER_ALIASES = {
    serialNumber:      ['serial number', 'serial no', 's.no', 'sno', 'sr no', 'sr. no', 'sl no', 'sl.no', '#'],
    studentName:       ['student name', 'name', 'full name', 'candidate name', 'pupil name', 'छात्र का नाम', 'विद्यार्थी का नाम'],
    fatherName:        ["father's name", 'father name', 'fathers name', 'guardian name', 'पिता का नाम'],
    motherName:        ["mother's name", 'mother name', 'mothers name', 'माता का नाम'],
    schoolName:        ['school name', 'school', 'institution', 'vidyalaya', 'विद्यालय का नाम'],
    udiseCode:         ['school udise code', 'udise code', 'udise', 'school code'],
    className:         ['class', 'grade', 'standard', 'std', 'कक्षा'],
    section:           ['section', 'sec', 'division', 'खंड'],
    rollNumber:        ['roll number', 'roll no', 'roll', 'क्रमांक'],
    dob:               ['date of birth', 'dob', 'birth date', 'जन्म तिथि'],
    academicSession:   ['academic session', 'session', 'year', 'academic year', 'सत्र'],
    certificateNumber: ['certificate number', 'certificate no', 'cert no', 'cert. no', 'cert number', 'प्रमाण पत्र संख्या'],
    achievement:       ['achievement / remarks', 'achievement', 'remarks', 'award', 'description', 'उपलब्धि']
  };

  function normalizeHeader(h) {
    return String(h || '')
      .trim()
      .toLowerCase()
      .replace(/[_\-]+/g, ' ')
      .replace(/\s+/g, ' ');
  }

  function matchKeyByHeader(headerText) {
    const norm = normalizeHeader(headerText);
    for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(norm)) return key;
    }
    return null;
  }

  function formatExcelDate(val) {
    if (val === null || val === undefined || val === '') return '';
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      const y = val.getFullYear();
      const m = String(val.getMonth() + 1).padStart(2, '0');
      const d = String(val.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    if (typeof val === 'number' && val > 15000 && val < 70000) {
      // Excel serial date
      const utcDays = Math.floor(val - 25569);
      const dt = new Date(utcDays * 86400 * 1000);
      if (!Number.isNaN(dt.getTime())) {
        const y = dt.getUTCFullYear();
        const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
        const d = String(dt.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
    }
    return String(val).trim();
  }

  function parseSpreadsheetFile(file) {
    return new Promise((resolve, reject) => {
      if (!global.XLSX) {
        reject(new Error('SheetJS (XLSX) library is not loaded. Please check your internet connection on first load.'));
        return;
      }
      const reader = new FileReader();
      const isCSV = /\.csv$/i.test(file.name);

      reader.onload = function (e) {
        try {
          let wb;
          if (isCSV) {
            // Decode UTF-8 explicitly so Hindi CSV files always render cleanly
            const text = new TextDecoder('utf-8').decode(new Uint8Array(e.target.result));
            wb = global.XLSX.read(text, { type: 'string', raw: false });
          } else {
            const data = new Uint8Array(e.target.result);
            wb = global.XLSX.read(data, { type: 'array', cellDates: true });
          }

          const firstSheetName = wb.SheetNames.find((n) => n.toLowerCase() !== 'instructions') || wb.SheetNames[0];
          const ws = wb.Sheets[firstSheetName];
          const matrix = global.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });

          if (!matrix || matrix.length < 2) {
            reject(new Error('The uploaded spreadsheet appears to be empty or has no student rows.'));
            return;
          }

          const rawHeaders = matrix[0];
          const colMap = {};
          let matchedByHeader = 0;

          rawHeaders.forEach((h, idx) => {
            const key = matchKeyByHeader(h);
            if (key && !(key in colMap)) {
              colMap[key] = idx;
              matchedByHeader++;
            }
          });

          // Fallback to positional A–M if headers were customized
          if (matchedByHeader < 3) {
            EXPECTED_COLUMNS.forEach((spec, idx) => {
              if (!(spec.key in colMap)) colMap[spec.key] = idx;
            });
          }

          const records = [];
          for (let r = 1; r < matrix.length; r++) {
            const row = matrix[r];
            if (!Array.isArray(row)) continue;
            const hasAnyContent = row.some((cell) => String(cell === null || cell === undefined ? '' : cell).trim() !== '');
            if (!hasAnyContent) continue;

            const rec = {};
            EXPECTED_COLUMNS.forEach((spec) => {
              const idx = colMap[spec.key];
              const rawVal = idx !== undefined ? row[idx] : '';
              rec[spec.key] = spec.key === 'dob' ? formatExcelDate(rawVal) : String(rawVal === null || rawVal === undefined ? '' : rawVal).trim();
            });

            if (!rec.serialNumber) rec.serialNumber = String(records.length + 1);
            records.push(rec);
          }

          if (records.length === 0) {
            reject(new Error('No valid student rows were found below the header row.'));
            return;
          }

          resolve({
            fileName: file.name,
            sheetName: firstSheetName,
            records
          });
        } catch (err) {
          reject(new Error('Failed to parse file: ' + err.message));
        }
      };

      reader.onerror = () => reject(new Error('Could not read the selected file.'));
      reader.readAsArrayBuffer(file);
    });
  }

  function buildWorkbook(records, includeInstructions = true) {
    if (!global.XLSX) {
      throw new Error('SheetJS (XLSX) library is not loaded.');
    }
    const headers = EXPECTED_COLUMNS.map((c) => c.header);
    const aoa = [headers];

    (records || []).forEach((s, idx) => {
      aoa.push([
        s.serialNumber || String(idx + 1),
        s.studentName || '',
        s.fatherName || '',
        s.motherName || '',
        s.schoolName || '',
        s.udiseCode || '',
        s.className || '',
        s.section || '',
        s.rollNumber || '',
        s.dob || '',
        s.academicSession || '',
        s.certificateNumber || '',
        s.achievement || ''
      ]);
    });

    const wb = global.XLSX.utils.book_new();
    const ws = global.XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 14 }, { wch: 24 }, { wch: 22 }, { wch: 22 },
      { wch: 32 }, { wch: 18 }, { wch: 12 }, { wch: 10 },
      { wch: 13 }, { wch: 14 }, { wch: 16 }, { wch: 18 }, { wch: 44 }
    ];
    global.XLSX.utils.book_append_sheet(wb, ws, 'Students');

    if (includeInstructions) {
      const inst = [
        ['Computer Science Teacher Certificate Pro — Excel Template Instructions'],
        ['Official Website: https://computerscienceteacher.in/certificate-pro/'],
        [''],
        ['1. Enter one student record per row in the "Students" worksheet.'],
        ['2. Keep Row 1 column headers unchanged (Columns A through M).'],
        ['3. Certificate Number (Column L) must be unique for every student.'],
        ['4. Required fields: Student Name, School Name, Class, Certificate Number.'],
        ['5. English and Hindi (Unicode / Devanagari) names are fully supported.'],
        ['6. Upload the completed .xlsx or .csv file in the Excel Upload tab.']
      ];
      const wsInst = global.XLSX.utils.aoa_to_sheet(inst);
      wsInst['!cols'] = [{ wch: 84 }];
      global.XLSX.utils.book_append_sheet(wb, wsInst, 'Instructions');
    }

    return wb;
  }

  function downloadBlankTemplate() {
    const wb = buildWorkbook([], true);
    global.XLSX.writeFile(wb, 'CST-Certificate-Pro-Blank-Template.xlsx');
  }

  function downloadDemoExcel() {
    const wb = buildWorkbook(global.StudentManager.DEMO_STUDENTS, true);
    global.XLSX.writeFile(wb, 'student-demo.xlsx');
  }

  function csvEscape(val) {
    const s = String(val === null || val === undefined ? '' : val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function downloadDemoCSV() {
    const headers = EXPECTED_COLUMNS.map((c) => c.header);
    const lines = [headers.map(csvEscape).join(',')];
    global.StudentManager.DEMO_STUDENTS.forEach((s, idx) => {
      lines.push([
        s.serialNumber || String(idx + 1),
        s.studentName,
        s.fatherName,
        s.motherName,
        s.schoolName,
        s.udiseCode,
        s.className,
        s.section,
        s.rollNumber,
        s.dob,
        s.academicSession,
        s.certificateNumber,
        s.achievement
      ].map(csvEscape).join(','));
    });

    // UTF-8 BOM ensures Excel opens Hindi text cleanly without garbling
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
    if (!students || !students.length) {
      throw new Error('No student records available to export.');
    }
    const wb = buildWorkbook(students, false);
    const stamp = new Date().toISOString().slice(0, 10);
    global.XLSX.writeFile(wb, `CST-Corrected-Students-${stamp}.xlsx`);
  }

  global.ExcelHandler = {
    EXPECTED_COLUMNS,
    parseSpreadsheetFile,
    downloadBlankTemplate,
    downloadDemoExcel,
    downloadDemoCSV,
    exportCorrectedExcel
  };
})(window);
