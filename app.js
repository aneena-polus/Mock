'use strict';

// ---- Mock Data ------------------------------------------------------------
const MOCK_ITEMS = [
  {
    id: '2510000010A003',
    type: 'Amendment',
    status: 'In Progress',
    createdBy: 'Wood, Carol J',
    summary: 'Test - Clarify data collection timepoints and update attachments.',
    selectedSections: ['General Info', 'Funding Source', 'Add/Modify Attachments'],
    additionalForms: [],
    comments: [
      { text: 'Please clarify the consent process', reviewer: 'Smith, John', date: '2025-09-15' },
      { text: 'Ensure data storage complies with policy', reviewer: 'Lee, Dana', date: '2025-09-18' },
    ],
    canEdit: true,
  },
  {
    id: '2510000010R001',
    type: 'Renewal',
    status: 'Submitted',
    createdBy: 'Nguyen, Alex',
    summary: 'Annual renewal summary covering continuing review and enrollment status.',
    selectedSections: [],
    additionalForms: [],
    comments: [
      { text: 'Missing enrollment metrics attachment', reviewer: 'Patel, Mira', date: '2025-10-01' },
    ],
    canEdit: false,
  },
  {
    id: '2510000010A002',
    type: 'Amendment',
    status: 'Approved',
    createdBy: 'Wood, Carol J',
    summary: 'Add sub-site and minor wording changes.',
    selectedSections: ['General Info'],
    additionalForms: ['HIPAA Waiver'],
    comments: [],
    canEdit: false,
  },
  {
    id: '2510000010R000',
    type: 'Renewal',
    status: 'Approved',
    createdBy: 'Wood, Carol J',
    summary: 'Renewal summary indicating no major changes.',
    selectedSections: [],
    additionalForms: [],
    comments: [],
    canEdit: false,
  },
];

