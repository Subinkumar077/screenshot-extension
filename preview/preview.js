import { deleteShot, getShot } from '../scripts/storage.js';
import { copyImageBlob } from '../scripts/clipboard.js';
import { buildFilename, downloadBlob } from '../scripts/download.js';
import {
  hasLensConsent,
  openLensHome,
  rememberLensConsent,
  searchWithGoogleLens,
} from '../scripts/visual-search.js';

const $ = (id) => document.getElementById(id);
const els = {
  meta: $('meta'),
  kind: $('meta-kind'),
  dims: $('meta-dims'),
  size: $('meta-size'),
  host: $('meta-host'),
  note: $('note'),
  loading: $('loading'),
  empty: $('empty'),
  emptyTitle: $('empty-title'),
  emptyText: $('empty-text'),
  shot: $('shot'),
  stage: $('stage'),
  zoom: $('zoom'),
  level: $('zoom-level'),
  minus: $('zoom-out'),
  plus: $('zoom-in'),
  copy: $('btn-copy'),
  save: $('btn-save'),
  search: $('btn-search'),
  close: $('btn-close'),
  toasts: $('toasts'),
  consent: $('consent'),
  consentRemember: $('consent-remember'),
};

let record = null;
let objectUrl = null;
let preferredFit = 'fit';
let scale = 1;
let level = 'fit';

// ---------------------------------------------------------------- helpers

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function toast(message, { type = '', duration = 3200, action } = {}) {
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const span = document.createElement('span');
  span.textContent = message;
  t.appendChild(span);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    b.addEventListener('click', () => {
      action.onClick();
      remove();
    });
    t.appendChild(b);
  }
  els.toasts.appendChild(t);
  const timer = setTimeout(remove, duration);
  function remove() {
    clearTimeout(timer);
    t.classList.add('leaving');
    setTimeout(() => t.remove(), 220);
  }
}

function setBusy(btn, busy, busyLabel) {
  const label = btn.querySelector('.label');
  if (busy) {
    btn.dataset.label = label.textContent;
    btn.disabled = true;
    if (busyLabel) label.textContent = busyLabel;
  } else {
    btn.disabled = false;
    if (btn.dataset.label) label.textContent = btn.dataset.label;
  }
}

function showEmpty(title, text) {
  els.loading.hidden = true;
  els.shot.hidden = true;
  els.zoom.hidden = true;
  els.emptyTitle.textContent = title;
  els.emptyText.textContent = text;
  els.empty.hidden = false;
}

// ---------------------------------------------------------------- zoom

const steps = [...els.level.options].map(option => Number(option.value)).filter(Number.isFinite);

// Never let flexbox shrink the bitmap in actual-size mode. Scale the image
// itself, keeping the point under the cursor (or viewport centre) in place.
function applyZoom(next, pointer = null, initial = false) {
  if (!record || els.shot.hidden) return;
  const { stage, shot } = els;
  const before = shot.getBoundingClientRect();
  const bounds = stage.getBoundingClientRect();
  const x = pointer?.clientX ?? (bounds.left + bounds.width / 2);
  const y = pointer?.clientY ?? (bounds.top + bounds.height / 2);
  const fraction = (p, start, length) => Math.min(1, Math.max(0, (p - start) / length));
  const fx = fraction(x, before.left, before.width);
  const fy = fraction(y, before.top, before.height);
  const pad = parseFloat(getComputedStyle(stage).paddingLeft) * 2;
  const fitWidth = Math.max(1, stage.clientWidth - pad) / record.width;
  const fitHeight = Math.max(1, stage.clientHeight - pad) / record.height;
  level = next;
  if (next === 'width' || next === 'fit') preferredFit = next;
  scale = next === 'width' ? fitWidth : next === 'fit' ? Math.min(fitWidth, fitHeight, 1) : Number(next);
  shot.style.width = Math.max(1, record.width * scale) + 'px';
  shot.classList.toggle('reduced', scale >= 1 && next !== 'width' && next !== 'fit');
  els.level.value = next;
  els.minus.disabled = scale <= steps[0];
  els.plus.disabled = scale >= steps.at(-1);
  const after = shot.getBoundingClientRect();
  if (!initial && next !== 'fit') {
    stage.scrollLeft += after.left + fx * after.width - x;
    stage.scrollTop += after.top + fy * after.height - y;
  } else {
    stage.scrollTop = stage.scrollLeft = 0;
  }
}
function stepZoom(direction) {
  const next = direction > 0 ? steps.find(s => s > scale + 0.00001)
    : steps.slice().reverse().find(s => s < scale - 0.00001);
  if (next) applyZoom(String(next));
}
els.minus.addEventListener('click', () => stepZoom(-1));
els.plus.addEventListener('click', () => stepZoom(1));
els.level.addEventListener('change', () => applyZoom(els.level.value));
els.shot.addEventListener('click', e => {
  const fitted = level === 'fit' || level === 'width';
  const next = fitted ? (scale < 0.999 ? '1' : '2') : (scale < 1 ? '1' : preferredFit);
  applyZoom(next, e);
});
new ResizeObserver(() => {
  if (level === 'fit' || level === 'width') applyZoom(level);
}).observe(els.stage);

// ---------------------------------------------------------------- actions

