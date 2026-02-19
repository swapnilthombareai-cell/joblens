/**
 * JobLens — AI Job Search Agent
 * Frontend application logic
 */

// ─── STATE ──────────────────────────────────────────────
const state = {
  jobs: [],
  filteredJobs: [],
  skills: [],
  shortlist: JSON.parse(localStorage.getItem('joblens-shortlist') || '[]'),
  resumeUploaded: false,
  isMatched: false,
  currentSort: 'relevance',
  preferences: {}
};

// ─── DOM REFERENCES ─────────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const els = {
  // Navigation
  navSearch: $('#nav-search'),
  navShortlist: $('#nav-shortlist'),
  viewSearch: $('#view-search'),
  viewShortlist: $('#view-shortlist'),
  shortlistCount: $('#shortlist-count'),

  // Search form
  searchForm: $('#search-form'),
  inputRole: $('#input-role'),
  inputExperience: $('#input-experience'),
  inputLocation: $('#input-location'),
  inputCompany: $('#input-company'),
  inputSalaryMin: $('#input-salary-min'),
  inputSalaryMax: $('#input-salary-max'),
  btnSearch: $('#btn-search'),

  // Resume
  dropzone: $('#dropzone'),
  dropzoneContent: $('#dropzone-content'),
  dropzoneUploaded: $('#dropzone-uploaded'),
  resumeInput: $('#resume-input'),
  uploadedFilename: $('#uploaded-filename'),
  btnRemoveResume: $('#btn-remove-resume'),

  // Skills
  skillsPanel: $('#skills-panel'),
  skillsCount: $('#skills-count'),
  skillsTags: $('#skills-tags'),
  btnMatch: $('#btn-match'),

  // Results
  resultsPanel: $('#results-panel'),
  emptyState: $('#empty-state'),
  resultsHeader: $('#results-header'),
  resultsTitle: $('#results-title'),
  resultsCountText: $('#results-count-text'),
  sortSelect: $('#sort-select'),
  jobCards: $('#job-cards'),
  loadingState: $('#loading-state'),
  loadingText: $('#loading-text'),

  // Shortlist
  shortlistSubtitle: $('#shortlist-subtitle'),
  shortlistEmpty: $('#shortlist-empty'),
  shortlistCards: $('#shortlist-cards'),

  // Modal
  modalOverlay: $('#modal-overlay'),
  modalContent: $('#modal-content'),
  modalClose: $('#modal-close'),

  // Toast
  toastContainer: $('#toast-container')
};

// ─── INITIALIZATION ─────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);

function init() {
  setupNavigation();
  setupSearch();
  setupResumeUpload();
  setupSorting();
  setupModal();
  updateShortlistUI();
  detectMode();
}

async function detectMode() {
  try {
    const res = await fetch('/api/mode');
    const data = await res.json();
    const badge = document.querySelector('.demo-badge');
    if (badge) {
      if (data.mode === 'live') {
        badge.innerHTML = '<span class="demo-dot" style="background:#22c55e"></span> Live';
        badge.style.borderColor = '#22c55e';
      } else {
        badge.innerHTML = '<span class="demo-dot"></span> Demo Mode';
      }
      badge.style.opacity = '1';
    }
  } catch (e) {
    const badge = document.querySelector('.demo-badge');
    if (badge) {
      badge.innerHTML = '<span class="demo-dot"></span> Demo Mode';
      badge.style.opacity = '1';
    }
  }
}

// ─── NAVIGATION ─────────────────────────────────────────
function setupNavigation() {
  $$('.nav-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      $$('.nav-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      $$('.view').forEach(v => v.classList.remove('active'));
      $(`#view-${target}`).classList.add('active');

      if (target === 'shortlist') renderShortlist();
    });
  });
}

// ─── SEARCH ─────────────────────────────────────────────
function setupSearch() {
  els.searchForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await searchJobs();
  });
}

async function searchJobs() {
  const params = {
    role: els.inputRole.value.trim(),
    experience: els.inputExperience.value,
    company: els.inputCompany.value.trim(),
    location: els.inputLocation.value.trim(),
    salaryMin: els.inputSalaryMin.value,
    salaryMax: els.inputSalaryMax.value
  };

  // Store preferences for matching
  state.preferences = {
    location: params.location,
    company: params.company
  };

  showLoading('Searching jobs...');

  try {
    const res = await fetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });

    const data = await res.json();

    if (!data.success) throw new Error(data.error);

    state.jobs = data.jobs;
    state.isMatched = false;

    // Auto-match if resume is uploaded
    if (state.resumeUploaded && state.skills.length > 0) {
      await matchJobs();
    } else {
      state.filteredJobs = [...state.jobs];
      hideLoading();
      renderResults();
    }

    toast(`Found ${data.count} jobs`, 'success');
  } catch (err) {
    hideLoading();
    toast('Search failed: ' + err.message, 'error');
  }
}

