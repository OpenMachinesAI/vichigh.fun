const viewport = document.querySelector('#viewport');
const chart = document.querySelector('#chart');
const detail = document.querySelector('#detail');
const entrySource = document.querySelector('#entry-source');
const entryImage = document.querySelector('#entry-image');
const chartWidth = 816;
const chartHeight = 1170;

let x = 0;
let y = 0;
let scale = 1;
let minimumScale = 0.25;
let fitted = true;
let drag = null;
let pinch = null;
let lastDrag = -Infinity;
const pointers = new Map();

const editor = document.querySelector('#editor');
const editForm = document.querySelector('#edit-form');
const editTitle = document.querySelector('#edit-title');
const editBody = document.querySelector('#edit-body');
const editSource = document.querySelector('#edit-source');
const editError = document.querySelector('#edit-error');
const storageKey = 'vichigh-iceberg-edit-v1';
let edits = {};
try { edits = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch {}
let editing = false;
let pendingEdit = null;
let openEntry = null;

function editText(key, title, apply, body, source) {
  editTitle.value = title;
  editBody.value = body ?? '';
  editSource.value = source ?? '';
  document.querySelector('#edit-body-field').hidden = body === undefined;
  document.querySelector('#edit-source-field').hidden = source === undefined;
  editError.hidden = true;
  pendingEdit = { key, apply, body, source };
  editor.showModal();
  editTitle.focus();
  editTitle.select();
}

editForm.addEventListener('submit', event => {
  event.preventDefault();
  const { key, apply, body, source } = pendingEdit;
  const title = editTitle.value.trim();
  if (!title) {
    editTitle.focus();
    return;
  }
  const update = { title };
  if (body !== undefined) update.body = editBody.value;
  if (source !== undefined) update.sourceLabel = editSource.value.trim();
  const next = { ...edits, [key]: update };
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    editError.textContent = 'Your browser could not save the edit.';
    editError.hidden = false;
    return;
  }
  edits = next;
  apply();
  editor.close();
});
document.querySelector('#cancel-edit').addEventListener('click', () => editor.close());

document.addEventListener('keydown', event => {
  if (event.key.toLowerCase() !== 'e' || event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
      editor.open || event.target.closest?.('input, textarea, [contenteditable]')) return;
  editing = !editing;
  document.body.classList.toggle('editing', editing);
  document.querySelector('#edit-indicator').hidden = !editing;
  document.querySelector('#export-edits').hidden = !editing;
});

