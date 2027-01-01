/* ==========================================================================
   Local Browser AI Engine (Transformers.js + ONNX Runtime Web: WebGPU / WASM)
   100% On-Device Inference | Zero Cloud APIs | Reusable Model Instance
   ========================================================================== */

(function () {
  const DEFAULT_CONFIG = {
    runtime: {
      cdnModuleUrl: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.1.2/dist/transformers.min.js',
      fallbackCdnModuleUrl: 'https://esm.sh/@huggingface/transformers@3.1.2'
    },
    photoSegmentationModels: {
      fast: { id: 'Xenova/modnet', name: 'MODNet Portrait Matting (Memory-Friendly)', approxSizeMB: 25 },
      high: { id: 'briaai/RMBG-1.4', name: 'RMBG-1.4 High-Precision Segmentation', approxSizeMB: 44 }
    }
  };

  let modelConfig = DEFAULT_CONFIG;
  let transformersModule = null;
  let loadedModelId = null;
  let loadedModel = null;
  let loadedProcessor = null;
  let activeDevice = 'unknown';

  const statusState = {
    code: 'not_loaded', // not_loaded | downloading | loading | ready | processing | completed | failed
    label: 'Model Not Loaded',
    detail: 'AI model downloads once to browser cache on first use.',
    progress: 0,
    device: 'Detecting...'
  };

  function emitStatus() {
    window.dispatchEvent(new CustomEvent('studio:ai-status', { detail: Object.assign({}, statusState) }));
    updateGlobalAiBadges();
  }

  function setStatus(code, label, detail, progress = statusState.progress) {
    statusState.code = code;
    statusState.label = label;
    statusState.detail = detail || '';
    statusState.progress = progress;
    emitStatus();
  }

  function updateGlobalAiBadges() {
    const pill = document.getElementById('topbarAiStatus');
    const text = document.getElementById('topbarAiStatusText');
    if (pill && text) {
      pill.className = 'status-pill';
      if (statusState.code === 'ready' || statusState.code === 'completed') pill.classList.add('status-ready');
      else if (statusState.code === 'downloading' || statusState.code === 'loading' || statusState.code === 'processing') pill.classList.add('status-loading');
      else if (statusState.code === 'failed') pill.classList.add('status-failed');
      text.textContent = `AI: ${statusState.label}`;
    }

    const setStatusEl = document.getElementById('settingsAiModelStatus');
    if (setStatusEl) setStatusEl.textContent = statusState.label;
    const setDetailEl = document.getElementById('settingsAiDownloadStatus');
    if (setDetailEl) setDetailEl.textContent = statusState.detail;
    const setDeviceEl = document.getElementById('settingsAiDeviceStatus');
    if (setDeviceEl) setDeviceEl.textContent = statusState.device;

    const photoStatusEl = document.getElementById('photoAiStatusText');
    if (photoStatusEl) photoStatusEl.textContent = `${statusState.label}${statusState.detail ? ' — ' + statusState.detail : ''}`;
    const photoBar = document.getElementById('photoAiProgressFill');
    if (photoBar) photoBar.style.width = `${Math.max(0, Math.min(100, statusState.progress))}%`;
  }

  async function detectCapabilities() {
    let hasWebGPU = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.gpu) {
        const adapter = await navigator.gpu.requestAdapter();
        hasWebGPU = !!adapter;
      }
    } catch (err) {
      hasWebGPU = false;
    }
    const hasWasm = typeof WebAssembly === 'object';
    activeDevice = hasWebGPU ? 'webgpu' : (hasWasm ? 'wasm' : 'unsupported');
    statusState.device = hasWebGPU
      ? 'WebGPU Available (Hardware Accelerated) + WASM Fallback'
      : (hasWasm ? 'WebAssembly (CPU Local Mode)' : 'Unsupported Browser (Manual Mode Only)');
    emitStatus();
    return { hasWebGPU, hasWasm, activeDevice };
  }

  async function loadConfig() {
    try {
      if (window.location.protocol !== 'file:') {
        const res = await fetch('models/model-config.json');
        if (res.ok) modelConfig = await res.json();
      }
    } catch (err) {
      modelConfig = DEFAULT_CONFIG;
    }
    return modelConfig;
  }

  async function loadTransformersRuntime() {
    if (transformersModule) return transformersModule;
    await loadConfig();
    const primaryUrl = modelConfig.runtime.cdnModuleUrl;
    const fallbackUrl = modelConfig.runtime.fallbackCdnModuleUrl;
    try {
      transformersModule = await import(primaryUrl);
    } catch (err1) {
      try {
        transformersModule = await import(fallbackUrl);
      } catch (err2) {
        throw new Error('Could not load Transformers.js runtime. Check internet connection for initial model setup or use Manual Editing.');
      }
    }
    if (transformersModule.env) {
      transformersModule.env.allowLocalModels = false;
      transformersModule.env.useBrowserCache = true;
    }
    return transformersModule;
  }

  function getSelectedModelSpec() {
    const settings = window.BSEBStudio.Settings.get();
    const preset = settings.ai.modelPreset === 'high' ? 'high' : 'fast';
    return modelConfig.photoSegmentationModels[preset] || DEFAULT_CONFIG.photoSegmentationModels.fast;
  }

  async function ensureModelLoaded() {
    const settings = window.BSEBStudio.Settings.get();
    if (!settings.ai.enabled) {
      throw new Error('AI processing is disabled in Advanced Settings.');
    }

    const caps = await detectCapabilities();
    if (caps.activeDevice === 'unsupported') {
      setStatus('failed', 'Failed', 'This browser does not support WebGPU or WebAssembly. Use manual editing.');
      throw new Error('Browser lacks WebGPU/WebAssembly support.');
    }

    const spec = getSelectedModelSpec();
    if (loadedModel && loadedProcessor && loadedModelId === spec.id) {
      setStatus('ready', 'Model Ready', `${spec.name} (${activeDevice.toUpperCase()})`, 100);
      return { model: loadedModel, processor: loadedProcessor, spec };
    }

    setStatus('downloading', 'Downloading Model', `Fetching ${spec.name} (~${spec.approxSizeMB} MB, cached after first load)...`, 5);

    try {
      const tf = await loadTransformersRuntime();
      const { AutoModel, AutoProcessor } = tf;

      const progressCallback = (info) => {
        if (!info) return;
        if (info.status === 'progress' && typeof info.progress === 'number') {
          const pct = Math.round(info.progress);
          setStatus('downloading', 'Downloading Model', `${spec.id} — ${pct}%`, pct);
        } else if (info.status === 'done' || info.status === 'ready') {
          setStatus('loading', 'Loading Model', `Initializing ONNX weights (${activeDevice.toUpperCase()})...`, 95);
        }
      };

      const deviceToTry = (caps.hasWebGPU && !settings.ai.memoryFriendly) ? 'webgpu' : 'wasm';
      let model;
      try {
        model = await AutoModel.from_pretrained(spec.id, {
          device: deviceToTry,
          progress_callback: progressCallback
        });
        activeDevice = deviceToTry;
      } catch (gpuErr) {
        if (deviceToTry === 'webgpu') {
          setStatus('loading', 'Loading Model', 'WebGPU unavailable for this model; falling back to WebAssembly...', 85);
          model = await AutoModel.from_pretrained(spec.id, {
            device: 'wasm',
            progress_callback: progressCallback
          });
          activeDevice = 'wasm';
        } else {
          throw gpuErr;
        }
      }

      setStatus('loading', 'Loading Model', 'Loading image processor...', 96);
      const processor = await AutoProcessor.from_pretrained(spec.id);

      loadedModel = model;
      loadedProcessor = processor;
      loadedModelId = spec.id;

      setStatus('ready', 'Model Ready', `${spec.name} (${activeDevice.toUpperCase()})`, 100);
      window.BSEBStudio.logActivity(`Loaded local AI model: ${spec.id} (${activeDevice.toUpperCase()}).`);
      return { model, processor, spec };
    } catch (err) {
      loadedModel = null;
      loadedProcessor = null;
      loadedModelId = null;
      setStatus('failed', 'Failed', err.message || 'Model download or initialization failed.', 0);
      throw err;
    }
  }

  // Run genuine ONNX segmentation on an HTMLImageElement or Canvas and return transparent cutout Canvas
  async function removePhotoBackground(imgOrCanvas) {
    const { model, processor } = await ensureModelLoaded();
    const { RawImage } = transformersModule;
    const settings = window.BSEBStudio.Settings.get();

    setStatus('processing', 'Processing', 'Running local ONNX portrait segmentation...', 100);

    try {
      const srcW = imgOrCanvas.naturalWidth || imgOrCanvas.width;
      const srcH = imgOrCanvas.naturalHeight || imgOrCanvas.height;

      // In memory-friendly mode, cap inference working canvas to 1024px max side
      const maxSide = settings.ai.memoryFriendly ? 960 : 1440;
      const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
      const workW = Math.max(32, Math.round(srcW * scale));
      const workH = Math.max(32, Math.round(srcH * scale));

      const workCanvas = document.createElement('canvas');
      workCanvas.width = workW;
      workCanvas.height = workH;
      const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
      wCtx.drawImage(imgOrCanvas, 0, 0, workW, workH);

      const rawImage = await RawImage.fromCanvas(workCanvas);
      const { pixel_values } = await processor(rawImage);
      const outputDict = await model({ input: pixel_values });
      const outputTensor = outputDict.output || outputDict[Object.keys(outputDict)[0]];

      const maskImage = await RawImage.fromTensor(
        outputTensor[0].mul(255).to('uint8')
      ).resize(workW, workH);

      const imgData = wCtx.getImageData(0, 0, workW, workH);
      const pixels = imgData.data;
      const maskData = maskImage.data;

      // Apply soft-feathered alpha mask preserving hair, ears, neck & clothing
      for (let i = 0; i < maskData.length; i++) {
        let alpha = maskData[i];
        // Clean very faint background noise (<14) while preserving natural semi-transparent hair edges
        if (alpha < 14) alpha = 0;
        else if (alpha > 242) alpha = 255;
        pixels[i * 4 + 3] = alpha;
      }

      wCtx.putImageData(imgData, 0, 0);

      setStatus('completed', 'Completed', `Background removed locally (${activeDevice.toUpperCase()}).`, 100);
      return workCanvas;
    } catch (err) {
      setStatus('failed', 'Failed', err.message || 'AI background removal failed.', 0);
      throw err;
    }
  }

  async function clearCachedModels() {
    loadedModel = null;
    loadedProcessor = null;
    loadedModelId = null;
    let deletedAny = false;
    try {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        for (const k of keys) {
          if (k.toLowerCase().includes('transformers') || k.toLowerCase().includes('huggingface') || k.toLowerCase().includes('onnx')) {
            await caches.delete(k);
            deletedAny = true;
          }
        }
      }
    } catch (err) {
      console.warn('Cache clear error:', err);
    }
    setStatus('not_loaded', 'Model Not Loaded', 'Cache cleared. Model will download on next AI run.', 0);
    return deletedAny;
  }

  function getStatus() {
    return Object.assign({}, statusState);
  }

  function initAiEngine() {
    detectCapabilities();
    loadConfig();
    window.addEventListener('studio:settings-changed', () => {
      const spec = getSelectedModelSpec();
      if (loadedModelId && loadedModelId !== spec.id) {
        loadedModel = null;
        loadedProcessor = null;
        loadedModelId = null;
        setStatus('not_loaded', 'Model Not Loaded', `Switched preset to ${spec.name}. Ready to load.`, 0);
      }
    });
  }

  window.BSEBStudio = window.BSEBStudio || {};
  window.BSEBStudio.AI = {
    init: initAiEngine,
    detectCapabilities,
    ensureModelLoaded,
    removePhotoBackground,
    clearCachedModels,
    getStatus
  };
})();
