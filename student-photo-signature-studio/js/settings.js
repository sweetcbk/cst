/* ==========================================================================
   Settings Manager & Advanced Size / AI Settings Module
   Persists ONLY preferences in localStorage (never student files).
   ========================================================================== */

(function () {
  const STORAGE_KEY = 'bseb_studio_settings_v1';

  const DEFAULT_SETTINGS = {
    photo: {
      widthMm: 35,
      heightMm: 30,
      dpi: 300,
      format: 'image/jpeg',
      quality: 0.90,
      minKB: 10,
      maxKB: 50,
      bgMode: 'white', // 'white' | 'lightgreen' | 'custom'
      bgColor: '#ffffff',
      lightGreenColor: '#e0f5e9'
    },
    signature: {
      widthMm: 35,
      heightMm: 10,
      dpi: 300,
      format: 'image/jpeg',
      quality: 0.90,
      minKB: 5,
      maxKB: 20,
      bgColor: '#ffffff'
    },
    ai: {
      enabled: true,
      modelPreset: 'fast', // 'fast' (Xenova/modnet) | 'high' (briaai/RMBG-1.4)
      quality: 'balanced', // 'fast' | 'balanced' | 'high'
      memoryFriendly: true
    }
  };

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function mmToPx(mm, dpi) {
    return Math.max(16, Math.round((Number(mm) / 25.4) * Number(dpi)));
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return deepClone(DEFAULT_SETTINGS);
      const parsed = JSON.parse(raw);
      return {
        photo: Object.assign({}, DEFAULT_SETTINGS.photo, parsed.photo || {}),
        signature: Object.assign({}, DEFAULT_SETTINGS.signature, parsed.signature || {}),
        ai: Object.assign({}, DEFAULT_SETTINGS.ai, parsed.ai || {})
      };
    } catch (err) {
      console.warn('Settings load failed, using defaults:', err);
      return deepClone(DEFAULT_SETTINGS);
    }
  }

  let currentSettings = loadSettings();

  function getSettings() {
    return currentSettings;
  }

  function getPhotoPixelDims(s = currentSettings) {
    return {
      width: mmToPx(s.photo.widthMm, s.photo.dpi),
      height: mmToPx(s.photo.heightMm, s.photo.dpi)
    };
  }

  function getSignaturePixelDims(s = currentSettings) {
    return {
      width: mmToPx(s.signature.widthMm, s.signature.dpi),
      height: mmToPx(s.signature.heightMm, s.signature.dpi)
    };
  }

  function saveSettings(newSettings, persist = true) {
    currentSettings = {
      photo: Object.assign({}, DEFAULT_SETTINGS.photo, newSettings.photo || {}),
      signature: Object.assign({}, DEFAULT_SETTINGS.signature, newSettings.signature || {}),
      ai: Object.assign({}, DEFAULT_SETTINGS.ai, newSettings.ai || {})
    };
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(currentSettings));
      } catch (err) {
        console.warn('localStorage unavailable:', err);
      }
    }
    window.dispatchEvent(new CustomEvent('studio:settings-changed', { detail: currentSettings }));
    return currentSettings;
  }

  function resetSettings() {
    currentSettings = deepClone(DEFAULT_SETTINGS);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
      // ignore
    }
    populateForm();
    window.dispatchEvent(new CustomEvent('studio:settings-changed', { detail: currentSettings }));
    return currentSettings;
  }

  function readFormValues() {
    const num = (id, fallback) => {
      const el = document.getElementById(id);
      const val = el ? parseFloat(el.value) : NaN;
      return Number.isFinite(val) && val > 0 ? val : fallback;
    };
    const str = (id, fallback) => {
      const el = document.getElementById(id);
      return el ? el.value : fallback;
    };
    const bool = (id, fallback) => {
      const el = document.getElementById(id);
      return el ? !!el.checked : fallback;
    };

    const pBgMode = str('setPhotoBgMode', 'white');
    const pCustom = str('setPhotoBgColor', '#ffffff');
    const pBgColor = pBgMode === 'white' ? '#ffffff' : (pBgMode === 'lightgreen' ? '#e0f5e9' : pCustom);

    return {
      photo: {
        widthMm: num('setPhotoWidthMm', 35),
        heightMm: num('setPhotoHeightMm', 30),
        dpi: num('setPhotoDpi', 300),
        format: str('setPhotoFormat', 'image/jpeg'),
        quality: Math.min(1, Math.max(0.3, num('setPhotoQuality', 90) / 100)),
        minKB: num('setPhotoMinKB', 10),
        maxKB: num('setPhotoMaxKB', 50),
        bgMode: pBgMode,
        bgColor: pBgColor,
        lightGreenColor: '#e0f5e9'
      },
      signature: {
        widthMm: num('setSigWidthMm', 35),
        heightMm: num('setSigHeightMm', 10),
        dpi: num('setSigDpi', 300),
        format: str('setSigFormat', 'image/jpeg'),
        quality: Math.min(1, Math.max(0.3, num('setSigQuality', 90) / 100)),
        minKB: num('setSigMinKB', 5),
        maxKB: num('setSigMaxKB', 20),
        bgColor: str('setSigBgColor', '#ffffff')
      },
      ai: {
        enabled: bool('setAiEnabled', true),
        modelPreset: str('setAiModelPreset', 'fast'),
        quality: str('setAiQuality', 'balanced'),
        memoryFriendly: bool('setAiMemoryFriendly', true)
      }
    };
  }

  function updatePixelCalculators() {
    const draft = readFormValues();
    const pDims = getPhotoPixelDims(draft);
    const sDims = getSignaturePixelDims(draft);

    const pBox = document.getElementById('photoPixelCalcOut');
    if (pBox) {
      pBox.textContent = `Calculated Output: ${pDims.width} × ${pDims.height} px (${draft.photo.widthMm} mm × ${draft.photo.heightMm} mm @ ${draft.photo.dpi} DPI)`;
    }
    const sBox = document.getElementById('sigPixelCalcOut');
    if (sBox) {
      sBox.textContent = `Calculated Output: ${sDims.width} × ${sDims.height} px (${draft.signature.widthMm} mm × ${draft.signature.heightMm} mm @ ${draft.signature.dpi} DPI)`;
    }
  }

  function populateForm() {
    const s = currentSettings;
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = v;
    };
    const setCheck = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.checked = !!v;
    };

    setVal('setPhotoWidthMm', s.photo.widthMm);
    setVal('setPhotoHeightMm', s.photo.heightMm);
    setVal('setPhotoDpi', s.photo.dpi);
    setVal('setPhotoFormat', s.photo.format);
    setVal('setPhotoQuality', Math.round(s.photo.quality * 100));
    setVal('setPhotoMinKB', s.photo.minKB);
    setVal('setPhotoMaxKB', s.photo.maxKB);
    setVal('setPhotoBgMode', s.photo.bgMode);
    setVal('setPhotoBgColor', s.photo.bgColor);

    setVal('setSigWidthMm', s.signature.widthMm);
    setVal('setSigHeightMm', s.signature.heightMm);
    setVal('setSigDpi', s.signature.dpi);
    setVal('setSigFormat', s.signature.format);
    setVal('setSigQuality', Math.round(s.signature.quality * 100));
    setVal('setSigMinKB', s.signature.minKB);
    setVal('setSigMaxKB', s.signature.maxKB);
    setVal('setSigBgColor', s.signature.bgColor);

    setCheck('setAiEnabled', s.ai.enabled);
    setVal('setAiModelPreset', s.ai.modelPreset);
    setVal('setAiQuality', s.ai.quality);
    setCheck('setAiMemoryFriendly', s.ai.memoryFriendly);

    updatePixelCalculators();
  }

  function initSettingsModule() {
    populateForm();

    ['setPhotoWidthMm', 'setPhotoHeightMm', 'setPhotoDpi', 'setSigWidthMm', 'setSigHeightMm', 'setSigDpi']
      .forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', updatePixelCalculators);
      });

    const bgModeEl = document.getElementById('setPhotoBgMode');
    if (bgModeEl) {
      bgModeEl.addEventListener('change', () => {
        const colorEl = document.getElementById('setPhotoBgColor');
        if (!colorEl) return;
        if (bgModeEl.value === 'white') colorEl.value = '#ffffff';
        if (bgModeEl.value === 'lightgreen') colorEl.value = '#e0f5e9';
      });
    }

    const saveBtn = document.getElementById('btnSaveSettings');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        const values = readFormValues();
        if (values.photo.minKB >= values.photo.maxKB || values.signature.minKB >= values.signature.maxKB) {
          window.BSEBStudio.showToast('Minimum KB must be smaller than Maximum KB.', 'warning');
          return;
        }
        saveSettings(values, true);
        window.BSEBStudio.logActivity('Saved Advanced Size & AI Settings to browser preferences.');
        window.BSEBStudio.showToast('Settings saved and applied across all modules.', 'success');
      });
    }

    const applyBtn = document.getElementById('btnApplySettings');
    if (applyBtn) {
      applyBtn.addEventListener('click', () => {
        const values = readFormValues();
        saveSettings(values, false);
        window.BSEBStudio.logActivity('Applied temporary Advanced Size & AI Settings for this session.');
        window.BSEBStudio.showToast('Settings applied to current session.', 'info');
      });
    }

    const resetBtn = document.getElementById('btnResetSettings');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        resetSettings();
        window.BSEBStudio.logActivity('Reset Advanced Size & AI Settings to defaults.');
        window.BSEBStudio.showToast('Settings reset to default presets.', 'info');
      });
    }

    const preloadBtn = document.getElementById('btnPreloadAiModel');
    if (preloadBtn) {
      preloadBtn.addEventListener('click', async () => {
        if (!window.BSEBStudio.AI) return;
        try {
          await window.BSEBStudio.AI.ensureModelLoaded();
          window.BSEBStudio.showToast('Local AI portrait model is ready in browser.', 'success');
        } catch (err) {
          window.BSEBStudio.showToast('AI model load failed: ' + err.message, 'danger');
        }
      });
    }

    const clearCacheBtn = document.getElementById('btnClearAiCache');
    if (clearCacheBtn) {
      clearCacheBtn.addEventListener('click', async () => {
        if (!window.BSEBStudio.AI) return;
        const cleared = await window.BSEBStudio.AI.clearCachedModels();
        window.BSEBStudio.logActivity('Cleared cached AI model files from browser storage.');
        window.BSEBStudio.showToast(
          cleared ? 'Cached AI models cleared.' : 'No cached AI models found or cache API unavailable.',
          'info'
        );
      });
    }
  }

  window.BSEBStudio = window.BSEBStudio || {};
  window.BSEBStudio.Settings = {
    DEFAULT_SETTINGS,
    mmToPx,
    get: getSettings,
    getPhotoPixelDims,
    getSignaturePixelDims,
    save: saveSettings,
    reset: resetSettings,
    init: initSettingsModule
  };
})();
