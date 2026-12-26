/**
 * excel.js
 * Excel template generation (blank + demo data with Instructions sheet),
 * XLSX/XLS/CSV parsing, column auto-detection & manual mapping,
 * row validation, and REAL embedded Excel image extraction (Picture in Cell
 * and Picture over Cells) using JSZip + XML DOMParser.
 */

(function (global) {
  'use strict';

  const TEMPLATE_COLUMNS = [
    { key: 'admissionNo', label: 'Admission Number', required: true, width: 20, aliases: ['admission no', 'admission number', 'adm no', 'adm_no', 'admno', 'student id', 'id', 'reg no', 'registration no', 'admissionno'] },
    { key: 'studentName', label: 'Student Name', required: true, width: 24, aliases: ['student name', 'name', 'full name', 'student_name', 'pupil name', 'studentname'] },
    { key: 'fatherName', label: "Father's Name", required: false, width: 22, aliases: ["father's name", 'father name', 'fathers name', 'father', 'guardian name', 'father_name', 'fathername'] },
    { key: 'motherName', label: "Mother's Name", required: false, width: 22, aliases: ["mother's name", 'mother name', 'mothers name', 'mother', 'mother_name', 'mothername'] },
    { key: 'dob', label: 'Date of Birth', required: false, width: 16, aliases: ['date of birth', 'dob', 'birth date', 'birthdate', 'd.o.b', 'd.o.b.'] },
    { key: 'gender', label: 'Gender', required: false, width: 12, aliases: ['gender', 'sex'] },
    { key: 'className', label: 'Class', required: true, width: 12, aliases: ['class', 'grade', 'std', 'standard', 'classname', 'class_name'] },
    { key: 'section', label: 'Section', required: false, width: 12, aliases: ['section', 'sec', 'division', 'div'] },
    { key: 'rollNo', label: 'Roll Number', required: false, width: 14, aliases: ['roll number', 'roll no', 'roll_no', 'rollno', 'roll'] },
    { key: 'bloodGroup', label: 'Blood Group', required: false, width: 14, aliases: ['blood group', 'blood_group', 'bloodgroup', 'blood'] },
    { key: 'mobile', label: 'Mobile Number', required: false, width: 18, aliases: ['mobile number', 'mobile', 'phone', 'phone number', 'contact', 'contact no', 'parent mobile'] },
    { key: 'address', label: 'Address', required: false, width: 34, aliases: ['address', 'residential address', 'home address', 'full address'] },
    { key: 'emergencyContact', label: 'Emergency Contact', required: false, width: 20, aliases: ['emergency contact', 'emergency phone', 'emergency no', 'emergency', 'emergency_contact'] },
    { key: 'photoRef', label: 'Student Photo', required: false, width: 20, aliases: ['student photo', 'photo', 'photograph', 'image', 'picture', 'photo filename'] }
  ];

  const DEMO_STUDENTS = [
    ['ADM2026001', 'Aarav Kumar Sharma', 'Rajesh Kumar Sharma', 'Sunita Sharma', '2012-04-15', 'Male', 'VIII', 'A', '01', 'B+', '9000000001', 'House No. 12, Sample Colony, Demo City', '9000000009', ''],
    ['ADM2026002', 'Ananya Kumari', 'Manoj Kumar Singh', 'Kavita Singh', '2012-08-22', 'Female', 'VIII', 'A', '02', 'O+', '9000000002', 'House No. 24, Model Nagar, Demo City', '9000000010', ''],
    ['ADM2026003', 'Rohan Raj', 'Sanjay Prasad', 'Meena Devi', '2011-11-05', 'Male', 'IX', 'B', '07', 'A+', '9000000003', 'House No. 35, Green Park, Demo City', '9000000011', ''],
    ['ADM2026004', 'Priya Kumari', 'Alok Kumar', 'Neha Devi', '2011-02-19', 'Female', 'IX', 'B', '12', 'AB+', '9000000004', 'House No. 41, Central Avenue, Demo City', '9000000012', ''],
    ['ADM2026005', 'Ishaan Sinha', 'Vivek Sinha', 'Pooja Sinha', '2013-06-30', 'Male', 'VII', 'A', '05', 'O-', '9000000005', 'House No. 19, Lake View Road, Demo City', '9000000013', ''],
    ['ADM2026006', 'Diya Kumari', 'Rameshwar Jha', 'Rekha Jha', '2013-09-14', 'Female', 'VII', 'A', '09', 'A-', '9000000006', 'House No. 56, Sunrise Lane, Demo City', '9000000014', ''],
    ['ADM2026007', 'Aditya Narayan', 'Dinesh Narayan', 'Anita Narayan', '2010-12-03', 'Male', 'X', 'A', '03', 'B-', '9000000007', 'House No. 68, Station Road, Demo City', '9000000015', ''],
    ['ADM2026008', 'Sanya Mishra', 'Prakash Mishra', 'Ritu Mishra', '2010-07-27', 'Female', 'X', 'B', '14', 'B+', '9000000008', 'House No. 72, Garden Street, Demo City', '9000000016', '']
  ];

  const INSTRUCTIONS_ROWS = [
    ['SCHOOL ID CARD PORTAL — EXCEL IMPORT INSTRUCTIONS'],
    [''],
    ['Step', 'Instruction'],
    ['1', 'Enter one student per row on the "Students" worksheet.'],
    ['2', 'Do not change or rename the column headers in Row 1 (Columns A to N).'],
    ['3', 'Admission Number (Column A) must be unique for every student.'],
    ['4', 'Fill student details in the appropriate columns. Recommended Date of Birth format: YYYY-MM-DD (e.g., 2012-04-15).'],
    ['5', 'Add student photographs directly in Column N ("Student Photo") if using the supported embedded-image method (Insert -> Pictures -> Place in Cell or Place over Cells).'],
    ['6', 'Alternatively, leave Column N blank and upload student photographs separately in the portal using filenames matching Admission Number (e.g., ADM2026001.jpg).'],
    ['7', 'Save the completed file in .xlsx format (recommended for embedded photos).'],
    ['8', 'Upload the saved Excel file to the ID Card Generator portal, review validation, and import.'],
    [''],
    ['Notes on Embedded Photos:'],
    ['•', 'Supported image formats: JPG, JPEG, PNG, WEBP.'],
    ['•', 'Place each photo clearly inside or centered over its student row in Column N.'],
    ['•', 'If any image cannot be matched automatically, the portal places it in the Unmatched Photos tray for safe manual assignment.']
  ];

  function normalizeHeader(str) {
    return String(str || '').trim().toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /**
   * Generate and download the Sample Excel Template (.xlsx)
   * @param {boolean} withDemoData - true to include sample student records
   */
  function downloadExcelTemplate(withDemoData = false) {
    if (!global.XLSX) {
      throw new Error('SheetJS library failed to load. Please check your internet connection.');
    }
    const XLSX = global.XLSX;
    const wb = XLSX.utils.book_new();

    const headers = TEMPLATE_COLUMNS.map((c) => c.label);
    const dataRows = withDemoData ? [headers, ...DEMO_STUDENTS] : [headers, Array(headers.length).fill('')];

    const wsStudents = XLSX.utils.aoa_to_sheet(dataRows);
    wsStudents['!cols'] = TEMPLATE_COLUMNS.map((c) => ({ wch: c.width }));
    wsStudents['!rows'] = [{ hpt: 28 }];
    for (let r = 1; r < dataRows.length; r++) {
      wsStudents['!rows'].push({ hpt: withDemoData ? 24 : 36 });
    }

    // Apply professional navy header styling (supported by xlsx-js-style)
    const headerStyle = {
      font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '0F294A' } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border: {
        top: { style: 'thin', color: { rgb: '0F294A' } },
        bottom: { style: 'medium', color: { rgb: '1D4ED8' } },
        left: { style: 'thin', color: { rgb: '244675' } },
        right: { style: 'thin', color: { rgb: '244675' } }
      }
    };
    const cellBorder = {
      top: { style: 'thin', color: { rgb: 'E2E8F0' } },
      bottom: { style: 'thin', color: { rgb: 'E2E8F0' } },
      left: { style: 'thin', color: { rgb: 'E2E8F0' } },
      right: { style: 'thin', color: { rgb: 'E2E8F0' } }
    };

    for (let c = 0; c < headers.length; c++) {
      const addr = XLSX.utils.encode_cell({ r: 0, c });
      if (wsStudents[addr]) wsStudents[addr].s = headerStyle;
    }
    for (let r = 1; r < dataRows.length; r++) {
      const bg = r % 2 === 0 ? 'F8FAFC' : 'FFFFFF';
      for (let c = 0; c < headers.length; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        if (!wsStudents[addr]) wsStudents[addr] = { t: 's', v: '' };
        wsStudents[addr].s = {
          font: { name: 'Calibri', sz: 10.5, color: { rgb: '0F172A' } },
          fill: { fgColor: { rgb: bg } },
          alignment: { vertical: 'center', horizontal: (c === 0 || c === 6 || c === 7 || c === 8 || c === 9) ? 'center' : 'left' },
          border: cellBorder
        };
      }
    }

    // Instructions sheet
    const wsInst = XLSX.utils.aoa_to_sheet(INSTRUCTIONS_ROWS);
    wsInst['!cols'] = [{ wch: 10 }, { wch: 96 }];
    wsInst['!rows'] = [{ hpt: 30 }, { hpt: 12 }, { hpt: 24 }];
    if (wsInst['A1']) {
      wsInst['A1'].s = {
        font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: 'FFFFFF' } },
        fill: { fgColor: { rgb: '0F294A' } },
        alignment: { vertical: 'center', horizontal: 'left' }
      };
    }
    wsInst['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }];
    ['A3', 'B3'].forEach((addr) => {
      if (wsInst[addr]) {
        wsInst[addr].s = {
          font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: '0F294A' } },
          fill: { fgColor: { rgb: 'DBEAFE' } },
          alignment: { vertical: 'center' },
          border: cellBorder
        };
      }
    });

    XLSX.utils.book_append_sheet(wb, wsStudents, 'Students');
    XLSX.utils.book_append_sheet(wb, wsInst, 'Instructions');

    const filename = withDemoData
      ? 'School_ID_Card_Demo_Students.xlsx'
      : 'School_ID_Card_Template.xlsx';

    XLSX.writeFile(wb, filename);
    return filename;
  }

  /**
   * Auto-detect column mapping from Excel header array
   */
  function autoDetectMapping(headers) {
    const mapping = {};
    const usedIndices = new Set();

    for (const col of TEMPLATE_COLUMNS) {
      let matchedIndex = -1;
      // Pass 1: exact normalized label match
      for (let i = 0; i < headers.length; i++) {
        if (usedIndices.has(i)) continue;
        const norm = normalizeHeader(headers[i]);
        if (norm === normalizeHeader(col.label)) {
          matchedIndex = i;
          break;
        }
      }
      // Pass 2: alias match
      if (matchedIndex === -1) {
        for (let i = 0; i < headers.length; i++) {
          if (usedIndices.has(i)) continue;
          const norm = normalizeHeader(headers[i]);
          if (col.aliases.includes(norm)) {
            matchedIndex = i;
            break;
          }
        }
      }
      if (matchedIndex !== -1) {
        mapping[col.key] = matchedIndex;
        usedIndices.add(matchedIndex);
      } else {
        mapping[col.key] = -1;
      }
    }
    return mapping;
  }

  /**
   * Normalize and validate date values (Excel serial, YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY)
   */
  function normalizeDateValue(val) {
    if (val === null || val === undefined || String(val).trim() === '') {
      return { value: '', valid: true };
    }
    if (val instanceof Date && !isNaN(val.getTime())) {
      const y = val.getFullYear();
      const m = String(val.getMonth() + 1).padStart(2, '0');
      const d = String(val.getDate()).padStart(2, '0');
      return { value: `${y}-${m}-${d}`, valid: true };
    }
    if (typeof val === 'number' && val > 1000 && val < 90000) {
      // Excel serial date
      const epoch = new Date(Date.UTC(1899, 11, 30));
      const dt = new Date(epoch.getTime() + Math.round(val) * 86400000);
      if (!isNaN(dt.getTime())) {
        const y = dt.getUTCFullYear();
        const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
        const d = String(dt.getUTCDate()).padStart(2, '0');
        return { value: `${y}-${m}-${d}`, valid: true };
      }
    }
    const str = String(val).trim();
    // YYYY-MM-DD
    let match = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (match) {
      const y = Number(match[1]), m = Number(match[2]), d = Number(match[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1950 && y <= 2030) {
        return { value: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, valid: true };
      }
      return { value: str, valid: false };
    }
    // DD/MM/YYYY or DD-MM-YYYY
    match = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (match) {
      const d = Number(match[1]), m = Number(match[2]), y = Number(match[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1950 && y <= 2030) {
        return { value: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, valid: true };
      }
      return { value: str, valid: false };
    }
    // Fallback JS Date parse for formats like "15 Apr 2012"
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime()) && parsed.getFullYear() >= 1950 && parsed.getFullYear() <= 2030) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return { value: `${y}-${m}-${d}`, valid: true };
    }
    return { value: str, valid: false };
  }

  /**
   * Resolve relative XML path inside XLSX ZIP archive
   */
  function resolveZipPath(baseDir, target) {
    if (!target) return '';
    if (target.startsWith('/')) return target.slice(1);
    const baseParts = baseDir ? baseDir.replace(/\/$/, '').split('/').filter(Boolean) : [];
    const targetParts = target.split('/');
    for (const part of targetParts) {
      if (part === '..') baseParts.pop();
      else if (part && part !== '.') baseParts.push(part);
    }
    return baseParts.join('/');
  }

  function guessMimeType(path) {
    const ext = (path.split('.').pop() || '').toLowerCase();
    if (ext === 'png') return 'image/png';
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
    if (ext === 'webp') return 'image/webp';
    if (ext === 'gif') return 'image/gif';
    if (ext === 'bmp') return 'image/bmp';
    return null;
  }

  function parseXml(xmlStr) {
    if (!xmlStr) return null;
    const parser = new DOMParser();
    return parser.parseFromString(xmlStr, 'application/xml');
  }

  function getElementsByLocalName(root, localName) {
    if (!root) return [];
    const all = root.getElementsByTagName('*');
    const out = [];
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el.localName === localName || el.nodeName === localName || el.nodeName.endsWith(':' + localName)) {
        out.push(el);
      }
    }
    return out;
  }

  /**
   * REAL Embedded Excel Image Extraction via JSZip + XML Parsing
   * Supports BOTH:
   *  1. Picture over Cells (xl/drawings/drawing*.xml twoCellAnchor & oneCellAnchor)
   *  2. Picture in Cell (Excel 365 RichData vm="..." + metadata.xml + rdrichvalue.xml + richValueRel.xml,
   *     and WPS Office cellimages.xml + DISPIMG)
   * Never silently assigns uncertain images to the wrong student.
   */
  async function extractEmbeddedImagesFromXlsx(arrayBuffer, targetSheetIndex = 0) {
    const result = {
      rowImages: {}, // { [excelRowZeroBased]: { dataUrl, filename, sourceMethod } }
      unmatchedImages: [], // [ { filename, dataUrl, reason } ]
      warnings: [],
      stats: { totalMedia: 0, matchedByRow: 0, unmatched: 0, method: 'none' }
    };

    if (!global.JSZip) {
      result.warnings.push('JSZip library not loaded; embedded image extraction skipped.');
      return result;
    }

    let zip;
    try {
      zip = await global.JSZip.loadAsync(arrayBuffer);
    } catch (err) {
      result.warnings.push('File is not a standard XLSX ZIP container; embedded images cannot be extracted.');
      return result;
    }

    const mediaPaths = Object.keys(zip.files).filter((p) => /^xl\/media\/.+/i.test(p) && !zip.files[p].dir);
    result.stats.totalMedia = mediaPaths.length;
    if (mediaPaths.length === 0) {
      return result;
    }

    const mediaDataCache = {};
    async function loadMediaAsDataUrl(mediaPath) {
      if (mediaDataCache[mediaPath]) return mediaDataCache[mediaPath];
      const mime = guessMimeType(mediaPath);
      if (!mime) {
        return null; // Unsupported format like EMF/WMF
      }
      const file = zip.file(mediaPath);
      if (!file) return null;
      const base64 = await file.async('base64');
      const dataUrl = `data:${mime};base64,${base64}`;
      mediaDataCache[mediaPath] = dataUrl;
      return dataUrl;
    }

    const assignedMediaPaths = new Set();

    // Determine target worksheet XML path from workbook.xml
    let sheetPath = `xl/worksheets/sheet${targetSheetIndex + 1}.xml`;
    try {
      const wbXmlStr = await zip.file('xl/workbook.xml')?.async('string');
      const wbRelsStr = await zip.file('xl/_rels/workbook.xml.rels')?.async('string');
      if (wbXmlStr && wbRelsStr) {
        const wbDoc = parseXml(wbXmlStr);
        const relsDoc = parseXml(wbRelsStr);
        const sheets = getElementsByLocalName(wbDoc, 'sheet');
        const targetSheet = sheets[targetSheetIndex] || sheets[0];
        if (targetSheet) {
          const rId = targetSheet.getAttribute('r:id') || targetSheet.getAttribute('id');
          const rels = getElementsByLocalName(relsDoc, 'Relationship');
          for (const rel of rels) {
            if (rel.getAttribute('Id') === rId) {
              sheetPath = resolveZipPath('xl', rel.getAttribute('Target'));
              break;
            }
          }
        }
      }
    } catch (err) {
      result.warnings.push('Could not parse workbook relationships; falling back to sheet1.xml.');
    }

    const sheetDir = sheetPath.substring(0, sheetPath.lastIndexOf('/'));
    const sheetFileName = sheetPath.substring(sheetPath.lastIndexOf('/') + 1);
    const sheetRelsPath = `${sheetDir}/_rels/${sheetFileName}.rels`;

    // ---- METHOD A: Picture over Cells (Drawings XML) ----
    try {
      const sheetRelsStr = await zip.file(sheetRelsPath)?.async('string');
      if (sheetRelsStr) {
        const sheetRelsDoc = parseXml(sheetRelsStr);
        const rels = getElementsByLocalName(sheetRelsDoc, 'Relationship');
        const drawingRels = rels.filter((r) => (r.getAttribute('Type') || '').toLowerCase().includes('/drawing'));

        for (const dRel of drawingRels) {
          const drawingPath = resolveZipPath(sheetDir, dRel.getAttribute('Target'));
          const drawingDir = drawingPath.substring(0, drawingPath.lastIndexOf('/'));
          const drawingFile = drawingPath.substring(drawingPath.lastIndexOf('/') + 1);
          const drawingRelsPath = `${drawingDir}/_rels/${drawingFile}.rels`;

          const drawingXmlStr = await zip.file(drawingPath)?.async('string');
          const drawingRelsStr = await zip.file(drawingRelsPath)?.async('string');
          if (!drawingXmlStr || !drawingRelsStr) continue;

          const drawingDoc = parseXml(drawingXmlStr);
          const dRelsDoc = parseXml(drawingRelsStr);
          const rIdToMedia = {};
          for (const r of getElementsByLocalName(dRelsDoc, 'Relationship')) {
            rIdToMedia[r.getAttribute('Id')] = resolveZipPath(drawingDir, r.getAttribute('Target'));
          }

          const anchors = [
            ...getElementsByLocalName(drawingDoc, 'twoCellAnchor'),
            ...getElementsByLocalName(drawingDoc, 'oneCellAnchor')
          ];

          for (const anchor of anchors) {
            const fromEl = getElementsByLocalName(anchor, 'from')[0];
            const toEl = getElementsByLocalName(anchor, 'to')[0];
            const blipEl = getElementsByLocalName(anchor, 'blip')[0];
            if (!fromEl || !blipEl) continue;

            const fromRowEl = getElementsByLocalName(fromEl, 'row')[0];
            if (!fromRowEl) continue;
            const fromRow = parseInt(fromRowEl.textContent, 10);
            let targetRow = fromRow;

            if (toEl) {
              const toRowEl = getElementsByLocalName(toEl, 'row')[0];
              if (toRowEl) {
                const toRow = parseInt(toRowEl.textContent, 10);
                // If an image spans slightly across a border into the next row, use midpoint rounded down
                if (!isNaN(toRow) && toRow > fromRow && (toRow - fromRow) <= 2) {
                  const fromRowOff = parseInt(getElementsByLocalName(fromEl, 'rowOff')[0]?.textContent || '0', 10);
                  const toRowOff = parseInt(getElementsByLocalName(toEl, 'rowOff')[0]?.textContent || '0', 10);
                  if (toRow - fromRow === 1 && toRowOff < fromRowOff) {
                    targetRow = fromRow;
                  } else {
                    targetRow = Math.floor((fromRow + toRow) / 2);
                  }
                }
              }
            }

            const rId = blipEl.getAttribute('r:embed') || blipEl.getAttribute('embed');
            const mediaPath = rIdToMedia[rId];
            if (!mediaPath) continue;

            const dataUrl = await loadMediaAsDataUrl(mediaPath);
            const filename = mediaPath.split('/').pop();
            if (!dataUrl) {
              result.warnings.push(`Skipped unsupported embedded image format: ${filename}`);
              continue;
            }

            // Avoid silently overwriting an already assigned row image (move conflict to unmatched)
            if (!isNaN(targetRow) && targetRow >= 1 && !result.rowImages[targetRow]) {
              result.rowImages[targetRow] = {
                dataUrl,
                filename,
                sourceMethod: 'Picture over Cells'
              };
              assignedMediaPaths.add(mediaPath);
              result.stats.matchedByRow++;
              result.stats.method = 'Picture over Cells';
            } else {
              result.unmatchedImages.push({
                filename,
                dataUrl,
                reason: result.rowImages[targetRow]
                  ? `Multiple images anchored on Excel row ${targetRow + 1}; assign manually to avoid mismatch.`
                  : `Image anchored on header row (${targetRow + 1}); assign manually if needed.`
              });
              assignedMediaPaths.add(mediaPath);
            }
          }
        }
      }
    } catch (err) {
      result.warnings.push(`Drawing extraction notice: ${err.message}`);
    }

    // ---- METHOD B1: Picture in Cell (Excel 365 RichData) ----
    try {
      const sheetXmlStr = await zip.file(sheetPath)?.async('string');
      const richRelStr = await zip.file('xl/richData/richValueRel.xml')?.async('string');
      const richRelRelsStr = await zip.file('xl/richData/_rels/richValueRel.xml.rels')?.async('string');
      const rdRichValStr = await zip.file('xl/richData/rdrichvalue.xml')?.async('string');
      const metadataStr = await zip.file('xl/metadata.xml')?.async('string');

      if (sheetXmlStr && richRelStr && richRelRelsStr) {
        const sheetDoc = parseXml(sheetXmlStr);
        const richRelDoc = parseXml(richRelStr);
        const richRelRelsDoc = parseXml(richRelRelsStr);

        // Map rId -> mediaPath
        const rIdToMedia = {};
        for (const r of getElementsByLocalName(richRelRelsDoc, 'Relationship')) {
          rIdToMedia[r.getAttribute('Id')] = resolveZipPath('xl/richData', r.getAttribute('Target'));
        }

        // Ordered array of media paths from richValueRel.xml (<rel r:id="rId1"/>)
        const relMediaList = getElementsByLocalName(richRelDoc, 'rel').map((relEl) => {
          const rId = relEl.getAttribute('r:id') || relEl.getAttribute('id');
          return rIdToMedia[rId] || null;
        });

        // Map richValue index -> local image rel index from rdrichvalue.xml
        let rvToRelIdx = null;
        if (rdRichValStr) {
          const rvDoc = parseXml(rdRichValStr);
          const rvEls = getElementsByLocalName(rvDoc, 'rv');
          rvToRelIdx = rvEls.map((rvEl) => {
            const vEls = getElementsByLocalName(rvEl, 'v');
            if (vEls.length > 0) {
              const idx = parseInt(vEls[0].textContent, 10);
              return isNaN(idx) ? null : idx;
            }
            return null;
          });
        }

        // Map vm (1-based valueMetadata index) -> rvb index from metadata.xml
        let vmToRvIdx = null;
        if (metadataStr) {
          const metaDoc = parseXml(metadataStr);
          const rvbEls = getElementsByLocalName(metaDoc, 'rvb');
          if (rvbEls.length > 0) {
            vmToRvIdx = rvbEls.map((el) => parseInt(el.getAttribute('i'), 10));
          }
        }

        const cells = getElementsByLocalName(sheetDoc, 'c');
        for (const cell of cells) {
          const vmAttr = cell.getAttribute('vm');
          const cellRef = cell.getAttribute('r') || '';
          if (!vmAttr) continue;
          const rowMatch = cellRef.match(/(\d+)$/);
          if (!rowMatch) continue;
          const excelRowZero = parseInt(rowMatch[1], 10) - 1;
          const vmIdx = parseInt(vmAttr, 10) - 1;

          let mediaPath = null;
          if (vmToRvIdx && rvToRelIdx && vmToRvIdx[vmIdx] !== undefined) {
            const rvIdx = vmToRvIdx[vmIdx];
            const relIdx = rvToRelIdx[rvIdx];
            if (relIdx !== null && relIdx !== undefined) {
              mediaPath = relMediaList[relIdx];
            }
          } else if (relMediaList[vmIdx]) {
            mediaPath = relMediaList[vmIdx];
          }

          if (!mediaPath) continue;
          const dataUrl = await loadMediaAsDataUrl(mediaPath);
          const filename = mediaPath.split('/').pop();
          if (!dataUrl) continue;

          if (excelRowZero >= 1 && !result.rowImages[excelRowZero]) {
            result.rowImages[excelRowZero] = {
              dataUrl,
              filename,
              sourceMethod: 'Picture in Cell (Excel 365)'
            };
            assignedMediaPaths.add(mediaPath);
            result.stats.matchedByRow++;
            result.stats.method = result.stats.method === 'none'
              ? 'Picture in Cell'
              : 'Picture in Cell + over Cells';
          }
        }
      }
    } catch (err) {
      result.warnings.push(`Picture-in-Cell extraction notice: ${err.message}`);
    }

    // ---- METHOD B2: WPS Office cellimages.xml (DISPIMG) ----
    try {
      const cellImagesStr = await zip.file('xl/cellimages.xml')?.async('string');
      const cellImagesRelsStr = await zip.file('xl/_rels/cellimages.xml.rels')?.async('string');
      const sheetXmlStr = await zip.file(sheetPath)?.async('string');
      if (cellImagesStr && cellImagesRelsStr && sheetXmlStr) {
        const ciDoc = parseXml(cellImagesStr);
        const ciRelsDoc = parseXml(cellImagesRelsStr);
        const sheetDoc = parseXml(sheetXmlStr);

        const rIdToMedia = {};
        for (const r of getElementsByLocalName(ciRelsDoc, 'Relationship')) {
          rIdToMedia[r.getAttribute('Id')] = resolveZipPath('xl', r.getAttribute('Target'));
        }
        const imgIdToMedia = {};
        for (const ci of getElementsByLocalName(ciDoc, 'cellImage')) {
          const cNvPr = getElementsByLocalName(ci, 'cNvPr')[0];
          const blip = getElementsByLocalName(ci, 'blip')[0];
          if (cNvPr && blip) {
            const name = cNvPr.getAttribute('name');
            const rId = blip.getAttribute('r:embed') || blip.getAttribute('embed');
            if (name && rIdToMedia[rId]) imgIdToMedia[name] = rIdToMedia[rId];
          }
        }
        for (const cell of getElementsByLocalName(sheetDoc, 'c')) {
          const fEl = getElementsByLocalName(cell, 'f')[0];
          if (!fEl || !fEl.textContent) continue;
          const m = fEl.textContent.match(/DISPIMG\("([^"]+)"/i);
          if (!m) continue;
          const mediaPath = imgIdToMedia[m[1]];
          const rowMatch = (cell.getAttribute('r') || '').match(/(\d+)$/);
          if (!mediaPath || !rowMatch) continue;
          const excelRowZero = parseInt(rowMatch[1], 10) - 1;
          const dataUrl = await loadMediaAsDataUrl(mediaPath);
          if (dataUrl && excelRowZero >= 1 && !result.rowImages[excelRowZero]) {
            result.rowImages[excelRowZero] = {
              dataUrl,
              filename: mediaPath.split('/').pop(),
              sourceMethod: 'Picture in Cell (WPS)'
            };
            assignedMediaPaths.add(mediaPath);
            result.stats.matchedByRow++;
            result.stats.method = 'Picture in Cell';
          }
        }
      }
    } catch (_) {}

    // Any remaining unanchored media images go to Unmatched tray (never guessed!)
    for (const mediaPath of mediaPaths) {
      if (assignedMediaPaths.has(mediaPath)) continue;
      const dataUrl = await loadMediaAsDataUrl(mediaPath);
      const filename = mediaPath.split('/').pop();
      if (dataUrl) {
        result.unmatchedImages.push({
          filename,
          dataUrl,
          reason: 'Embedded image could not be reliably anchored to a specific student row. Assign manually.'
        });
      }
    }

    result.stats.unmatched = result.unmatchedImages.length;
    return result;
  }

  /**
   * Parse uploaded XLSX / XLS / CSV file
   */
  async function parseExcelFile(file) {
    if (!global.XLSX) {
      throw new Error('SheetJS library not available.');
    }
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const arrayBuffer = await file.arrayBuffer();

    const wb = global.XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
    // Prefer "Students" sheet if present, otherwise first sheet
    let sheetIndex = wb.SheetNames.findIndex((n) => n.toLowerCase().includes('student'));
    if (sheetIndex < 0) sheetIndex = 0;
    const sheetName = wb.SheetNames[sheetIndex];
    const ws = wb.Sheets[sheetName];

    const rawMatrix = global.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: true });
    // Find header row (first non-empty row)
    let headerRowIndex = 0;
    for (let r = 0; r < rawMatrix.length; r++) {
      if (rawMatrix[r].some((cell) => String(cell || '').trim() !== '')) {
        headerRowIndex = r;
        break;
      }
    }

    const headers = (rawMatrix[headerRowIndex] || []).map((h, idx) => String(h || '').trim() || `Column ${idx + 1}`);
    const dataRows = [];
    for (let r = headerRowIndex + 1; r < rawMatrix.length; r++) {
      const row = rawMatrix[r];
      const hasContent = row && row.some((cell) => String(cell || '').trim() !== '');
      if (hasContent) {
        dataRows.push({
          excelRowIndex: r, // 0-based Excel row index (matches drawing anchor row!)
          cells: row
        });
      }
    }

    let imageExtraction = {
      rowImages: {},
      unmatchedImages: [],
      warnings: [],
      stats: { totalMedia: 0, matchedByRow: 0, unmatched: 0, method: 'none' }
    };

    if (ext === 'xlsx') {
      imageExtraction = await extractEmbeddedImagesFromXlsx(arrayBuffer, sheetIndex);
    } else if (ext === 'xls' || ext === 'csv') {
      imageExtraction.warnings.push(`Uploaded .${ext.toUpperCase()} file does not support embedded Excel image extraction. Use .xlsx or upload photos via the Student Photos tab.`);
    }

    const mapping = autoDetectMapping(headers);

    return {
      fileName: file.name,
      sheetName,
      headerRowIndex,
      headers,
      dataRows,
      mapping,
      imageExtraction
    };
  }

  /**
   * Build validated student preview rows from parsed Excel data + active column mapping
   */
  function buildValidatedRecords(parsedExcel, mapping, existingStudents = []) {
    const existingAdmSet = new Set(
      existingStudents.map((s) => String(s.admissionNo || '').trim().toLowerCase()).filter(Boolean)
    );
    const seenInFile = new Map();
    const records = [];
    const matchedImageRows = new Set();

    for (let i = 0; i < parsedExcel.dataRows.length; i++) {
      const { excelRowIndex, cells } = parsedExcel.dataRows[i];
      const getVal = (key) => {
        const colIdx = mapping[key];
        if (colIdx === undefined || colIdx === null || colIdx < 0) return '';
        const v = cells[colIdx];
        return v === undefined || v === null ? '' : v;
      };

      const admissionNo = String(getVal('admissionNo')).trim();
      const studentName = String(getVal('studentName')).trim();
      const fatherName = String(getVal('fatherName')).trim();
      const motherName = String(getVal('motherName')).trim();
      const dobCheck = normalizeDateValue(getVal('dob'));
      const gender = String(getVal('gender')).trim();
      const className = String(getVal('className')).trim();
      const section = String(getVal('section')).trim();
      const rollNo = String(getVal('rollNo')).trim();
      const bloodGroup = String(getVal('bloodGroup')).trim().toUpperCase();
      const mobile = String(getVal('mobile')).trim();
      const address = String(getVal('address')).trim();
      const emergencyContact = String(getVal('emergencyContact')).trim();
      const photoRef = String(getVal('photoRef')).trim();

      const embedded = parsedExcel.imageExtraction?.rowImages?.[excelRowIndex] || null;
      if (embedded) matchedImageRows.add(excelRowIndex);

      const errors = [];
      const warnings = [];

      if (!admissionNo) {
        errors.push('Missing Admission Number');
      } else {
        const key = admissionNo.toLowerCase();
        if (seenInFile.has(key)) {
          errors.push(`Duplicate Admission Number in file (matches row ${seenInFile.get(key)})`);
        } else {
          seenInFile.set(key, excelRowIndex + 1);
        }
        if (existingAdmSet.has(key)) {
          warnings.push('Admission Number already exists in portal (will update existing record)');
        }
      }

      if (!studentName) {
        errors.push('Missing Student Name');
      }
      if (!className) {
        warnings.push('Missing Class');
      }
      if (!dobCheck.valid) {
        errors.push(`Invalid Date of Birth: "${dobCheck.value}"`);
      }

      records.push({
        tempIndex: i,
        excelRowNumber: excelRowIndex + 1,
        admissionNo,
        studentName,
        fatherName,
        motherName,
        dob: dobCheck.value,
        gender,
        className,
        section,
        rollNo,
        bloodGroup,
        mobile,
        address,
        emergencyContact,
        photoRef,
        photo: embedded ? embedded.dataUrl : '',
        photoSource: embedded ? embedded.sourceMethod : '',
        errors,
        warnings
      });
    }

    // Any row-anchored images whose row was blank/skipped go into unmatched
    const extraUnmatched = [];
    const rowImgs = parsedExcel.imageExtraction?.rowImages || {};
    for (const [rowKey, imgObj] of Object.entries(rowImgs)) {
      if (!matchedImageRows.has(Number(rowKey))) {
        extraUnmatched.push({
          filename: imgObj.filename,
          dataUrl: imgObj.dataUrl,
          reason: `Anchored on empty Excel row ${Number(rowKey) + 1}`
        });
      }
    }

    const unmatchedImages = [
      ...(parsedExcel.imageExtraction?.unmatchedImages || []),
      ...extraUnmatched
    ];

    return {
      records,
      unmatchedImages,
      summary: {
        totalRows: records.length,
        validRows: records.filter((r) => r.errors.length === 0).length,
        errorRows: records.filter((r) => r.errors.length > 0).length,
        warningRows: records.filter((r) => r.warnings.length > 0).length,
        embeddedPhotosMatched: records.filter((r) => Boolean(r.photo)).length,
        unmatchedEmbeddedPhotos: unmatchedImages.length
      }
    };
  }

  /**
   * Re-validate an array of preview records after user inline edits
   */
  function revalidateRecords(records, existingStudents = []) {
    const existingAdmSet = new Set(
      existingStudents.map((s) => String(s.admissionNo || '').trim().toLowerCase()).filter(Boolean)
    );
    const seenInFile = new Map();

    for (const rec of records) {
      rec.errors = [];
      rec.warnings = [];
      const adm = String(rec.admissionNo || '').trim();
      const name = String(rec.studentName || '').trim();
      const dobCheck = normalizeDateValue(rec.dob);
      rec.dob = dobCheck.value;

      if (!adm) {
        rec.errors.push('Missing Admission Number');
      } else {
        const key = adm.toLowerCase();
        if (seenInFile.has(key)) {
          rec.errors.push(`Duplicate Admission Number in file (row ${seenInFile.get(key)})`);
        } else {
          seenInFile.set(key, rec.excelRowNumber);
        }
        if (existingAdmSet.has(key)) {
          rec.warnings.push('Exists in portal (will update)');
        }
      }
      if (!name) rec.errors.push('Missing Student Name');
      if (!String(rec.className || '').trim()) rec.warnings.push('Missing Class');
      if (!dobCheck.valid) rec.errors.push(`Invalid DOB: "${dobCheck.value}"`);
    }

    return {
      totalRows: records.length,
      validRows: records.filter((r) => r.errors.length === 0).length,
      errorRows: records.filter((r) => r.errors.length > 0).length,
      warningRows: records.filter((r) => r.warnings.length > 0).length,
      embeddedPhotosMatched: records.filter((r) => Boolean(r.photo)).length
    };
  }

  global.ExcelEngine = {
    TEMPLATE_COLUMNS,
    DEMO_STUDENTS,
    downloadExcelTemplate,
    parseExcelFile,
    autoDetectMapping,
    buildValidatedRecords,
    revalidateRecords,
    normalizeDateValue,
    extractEmbeddedImagesFromXlsx
  };
})(typeof window !== 'undefined' ? window : globalThis);