// ─── RESUME UPLOAD ──────────────────────────────────────
function setupResumeUpload() {
  const dropzone = els.dropzone;

  // Click to browse
  dropzone.addEventListener('click', (e) => {
    if (e.target.closest('#btn-remove-resume')) return;
    els.resumeInput.click();
  });

  // File input change
  els.resumeInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleResumeFile(e.target.files[0]);
    }
  });

  // Drag events
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('drag-over');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('drag-over');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('drag-over');
    if (e.dataTransfer.files.length > 0) {
      handleResumeFile(e.dataTransfer.files[0]);
    }
  });

  // Remove resume
  els.btnRemoveResume.addEventListener('click', (e) => {
    e.stopPropagation();
    removeResume();
  });

  // Match button
  els.btnMatch.addEventListener('click', async () => {
    if (state.jobs.length > 0 && state.skills.length > 0) {
      await matchJobs();
    } else if (state.jobs.length === 0) {
      toast('Search for jobs first, then match', 'info');
    }
  });
}

async function handleResumeFile(file) {
  if (file.type !== 'application/pdf') {
    toast('Please upload a PDF file', 'error');
    return;
  }

  if (file.size > 10 * 1024 * 1024) {
    toast('File too large. Max 10MB', 'error');
    return;
  }

  // Show uploaded state
  els.dropzoneContent.style.display = 'none';
  els.dropzoneUploaded.style.display = 'block';
  els.uploadedFilename.textContent = file.name;

  // Parse resume
  const formData = new FormData();
  formData.append('resume', file);

  try {
    toast('Parsing resume...', 'info');

    const res = await fetch('/api/parse-resume', {
      method: 'POST',
      body: formData
    });

    const data = await res.json();

    if (!data.success) throw new Error(data.error);

    state.skills = data.skills;
    state.resumeUploaded = true;

    // Show skills
    renderSkills(data.skills, data.skillsByCategory);
    toast(`Found ${data.totalSkills} skills in your resume`, 'success');
  } catch (err) {
    toast('Failed to parse resume: ' + err.message, 'error');
    removeResume();
  }
}

function removeResume() {
  els.dropzoneContent.style.display = '';
  els.dropzoneUploaded.style.display = 'none';
  els.resumeInput.value = '';
  els.skillsPanel.style.display = 'none';
  state.skills = [];
  state.resumeUploaded = false;
  state.isMatched = false;

  // Re-render without match scores
  if (state.jobs.length > 0) {
    state.filteredJobs = [...state.jobs];
    renderResults();
  }
}

function renderSkills(skills, byCategory) {
  els.skillsPanel.style.display = '';
  els.skillsCount.textContent = skills.length;
  els.skillsTags.innerHTML = '';

  for (const skill of skills) {
    const tag = document.createElement('span');
    tag.className = 'skill-tag';
    tag.textContent = skill;
    els.skillsTags.appendChild(tag);
  }
}

// ─── JOB MATCHING ───────────────────────────────────────
async function matchJobs() {
  showLoading('Matching skills to jobs...');

  try {
    const res = await fetch('/api/match-jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobs: state.jobs,
        skills: state.skills,
        preferences: state.preferences
      })
    });

    const data = await res.json();

    if (!data.success) throw new Error(data.error);

    state.filteredJobs = data.jobs;
    state.isMatched = true;

    hideLoading();
    renderResults();

    toast(`Matched ${data.totalMatched} of ${state.jobs.length} jobs to your skills`, 'success');
  } catch (err) {
    hideLoading();
    toast('Matching failed: ' + err.message, 'error');
    state.filteredJobs = [...state.jobs];
    renderResults();
  }
}