document.querySelector('#export-edits').addEventListener('click', () => {
  const changes = Object.fromEntries(Object.entries(edits).map(([key, value]) => {
    const match = /^entry-(\d+)-(\d+)$/.exec(key);
    const originalTitle = match ? tiers[Number(match[1])]?.[3][Number(match[2])]?.[0] :
      key === 'page' ? 'VicHigh.Fun Iceberg' : tiers[Number(key.replace('tier-', ''))]?.[2];
    return [key, { originalTitle, ...value }];
  }));
  const blob = new Blob([JSON.stringify({ version: 1, changes }, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'vichigh-iceberg-edits.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

const pageTitle = document.querySelector('#chart-title');
function applyPageTitle() {
  if (!edits.page?.title) return;
  pageTitle.textContent = edits.page.title;
  document.title = edits.page.title;
}
applyPageTitle();
pageTitle.addEventListener('click', () => {
  if (editing) editText('page', pageTitle.textContent, applyPageTitle);
});

for (const [index, [top, bottom, title, entries]] of tiers.entries()) {
  const row = document.createElement('section');
  row.className = 'tier';
  row.style.top = `${top * 2}px`;
  row.style.height = `${(bottom - top) * 2}px`;
  const heading = document.createElement('h2');
  heading.id = `tier-${index + 1}`;
  const tierKey = `tier-${index}`;
  const tierName = () => edits[tierKey]?.title ?? title;
  const applyHeading = () => {
    heading.textContent = `${index + 1} · ${tierName()}`;
    if (openEntry?.heading === heading) document.querySelector('#entry-tier').textContent = heading.textContent;
  };
  applyHeading();
  heading.addEventListener('click', () => {
    if (editing && performance.now() - lastDrag >= 250) editText(tierKey, tierName(), applyHeading);
  });
  row.setAttribute('aria-labelledby', heading.id);
  const labels = document.createElement('div');
  labels.className = 'entries';
  for (const [position, [label, body, image, source, sourceLabel]] of entries.entries()) {
    const key = `entry-${index}-${position}`;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'entry';
    const values = () => ({
      title: edits[key]?.title ?? label,
      body: edits[key]?.body ?? body,
      sourceLabel: edits[key]?.sourceLabel ?? sourceLabel ?? 'Visit CentralSchool.Fun',
    });
    function applyEntry() {
      const value = values();
      button.textContent = value.title;
      if (openEntry?.key !== key) return;
      document.querySelector('#entry-tier').textContent = heading.textContent;
      document.querySelector('#entry-title').textContent = value.title;
      document.querySelector('#entry-body').textContent = value.body;
      entrySource.textContent = value.sourceLabel;
      entrySource.hidden = !source || !value.sourceLabel;
      if (source) entrySource.href = source;
      else entrySource.removeAttribute('href');
      entryImage.hidden = !image;
      if (image && entryImage.getAttribute('src') !== image) entryImage.src = image;
      if (!image) entryImage.removeAttribute('src');
    }
    const openEditor = () => {
      const value = values();
      editText(key, value.title, applyEntry, value.body, source ? value.sourceLabel : undefined);
    };
    applyEntry();
    button.addEventListener('click', event => {
      if (event.detail && performance.now() - lastDrag < 250) return;
      if (editing) {
        openEditor();
        return;
      }
      openEntry = { key, heading, openEditor, editTier: () => editText(tierKey, tierName(), applyHeading) };
      applyEntry();
      detail.showModal();
    });
    labels.append(button);
  }
  row.append(heading, labels);
  chart.append(row);
}

function bound(value, extent, available) {
  const margin = Math.min(45, available / 4);
  return Math.min(available - margin, Math.max(margin - extent, value));
}

function render() {
  x = bound(x, chartWidth * scale, viewport.clientWidth);
  y = bound(y, chartHeight * scale, viewport.clientHeight);
  chart.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
}

function fit() {
  fitted = true;
  const availableWidth = viewport.clientWidth - 12;
  const availableHeight = viewport.clientHeight - 12;
  scale = Math.min(1.4, availableWidth / chartWidth, availableHeight / chartHeight);
  minimumScale = scale * .55;
  x = (viewport.clientWidth - chartWidth * scale) / 2;
  y = (viewport.clientHeight - chartHeight * scale) / 2;
  render();
}

function zoom(factor, cx = viewport.clientWidth / 2, cy = viewport.clientHeight / 2, previousX = cx, previousY = cy) {
  const next = Math.max(minimumScale, Math.min(5, scale * factor));
  const ratio = next / scale;
  x = cx + (x - previousX) * ratio;
  y = cy + (y - previousY) * ratio;
  scale = next;
  fitted = false;
  render();
}

function point(event) {
  const bounds = viewport.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

function pinchState() {
  const [a, b] = pointers.values();
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
}

viewport.addEventListener('wheel', event => {
  event.preventDefault();
  const cursor = point(event);
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
  const change = Math.max(-150, Math.min(150, event.deltaY * unit));
  zoom(Math.exp(-change * .0025), cursor.x, cursor.y);
}, { passive: false });

viewport.addEventListener('pointerdown', event => {
  if (event.button !== 0 || pointers.size >= 2) return;
  const cursor = point(event);
  pointers.set(event.pointerId, cursor);
  if (pointers.size === 2) {
    for (const id of pointers.keys()) viewport.setPointerCapture(id);
    pinch = pinchState();
    drag = null;
    viewport.classList.add('dragging');
  } else {
    drag = { cursor, x, y, moved: false };
  }
});

window.addEventListener('pointermove', event => {
  if (!pointers.has(event.pointerId)) return;
  const cursor = point(event);
  pointers.set(event.pointerId, cursor);
  if (pinch && pointers.size === 2) {
    const next = pinchState();
    if (pinch.distance > 0) zoom(next.distance / pinch.distance, next.x, next.y, pinch.x, pinch.y);
    pinch = next;
    return;
  }
  if (!drag) return;
  const dx = cursor.x - drag.cursor.x;
  const dy = cursor.y - drag.cursor.y;
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;
  if (!drag.moved && event.buttons) viewport.setPointerCapture(event.pointerId);
  drag.moved = true;
  fitted = false;
  viewport.classList.add('dragging');
  x = drag.x + dx;
  y = drag.y + dy;
  render();
});

function endPointer(event) {
  if (!pointers.delete(event.pointerId)) return;
  if (pinch || drag?.moved) lastDrag = performance.now();
  pinch = null;
  const [cursor] = pointers.values();
  drag = cursor ? { cursor, x, y, moved: true } : null;
  if (!drag) viewport.classList.remove('dragging');
}
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);

document.querySelector('#in').addEventListener('click', () => zoom(1.25));
document.querySelector('#out').addEventListener('click', () => zoom(.8));
document.querySelector('#fit').addEventListener('click', fit);
detail.addEventListener('click', event => {
  if (event.target === detail) detail.close();
  if (!editing || !openEntry) return;
  if (event.target.closest('#entry-tier')) openEntry.editTier();
  else if (event.target.closest('#entry-title, #entry-body, #entry-source')) {
    event.preventDefault();
    openEntry.openEditor();
  }
});
detail.addEventListener('close', () => { openEntry = null; });

viewport.addEventListener('keydown', event => {
  if (event.key === '+' || event.key === '=') zoom(1.25);
  else if (event.key === '-') zoom(.8);
  else if (event.key === '0') fit();
  else if (event.key.startsWith('Arrow')) {
    const movement = { ArrowLeft: [48, 0], ArrowRight: [-48, 0], ArrowUp: [0, 48], ArrowDown: [0, -48] }[event.key];
    if (!movement) return;
    x += movement[0];
    y += movement[1];
    fitted = false;
    render();
  } else return;
  event.preventDefault();
});

new ResizeObserver(() => { if (fitted) fit(); else render(); }).observe(viewport);
fit();
