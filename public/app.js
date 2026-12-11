const state = {
  user: null,
  options: [],
  departments: [],
  supervisors: [],
  projectsCache: []
};

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function badgeClass(status) {
  if (!status) return 'badge-neutral';
  const norm = status.toLowerCase().replace(/\s+/g, '-');
  return `badge-${norm}`;
}

function showAlert(message, type = 'info') {
  const box = document.getElementById('globalAlert');
  box.className = `alert alert-${type}`;
  box.textContent = message;
  box.classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  setTimeout(() => {
    box.classList.add('hidden');
  }, 6500);
}

async function api(url, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData ? {} : { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function openModal(id) {
  document.getElementById(id).classList.add('open');
}

window.closeModal = function closeModal(id) {
  document.getElementById(id).classList.remove('open');
};

async function loadCatalog() {
  try {
    const catalog = await api('/api/auth/catalog');
    state.options = catalog.options || [];
    state.departments = catalog.departments || [];
    populateOptionSelects();
  } catch {
    // Ignore if DB offline
  }
}

function populateOptionSelects() {
  const ids = ['regOption', 'propOption', 'editOption', 'deptOptionSelect', 'searchOption'];
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const isFilter = id === 'searchOption' || id === 'deptOptionSelect';
    el.innerHTML = isFilter
      ? `<option value="">${id === 'searchOption' ? 'All Program Options' : '-- None --'}</option>`
      : '';
    state.options.forEach((opt) => {
      const optionEl = document.createElement('option');
      optionEl.value = opt.OptionCode;
      optionEl.textContent = `${opt.OptionCode} — ${opt.OptionName}`;
      el.appendChild(optionEl);
    });
  });

  if (state.user && state.user.optionCode) {
    const propOpt = document.getElementById('propOption');
    if (propOpt) propOpt.value = state.user.optionCode;
  }
}

const ROLE_DASHBOARDS = {
  Student: {
    path: '/student/dashboard',
    defaultView: 'my-projects',
    title: 'Student Dashboard',
    subtitle: (u) => `${u.fullName} (${u.regNumber}) • Program: ${u.optionName || u.optionCode || 'N/A'}`
  },
  Supervisor: {
    path: '/supervisor/dashboard',
    defaultView: 'supervisor',
    title: 'Supervisor Dashboard',
    subtitle: (u) => `${u.fullName} (${u.email})${u.specialization ? ` • ${u.specialization}` : ''}`
  },
  Admin: {
    path: '/admin/dashboard',
    defaultView: 'admin-overview',
    title: 'Program Admin Dashboard',
    subtitle: (u) => `${u.fullName} (${u.id})${u.departmentName ? ` • ${u.departmentName}` : ''}`
  }
};

function getDashboardConfig(role) {
  return ROLE_DASHBOARDS[role] || null;
}

function syncDashboardRoute(replace = false) {
  const targetPath = state.user ? getDashboardConfig(state.user.role)?.path || '/' : '/';
  if (window.location.pathname !== targetPath) {
    const method = replace ? 'replaceState' : 'pushState';
    window.history[method]({ path: targetPath }, '', targetPath);
  }
}

function renderDashboardBanner() {
  if (!state.user) return;
  const cfg = getDashboardConfig(state.user.role);
  if (!cfg) return;
  document.getElementById('dashboardTitle').textContent = cfg.title;
  document.getElementById('dashboardSubtitle').textContent = cfg.subtitle(state.user);
  document.getElementById('dashboardPathPill').textContent = cfg.path;
}

function redirectToUserDashboard(user, message, { replace = false } = {}) {
  state.user = user;
  syncDashboardRoute(replace);
  renderSessionUI();
  if (message) showAlert(message, 'success');
}

function switchAuthTab(tabName) {
  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.authTab === tabName);
  });
  document.querySelectorAll('[data-auth-panel]').forEach((panel) => {
    panel.classList.toggle('hidden', panel.dataset.authPanel !== tabName);
  });
}

