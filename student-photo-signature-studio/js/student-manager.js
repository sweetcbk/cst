/* ==========================================================================
   Student File Manager Module
   Search, Filter, Add/Edit Details, Replace Photo/Signature, View & Delete
   ========================================================================== */

(function () {
  let editingUid = null;

  function statusBadge(status) {
    const map = {
      'Processed': 'badge-success',
      'Pending': 'badge-warning',
      'Processing': 'badge-info',
      'Failed': 'badge-danger',
      'Missing': 'badge-neutral'
    };
    return `<span class="badge ${map[status] || 'badge-neutral'}">${status}</span>`;
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[m]);
  }

  function getFilteredStudents() {
    const q = (document.getElementById('stuSearchInput')?.value || '').trim().toLowerCase();
    const filter = document.getElementById('stuStatusFilter')?.value || 'all';

    return window.BSEBStudio.state.students.filter((s) => {
      if (q) {
        const hay = `${s.studentId} ${s.studentName} ${s.stream} ${s.className}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter === 'ready') return s.photoStatus === 'Processed' && s.sigStatus === 'Processed';
      if (filter === 'pending') return s.photoStatus === 'Pending' || s.sigStatus === 'Pending';
      if (filter === 'failed') return s.photoStatus === 'Failed' || s.sigStatus === 'Failed';
      if (filter === 'missing') return s.photoStatus === 'Missing' || s.sigStatus === 'Missing';
      return true;
    });
  }

  function renderTable() {
    const tbody = document.getElementById('studentManagerTbody');
    if (!tbody) return;

    const list = getFilteredStudents();
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state">
        <h4>No student records found</h4>
        <p>Add students manually, save from Photo/Signature Studio, or import Excel/ZIP in Bulk Processing.</p>
      </div></td></tr>`;
      return;
    }

    tbody.innerHTML = list.map((s) => {
      const photoThumb = s.processedPhotoUrl || s.originalPhotoUrl;
      const sigThumb = s.processedSigUrl || s.originalSigUrl;
      return `
        <tr>
          <td><input type="checkbox" class="stu-select-cb" data-uid="${s.uid}" ${s.selected ? 'checked' : ''} /></td>
          <td><strong>${escapeHtml(s.studentId)}</strong></td>
          <td>${escapeHtml(s.studentName)}<div class="text-muted">${escapeHtml(s.className)}</div></td>
          <td>${escapeHtml(s.stream || '—')}</td>
          <td>${photoThumb ? `<img class="thumb-photo" src="${photoThumb}" alt="Photo" />` : `<span class="thumb-placeholder thumb-photo">None</span>`}</td>
          <td>${sigThumb ? `<img class="thumb-sig" src="${sigThumb}" alt="Signature" />` : `<span class="thumb-placeholder thumb-sig">None</span>`}</td>
          <td>${statusBadge(s.photoStatus)}</td>
          <td>${statusBadge(s.sigStatus)}</td>
          <td>
            <div class="flex-row" style="gap:5px;">
              <button class="btn btn-outline btn-sm" data-act="edit-photo" data-uid="${s.uid}" title="Edit in Photo Studio">Photo</button>
              <button class="btn btn-outline btn-sm" data-act="edit-sig" data-uid="${s.uid}" title="Edit in Signature Studio">Sign</button>
              <button class="btn btn-outline btn-sm" data-act="edit-details" data-uid="${s.uid}" title="Edit Student Details">Edit</button>
              <button class="btn btn-ghost btn-sm" data-act="delete" data-uid="${s.uid}" title="Remove Student" style="color:var(--cst-danger);">✕</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.stu-select-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        const stu = window.BSEBStudio.state.students.find((x) => x.uid === cb.getAttribute('data-uid'));
        if (stu) stu.selected = cb.checked;
      });
    });

    tbody.querySelectorAll('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-act');
        const uid = btn.getAttribute('data-uid');
        if (act === 'edit-photo') window.BSEBStudio.PhotoStudio.openStudentInPhotoStudio(uid);
        else if (act === 'edit-sig') window.BSEBStudio.SignatureStudio.openStudentInSigStudio(uid);
        else if (act === 'edit-details') openStudentModal(uid);
        else if (act === 'delete') deleteStudent(uid);
      });
    });
  }

  function openStudentModal(uid = null) {
    editingUid = uid;
    const modal = document.getElementById('studentModalBackdrop');
    const title = document.getElementById('studentModalTitle');
    const stu = uid ? window.BSEBStudio.state.students.find((x) => x.uid === uid) : null;

    if (title) title.textContent = stu ? `Edit Student — ${stu.studentId}` : 'Add New Student';
    document.getElementById('modalStuId').value = stu ? stu.studentId : `BSEB2026${String(window.BSEBStudio.state.students.length + 1).padStart(3, '0')}`;
    document.getElementById('modalStuName').value = stu ? stu.studentName : '';
    document.getElementById('modalStuStream').value = stu ? stu.stream : 'Science';
    document.getElementById('modalStuClass').value = stu ? stu.className : '12th';
    document.getElementById('modalStuPhotoFile').value = '';
    document.getElementById('modalStuSigFile').value = '';

    if (modal) modal.classList.add('open');
  }

  function closeStudentModal() {
    document.getElementById('studentModalBackdrop')?.classList.remove('open');
    editingUid = null;
  }

  function saveStudentModal() {
    const idVal = document.getElementById('modalStuId').value.trim();
    const nameVal = document.getElementById('modalStuName').value.trim();
    const streamVal = document.getElementById('modalStuStream').value.trim();
    const classVal = document.getElementById('modalStuClass').value.trim();
    const photoFile = document.getElementById('modalStuPhotoFile').files[0] || null;
    const sigFile = document.getElementById('modalStuSigFile').files[0] || null;

    if (!idVal || !nameVal) {
      window.BSEBStudio.showToast('Student ID and Student Name are required.', 'warning');
      return;
    }

    let stu = editingUid ? window.BSEBStudio.state.students.find((x) => x.uid === editingUid) : null;
    if (!stu) {
      stu = window.BSEBStudio.createStudentRecord({
        studentId: idVal, studentName: nameVal, stream: streamVal, className: classVal
      });
      window.BSEBStudio.state.students.push(stu);
      window.BSEBStudio.logActivity(`Added student ${idVal} (${nameVal}) to Student File Manager.`);
    } else {
      stu.studentId = idVal;
      stu.studentName = nameVal;
      stu.stream = streamVal;
      stu.className = classVal;
      window.BSEBStudio.logActivity(`Updated student details for ${idVal} (${nameVal}).`);
    }

    if (photoFile) {
      window.BSEBStudio.setStudentOriginalPhoto(stu, photoFile);
      window.BSEBStudio.setStudentProcessedPhoto(stu, null, null);
    }
    if (sigFile) {
      window.BSEBStudio.setStudentOriginalSig(stu, sigFile);
      window.BSEBStudio.setStudentProcessedSig(stu, null, null);
    }

    closeStudentModal();
    window.BSEBStudio.notifyDataChanged();
    window.BSEBStudio.showToast(`Saved student record: ${idVal}`, 'success');
  }

  function deleteStudent(uid) {
    const idx = window.BSEBStudio.state.students.findIndex((x) => x.uid === uid);
    if (idx === -1) return;
    const stu = window.BSEBStudio.state.students[idx];
    window.BSEBStudio.revokeStudentUrls(stu);
    window.BSEBStudio.state.students.splice(idx, 1);
    window.BSEBStudio.notifyDataChanged();
    window.BSEBStudio.logActivity(`Removed student ${stu.studentId} from session.`);
  }

  function initStudentManager() {
    document.getElementById('stuSearchInput')?.addEventListener('input', renderTable);
    document.getElementById('stuStatusFilter')?.addEventListener('change', renderTable);
    document.getElementById('btnAddStudent')?.addEventListener('click', () => openStudentModal(null));
    document.getElementById('btnCloseStudentModal')?.addEventListener('click', closeStudentModal);
    document.getElementById('btnCancelStudentModal')?.addEventListener('click', closeStudentModal);
    document.getElementById('btnSaveStudentModal')?.addEventListener('click', saveStudentModal);

    document.getElementById('stuSelectAllCb')?.addEventListener('change', (e) => {
      const checked = e.target.checked;
      getFilteredStudents().forEach((s) => { s.selected = checked; });
      renderTable();
    });

    window.addEventListener('studio:data-changed', renderTable);
    window.addEventListener('studio:module-activated', (e) => {
      if (e.detail.moduleId === 'student-manager') renderTable();
    });

    renderTable();
  }

  window.BSEBStudio = window.BSEBStudio || {};
  window.BSEBStudio.StudentManager = {
    init: initStudentManager,
    renderTable
  };
})();