// ─── RENDERING ──────────────────────────────────────────
function renderResults() {
  const jobs = sortJobs([...state.filteredJobs]);

  els.emptyState.style.display = 'none';
  els.resultsHeader.style.display = '';
  els.resultsCountText.textContent = `${jobs.length} jobs`;

  if (state.isMatched) {
    els.resultsTitle.textContent = 'Matched Results';
    els.sortSelect.querySelector('[value="match"]').style.display = '';
    if (state.currentSort === 'relevance') {
      els.sortSelect.value = 'match';
      state.currentSort = 'match';
    }
  } else {
    els.resultsTitle.textContent = 'Search Results';
  }

  els.jobCards.innerHTML = '';

  if (jobs.length === 0) {
    els.jobCards.innerHTML = `
      <div class="empty-state" style="padding: 40px;">
        <p style="color: var(--text-secondary);">No jobs found matching your criteria. Try broader filters.</p>
      </div>`;
    return;
  }

  jobs.forEach((job, i) => {
    els.jobCards.appendChild(createJobCard(job, i));
  });
}

function createJobCard(job, index) {
  const card = document.createElement('div');
  card.className = 'job-card';
  card.style.animationDelay = `${index * 0.03}s`;

  const isShortlisted = state.shortlist.some(s => s.id === job.id);
  const salary = formatSalary(job.salary);
  const postedAgo = job.postedAgo || getTimeAgo(job.postedDate);

  let matchHTML = '';
  if (state.isMatched && job.matchPercentage !== undefined) {
    const level = job.matchPercentage >= 60 ? 'high' : job.matchPercentage >= 30 ? 'medium' : 'low';
    matchHTML = `
      <div class="job-match-score">
        <div class="match-bar">
          <div class="match-bar-fill ${level}" style="width: ${job.matchPercentage}%"></div>
        </div>
        <span class="match-text ${level}">${job.matchPercentage}% match</span>
      </div>`;
  }

  let skillsHTML = '';
  if (job.requirements) {
    const matchedSet = new Set((job.matchedSkills || []).map(s => s.toLowerCase()));
    skillsHTML = job.requirements.map(skill => {
      const isMatched = matchedSet.has(skill.toLowerCase());
      const cls = state.isMatched ? (isMatched ? 'matched' : 'unmatched') : '';
      return `<span class="job-skill-tag ${cls}">${skill}</span>`;
    }).join('');
  }

  card.innerHTML = `
    <div class="job-card-top">
      <div class="job-logo">
        <img src="${job.logo}" alt="${job.company}" onerror="this.style.display='none'; this.nextElementSibling.style.display='';">
        <span class="job-logo-fallback" style="display:none;">${job.company.charAt(0)}</span>
      </div>
      <div class="job-info">
        <div class="job-title">${job.title}</div>
        <div class="job-company">${job.company}</div>
      </div>
      <div class="job-actions-top">
        <button class="btn-icon btn-shortlist ${isShortlisted ? 'active' : ''}" data-job-id="${job.id}" title="${isShortlisted ? 'Remove from shortlist' : 'Add to shortlist'}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="${isShortlisted ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
        </button>
      </div>
    </div>
    <div class="job-meta">
      <span class="job-meta-item">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
        ${job.location}
      </span>
      <span class="job-meta-item">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>
        ${job.type}
      </span>
      <span class="job-meta-item">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        ${salary}
      </span>
      <span class="job-meta-item">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
        ${postedAgo}
      </span>
      <span class="job-meta-item">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
        ${job.experience} yrs
      </span>
    </div>
    <div class="job-description">${job.description}</div>
    <div class="job-skills">${skillsHTML}</div>
    <div class="job-card-bottom">
      ${matchHTML}
      <div class="job-card-actions">
        <button class="btn btn-outline btn-apply" onclick="event.stopPropagation(); openJobDetail('${job.id}')">
          View Details
        </button>
        <a href="${job.applyUrl}" target="_blank" rel="noopener" class="btn btn-success btn-apply" onclick="event.stopPropagation();">
          Apply →
        </a>
      </div>
    </div>`;

  // Click card to open detail
  card.addEventListener('click', (e) => {
    if (e.target.closest('.btn-shortlist') || e.target.closest('.btn-apply') || e.target.closest('a')) return;
    openJobDetail(job.id);
  });

  // Shortlist toggle
  const shortlistBtn = card.querySelector('.btn-shortlist');
  shortlistBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleShortlist(job);
    // Update button
    const isNowShortlisted = state.shortlist.some(s => s.id === job.id);
    shortlistBtn.classList.toggle('active', isNowShortlisted);
    shortlistBtn.querySelector('svg').setAttribute('fill', isNowShortlisted ? 'currentColor' : 'none');
    shortlistBtn.title = isNowShortlisted ? 'Remove from shortlist' : 'Add to shortlist';
  });

  return card;
}