async function onCopy() {
  if (!record) return;
  setBusy(els.copy, true, 'Copying…');
  try {
    await copyImageBlob(record.blob);
    setBusy(els.copy, false);
    toast('Image copied to the clipboard.', { type: 'success' });
  } catch (e) {
    setBusy(els.copy, false);
    toast(e.message, { type: 'error', duration: 6000 });
  }
}

async function onSave() {
  if (!record) return;
  setBusy(els.save, true, 'Saving…');
  try {
    const filename = buildFilename({ kind: record.kind, host: record.host });
    const completed = await downloadBlob(record.blob, filename);
    setBusy(els.save, false);
    toast(completed ? 'PNG saved' : 'Download started', { type: 'success' });
  } catch (e) {
    setBusy(els.save, false);
    toast(e.message, { type: 'error', duration: 6000 });
  }
}

async function runVisualSearch() {
  setBusy(els.search, true, 'Opening…');
  // Best effort: lets the user paste into Lens if the upload does not return results.
  let copied = false;
  try {
    await copyImageBlob(record.blob);
    copied = true;
  } catch {
    /* clipboard is only a fallback here */
  }
  try {
    await searchWithGoogleLens(record.blob);
    toast(
      copied
        ? 'Sent to Google Lens. No results? Press Ctrl/⌘+V on the Lens page.'
        : 'Sent to Google Lens in a new tab.',
      { duration: 7000, action: { label: 'Open Lens', onClick: openLensHome } }
    );
  } catch (e) {
    toast(`Visual Search failed: ${e.message || 'unknown error'}`, {
      type: 'error',
      duration: 8000,
      action: { label: 'Open Lens', onClick: openLensHome },
    });
  } finally {
    setBusy(els.search, false);
  }
}

function onSearch() {
  if (!record || record.kind !== 'area') return;
  if (hasLensConsent()) {
    runVisualSearch();
  } else {
    els.consent.returnValue = '';
    els.consent.showModal();
  }
}

els.consent.addEventListener('close', () => {
  if (els.consent.returnValue !== 'ok') return;
  if (els.consentRemember.checked) rememberLensConsent();
  runVisualSearch();
});

async function onClose() {
  try {
    if (record) await deleteShot(record.id);
  } catch {
    /* cleanup is best effort */
  }
  try {
    const tab = await chrome.tabs.getCurrent();
    if (tab && tab.id != null) {
      await chrome.tabs.remove(tab.id);
      return;
    }
  } catch {
    /* fall through */
  }
  window.close();
}

// ---------------------------------------------------------------- boot

async function init() {
  const id = new URLSearchParams(location.search).get('id');
  if (!id) {
    showEmpty('Nothing to show', 'Open a screenshot from the Snapshot toolbar icon.');
    return;
  }

  try {
    record = await getShot(id);
  } catch {
    showEmpty('Could not read the screenshot', 'Local storage is unavailable. Take a new screenshot and try again.');
    return;
  }
  if (!record || !record.blob) {
    showEmpty(
      'Screenshot not available',
      'Previews are only kept for a short time (or you already closed this one). Take a new screenshot from the toolbar icon.'
    );
    return;
  }

  objectUrl = URL.createObjectURL(record.blob);
  preferredFit = record.kind === 'fullpage' ? 'width' : 'fit';

  els.shot.addEventListener(
    'load',
    () => {
      els.loading.hidden = true;
      els.shot.hidden = false;
      els.zoom.hidden = false;
      applyZoom(preferredFit, null, true);
      els.copy.disabled = false;
      els.save.disabled = false;
      els.search.disabled = false;
    },
    { once: true }
  );
  els.shot.addEventListener(
    'error',
    () => showEmpty('The image could not be displayed', 'The screenshot data looks damaged. Please capture again.'),
    { once: true }
  );
  els.shot.src = objectUrl;

  els.kind.textContent = record.kind === 'fullpage' ? 'Full page' : 'Area';
  els.dims.textContent = `${record.width} × ${record.height} px`;
  els.size.textContent = formatBytes(record.bytes || record.blob.size);
  if (record.host) {
    els.host.textContent = record.host;
    els.host.title = record.pageTitle || record.host;
    els.host.hidden = false;
  }
  els.meta.hidden = false;
  els.search.hidden = record.kind !== 'area';

  if (record.note) {
    els.note.textContent = record.note;
    els.note.hidden = false;
  }
  document.title = `Snapshot – ${record.host || 'preview'}`;
}

els.copy.addEventListener('click', onCopy);
els.save.addEventListener('click', onSave);
els.search.addEventListener('click', onSearch);
els.close.addEventListener('click', onClose);
document.addEventListener('keydown', (e) => {
  if (els.consent.open) return;
  if (!e.ctrlKey && !e.metaKey && !e.altKey && ['+', '=', '-'].includes(e.key) && !els.zoom.hidden) {
    e.preventDefault();
    stepZoom(e.key === '-' ? -1 : 1);
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (!els.save.disabled) onSave();
  } else if (mod && e.key.toLowerCase() === 'c' && !String(window.getSelection() || '')) {
    e.preventDefault();
    if (!els.copy.disabled) onCopy();
  } else if (e.key === 'Escape') {
    onClose();
  }
});

// Release the object URL when the tab goes away.
window.addEventListener('pagehide', () => {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
});

init();