function buildNavTabs() {
  const nav = document.getElementById('mainNavTabs');
  const role = state.user.role;
  const tabs = [];

  if (role === 'Student') {
    tabs.push({ id: 'my-projects', label: 'My Dashboard & Proposals' });
    tabs.push({ id: 'submit-proposal', label: 'Submit Proposal' });
    tabs.push({ id: 'archive', label: 'Search Projects Archive' });
  } else if (role === 'Supervisor') {
    tabs.push({ id: 'supervisor', label: 'Supervisor Dashboard' });
    tabs.push({ id: 'archive', label: 'Search Projects Archive' });
  } else if (role === 'Admin') {
    tabs.push({ id: 'admin-overview', label: 'Admin Dashboard & Approvals' });
    tabs.push({ id: 'admin-directory', label: 'Supervisors, Options & Students' });
    tabs.push({ id: 'archive', label: 'Search Projects Archive' });
  }

  nav.innerHTML = tabs
    .map((t, idx) => `<button class="tab-btn ${idx === 0 ? 'active' : ''}" data-view="${t.id}" type="button">${esc(t.label)}</button>`)
    .join('');

  nav.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => activateView(btn.dataset.view));
  });

  if (tabs.length > 0) {
    const defaultView = getDashboardConfig(role)?.defaultView || tabs[0].id;
    activateView(defaultView);
  }
}

function activateView(viewId) {
  document.querySelectorAll('#mainNavTabs .tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === viewId);
  });
  document.querySelectorAll('.view-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== `view-${viewId}`);
  });

  if (viewId === 'archive') loadArchiveProjects();
  if (viewId === 'my-projects') loadMyProjects();
  if (viewId === 'supervisor') loadSupervisorProjects();
  if (viewId === 'admin-overview') loadAdminDashboard();
  if (viewId === 'admin-directory') loadAdminDirectory();
}

function renderSessionUI() {
  const authSec = document.getElementById('authSection');
  const appSec = document.getElementById('appSection');
  const userPill = document.getElementById('userPill');
  const logoutBtn = document.getElementById('logoutBtn');

  if (!state.user) {
    authSec.classList.remove('hidden');
    appSec.classList.add('hidden');
    userPill.classList.add('hidden');
    logoutBtn.classList.add('hidden');
    return;
  }

  authSec.classList.add('hidden');
  appSec.classList.remove('hidden');
  userPill.textContent = `${state.user.role}: ${state.user.fullName} (${state.user.id})`;
  userPill.classList.remove('hidden');
  logoutBtn.classList.remove('hidden');
  renderDashboardBanner();
  populateOptionSelects();
  buildNavTabs();
}

function normalizeDeliverableHref(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/') || /^https?:\/\//i.test(raw)) {
    return raw;
  }
  return `https://${raw}`;
}

function renderDeliverableLink(value, label) {
  const href = normalizeDeliverableHref(value);
  if (!href) return `<span class="muted">Not uploaded yet</span>`;
  return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
}