// ─── SORTING ────────────────────────────────────────────
function setupSorting() {
  els.sortSelect.addEventListener('change', (e) => {
    state.currentSort = e.target.value;
    renderResults();
  });
}

function sortJobs(jobs) {
  switch (state.currentSort) {
    case 'date':
      return jobs.sort((a, b) => new Date(b.postedDate) - new Date(a.postedDate));
    case 'salary-high':
      return jobs.sort((a, b) => (b.salary?.max || 0) - (a.salary?.max || 0));
    case 'salary-low':
      return jobs.sort((a, b) => (a.salary?.min || 0) - (b.salary?.min || 0));
    case 'match':
      return jobs.sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));
    case 'relevance':
    default:
      if (state.isMatched) {
        return jobs.sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));
      }
      return jobs;
  }
}

// ─── SHORTLIST ──────────────────────────────────────────
function toggleShortlist(job) {
  const idx = state.shortlist.findIndex(s => s.id === job.id);
  if (idx >= 0) {
    state.shortlist.splice(idx, 1);
    toast(`Removed "${job.title}" from shortlist`, 'info');
  } else {
    state.shortlist.push(job);
    toast(`Added "${job.title}" to shortlist`, 'success');
  }
  saveShortlist();
  updateShortlistUI();
}

function saveShortlist() {
  localStorage.setItem('joblens-shortlist', JSON.stringify(state.shortlist));
}

function updateShortlistUI() {
  const count = state.shortlist.length;
  els.shortlistCount.textContent = count;
  els.shortlistCount.classList.toggle('visible', count > 0);
}

function renderShortlist() {
  const list = state.shortlist;
  els.shortlistSubtitle.textContent = `${list.length} job${list.length !== 1 ? 's' : ''} saved`;

  if (list.length === 0) {
    els.shortlistEmpty.style.display = '';
    els.shortlistCards.innerHTML = '';
    return;
  }

  els.shortlistEmpty.style.display = 'none';
  els.shortlistCards.innerHTML = '';

  list.forEach((job, i) => {
    els.shortlistCards.appendChild(createJobCard(job, i));
  });
}

// ─── JOB DETAIL MODAL ──────────────────────────────────
function setupModal() {
  els.modalClose.addEventListener('click', closeModal);
  els.modalOverlay.addEventListener('click', (e) => {
    if (e.target === els.modalOverlay) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });
}