// ---- Utility --------------------------------------------------------------
function debounce(fn, delayMs) {
  let timerId = null;
  return (...args) => {
    clearTimeout(timerId);
    timerId = setTimeout(() => fn(...args), delayMs);
  };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function highlight(text, query) {
  if (!query) return escapeHtml(text);
  const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig');
  return escapeHtml(text).replace(regex, '<mark>$1</mark>');
}

function statusToClass(status) {
  switch (status) {
    case 'In Progress':
      return 'status-inprogress';
    case 'Submitted':
      return 'status-submitted';
    case 'Approved':
      return 'status-approved';
    default:
      return '';
  }
}

// ---- State ----------------------------------------------------------------
const state = {
  isOpen: false,
  mode: 'summary', // 'summary' | 'comments'
  query: '',
  expandedIds: new Set(),
  cache: new Map(), // key: mode, value: array of items
};

// ---- DOM ------------------------------------------------------------------
const openSearchButton = document.getElementById('openSearchButton');
const modal = document.getElementById('amendRenewModal');
const overlay = document.getElementById('modalOverlay');
const closeModalButton = document.getElementById('closeModalButton');
const helpButton = document.getElementById('helpButton');
const helpText = document.getElementById('helpText');
const searchField = document.getElementById('searchField');
const clearSearchButton = document.getElementById('clearSearchButton');
const resultsList = document.getElementById('resultsList');
const resultsMeta = document.getElementById('resultsMeta');
const loadingSpinner = document.getElementById('loadingSpinner');
const emptyState = document.getElementById('emptyState');
const errorState = document.getElementById('errorState');
const retryButton = document.getElementById('retryButton');
const srAnnouncer = document.getElementById('srAnnouncer');
const focusGuardEnd = document.getElementById('focusGuardEnd');

// ---- Data Fetch (mock) ----------------------------------------------------
async function fetchItems(mode) {
  // Simulate a network call and cache per mode
  if (state.cache.has(mode)) {
    return state.cache.get(mode);
  }
  loadingSpinner.classList.remove('hidden');
  await new Promise((r) => setTimeout(r, 400)); // simulate delay
  loadingSpinner.classList.add('hidden');

  // In a real app, mode might change the API; here we reuse the same set
  const data = [...MOCK_ITEMS];
  state.cache.set(mode, data);
  return data;
}

// ---- Rendering ------------------------------------------------------------
function renderResults(items, { query = '', mode = 'summary' } = {}) {
  const listHtml = items.map((item) => renderItem(item, query, mode)).join('');
  resultsList.innerHTML = listHtml;
  resultsMeta.textContent = `${items.length} result${items.length === 1 ? '' : 's'}`;
  emptyState.classList.toggle('hidden', items.length !== 0);
}

function renderItem(item, query, mode) {
  const idLink = `<a href="#" data-action="view" data-id="${item.id}" aria-label="View ${item.id}" class="id-link">${escapeHtml(item.id)}</a>`;
  const statusClass = statusToClass(item.status);
  const statusBadge = `<span class="status-badge ${statusClass}">${escapeHtml(item.status)}</span>`;
  const typeText = `${item.type} in Progress`;
  const headerType = item.type === 'Amendment' && item.status === 'In Progress' ? 'Amendment in Progress' : item.type === 'Renewal' && item.status === 'In Progress' ? 'Renewal in Progress' : `${item.type} - ${item.status}`;

  const expanded = state.expandedIds.has(item.id);

  const canEdit = !!item.canEdit && item.status === 'In Progress';
  const editAttrs = canEdit ? '' : 'aria-disabled="true" tabindex="-1"';

  // Details content
  let detailsHtml = '';
  if (mode === 'summary') {
    const label = item.type === 'Renewal' ? 'Renewal Summary' : 'Addendum Summary';
    const sections = (item.selectedSections || []).join(', ');
    const hasForms = (item.additionalForms || []).length > 0;
    const forms = hasForms ? item.additionalForms.join(', ') : 'None';

    detailsHtml = `
      <div class="detail-row">
        <div class="detail-label">${label}:</div>
        <div class="detail-value">${highlight(item.summary || '', query)}</div>
      </div>
      ${item.type === 'Amendment' ? `
      <div class="detail-row">
        <div class="detail-label">Selected Sections:</div>
        <div class="detail-value">${sections || '—'}</div>
      </div>
      <div class="detail-row">
        <div class="detail-label">Selected Additional Forms:</div>
        <div class="detail-value">${forms}</div>
      </div>` : ''}
    `;
  } else {
    // comments mode
    const comments = item.comments || [];
    detailsHtml = comments.length === 0
      ? '<div class="detail-row">No public reviewer comments.</div>'
      : comments.map(c => `
        <div class="detail-row">
          <div class="detail-label">Public Reviewer Comments:</div>
          <div class="detail-value">${highlight(c.text, query)}<div class="detail-meta">— ${escapeHtml(c.reviewer)}${c.date ? ` • ${escapeHtml(c.date)}` : ''}</div></div>
        </div>
      `).join('');
  }

  return `
    <li class="result-item" role="group" aria-expanded="${expanded ? 'true' : 'false'}" data-id="${item.id}">
      <div class="result-header">
        <div class="result-mainline">
          <div class="result-id">${idLink}</div>
          ${statusBadge}
          <div class="result-meta">${escapeHtml(headerType)}</div>
          <div class="result-meta">Created By: ${escapeHtml(item.createdBy)}</div>
        </div>
        <div class="result-actions">
          <button class="action-icon" data-action="edit" data-id="${item.id}" title="Edit" aria-label="Edit ${item.id}" ${editAttrs}>✎</button>
          <button class="action-icon" data-action="view" data-id="${item.id}" title="View" aria-label="View ${item.id}">👁️</button>
          <button class="action-icon expand-button" data-action="toggle" data-id="${item.id}" aria-label="Toggle details for ${item.id}"><span class="expand-icon">▾</span></button>
        </div>
      </div>
      <div class="result-details" id="detail-${item.id}" role="region" aria-label="Details for ${item.id}">
        ${detailsHtml}
      </div>
    </li>
  `;
}

function filterItems(allItems, query, mode) {
  if (!query) return allItems;
  const q = query.trim().toLowerCase();
  if (mode === 'summary') {
    return allItems.filter((it) => (it.summary || '').toLowerCase().includes(q));
  }
  // comments mode
  return allItems.filter((it) => (it.comments || []).some((c) => (c.text || '').toLowerCase().includes(q)));
}

// ---- Interactions ---------------------------------------------------------
async function openModal() {
  state.isOpen = true;
  overlay.classList.remove('hidden');
  modal.classList.remove('hidden');

  // Focus handling
  modal.focus();

  // Load (with caching)
  try {
    const items = await fetchItems(state.mode);
    const filtered = filterItems(items, state.query, state.mode);
    renderResults(filtered, { query: state.query, mode: state.mode });
    searchField.focus();
  } catch (e) {
    console.error(e);
    errorState.classList.remove('hidden');
  }
}

function closeModal() {
  state.isOpen = false;
  modal.classList.add('hidden');
  overlay.classList.add('hidden');
  openSearchButton.focus();
}

function announce(message) {
  srAnnouncer.textContent = '';
  // slight delay ensures SRs announce repeatedly
  setTimeout(() => { srAnnouncer.textContent = message; }, 50);
}

function setMode(newMode) {
  state.mode = newMode;
  const placeholder = newMode === 'summary' ? 'Search by Amendment or Renewal Summary' : 'Search by Letter Comments';
  searchField.placeholder = placeholder;
  state.query = '';
  searchField.value = '';
  clearSearchButton.hidden = true;
  // re-render
  fetchItems(state.mode).then((items) => {
    renderResults(items, { query: '', mode: state.mode });
  }).catch((e) => {
    console.error(e);
    errorState.classList.remove('hidden');
  });
}

const debouncedSearch = debounce((query) => {
  fetchItems(state.mode).then((items) => {
    const filtered = filterItems(items, query, state.mode);
    renderResults(filtered, { query, mode: state.mode });
  });
}, 300);

// ---- Event Listeners ------------------------------------------------------
openSearchButton.addEventListener('click', openModal);
closeModalButton.addEventListener('click', closeModal);
overlay.addEventListener('click', closeModal);

helpButton.addEventListener('click', () => {
  const expanded = helpButton.getAttribute('aria-expanded') === 'true';
  helpButton.setAttribute('aria-expanded', String(!expanded));
  helpText.classList.toggle('visually-hidden', expanded);
});

// Radio group - search by mode
Array.from(document.querySelectorAll('input[name="searchBy"]')).forEach((radio) => {
  radio.addEventListener('change', (e) => {
    if (e.target.checked) {
      setMode(e.target.value);
    }
  });
});

// Search input
searchField.addEventListener('input', (e) => {
  const val = e.target.value;
  state.query = val;
  clearSearchButton.hidden = val.length === 0;
  debouncedSearch(val);
});

clearSearchButton.addEventListener('click', () => {
  searchField.value = '';
  state.query = '';
  clearSearchButton.hidden = true;
  debouncedSearch('');
  searchField.focus();
});

retryButton?.addEventListener('click', () => {
  errorState.classList.add('hidden');
  openModal();
});

// Keyboard support for dialog
window.addEventListener('keydown', (e) => {
  if (!state.isOpen) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    closeModal();
  }
});

