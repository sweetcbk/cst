/**
 * storage.js
 * Persistent local-only storage layer using IndexedDB for student records,
 * high-resolution photographs, and school image assets, plus localStorage
 * for lightweight configuration and UI preferences.
 * Zero external servers — 100% browser-side privacy.
 */

(function (global) {
  'use strict';

  const DB_NAME = 'SchoolIDCardPortalDB';
  const DB_VERSION = 1;
  const SETTINGS_KEY = 'school_id_portal_settings_v1';

  const DEFAULT_SCHOOL_PROFILE = {
    schoolName: 'ST. XAVIER PUBLIC ACADEMY',
    schoolAddress: '14 Knowledge Park, Boring Road, Patna, Bihar - 800001',
    udiseCode: '10280100101',
    phone: '+91 612-2548900',
    email: 'office@stxavieracademy.edu.in',
    website: 'www.stxavieracademy.edu.in',
    academicSession: '2026-2027',
    principalName: 'Dr. R. K. Verma',
    validity: 'Valid up to March 2027',
    emergencyContact: '+91 98350-11223',
    motto: 'Excellence Through Knowledge & Discipline',
    footerText: 'Student Identity Card — Carry Daily Inside Campus',
    schoolRules: [
      'This ID card must be worn visibly on school premises at all times.',
      'This card is non-transferable and remains property of the school.',
      'Loss or damage must be reported immediately to the school office.'
    ],
    lostCardText: 'If found, please return to the school office or call the emergency helpline.'
  };

  const DEFAULT_DESIGN_CONFIG = {
    themeId: 'modern-navy',
    orientation: 'landscape', // 'landscape' (85.60 x 53.98 mm) | 'portrait' (53.98 x 85.60 mm)
    customColors: {
      enabled: false,
      primary: '#0f294a',
      secondary: '#1d4ed8',
      accent: '#f59e0b',
      text: '#0f172a'
    },
    fontScale: 1.0,
    logoSize: 34,
    photoShape: 'rounded', // 'rounded' | 'square' | 'circle'
    photoOffsetY: 0,
    qrConfig: {
      enabled: true,
      placement: 'back', // 'back' | 'front' | 'both'
      sizeMm: 16,
      position: 'bottom-right', // 'bottom-right' | 'bottom-left' | 'top-right'
      caption: 'SCAN FOR DETAILS',
      errorCorrection: 'L' // 'L' (larger modules, easier scan) | 'M'
    },
    visibleFields: {
      fatherName: true,
      motherName: false,
      dob: true,
      gender: false,
      bloodGroup: true,
      rollNo: true,
      mobile: true,
      address: true,
      emergencyContact: true,
      session: true,
      validity: true,
      signature: true,
      stamp: true,
      motto: true
    }
  };

  const DEFAULT_PRINT_CONFIG = {
    cols: 2,
    rows: 5,
    marginMm: 6,
    gapXmm: 6,
    gapYmm: 3,
    cropMarks: true,
    cutGuides: true,
    duplexFlip: 'long-edge', // 'long-edge' | 'short-edge'
    sideMode: 'both' // 'both' | 'front' | 'back'
  };

  const DEFAULT_APP_SETTINGS = {
    imageQuality: 0.92,
    maxPhotoDim: 720,
    bgRemovalPublicPath: '' // Optional custom URL for self-hosted ONNX/WASM model assets
  };

  let dbInstance = null;

  function openDB() {
    if (dbInstance) return Promise.resolve(dbInstance);
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB is not supported in this browser.'));
        return;
      }
      const req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('students')) {
          const store = db.createObjectStore('students', { keyPath: 'id' });
          store.createIndex('admissionNo', 'admissionNo', { unique: false });
          store.createIndex('className', 'className', { unique: false });
          store.createIndex('section', 'section', { unique: false });
        }
        if (!db.objectStoreNames.contains('assets')) {
          db.createObjectStore('assets', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('unmatchedPhotos')) {
          db.createObjectStore('unmatchedPhotos', { keyPath: 'id' });
        }
      };
      req.onsuccess = (event) => {
        dbInstance = event.target.result;
        dbInstance.onversionchange = () => {
          dbInstance.close();
          dbInstance = null;
        };
        resolve(dbInstance);
      };
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
    });
  }

  function txPromise(storeName, mode, operation) {
    return openDB().then((db) => {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        let result;
        try {
          result = operation(store, tx);
        } catch (err) {
          reject(err);
          return;
        }
        tx.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
        tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
      });
    });
  }

  function generateId(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  // ---- Students CRUD ----
  async function getAllStudents() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('students', 'readonly');
      const req = tx.objectStore('students').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveStudent(student) {
    const record = Object.assign({
      id: student.id || generateId('stu'),
      createdAt: student.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }, student);
    await txPromise('students', 'readwrite', (store) => store.put(record));
    return record;
  }

  async function saveStudentsBulk(students) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('students', 'readwrite');
      const store = tx.objectStore('students');
      const now = new Date().toISOString();
      const saved = [];
      for (const s of students) {
        const rec = Object.assign({
          id: s.id || generateId('stu'),
          createdAt: s.createdAt || now,
          updatedAt: now
        }, s);
        store.put(rec);
        saved.push(rec);
      }
      tx.oncomplete = () => resolve(saved);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function deleteStudent(id) {
    return txPromise('students', 'readwrite', (store) => store.delete(id));
  }

  async function clearStudents() {
    return txPromise('students', 'readwrite', (store) => store.clear());
  }

  // ---- School Image Assets (logo, signature, stamp) ----
  async function getAllAssets() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('assets', 'readonly');
      const req = tx.objectStore('assets').getAll();
      req.onsuccess = () => {
        const map = {};
        for (const item of (req.result || [])) {
          map[item.key] = item.dataUrl;
        }
        resolve(map);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function saveAsset(key, dataUrl) {
    if (!dataUrl) {
      return txPromise('assets', 'readwrite', (store) => store.delete(key));
    }
    return txPromise('assets', 'readwrite', (store) => store.put({
      key,
      dataUrl,
      updatedAt: new Date().toISOString()
    }));
  }

  // ---- Unmatched Photos ----
  async function getUnmatchedPhotos() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('unmatchedPhotos', 'readonly');
      const req = tx.objectStore('unmatchedPhotos').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveUnmatchedPhoto(photoObj) {
    const record = Object.assign({
      id: photoObj.id || generateId('uphoto'),
      createdAt: new Date().toISOString()
    }, photoObj);
    await txPromise('unmatchedPhotos', 'readwrite', (store) => store.put(record));
    return record;
  }

  async function deleteUnmatchedPhoto(id) {
    return txPromise('unmatchedPhotos', 'readwrite', (store) => store.delete(id));
  }

  async function clearUnmatchedPhotos() {
    return txPromise('unmatchedPhotos', 'readwrite', (store) => store.clear());
  }

  // ---- Lightweight Settings in localStorage ----
  function deepMerge(target, source) {
    const out = Object.assign({}, target);
    if (!source || typeof source !== 'object') return out;
    for (const key of Object.keys(source)) {
      if (
        source[key] &&
        typeof source[key] === 'object' &&
        !Array.isArray(source[key]) &&
        target[key] &&
        typeof target[key] === 'object' &&
        !Array.isArray(target[key])
      ) {
        out[key] = deepMerge(target[key], source[key]);
      } else if (source[key] !== undefined) {
        out[key] = source[key];
      }
    }
    return out;
  }

  function loadSettings() {
    let raw = null;
    try {
      raw = global.localStorage ? global.localStorage.getItem(SETTINGS_KEY) : null;
    } catch (_) {
      raw = null;
    }
    const parsed = raw ? (() => { try { return JSON.parse(raw); } catch (_) { return {}; } })() : {};
    return {
      schoolProfile: deepMerge(DEFAULT_SCHOOL_PROFILE, parsed.schoolProfile),
      designConfig: deepMerge(DEFAULT_DESIGN_CONFIG, parsed.designConfig),
      printConfig: deepMerge(DEFAULT_PRINT_CONFIG, parsed.printConfig),
      appSettings: deepMerge(DEFAULT_APP_SETTINGS, parsed.appSettings)
    };
  }

  function saveSettings(settings) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      }
    } catch (err) {
      console.warn('Could not persist settings to localStorage:', err);
    }
  }

  // ---- Full Backup & Restore ----
  async function exportFullBackup() {
    const [students, assets, unmatchedPhotos] = await Promise.all([
      getAllStudents(),
      getAllAssets(),
      getUnmatchedPhotos()
    ]);
    const settings = loadSettings();
    return {
      format: 'SchoolIDCardPortalBackup',
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      settings,
      assets,
      students,
      unmatchedPhotos
    };
  }

  async function importFullBackup(backupData, mode = 'replace') {
    if (!backupData || backupData.format !== 'SchoolIDCardPortalBackup' || !Array.isArray(backupData.students)) {
      throw new Error('Invalid backup file format. Please select a valid School ID Card Portal JSON backup.');
    }
    if (mode === 'replace') {
      await Promise.all([clearStudents(), clearUnmatchedPhotos()]);
    }
    if (backupData.settings) {
      const merged = {
        schoolProfile: deepMerge(DEFAULT_SCHOOL_PROFILE, backupData.settings.schoolProfile),
        designConfig: deepMerge(DEFAULT_DESIGN_CONFIG, backupData.settings.designConfig),
        printConfig: deepMerge(DEFAULT_PRINT_CONFIG, backupData.settings.printConfig),
        appSettings: deepMerge(DEFAULT_APP_SETTINGS, backupData.settings.appSettings)
      };
      saveSettings(merged);
    }
    if (backupData.assets && typeof backupData.assets === 'object') {
      for (const key of ['logo', 'signature', 'stamp']) {
        if (backupData.assets[key]) {
          await saveAsset(key, backupData.assets[key]);
        } else if (mode === 'replace') {
          await saveAsset(key, null);
        }
      }
    }
    if (backupData.students.length > 0) {
      await saveStudentsBulk(backupData.students);
    }
    if (Array.isArray(backupData.unmatchedPhotos)) {
      for (const up of backupData.unmatchedPhotos) {
        await saveUnmatchedPhoto(up);
      }
    }
    return {
      studentCount: backupData.students.length,
      unmatchedCount: Array.isArray(backupData.unmatchedPhotos) ? backupData.unmatchedPhotos.length : 0
    };
  }

  async function clearAllData() {
    const db = await openDB();
    await Promise.all([
      txPromise('students', 'readwrite', (s) => s.clear()),
      txPromise('assets', 'readwrite', (s) => s.clear()),
      txPromise('unmatchedPhotos', 'readwrite', (s) => s.clear())
    ]);
    try {
      if (global.localStorage) {
        global.localStorage.removeItem(SETTINGS_KEY);
      }
    } catch (_) {}
    return true;
  }

  async function estimateStorageUsage() {
    if (global.navigator && global.navigator.storage && global.navigator.storage.estimate) {
      try {
        const est = await global.navigator.storage.estimate();
        return {
          usageBytes: est.usage || 0,
          quotaBytes: est.quota || 0
        };
      } catch (_) {}
    }
    return null;
  }

  global.PortalStorage = {
    DEFAULT_SCHOOL_PROFILE,
    DEFAULT_DESIGN_CONFIG,
    DEFAULT_PRINT_CONFIG,
    DEFAULT_APP_SETTINGS,
    generateId,
    openDB,
    getAllStudents,
    saveStudent,
    saveStudentsBulk,
    deleteStudent,
    clearStudents,
    getAllAssets,
    saveAsset,
    getUnmatchedPhotos,
    saveUnmatchedPhoto,
    deleteUnmatchedPhoto,
    clearUnmatchedPhotos,
    loadSettings,
    saveSettings,
    exportFullBackup,
    importFullBackup,
    clearAllData,
    estimateStorageUsage
  };
})(typeof window !== 'undefined' ? window : globalThis);
