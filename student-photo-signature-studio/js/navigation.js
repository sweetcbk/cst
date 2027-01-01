/* ==========================================================================
   Navigation Controller (Independent Module Screens + Responsive Sidebar)
   ========================================================================== */

(function () {
  const MODULE_META = {
    'dashboard': {
      title: 'Dashboard',
      subtitle: 'Live session overview, quick actions & processing activity'
    },
    'photo-studio': {
      title: 'Photo Studio',
      subtitle: 'Individual student photograph editing, local AI background removal & sizing'
    },
    'signature-studio': {
      title: 'Signature Studio',
      subtitle: 'Independent signature background cleaning, ink preservation & auto-margin crop'
    },
    'bulk-processing': {
      title: 'Bulk Processing',
      subtitle: 'Batch size selection (40 / 80 / 120), Excel/ZIP import & controlled local AI queue'
    },
    'student-manager': {
      title: 'Student File Manager',
      subtitle: 'Search, filter, edit details, and replace individual student photos or signatures'
    },
    'validation': {
      title: 'Preview & Validation',
      subtitle: 'Verify dimensions, JPEG format, KB size limits, duplicates & mapping errors'
    },
    'download-center': {
      title: 'Download Center',
      subtitle: 'Individual downloads, batch-wise & combined ZIP packages, and reports'
    },
    'settings': {
      title: 'Advanced Size & AI Settings',
      subtitle: 'Configure mm/DPI presets, KB limits, local AI model selection & cache'
    }
  };

  function navigateTo(moduleId) {
    if (!MODULE_META[moduleId]) moduleId = 'dashboard';

    document.querySelectorAll('.module-screen').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `module-${moduleId}`);
    });

    document.querySelectorAll('.nav-item[data-module]').forEach((btn) => {
      const isActive = btn.getAttribute('data-module') === moduleId;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-current', isActive ? 'page' : 'false');
    });

    const titleEl = document.getElementById('topbarModuleTitle');
    const subEl = document.getElementById('topbarModuleSubtitle');
    if (titleEl) titleEl.textContent = MODULE_META[moduleId].title;
    if (subEl) subEl.textContent = MODULE_META[moduleId].subtitle;

    window.BSEBStudio.state.activeModule = moduleId;

    // Close mobile sidebar drawer after selecting a module
    const shell = document.getElementById('appShell');
    if (shell) shell.classList.remove('mobile-sidebar-open');

    // Trigger module-specific refresh hooks
    window.dispatchEvent(new CustomEvent('studio:module-activated', { detail: { moduleId } }));
  }

  function updateSidebarBadges() {
    const stats = window.BSEBStudio.getStats();
    const stuBadge = document.getElementById('navBadgeStudents');
    if (stuBadge) {
      stuBadge.textContent = stats.totalStudents;
      stuBadge.style.display = stats.totalStudents > 0 ? 'inline-block' : 'none';
    }
    const topbarCount = document.getElementById('topbarStudentCount');
    if (topbarCount) {
      topbarCount.textContent = `${stats.totalStudents} Student${stats.totalStudents === 1 ? '' : 's'}`;
    }
  }

  function initNavigation() {
    document.querySelectorAll('.nav-item[data-module]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateTo(btn.getAttribute('data-module'));
      });
    });

    const toggleBtn = document.getElementById('btnToggleSidebar');
    const shell = document.getElementById('appShell');
    const overlay = document.getElementById('sidebarOverlay');

    if (toggleBtn && shell) {
      toggleBtn.addEventListener('click', () => {
        if (window.innerWidth <= 960) {
          shell.classList.toggle('mobile-sidebar-open');
        } else {
          shell.classList.toggle('sidebar-collapsed');
        }
      });
    }

    if (overlay && shell) {
      overlay.addEventListener('click', () => {
        shell.classList.remove('mobile-sidebar-open');
      });
    }

    window.addEventListener('studio:data-changed', updateSidebarBadges);
    navigateTo('dashboard');
  }

  window.BSEBStudio = window.BSEBStudio || {};
  window.BSEBStudio.Navigation = {
    init: initNavigation,
    navigateTo
  };
})();
