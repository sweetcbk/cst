/**
 * id-card-designer.js
 * Six genuinely distinct professional ID Card Themes (Front & Back, Landscape & Portrait)
 * using exact CR80 proportions (85.60mm x 53.98mm) for live HTML/SVG preview
 * and shared palette/theme metadata consumed by pdf-generator.js.
 */

(function (global) {
  'use strict';

  const CR80_LANDSCAPE = { widthMm: 85.60, heightMm: 53.98 };
  const CR80_PORTRAIT = { widthMm: 53.98, heightMm: 85.60 };

  const THEMES = [
    {
      id: 'classic-blue',
      name: 'Classic Blue',
      subtitle: 'Traditional academic crest & framed layout',
      primary: '#163a70',
      secondary: '#2563eb',
      accent: '#d97706',
      surface: '#ffffff',
      tintedBg: '#eff6ff',
      text: '#0f172a',
      muted: '#475569',
      badgeBg: '#163a70',
      badgeText: '#ffffff'
    },
    {
      id: 'modern-navy',
      name: 'Modern Navy',
      subtitle: 'Geometric diagonal navy & gold executive style',
      primary: '#0b2240',
      secondary: '#1d4ed8',
      accent: '#f59e0b',
      surface: '#ffffff',
      tintedBg: '#f1f5f9',
      text: '#0f172a',
      muted: '#475569',
      badgeBg: '#0b2240',
      badgeText: '#ffffff'
    },
    {
      id: 'royal-red',
      name: 'Royal Red',
      subtitle: 'Heraldic crimson & midnight navy academy design',
      primary: '#881337',
      secondary: '#0f172a',
      accent: '#e11d48',
      surface: '#ffffff',
      tintedBg: '#fff1f2',
      text: '#111827',
      muted: '#4b5563',
      badgeBg: '#881337',
      badgeText: '#ffffff'
    },
    {
      id: 'green-education',
      name: 'Green Education',
      subtitle: 'Modern emerald wave & mint academic identity',
      primary: '#065f46',
      secondary: '#10b981',
      accent: '#047857',
      surface: '#ffffff',
      tintedBg: '#ecfdf5',
      text: '#064e3b',
      muted: '#374151',
      badgeBg: '#065f46',
      badgeText: '#ffffff'
    },
    {
      id: 'minimal-white',
      name: 'Minimal White',
      subtitle: 'Swiss editorial precision & clean typography',
      primary: '#0f172a',
      secondary: '#334155',
      accent: '#2563eb',
      surface: '#ffffff',
      tintedBg: '#f8fafc',
      text: '#0f172a',
      muted: '#64748b',
      badgeBg: '#0f172a',
      badgeText: '#ffffff'
    },
    {
      id: 'premium-gradient',
      name: 'Premium Gradient',
      subtitle: 'Indigo-to-violet gradient & glassmorphic panels',
      primary: '#1e1b4b',
      secondary: '#4f46e5',
      accent: '#06b6d4',
      surface: '#ffffff',
      tintedBg: '#eef2ff',
      text: '#1e1b4b',
      muted: '#475569',
      badgeBg: '#4338ca',
      badgeText: '#ffffff'
    }
  ];

  function getThemeById(id) {
    return THEMES.find((t) => t.id === id) || THEMES[1];
  }

  function resolvePalette(designConfig) {
    const base = getThemeById(designConfig?.themeId);
    if (designConfig?.customColors?.enabled) {
      return Object.assign({}, base, {
        primary: designConfig.customColors.primary || base.primary,
        secondary: designConfig.customColors.secondary || base.secondary,
        accent: designConfig.customColors.accent || base.accent,
        text: designConfig.customColors.text || base.text,
        badgeBg: designConfig.customColors.primary || base.primary
      });
    }
    return base;
  }

  function esc(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDisplayDate(dob) {
    if (!dob) return '';
    const m = String(dob).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return String(dob);
  }

  function getDefaultPlaceholderAvatar() {
    return `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150">
        <rect width="120" height="150" fill="#e2e8f0"/>
        <circle cx="60" cy="54" r="24" fill="#94a3b8"/>
        <path d="M20 138 C24 102 42 88 60 88 C78 88 96 102 100 138 Z" fill="#94a3b8"/>
      </svg>`
    )}`;
  }

  /**
   * Build the structured front-side metadata fields respecting visibleFields toggles
   */
  function getFrontFields(student, designConfig) {
    const vis = designConfig?.visibleFields || {};
    const fields = [];
    if (student.admissionNo) fields.push({ label: 'Adm. No', value: student.admissionNo });
    const clsSec = [student.className, student.section].filter(Boolean).join(' - ');
    if (clsSec) fields.push({ label: 'Class', value: clsSec });
    if (vis.rollNo !== false && student.rollNo) fields.push({ label: 'Roll No', value: student.rollNo });
    if (vis.fatherName !== false && student.fatherName) fields.push({ label: "Father", value: student.fatherName });
    if (vis.motherName && student.motherName) fields.push({ label: "Mother", value: student.motherName });
    if (vis.dob !== false && student.dob) fields.push({ label: 'DOB', value: formatDisplayDate(student.dob) });
    if (vis.gender && student.gender) fields.push({ label: 'Gender', value: student.gender });
    if (vis.bloodGroup !== false && student.bloodGroup) fields.push({ label: 'Blood Grp', value: student.bloodGroup });
    if (vis.mobile !== false && student.mobile) fields.push({ label: 'Mobile', value: student.mobile });
    return fields;
  }

  function renderQrWidgetHtml(side, student, schoolProfile, designConfig) {
    const qrCfg = designConfig?.qrConfig;
    if (!qrCfg || !qrCfg.enabled) return '';
    const placement = qrCfg.placement || 'back';
    if (placement !== 'both' && placement !== side) return '';
    if (!global.QRCodeEngine) return '';

    let svgMarkup = '';
    try {
      svgMarkup = global.QRCodeEngine.generateQrSvg(student, schoolProfile, qrCfg.errorCorrection || 'L');
    } catch (_) {
      return '';
    }

    const sizePx = Math.round((Number(qrCfg.sizeMm || 16)) * 4); // 4px per mm matches CR80 live card scale
    const posClass = `qr-pos-${qrCfg.position || 'bottom-right'}`;
    const caption = esc(qrCfg.caption || 'SCAN FOR DETAILS');
    return `
      <div class="idc-qr-widget ${posClass} qr-side-${side}" style="--qr-size:${sizePx}px;">
        <div class="idc-qr-box">${svgMarkup}</div>
        <div class="idc-qr-caption">${caption}</div>
      </div>
    `;
  }

  /**
   * Render live HTML for a single ID Card side ('front' or 'back')
   */
  function renderCardHTML(side, student, schoolProfile, assets, designConfig) {
    const theme = resolvePalette(designConfig);
    const isPortrait = designConfig.orientation === 'portrait';
    const fontScale = Number(designConfig.fontScale || 1.0);
    const logoSize = Number(designConfig.logoSize || 34);
    const photoShape = designConfig.photoShape || 'rounded';
    const photoOffsetY = Number(designConfig.photoOffsetY || 0);
    const vis = designConfig.visibleFields || {};

    const logoSrc = assets?.logo || './assets/logos/default-school-crest.svg';
    const photoSrc = student?.photo || getDefaultPlaceholderAvatar();
    const sigSrc = assets?.signature || '';
    const stampSrc = assets?.stamp || '';

    const styleVars = [
      `--card-primary:${theme.primary}`,
      `--card-secondary:${theme.secondary}`,
      `--card-accent:${theme.accent}`,
      `--card-surface:${theme.surface}`,
      `--card-tint:${theme.tintedBg}`,
      `--card-text:${theme.text}`,
      `--card-muted:${theme.muted}`,
      `--card-font-scale:${fontScale}`,
      `--card-logo-size:${logoSize}px`,
      `--card-photo-offset:${photoOffsetY}px`
    ].join(';');

    const orientationClass = isPortrait ? 'idcard-portrait' : 'idcard-landscape';
    const shapeClass = `photo-shape-${photoShape}`;
    const themeClass = `theme-${theme.id}`;

    if (side === 'front') {
      const fields = getFrontFields(student || {}, designConfig);
      const fieldsHtml = fields.map((f) => `
        <div class="idc-field">
          <span class="idc-label">${esc(f.label)}:</span>
          <span class="idc-val">${esc(f.value)}</span>
        </div>
      `).join('');

      const sessionBadge = (vis.session !== false && schoolProfile.academicSession)
        ? `<span class="idc-session-pill">Session ${esc(schoolProfile.academicSession)}</span>`
        : '';

      const sigBlock = (vis.signature !== false)
        ? `<div class="idc-sig-box">
             ${sigSrc ? `<img src="${sigSrc}" alt="Signature" class="idc-sig-img" />` : `<div class="idc-sig-line"></div>`}
             <span>Principal</span>
           </div>`
        : '';

      const stampBlock = (vis.stamp !== false && stampSrc)
        ? `<img src="${stampSrc}" alt="School Stamp" class="idc-stamp-img" />`
        : '';

      const themeHeaderDecoration = {
        'classic-blue': `<div class="idc-deco-classic-rule"></div>`,
        'modern-navy': `<div class="idc-deco-navy-wedge"></div>`,
        'royal-red': `<div class="idc-deco-royal-stripe"></div>`,
        'green-education': `<svg class="idc-deco-wave" viewBox="0 0 320 26" preserveAspectRatio="none"><path d="M0,12 C80,28 220,-4 320,16 L320,0 L0,0 Z" fill="var(--card-primary)"/></svg>`,
        'minimal-white': `<div class="idc-deco-minimal-bar"></div>`,
        'premium-gradient': `<div class="idc-deco-gradient-orb"></div>`
      }[theme.id] || '';

      return `
        <div class="idcard-shell ${orientationClass} ${themeClass} idcard-front" style="${styleVars}">
          ${themeHeaderDecoration}
          <div class="idc-header">
            <img src="${logoSrc}" alt="Logo" class="idc-logo" />
            <div class="idc-school-meta">
              <div class="idc-school-name">${esc(schoolProfile.schoolName || 'SCHOOL NAME')}</div>
              <div class="idc-school-addr">${esc(schoolProfile.schoolAddress || '')}</div>
              ${vis.motto !== false && schoolProfile.motto ? `<div class="idc-school-motto">${esc(schoolProfile.motto)}</div>` : ''}
            </div>
          </div>

          <div class="idc-body">
            <div class="idc-photo-col">
              <div class="idc-photo-frame ${shapeClass}">
                <img src="${photoSrc}" alt="Student Photo" class="idc-photo-img" />
              </div>
              ${sessionBadge}
              ${stampBlock}
            </div>
            <div class="idc-info-col">
              <div class="idc-student-name">${esc(student?.studentName || 'Student Name')}</div>
              <div class="idc-fields-grid">
                ${fieldsHtml}
              </div>
            </div>
          </div>

          ${renderQrWidgetHtml('front', student, schoolProfile, designConfig)}
          <div class="idc-footer">
            <div class="idc-footer-text">${esc(schoolProfile.footerText || 'Student Identity Card')}</div>
            ${sigBlock}
          </div>
        </div>
      `;
    }

    // ---- BACK SIDE ----
    const rules = Array.isArray(schoolProfile.schoolRules) && schoolProfile.schoolRules.length
      ? schoolProfile.schoolRules
      : ['Carry this ID card daily inside the school campus.'];

    const rulesHtml = rules.map((r, i) => `<li><span>${i + 1}.</span> ${esc(r)}</li>`).join('');
    const emergencyNum = (vis.emergencyContact !== false && (student?.emergencyContact || schoolProfile.emergencyContact))
      ? (student?.emergencyContact || schoolProfile.emergencyContact)
      : '';

    const sigBackBlock = (vis.signature !== false)
      ? `<div class="idc-back-sig">
           ${sigSrc ? `<img src="${sigSrc}" alt="Signature" class="idc-sig-img" />` : `<div class="idc-sig-line"></div>`}
           <div class="idc-back-sig-name">${esc(schoolProfile.principalName || 'Authorized Signatory')}</div>
           <div class="idc-back-sig-role">Principal</div>
         </div>`
      : '';

    return `
      <div class="idcard-shell ${orientationClass} ${themeClass} idcard-back" style="${styleVars}">
        <div class="idc-back-header">
          <span>STUDENT IDENTITY CARD — INSTRUCTIONS</span>
          ${vis.validity !== false && schoolProfile.validity ? `<span class="idc-validity-chip">${esc(schoolProfile.validity)}</span>` : ''}
        </div>

        <div class="idc-back-body">
          ${vis.address !== false && student?.address ? `
            <div class="idc-back-block">
              <div class="idc-back-title">Residential Address</div>
              <div class="idc-back-text">${esc(student.address)}</div>
            </div>
          ` : ''}

          ${emergencyNum ? `
            <div class="idc-back-emergency">
              <span class="idc-emg-label">Emergency Contact:</span>
              <span class="idc-emg-val">${esc(emergencyNum)}</span>
            </div>
          ` : ''}

          <div class="idc-back-block">
            <div class="idc-back-title">Rules &amp; Guidelines</div>
            <ul class="idc-rules-list">${rulesHtml}</ul>
          </div>

          ${schoolProfile.lostCardText ? `
            <div class="idc-lost-note">${esc(schoolProfile.lostCardText)}</div>
          ` : ''}
        </div>

        ${renderQrWidgetHtml('back', student, schoolProfile, designConfig)}
        <div class="idc-back-footer">
          <div class="idc-back-school-contact">
            <div><strong>${esc(schoolProfile.schoolName || '')}</strong></div>
            <div>${esc([schoolProfile.phone, schoolProfile.email].filter(Boolean).join(' • '))}</div>
            ${schoolProfile.website ? `<div class="idc-web">${esc(schoolProfile.website)}</div>` : ''}
          </div>
          ${sigBackBlock}
        </div>
      </div>
    `;
  }

  global.IDCardDesigner = {
    CR80_LANDSCAPE,
    CR80_PORTRAIT,
    THEMES,
    getThemeById,
    resolvePalette,
    getFrontFields,
    formatDisplayDate,
    renderCardHTML
  };
})(typeof window !== 'undefined' ? window : globalThis);
