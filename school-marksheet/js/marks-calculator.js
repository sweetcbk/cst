/* ==========================================================================
   Computer Science Teacher Marksheet Pro — Automatic Marks Calculator
   Handles subject-wise Theory/Practical/Internal math, AB/EX result codes,
   compulsory subject passing checks, custom grading & division rules, and
   strict validation (missing marks, invalid marks, > maximum marks).
   ========================================================================== */

(function (global) {
  'use strict';

  const DEFAULT_SUBJECTS = [
    { id: 'hindi',            name: 'Hindi',            maxTheory: 100, maxPractical: 0,  maxInternal: 0,  passingMarks: 33, compulsory: true },
    { id: 'english',          name: 'English',          maxTheory: 100, maxPractical: 0,  maxInternal: 0,  passingMarks: 33, compulsory: true },
    { id: 'mathematics',      name: 'Mathematics',      maxTheory: 100, maxPractical: 0,  maxInternal: 0,  passingMarks: 33, compulsory: true },
    { id: 'science',          name: 'Science',          maxTheory: 80,  maxPractical: 20, maxInternal: 0,  passingMarks: 33, compulsory: true },
    { id: 'social_science',   name: 'Social Science',   maxTheory: 100, maxPractical: 0,  maxInternal: 0,  passingMarks: 33, compulsory: true },
    { id: 'computer_science', name: 'Computer Science', maxTheory: 65,  maxPractical: 25, maxInternal: 10, passingMarks: 33, compulsory: true }
  ];

  const DEFAULT_GRADING = [
    { min: 90, max: 100, grade: 'A+', remark: 'Outstanding' },
    { min: 80, max: 89.99, grade: 'A',  remark: 'Excellent' },
    { min: 70, max: 79.99, grade: 'B+', remark: 'Very Good' },
    { min: 60, max: 69.99, grade: 'B',  remark: 'Good' },
    { min: 50, max: 59.99, grade: 'C',  remark: 'Satisfactory' },
    { min: 40, max: 49.99, grade: 'D',  remark: 'Pass' },
    { min: 0,  max: 39.99, grade: 'E',  remark: 'Needs Improvement' }
  ];

  const DEFAULT_DIVISIONS = {
    first: 60,
    second: 45,
    third: 33
  };

  const DEFAULT_EXAM_SETTINGS = {
    schoolName: 'Govt. Senior Secondary School, Patna',
    schoolAddress: 'Boring Road, Patna, Bihar — 800001',
    udiseCode: '10280104502',
    examName: 'Annual Examination 2026-27',
    academicSession: '2026-27',
    defaultClass: 'Class 10',
    defaultSection: 'A',
    examDate: '2027-02-20',
    resultDate: '2027-03-31',
    absentCode: 'AB',
    exemptCode: 'EX',
    grading: DEFAULT_GRADING.map((g) => Object.assign({}, g)),
    divisions: Object.assign({}, DEFAULT_DIVISIONS)
  };

  let subjects = DEFAULT_SUBJECTS.map((s) => Object.assign({}, s));
  let examSettings = JSON.parse(JSON.stringify(DEFAULT_EXAM_SETTINGS));
  const listeners = [];

  function notify() {
    listeners.forEach((fn) => {
      try { fn(); } catch (e) { console.error(e); }
    });
  }

  function subscribe(fn) { listeners.push(fn); }

  function slugify(name) {
    return String(name || 'subject')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097F]+/g, '_')
      .replace(/^_+|_+$/g, '') || ('sub_' + Date.now().toString(36));
  }

  function getSubjectMaxTotal(sub) {
    return (Number(sub.maxTheory) || 0) + (Number(sub.maxPractical) || 0) + (Number(sub.maxInternal) || 0);
  }

  function parseMarkToken(raw, absentCode, exemptCode) {
    if (raw === null || raw === undefined) return { kind: 'missing', raw: '' };
    const str = String(raw).trim();
    if (str === '') return { kind: 'missing', raw: '' };
    const up = str.toUpperCase();
    if (up === absentCode || up === 'ABS' || up === 'ABSENT') return { kind: 'absent', code: absentCode };
    if (up === exemptCode || up === 'EXEMPT' || up === 'EXEMPTED') return { kind: 'exempt', code: exemptCode };
    const num = Number(str);
    if (!Number.isFinite(num) || num < 0) return { kind: 'invalid', raw: str };
    return { kind: 'number', value: num };
  }

  function getGradeForPercent(pct, gradingRules) {
    const rules = (gradingRules && gradingRules.length ? gradingRules : DEFAULT_GRADING)
      .slice()
      .sort((a, b) => Number(b.min) - Number(a.min));
    for (const r of rules) {
      if (pct >= Number(r.min)) return r.grade;
    }
    return rules[rules.length - 1]?.grade || 'E';
  }

  function getDivisionForPercent(pct, passedAllCompulsory, divisionRules) {
    if (!passedAllCompulsory) return 'Fail';
    const d = divisionRules || DEFAULT_DIVISIONS;
    if (pct >= Number(d.first))  return 'First Division';
    if (pct >= Number(d.second)) return 'Second Division';
    if (pct >= Number(d.third))  return 'Third Division';
    return 'Fail';
  }

  function evaluateStudent(student) {
    const absentCode = (examSettings.absentCode || 'AB').toUpperCase();
    const exemptCode = (examSettings.exemptCode || 'EX').toUpperCase();
    const marksMap = student.marks || {};

    const rows = [];
    const errors = [];
    let grandMax = 0;
    let grandObtained = 0;
    let failedCompulsoryCount = 0;
    let missingCount = 0;
    let invalidCount = 0;
    let absentCount = 0;

    for (const sub of subjects) {
      const subMax = getSubjectMaxTotal(sub);
      const entry = marksMap[sub.id] || {};

      const needT = (Number(sub.maxTheory) || 0) > 0;
      const needP = (Number(sub.maxPractical) || 0) > 0;
      const needI = (Number(sub.maxInternal) || 0) > 0;

      const tTok = needT ? parseMarkToken(entry.theory, absentCode, exemptCode) : { kind: 'unused', value: 0 };
      const pTok = needP ? parseMarkToken(entry.practical, absentCode, exemptCode) : { kind: 'unused', value: 0 };
      const iTok = needI ? parseMarkToken(entry.internal, absentCode, exemptCode) : { kind: 'unused', value: 0 };

      const activeToks = [tTok, pTok, iTok].filter((t) => t.kind !== 'unused');
      const isExempt = activeToks.some((t) => t.kind === 'exempt');
      const isAbsent = !isExempt && activeToks.some((t) => t.kind === 'absent');

      let subErrors = [];
      let subObtained = 0;
      let subStatus = 'PASS';
      let displayTotal = '0';
      let subGrade = '-';

      if (isExempt) {
        subStatus = 'EXEMPT';
        displayTotal = exemptCode;
        subGrade = exemptCode;
      } else {
        // Check invalid / missing / overflow on each required component
        const checkComp = (tok, maxVal, label) => {
          if (tok.kind === 'unused') return 0;
          if (tok.kind === 'absent') return 0;
          if (tok.kind === 'missing') {
            missingCount++;
            subErrors.push(`${sub.name} ${label} missing`);
            return 0;
          }
          if (tok.kind === 'invalid') {
            invalidCount++;
            subErrors.push(`${sub.name} ${label} invalid ("${tok.raw}")`);
            return 0;
          }
          if (tok.value > maxVal) {
            invalidCount++;
            subErrors.push(`${sub.name} ${label} (${tok.value}) exceeds max (${maxVal})`);
            return tok.value;
          }
          return tok.value;
        };

        const tVal = checkComp(tTok, Number(sub.maxTheory) || 0, 'Theory');
        const pVal = checkComp(pTok, Number(sub.maxPractical) || 0, 'Practical');
        const iVal = checkComp(iTok, Number(sub.maxInternal) || 0, 'Internal');

        subObtained = Math.round((tVal + pVal + iVal) * 100) / 100;
        grandMax += subMax;

        if (isAbsent) {
          absentCount++;
          grandObtained += subObtained;
          displayTotal = absentCode;
          subGrade = absentCode;
          subStatus = 'ABSENT';
          if (sub.compulsory) failedCompulsoryCount++;
        } else if (subErrors.length > 0) {
          subStatus = 'INVALID';
          displayTotal = 'ERR';
          subGrade = '-';
        } else {
          grandObtained += subObtained;
          displayTotal = String(subObtained);
          const subPct = subMax > 0 ? (subObtained / subMax) * 100 : 0;
          subGrade = getGradeForPercent(subPct, examSettings.grading);
          if (subObtained < (Number(sub.passingMarks) || 0)) {
            subStatus = 'FAIL';
            if (sub.compulsory) failedCompulsoryCount++;
          } else {
            subStatus = 'PASS';
          }
        }
      }

      if (subErrors.length) errors.push(...subErrors);

      const fmtComp = (tok, needed) => {
        if (!needed) return '—';
        if (tok.kind === 'absent') return absentCode;
        if (tok.kind === 'exempt') return exemptCode;
        if (tok.kind === 'missing') return '—';
        if (tok.kind === 'invalid') return tok.raw;
        return String(tok.value);
      };

      rows.push({
        subjectId: sub.id,
        subjectName: sub.name,
        maxTheory: Number(sub.maxTheory) || 0,
        maxPractical: Number(sub.maxPractical) || 0,
        maxInternal: Number(sub.maxInternal) || 0,
        maxTotal: subMax,
        passingMarks: Number(sub.passingMarks) || 0,
        compulsory: Boolean(sub.compulsory),
        theoryDisplay: fmtComp(tTok, needT),
        practicalDisplay: fmtComp(pTok, needP),
        internalDisplay: fmtComp(iTok, needI),
        obtainedNumeric: subObtained,
        obtainedDisplay: displayTotal,
        grade: subGrade,
        status: subStatus,
        errors: subErrors
      });
    }

    grandObtained = Math.round(grandObtained * 100) / 100;
    const hasDataIssue = missingCount > 0 || invalidCount > 0;
    const percentage = (!hasDataIssue && grandMax > 0)
      ? Math.round((grandObtained / grandMax) * 10000) / 100
      : 0;

    let resultStatus = 'PASS';
    let overallGrade = '-';
    let division = '-';

    if (hasDataIssue || grandMax === 0) {
      resultStatus = 'INCOMPLETE';
      overallGrade = '-';
      division = 'Incomplete';
    } else {
      const passedCompulsory = failedCompulsoryCount === 0;
      const meetsMinPct = percentage >= Number(examSettings.divisions.third || 33);
      const passedOverall = passedCompulsory && meetsMinPct;
      resultStatus = passedOverall ? 'PASS' : 'FAIL';
      overallGrade = getGradeForPercent(percentage, examSettings.grading);
      division = getDivisionForPercent(percentage, passedOverall, examSettings.divisions);
    }

    return {
      rows,
      grandMax,
      grandObtained,
      percentage,
      overallGrade,
      division,
      resultStatus,
      failedCompulsoryCount,
      absentCount,
      missingCount,
      invalidCount,
      hasDataIssue,
      errors
    };
  }

  /* ==================== CONFIG MUTATORS ==================== */
  function getSubjects() { return subjects; }

  function setSubjects(nextList) {
    subjects = (nextList || []).map((s) => ({
      id: s.id || slugify(s.name),
      name: String(s.name || 'Subject').trim(),
      maxTheory: Math.max(0, Number(s.maxTheory) || 0),
      maxPractical: Math.max(0, Number(s.maxPractical) || 0),
      maxInternal: Math.max(0, Number(s.maxInternal) || 0),
      passingMarks: Math.max(0, Number(s.passingMarks) || 0),
      compulsory: s.compulsory !== false
    }));
    notify();
  }

  function addSubject(sub) {
    let id = slugify(sub.name);
    if (subjects.some((x) => x.id === id)) id = id + '_' + (subjects.length + 1);
    subjects.push({
      id,
      name: String(sub.name || 'New Subject').trim(),
      maxTheory: Math.max(0, Number(sub.maxTheory) || 0),
      maxPractical: Math.max(0, Number(sub.maxPractical) || 0),
      maxInternal: Math.max(0, Number(sub.maxInternal) || 0),
      passingMarks: Math.max(0, Number(sub.passingMarks) || 33),
      compulsory: sub.compulsory !== false
    });
    notify();
    return id;
  }

  function updateSubject(id, patch) {
    const idx = subjects.findIndex((s) => s.id === id);
    if (idx === -1) return;
    subjects[idx] = Object.assign({}, subjects[idx], patch);
    notify();
  }

  function removeSubject(id) {
    if (subjects.length <= 1) return false;
    subjects = subjects.filter((s) => s.id !== id);
    notify();
    return true;
  }

  function getExamSettings() { return examSettings; }

  function updateExamSettings(patch) {
    examSettings = Object.assign({}, examSettings, patch);
    notify();
  }

  function updateGrading(newGrading) {
    examSettings.grading = (newGrading || []).map((g) => ({
      min: Number(g.min) || 0,
      max: Number(g.max) || 100,
      grade: String(g.grade || '').trim() || 'A',
      remark: String(g.remark || '').trim()
    }));
    notify();
  }

  function updateDivisions(divPatch) {
    examSettings.divisions = Object.assign({}, examSettings.divisions, {
      first: Number(divPatch.first) || 60,
      second: Number(divPatch.second) || 45,
      third: Number(divPatch.third) || 33
    });
    notify();
  }

  function resetSubjectsDefault() {
    subjects = DEFAULT_SUBJECTS.map((s) => Object.assign({}, s));
    notify();
  }

  global.MarksCalculator = {
    DEFAULT_SUBJECTS,
    DEFAULT_GRADING,
    DEFAULT_DIVISIONS,
    subscribe,
    slugify,
    getSubjectMaxTotal,
    getSubjects,
    setSubjects,
    addSubject,
    updateSubject,
    removeSubject,
    resetSubjectsDefault,
    getExamSettings,
    updateExamSettings,
    updateGrading,
    updateDivisions,
    evaluateStudent
  };
})(window);