// Results list interactions with event delegation
resultsList.addEventListener('click', (e) => {
  const actionBtn = e.target.closest('[data-action]');
  if (!actionBtn) return;
  const action = actionBtn.getAttribute('data-action');
  const id = actionBtn.getAttribute('data-id');
  if (!action || !id) return;

  if (action === 'toggle') {
    toggleItem(id);
  } else if (action === 'view') {
    e.stopPropagation();
    const url = `/protocol/${encodeURIComponent(id)}?mode=view`;
    window.open(url, '_blank', 'noopener');
  } else if (action === 'edit') {
    e.stopPropagation();
    if (actionBtn.getAttribute('aria-disabled') === 'true') return;
    const url = `/protocol/${encodeURIComponent(id)}?mode=edit`;
    window.open(url, '_blank', 'noopener');
  }
});

function toggleItem(id) {
  if (state.expandedIds.has(id)) {
    state.expandedIds.delete(id);
    const li = resultsList.querySelector(`.result-item[data-id="${CSS.escape(id)}"]`);
    if (li) li.setAttribute('aria-expanded', 'false');
    announce(`Collapsed ${id}`);
  } else {
    state.expandedIds.add(id);
    const li = resultsList.querySelector(`.result-item[data-id="${CSS.escape(id)}"]`);
    if (li) li.setAttribute('aria-expanded', 'true');
    announce(`Expanded ${id}`);
  }
}

// Accessibility: allow Enter/Space to toggle when focusing expand button
resultsList.addEventListener('keydown', (e) => {
  const target = e.target;
  if (target.matches && target.matches('.expand-button')) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const id = target.getAttribute('data-id');
      toggleItem(id);
    }
  }
});

// Focus trapping (simple)
modal.addEventListener('keydown', (e) => {
  if (!state.isOpen || e.key !== 'Tab') return;
  const focusableSelectors = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
  const focusable = Array.from(modal.querySelectorAll(focusableSelectors)).filter(el => !el.hasAttribute('disabled'));
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    last.focus();
    e.preventDefault();
  } else if (!e.shiftKey && document.activeElement === last) {
    first.focus();
    e.preventDefault();
  }
});

// Initial render (nothing open yet)
(function init() {
  // Prewarm cache
  state.cache.set('summary', [...MOCK_ITEMS]);
})();
