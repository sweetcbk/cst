/* ==========================================================================
   Dashboard Module — Dynamic Session KPIs, Quick Actions & Real Activity Log
   ========================================================================== */

(function () {
  function renderStats() {
    const stats = window.BSEBStudio.getStats();
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    set('statTotalStudents', stats.totalStudents);
    set('statPhotosProcessed', stats.photosProcessed);
    set('statSigsProcessed', stats.signaturesProcessed);
    set('statCompletedBatches', stats.completedBatches);
    set('statPendingFiles', stats.pendingFiles);
    set('statFailedFiles', stats.failedFiles);

    const s = window.BSEBStudio.Settings.get();
    const pDims = window.BSEBStudio.Settings.getPhotoPixelDims(s);
    const sDims = window.BSEBStudio.Settings.getSignaturePixelDims(s);
    const presetBadge = document.getElementById('dashActivePresetPill');
    if (presetBadge) {
      presetBadge.textContent = `Photo: ${s.photo.widthMm}×${s.photo.heightMm}mm (${pDims.width}×${pDims.height}px) • Sign: ${s.signature.widthMm}×${s.signature.heightMm}mm (${sDims.width}×${sDims.height}px)`;
    }
  }

  function renderActivities() {
    const list = document.getElementById('dashActivityList');
    if (!list) return;
    const activities = window.BSEBStudio.state.activities;
    if (!activities.length) {
      list.innerHTML = `<li class="empty-state" style="padding:20px 10px;">
        <h4>No session activity yet</h4>
        <p>Upload a student photo, clean a signature, or import a bulk batch to see real browser-session events here.</p>
      </li>`;
      return;
    }

    list.innerHTML = activities.map((item) => `
      <li class="activity-item">
        <span>${escapeHtml(item.message)}</span>
        <span class="activity-time">${escapeHtml(item.time)}</span>
      </li>
    `).join('');
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[m]);
  }

  function initDashboard() {
    document.querySelectorAll('[data-quick-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.BSEBStudio.Navigation.navigateTo(btn.getAttribute('data-quick-nav'));
      });
    });

    window.addEventListener('studio:data-changed', renderStats);
    window.addEventListener('studio:settings-changed', renderStats);
    window.addEventListener('studio:activity-logged', renderActivities);

    renderStats();
    renderActivities();
  }

  window.BSEBStudio = window.BSEBStudio || {};
  window.BSEBStudio.Dashboard = {
    init: initDashboard,
    renderStats,
    renderActivities
  };
})();