function openJobDetail(jobId) {
  const job = [...state.filteredJobs, ...state.shortlist].find(j => j.id === jobId);
  if (!job) return;

  const isShortlisted = state.shortlist.some(s => s.id === job.id);
  const salary = formatSalary(job.salary);
  const postedAgo = job.postedAgo || getTimeAgo(job.postedDate);

  let matchSection = '';
  if (state.isMatched && job.matchPercentage !== undefined) {
    const level = job.matchPercentage >= 60 ? 'high' : job.matchPercentage >= 30 ? 'medium' : 'low';
    matchSection = `
      <div class="modal-section">
        <h3>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
          Match Analysis
        </h3>
        <div style="display:flex; align-items:center; gap:12px; margin-bottom:12px;">
          <div class="match-bar" style="width:120px; height:6px;">
            <div class="match-bar-fill ${level}" style="width:${job.matchPercentage}%"></div>
          </div>
          <span class="match-text ${level}" style="font-size:var(--text-md);">${job.matchPercentage}% match</span>
        </div>
        ${job.matchedSkills && job.matchedSkills.length > 0 ? `
          <p style="margin-bottom:8px; font-size:var(--text-xs); color:var(--text-muted);">MATCHED SKILLS</p>
          <div class="modal-skills-list" style="margin-bottom:12px;">
            ${job.matchedSkills.map(s => `<span class="job-skill-tag matched">${s}</span>`).join('')}
          </div>` : ''}
        ${job.unmatchedSkills && job.unmatchedSkills.length > 0 ? `
          <p style="margin-bottom:8px; font-size:var(--text-xs); color:var(--text-muted);">MISSING SKILLS</p>
          <div class="modal-skills-list">
            ${job.unmatchedSkills.map(s => `<span class="job-skill-tag unmatched">${s}</span>`).join('')}
          </div>` : ''}
      </div>`;
  }

  els.modalContent.innerHTML = `
    <div class="modal-job-header">
      <div class="modal-job-logo">
        <img src="${job.logo}" alt="${job.company}" onerror="this.style.display='none'; this.parentElement.innerHTML='<span class=job-logo-fallback>${job.company.charAt(0)}</span>';">
      </div>
      <div class="modal-job-info">
        <h2>${job.title}</h2>
        <div class="company-name">${job.company}</div>
      </div>
    </div>

    <div class="modal-meta-grid">
      <div class="modal-meta-card">
        <div class="label">Location</div>
        <div class="value">${job.location}</div>
      </div>
      <div class="modal-meta-card">
        <div class="label">Salary Range</div>
        <div class="value">${salary}</div>
      </div>
      <div class="modal-meta-card">
        <div class="label">Experience</div>
        <div class="value">${job.experience} years</div>
      </div>
      <div class="modal-meta-card">
        <div class="label">Posted</div>
        <div class="value">${postedAgo}</div>
      </div>
    </div>

    ${matchSection}

    <div class="modal-section">
      <h3>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
        About the Role
      </h3>
      <p>${job.description}</p>
    </div>

    <div class="modal-section">
      <h3>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
        Required Skills
      </h3>
      <div class="modal-skills-list">
        ${job.requirements.map(s => {
    const isMatched = job.matchedSkills && job.matchedSkills.map(x => x.toLowerCase()).includes(s.toLowerCase());
    return `<span class="job-skill-tag ${state.isMatched ? (isMatched ? 'matched' : 'unmatched') : ''}">${s}</span>`;
  }).join('')}
      </div>
    </div>

    <div class="modal-actions">
      <button class="btn ${isShortlisted ? 'btn-outline' : 'btn-accent'}" id="modal-shortlist-btn">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="${isShortlisted ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
        ${isShortlisted ? 'Shortlisted' : 'Add to Shortlist'}
      </button>
      <a href="${job.applyUrl}" target="_blank" rel="noopener" class="btn btn-primary">
        Apply Now →
      </a>
    </div>`;

  // Modal shortlist button
  const modalShortlistBtn = $('#modal-shortlist-btn');
  modalShortlistBtn.addEventListener('click', () => {
    toggleShortlist(job);
    // Refresh modal
    openJobDetail(jobId);
    // Re-render cards
    if (state.filteredJobs.length > 0) renderResults();
  });

  els.modalOverlay.classList.add('visible');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  els.modalOverlay.classList.remove('visible');
  document.body.style.overflow = '';
}

// ─── UI HELPERS ─────────────────────────────────────────
function showLoading(text) {
  els.emptyState.style.display = 'none';
  els.resultsHeader.style.display = 'none';
  els.jobCards.innerHTML = '';
  els.loadingState.style.display = '';
  els.loadingText.textContent = text || 'Loading...';
}

function hideLoading() {
  els.loadingState.style.display = 'none';
}

function toast(message, type = 'info') {
  const t = document.createElement('div');
  t.className = `toast ${type}`;

  const icons = {
    success: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
    error: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
    info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
  };

  t.innerHTML = `${icons[type] || icons.info}<span>${message}</span>`;
  els.toastContainer.appendChild(t);

  setTimeout(() => {
    t.style.opacity = '0';
    t.style.transform = 'translateX(40px)';
    t.style.transition = 'all 0.3s ease';
    setTimeout(() => t.remove(), 300);
  }, 3500);
}

function formatSalary(salary) {
  if (!salary) return 'Not disclosed';
  const symbol = { USD: '$', EUR: '€', GBP: '£', INR: '₹', AUD: 'A$' }[salary.currency] || salary.currency;
  const fmt = (n) => {
    if (salary.currency === 'INR') {
      if (n >= 10000000) return `${(n / 10000000).toFixed(1)}Cr`;
      if (n >= 100000) return `${(n / 100000).toFixed(0)}L`;
      if (n >= 1000) return `${Math.round(n / 1000)}K`;
      return n.toString();
    }
    if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
    if (n >= 1000) return `${Math.round(n / 1000)}K`;
    return n.toString();
  };
  return `${symbol}${fmt(salary.min)} – ${symbol}${fmt(salary.max)}`;
}

function getTimeAgo(dateStr) {
  const now = new Date();
  const posted = new Date(dateStr);
  const diffMs = now - posted;
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return '1 day ago';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
  return `${Math.floor(diffDays / 30)}mo ago`;
}

// Make openJobDetail globally accessible
window.openJobDetail = openJobDetail;