function renderProjectCard(p, mode) {
  const supName = p.SpervisorFirstName
    ? `${p.SpervisorFirstName} ${p.SupervisorLastName} (${p.AssignedSupervisorEmail})`
    : 'Unassigned';
  const studentLabel = p.StudentFirstName
    ? `${p.StudentFirstName} ${p.StudentLastName} (${p.StudentRegNumber})`
    : p.StudentRegNumber || 'N/A';

  const canStudentEdit =
    mode === 'mine' && ['Pending', 'Rejected'].includes(p.ProjectStatus);
  const canUploadDeliverables =
    mode === 'mine' && ['Approved', 'In Progress', 'Completed'].includes(p.ProjectStatus);
  const canInteract =
    state.user.role === 'Admin' ||
    (state.user.role === 'Student' && p.StudentRegNumber === state.user.id) ||
    (state.user.role === 'Supervisor' && p.AssignedSupervisorEmail === state.user.id);

  return `
    <article class="project-card">
      <div class="project-head">
        <div>
          <h3 class="project-title">${esc(p.ProjectName)}</h3>
          <div class="muted">Code: <strong>${esc(p.ProjectCode)}</strong> • Program: ${esc(p.OptionName || p.OptionCode)}</div>
        </div>
        <div class="badges">
          <span class="badge ${badgeClass(p.ProjectStatus)}">${esc(p.ProjectStatus)}</span>
          <span class="badge ${badgeClass(p.MarketStatus)}">Market: ${esc(p.MarketStatus)}</span>
        </div>
      </div>

      <div class="project-meta">
        <span><strong>Student:</strong> ${esc(studentLabel)}</span>
        <span><strong>Supervisor:</strong> ${esc(supName)}</span>
        <span><strong>Interactions:</strong> ${Number(p.InteractionCount || 0)}</span>
      </div>

      <p style="margin: 6px 0; font-size: 13.5px;"><strong>Abstract:</strong> ${esc(p.ProjectAbstract)}</p>
      <div class="project-meta" style="margin-top: 8px;">
        <span><strong>Dissertation:</strong> ${renderDeliverableLink(p.ProjectDissertation, 'Open Dissertation')}</span>
        <span><strong>Source Codes:</strong> ${renderDeliverableLink(p.ProjectSourceCodes, 'Open Source Codes')}</span>
      </div>

      ${p.ApprovalRemarks ? `<div class="alert alert-info" style="margin: 8px 0 0;"><strong>Program Remarks:</strong> ${esc(p.ApprovalRemarks)}</div>` : ''}

      <div class="actions-row">
        <button class="btn btn-outline btn-sm" onclick="openProjectDetails('${esc(p.ProjectCode)}', ${canInteract})" type="button">
          ${canInteract ? 'View Details &amp; Interact' : 'View Full Details'}
        </button>
        ${canStudentEdit ? `<button class="btn btn-primary btn-sm" onclick="openEditProposal('${esc(p.ProjectCode)}')" type="button">Modify Proposal</button>` : ''}
        ${canStudentEdit ? `<button class="btn btn-danger btn-sm" onclick="deleteProposal('${esc(p.ProjectCode)}')" type="button">Delete Proposal</button>` : ''}
        ${canUploadDeliverables ? `<button class="btn btn-accent btn-sm" onclick="openDeliverablesModal('${esc(p.ProjectCode)}')" type="button">Upload Dissertation &amp; Code</button>` : ''}
        ${mode === 'supervisor' ? `<button class="btn btn-accent btn-sm" onclick="openSupervisorStatusModal('${esc(p.ProjectCode)}')" type="button">Update Progress / Completion</button>` : ''}
      </div>
    </article>
  `;
}

async function loadArchiveProjects() {
  const params = new URLSearchParams();
  const q = document.getElementById('searchQuery').value.trim();
  const opt = document.getElementById('searchOption').value;
  const status = document.getElementById('searchStatus').value;
  const market = document.getElementById('searchMarket').value;

  if (q) params.set('q', q);
  if (opt) params.set('optionCode', opt);
  if (status) params.set('status', status);
  if (market) params.set('marketStatus', market);

  try {
    const data = await api(`/api/projects?${params.toString()}`);
    state.projectsCache = data.projects;
    const container = document.getElementById('archiveResults');
    container.innerHTML = data.projects.length
      ? data.projects.map((p) => renderProjectCard(p, 'archive')).join('')
      : '<p class="muted">No matching projects found.</p>';
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

async function loadMyProjects() {
  try {
    const data = await api('/api/projects?mine=true');
    state.projectsCache = data.projects;

    const pending = data.projects.filter((p) => p.ProjectStatus === 'Pending').length;
    const active = data.projects.filter((p) => ['Approved', 'In Progress'].includes(p.ProjectStatus)).length;
    const completed = data.projects.filter((p) => p.ProjectStatus === 'Completed').length;
    document.getElementById('studentStatsGrid').innerHTML = `
      <div class="stat-card"><div class="stat-value">${data.projects.length}</div><div class="stat-label">My Proposals</div></div>
      <div class="stat-card"><div class="stat-value">${pending}</div><div class="stat-label">Pending Review</div></div>
      <div class="stat-card"><div class="stat-value">${active}</div><div class="stat-label">Approved / In Progress</div></div>
      <div class="stat-card"><div class="stat-value">${completed}</div><div class="stat-label">Completed</div></div>
    `;

    const container = document.getElementById('myProjectsList');
    container.innerHTML = data.projects.length
      ? data.projects.map((p) => renderProjectCard(p, 'mine')).join('')
      : '<p class="muted">You have not submitted any project proposals yet. Click "+ New Proposal" to begin.</p>';
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

async function loadSupervisorProjects() {
  try {
    const data = await api('/api/supervisor/projects');
    state.projectsCache = data.projects;

    const active = data.projects.filter((p) => ['Approved', 'In Progress'].includes(p.ProjectStatus)).length;
    const completed = data.projects.filter((p) => p.ProjectStatus === 'Completed').length;
    const market = data.projects.filter((p) => p.MarketStatus && p.MarketStatus !== 'Not Ready').length;
    document.getElementById('supervisorStatsGrid').innerHTML = `
      <div class="stat-card"><div class="stat-value">${data.projects.length}</div><div class="stat-label">Assigned Projects</div></div>
      <div class="stat-card"><div class="stat-value">${active}</div><div class="stat-label">Active Supervision</div></div>
      <div class="stat-card"><div class="stat-value">${completed}</div><div class="stat-label">Completed</div></div>
      <div class="stat-card"><div class="stat-value">${market}</div><div class="stat-label">Market Recommended</div></div>
    `;

    const container = document.getElementById('supervisorProjectsList');
    container.innerHTML = data.projects.length
      ? data.projects.map((p) => renderProjectCard(p, 'supervisor')).join('')
      : '<p class="muted">No student projects are currently assigned to you.</p>';
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

function renderSimilarityHtml(report) {
  if (!report.matches || report.matches.length === 0) {
    return `<div class="alert alert-success" style="margin-top: 12px;">
      <strong>Originality Check Passed:</strong> No closely matching or duplicate projects were found in the RP/FYP archive.
    </div>`;
  }

  return `
    <div class="similarity-box">
      <strong>Anti-Cloning Verification (${esc(report.riskLevel.toUpperCase())} similarity — top match ${report.maxScore}%):</strong>
      <div class="muted">Review existing projects below to ensure your proposal introduces a distinct problem/solution.</div>
      ${report.matches
        .map(
          (m) => `
          <div class="similarity-item">
            <strong>${esc(m.ProjectName)}</strong> (${esc(m.ProjectCode)} • ${esc(m.ProjectStatus)}) — <strong>${m.similarityPercent}% match</strong><br />
            <span class="muted">Shared keywords: ${esc(m.matchedKeywords.join(', '))}</span>
          </div>`
        )
        .join('')}
    </div>
  `;
}

window.openProjectDetails = async function openProjectDetails(code, canInteract) {
  try {
    const { project: p } = await api(`/api/projects/${encodeURIComponent(code)}`);
    document.getElementById('modalProjectTitle').textContent = p.ProjectName;
    document.getElementById('modalProjectSub').textContent = `${p.ProjectCode} • ${p.OptionName || p.OptionCode} • Status: ${p.ProjectStatus}`;

    const supDisplay = p.SpervisorFirstName
      ? `${p.SpervisorFirstName} ${p.SupervisorLastName} (${p.AssignedSupervisorEmail} • ${p.SpervisorPhoneNumber})`
      : 'Not assigned yet';

    document.getElementById('modalProjectBody').innerHTML = `
      <div class="project-meta">
        <span><strong>Student:</strong> ${esc(p.StudentFirstName)} ${esc(p.StudentLastName)} (${esc(p.StudentRegNumber)})</span>
        <span><strong>Supervisor:</strong> ${esc(supDisplay)}</span>
        <span><strong>Market Status:</strong> ${esc(p.MarketStatus)}</span>
      </div>
      <p><strong>Problems Identified:</strong><br/>${esc(p.ProjectProblems)}</p>
      <p><strong>Proposed Solution:</strong><br/>${esc(p.ProjectSolutions)}</p>
      <p><strong>Abstract:</strong><br/>${esc(p.ProjectAbstract)}</p>
      <p><strong>Dissertation:</strong> ${renderDeliverableLink(p.ProjectDissertation, 'Download / View Dissertation')}</p>
      <p><strong>Source Codes:</strong> ${renderDeliverableLink(p.ProjectSourceCodes, 'Download / View Source Codes')}</p>
      ${p.MarketNotes ? `<div class="alert alert-success"><strong>Market Promotion Notes:</strong> ${esc(p.MarketNotes)}</div>` : ''}
    `;

    const interactionSec = document.getElementById('modalInteractionSection');
    if (canInteract) {
      interactionSec.classList.remove('hidden');
      document.getElementById('interactionProjectCode').value = code;
      await loadInteractions(code);
    } else {
      interactionSec.classList.add('hidden');
    }

    openModal('projectModal');
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

async function loadInteractions(code) {
  const thread = document.getElementById('interactionThread');
  try {
    const data = await api(`/api/projects/${encodeURIComponent(code)}/interactions`);
    if (!data.messages.length) {
      thread.innerHTML = '<div class="muted">No interaction messages yet. Start the conversation below.</div>';
      return;
    }
    thread.innerHTML = data.messages
      .map(
        (m) => `
        <div class="msg-item role-${esc(m.SenderRole)}">
          <div class="msg-head">
            <span><strong>${esc(m.SenderName)}</strong> (${esc(m.SenderRole)})</span>
            <span><span class="badge badge-neutral">${esc(m.Stage)}</span> ${new Date(m.CreatedAt).toLocaleString()}</span>
          </div>
          <div>${esc(m.Message)}</div>
          ${m.AttachmentUrl ? `<div style="margin-top:4px;"><a href="${esc(m.AttachmentUrl)}" target="_blank">View Attachment</a></div>` : ''}
        </div>`
      )
      .join('');
    thread.scrollTop = thread.scrollHeight;
  } catch (err) {
    thread.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
  }
}

window.openEditProposal = async function openEditProposal(code) {
  try {
    const { project: p } = await api(`/api/projects/${encodeURIComponent(code)}`);
    document.getElementById('editProjectCode').value = p.ProjectCode;
    document.getElementById('editName').value = p.ProjectName;
    document.getElementById('editOption').value = p.OptionCode;
    document.getElementById('editProblems').value = p.ProjectProblems;
    document.getElementById('editSolutions').value = p.ProjectSolutions;
    document.getElementById('editAbstract').value = p.ProjectAbstract;
    openModal('editModal');
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

window.deleteProposal = async function deleteProposal(code) {
  if (!confirm(`Delete proposal ${code}? This action cannot be undone.`)) return;
  try {
    const res = await api(`/api/projects/${encodeURIComponent(code)}`, { method: 'DELETE' });
    showAlert(res.message, 'success');
    loadMyProjects();
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

window.openDeliverablesModal = function openDeliverablesModal(code) {
  document.getElementById('delivProjectCode').value = code;
  document.getElementById('deliverablesForm').reset();
  document.getElementById('delivProjectCode').value = code;
  openModal('deliverablesModal');
};

window.openSupervisorStatusModal = async function openSupervisorStatusModal(code) {
  try {
    const { project: p } = await api(`/api/projects/${encodeURIComponent(code)}`);
    document.getElementById('supProjectCode').value = p.ProjectCode;
    document.getElementById('supStatusSelect').value =
      ['Approved', 'In Progress', 'Completed'].includes(p.ProjectStatus) ? p.ProjectStatus : 'In Progress';
    document.getElementById('supMarketSelect').value =
      p.MarketStatus === 'Under Review' ? 'Under Review' : 'Not Ready';
    document.getElementById('supRemarkInput').value = '';
    openModal('supStatusModal');
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

async function loadAdminDashboard() {
  try {
    const [{ stats }, supData] = await Promise.all([
      api('/api/admin/overview'),
      api('/api/admin/supervisors')
    ]);
    state.supervisors = supData.supervisors || [];

    const supSelect = document.getElementById('reviewSupervisor');
    supSelect.innerHTML = '<option value="">-- Select Supervisor --</option>';
    state.supervisors.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.SupervisorEmail;
      opt.textContent = `${s.SpervisorFirstName} ${s.SupervisorLastName} (${s.Specialization || s.SupervisorEmail})`;
      supSelect.appendChild(opt);
    });

    document.getElementById('adminStatsGrid').innerHTML = `
      <div class="stat-card"><div class="stat-value">${stats.totalProjects || 0}</div><div class="stat-label">Total Projects</div></div>
      <div class="stat-card"><div class="stat-value">${stats.pendingCount || 0}</div><div class="stat-label">Pending Proposals</div></div>
      <div class="stat-card"><div class="stat-value">${Number(stats.approvedCount || 0) + Number(stats.inProgressCount || 0)}</div><div class="stat-label">Active / Supervised</div></div>
      <div class="stat-card"><div class="stat-value">${stats.completedCount || 0}</div><div class="stat-label">Completed</div></div>
      <div class="stat-card"><div class="stat-value">${stats.marketPromotedCount || 0}</div><div class="stat-label">Promoted / On Market</div></div>
      <div class="stat-card"><div class="stat-value">${stats.totalStudents || 0}</div><div class="stat-label">Students</div></div>
    `;

    const filterStatus = document.getElementById('adminFilterStatus').value;
    const url = filterStatus ? `/api/projects?status=${encodeURIComponent(filterStatus)}` : '/api/projects';
    const { projects } = await api(url);
    state.projectsCache = projects;

    const tbody = document.getElementById('adminProjectsTable');
    tbody.innerHTML = projects.length
      ? projects
          .map(
            (p) => `
          <tr>
            <td>
              <strong>${esc(p.ProjectName)}</strong><br />
              <span class="muted">${esc(p.ProjectCode)}</span>
            </td>
            <td>
              ${esc(p.StudentFirstName)} ${esc(p.StudentLastName)} (${esc(p.StudentRegNumber)})<br />
              <span class="muted">${esc(p.OptionName || p.OptionCode)}</span>
            </td>
            <td>${p.SpervisorFirstName ? `${esc(p.SpervisorFirstName)} ${esc(p.SupervisorLastName)}` : '<span class="muted">Unassigned</span>'}</td>
            <td>
              <span class="badge ${badgeClass(p.ProjectStatus)}">${esc(p.ProjectStatus)}</span><br />
              <span class="badge ${badgeClass(p.MarketStatus)}" style="margin-top:4px;">Market: ${esc(p.MarketStatus)}</span>
            </td>
            <td>
              <div class="actions-row" style="margin-top:0;">
                <button class="btn btn-primary btn-sm" onclick="openAdminReviewModal('${esc(p.ProjectCode)}')" type="button">Review / Assign</button>
                <button class="btn btn-accent btn-sm" onclick="openMarketModal('${esc(p.ProjectCode)}')" type="button">Market</button>
                <button class="btn btn-outline btn-sm" onclick="openProjectDetails('${esc(p.ProjectCode)}', true)" type="button">Thread</button>
              </div>
            </td>
          </tr>`
          )
          .join('')
      : '<tr><td colspan="5" class="muted">No projects match this filter.</td></tr>';
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

window.openAdminReviewModal = async function openAdminReviewModal(code) {
  try {
    const { project: p } = await api(`/api/projects/${encodeURIComponent(code)}`);
    document.getElementById('reviewProjectCode').value = p.ProjectCode;
    document.getElementById('reviewStatus').value = p.ProjectStatus;
    document.getElementById('reviewSupervisor').value = p.AssignedSupervisorEmail || '';
    document.getElementById('reviewRemarks').value = p.ApprovalRemarks || '';

    const simReport = await api('/api/projects/check-similarity', {
      method: 'POST',
      body: JSON.stringify({
        ProjectName: p.ProjectName,
        ProjectProblems: p.ProjectProblems,
        ProjectSolutions: p.ProjectSolutions,
        ProjectAbstract: p.ProjectAbstract,
        excludeCode: p.ProjectCode
      })
    });
    const simBox = document.getElementById('adminSimilarityBox');
    simBox.innerHTML = renderSimilarityHtml(simReport);
    simBox.classList.remove('hidden');

    openModal('adminReviewModal');
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

window.openMarketModal = async function openMarketModal(code) {
  try {
    const { project: p } = await api(`/api/projects/${encodeURIComponent(code)}`);
    document.getElementById('marketProjectCode').value = p.ProjectCode;
    document.getElementById('marketStatusSelect').value = p.MarketStatus || 'Not Ready';
    document.getElementById('marketNotesInput').value = p.MarketNotes || '';
    openModal('marketModal');
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

async function loadAdminDirectory() {
  try {
    const [supData, stuData] = await Promise.all([
      api('/api/admin/supervisors'),
      api('/api/admin/students')
    ]);
    document.getElementById('supervisorsTable').innerHTML = supData.supervisors
      .map(
        (s) => `
        <tr>
          <td>${esc(s.SpervisorFirstName)} ${esc(s.SupervisorLastName)}</td>
          <td>${esc(s.SupervisorEmail)}</td>
          <td>${esc(s.SpervisorPhoneNumber)}</td>
          <td>${esc(s.Specialization || '-')}</td>
          <td>${esc(s.ProjectCode || '-')}</td>
          <td>${s.AssignedCount}</td>
        </tr>`
      )
      .join('');

    document.getElementById('studentsTable').innerHTML = stuData.students
      .map(
        (st) => `
        <tr>
          <td><strong>${esc(st.StudentRegNumber)}</strong></td>
          <td>${esc(st.StudentFirstName)} ${esc(st.StudentLastName)}</td>
          <td>${esc(st.StudentGender)}</td>
          <td>${esc(st.OptionName || st.OptionCode || '-')}</td>
          <td>${esc(st.StudentEmail)}</td>
          <td>${esc(st.StudentPhoneNumber)}</td>
        </tr>`
      )
      .join('');
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// Event Wiring
document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchAuthTab(btn.dataset.authTab));
});

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = Object.fromEntries(new FormData(e.target).entries());
  try {
    const res = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) });
    e.target.reset();
    redirectToUserDashboard(res.user, res.message);
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('studentRegisterForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = Object.fromEntries(new FormData(e.target).entries());
  try {
    const res = await api('/api/auth/student/register', { method: 'POST', body: JSON.stringify(payload) });
    e.target.reset();
    redirectToUserDashboard(res.user, res.message);
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' });
  state.user = null;
  syncDashboardRoute(false);
  switchAuthTab('login');
  renderSessionUI();
  showAlert('You have been logged out.', 'info');
});

window.addEventListener('popstate', () => {
  syncDashboardRoute(true);
  renderSessionUI();
});

document.getElementById('archiveSearchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  loadArchiveProjects();
});

document.getElementById('jumpToSubmitBtn').addEventListener('click', () => {
  activateView('submit-proposal');
});

document.getElementById('checkSimilarityBtn').addEventListener('click', async () => {
  const payload = {
    ProjectName: document.getElementById('propName').value,
    ProjectProblems: document.getElementById('propProblems').value,
    ProjectSolutions: document.getElementById('propSolutions').value,
    ProjectAbstract: document.getElementById('propAbstract').value
  };
  try {
    const report = await api('/api/projects/check-similarity', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    const box = document.getElementById('similarityReport');
    box.innerHTML = renderSimilarityHtml(report);
    box.classList.remove('hidden');
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('submitProposalForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const formData = new FormData(e.target);
  try {
    const res = await api('/api/projects', { method: 'POST', body: formData });
    e.target.reset();
    document.getElementById('similarityReport').classList.add('hidden');
    showAlert(`Proposal ${res.ProjectCode} submitted to your Program!`, 'success');
    activateView('my-projects');
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('editProposalForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = document.getElementById('editProjectCode').value;
  const formData = new FormData(e.target);
  try {
    const res = await api(`/api/projects/${encodeURIComponent(code)}`, {
      method: 'PUT',
      body: formData
    });
    closeModal('editModal');
    showAlert(res.message, 'success');
    loadMyProjects();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('deliverablesForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = document.getElementById('delivProjectCode').value;
  const formData = new FormData(e.target);
  try {
    const res = await api(`/api/projects/${encodeURIComponent(code)}/deliverables`, {
      method: 'POST',
      body: formData
    });
    closeModal('deliverablesModal');
    showAlert(res.message, 'success');
    loadMyProjects();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('interactionForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = document.getElementById('interactionProjectCode').value;
  const formData = new FormData(e.target);
  try {
    await api(`/api/projects/${encodeURIComponent(code)}/interactions`, {
      method: 'POST',
      body: formData
    });
    document.getElementById('interactionMessage').value = '';
    document.getElementById('interactionAttachment').value = '';
    await loadInteractions(code);
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('adminFilterStatus').addEventListener('change', loadAdminDashboard);

document.getElementById('adminReviewForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = document.getElementById('reviewProjectCode').value;
  const payload = Object.fromEntries(new FormData(e.target).entries());
  try {
    const res = await api(`/api/admin/projects/${encodeURIComponent(code)}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    closeModal('adminReviewModal');
    showAlert(res.message, 'success');
    loadAdminDashboard();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('marketForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = document.getElementById('marketProjectCode').value;
  const payload = Object.fromEntries(new FormData(e.target).entries());
  try {
    const res = await api(`/api/admin/projects/${encodeURIComponent(code)}/market`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    closeModal('marketModal');
    showAlert(res.message, 'success');
    loadAdminDashboard();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('supStatusForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = document.getElementById('supProjectCode').value;
  const payload = Object.fromEntries(new FormData(e.target).entries());
  try {
    const res = await api(`/api/supervisor/projects/${encodeURIComponent(code)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    closeModal('supStatusModal');
    showAlert(res.message, 'success');
    loadSupervisorProjects();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('addSupervisorForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = Object.fromEntries(new FormData(e.target).entries());
  try {
    const res = await api('/api/admin/supervisors', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    e.target.reset();
    showAlert(res.message, 'success');
    loadAdminDirectory();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('addOptionForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = Object.fromEntries(new FormData(e.target).entries());
  try {
    const res = await api('/api/admin/options', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    e.target.reset();
    showAlert(res.message, 'success');
    await loadCatalog();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('addDepartmentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = Object.fromEntries(new FormData(e.target).entries());
  try {
    const res = await api('/api/admin/departments', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    e.target.reset();
    showAlert(res.message, 'success');
    await loadCatalog();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

(async function bootstrap() {
  await loadCatalog();
  try {
    const me = await api('/api/auth/me');
    state.user = me.user;
    syncDashboardRoute(true);
    renderSessionUI();
  } catch {
    syncDashboardRoute(true);
    renderSessionUI();
  }
})();
