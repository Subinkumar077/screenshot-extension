// Injected on demand in the extension's isolated world.
(() => {
  'use strict';
  window.__sxCleanup?.();
  const { cssText, zoom } = window.__sxConfig;
  delete window.__sxConfig;

  // A selection lives in screen coordinates. Keeping it in page CSS pixels
  // makes it jump when Ctrl +/- changes the layout under the cursor.
  const screenRatio = (window.devicePixelRatio || 1) / (zoom || 1);
  const vv = window.visualViewport;
  const MIN = 8;
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
  const controller = new AbortController();
  const { signal } = controller;
  const previousFocus = document.activeElement;
  const listen = (target, type, listener, options = {}) =>
    target?.addEventListener(type, listener, { ...options, signal });

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  function icon(d) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const path = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', d);
    svg.append(path);
    return svg;
  }
  function button(text, title, d) {
    const node = el('button', 'action');
    node.type = 'button';
    node.title = title;
    node.setAttribute('aria-label', text);
    node.append(icon(d), el('span', '', text));
    return node;
  }

  const host = el('div');
  host.dataset.snapshotExt = 'overlay';
  host.style.cssText = 'all:initial!important;position:fixed!important;inset:0 auto auto 0!important;' +
    'width:0!important;height:0!important;z-index:2147483647!important;direction:ltr!important;';
  const root = host.attachShadow({ mode: 'closed' });
  const layer = el('div', 'layer');
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-label', 'Screenshot selection. Drag to select. Escape closes. P opens preview and visual search.');
  layer.tabIndex = -1;
  const hint = el('div', 'hint');
  hint.append(icon('M8 4H5q-1 0-1 1v3m12-4h3q1 0 1 1v3M4 16v3q0 1 1 1h3m8 0h3q1 0 1-1v-3M9 12h6m-3-3v6'),
    el('span', '', 'Drag to select an area'), el('kbd', '', 'Esc'));
  const selection = el('div', 'selection');
  selection.title = 'Drag to move · P for preview and visual search';
  const dims = el('div', 'dimensions');
  for (const dir of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
    const handle = el('div', 'handle ' + dir);
    handle.dataset.dir = dir;
    selection.append(handle);
  }
  const toolbar = el('div', 'toolbar');
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Screenshot actions');
  const copy = button('Copy', 'Copy image (Ctrl+C or Enter)',
    'M9 5h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm6-3H6a2 2 0 0 0-2 2v12');
  const save = button('Save', 'Save PNG (Ctrl+S)',
    'M12 3v12m-5-5 5 5 5-5M4 16v3q0 1 1 1h14q1 0 1-1v-3');
  toolbar.append(copy, save);
  const notice = el('div', 'notice');
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  layer.append(hint, selection, dims, toolbar, notice);
  root.append(el('style', '', cssText), layer);
  document.documentElement.append(host);
  // The top layer avoids being clipped or scaled by a transformed website.
  if (layer.showPopover) {
    layer.setAttribute('popover', 'manual');
    layer.showPopover();
  }

  let rect = null;
  let drag = null;
  let viewport;
  let pending = null;
  let timer;
  const edges = r => ({
    x1: Math.min(r.x1, r.x2), y1: Math.min(r.y1, r.y2),
    x2: Math.max(r.x1, r.x2), y2: Math.max(r.y1, r.y2),
  });
  function measure() {
    const pageZoom = (window.devicePixelRatio || 1) / screenRatio;
    const scale = pageZoom * (vv?.scale || 1);
    return {
      scale, left: vv?.offsetLeft || 0, top: vv?.offsetTop || 0,
      // VisualViewport excludes scrollbars. The captured bitmap includes them.
      width: (vv?.width || innerWidth) * scale,
      height: (vv?.height || innerHeight) * scale,
      vw: innerWidth * pageZoom, vh: innerHeight * pageZoom,
      scrollX, scrollY,
    };
  }
  function sameView(a, b) {
    return Object.keys(a).every(k => Math.abs(a[k] - b[k]) < 0.001);
  }
  function syncView() {
    const v = measure();
    if (viewport && sameView(viewport, v)) return;
    viewport = v;
    Object.assign(layer.style, {
      left: v.left + 'px', top: v.top + 'px',
      width: v.width + 'px', height: v.height + 'px',
      transform: 'scale(' + (1 / v.scale) + ')',
    });
    layer.style.setProperty('--spread', Math.max(v.width, v.height) + 'px');
    layer.classList.toggle('compact', v.width < 202);
    if (rect) {
      const r = edges(rect);
      r.x2 = Math.min(r.x2, v.width);
      r.y2 = Math.min(r.y2, v.height);
      if (drag) endPointer();
      rect = r.x2 - r.x1 >= MIN && r.y2 - r.y1 >= MIN ? r : null;
    }
    render();
  }

  function render() {
    layer.classList.toggle('selecting', !!rect);
    hint.hidden = !!rect;
    selection.hidden = dims.hidden = !rect;
    toolbar.hidden = !rect || !!drag;
    if (!rect) return;
    const { x1, x2, y1, y2 } = edges(rect);
    const { width, height } = viewport;
    Object.assign(selection.style, {
      left: x1 + 'px', top: y1 + 'px', width: x2 - x1 + 'px', height: y2 - y1 + 'px',
    });
    const px = n => Math.round(n * screenRatio);
    dims.textContent = (px(x2) - px(x1)) + ' × ' + (px(y2) - px(y1));
    dims.style.left = clamp(x1, 5, width - dims.offsetWidth - 5) + 'px';
    let dy = y1 >= 36 ? y1 - 34 : Math.min(height - 26, y1 + 9);
    if (!drag) {
      const w = toolbar.offsetWidth, h = toolbar.offsetHeight;
      const tx = clamp(x2 - w, 6, width - w - 6);
      let ty = y2 + 12;
      if (ty + h > height - 6) ty = y1 >= h + 18 ? y1 - h - 12 : y2 - h - 12;
      ty = clamp(ty, 6, height - h - 6);
      toolbar.style.left = tx + 'px';
      toolbar.style.top = ty + 'px';
      if (dy + 24 > ty && dy < ty + h) dy = y1 + 10;
      if (dy + 24 > ty && dy < ty + h) dims.hidden = true;
    }
    dims.style.top = dy + 'px';
  }

  function point(e) {
    const box = layer.getBoundingClientRect();
    return {
      x: clamp((e.clientX - box.left) * viewport.scale, 0, viewport.width),
      y: clamp((e.clientY - box.top) * viewport.scale, 0, viewport.height),
    };
  }
  listen(layer, 'pointerdown', e => {
    if (!e.isTrusted || pending || !e.isPrimary || e.button !== 0 || toolbar.contains(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    syncView();
    layer.focus({ preventScroll: true });
    notice.hidden = true;
    const { x, y } = point(e);
    const dir = e.target.dataset?.dir;
    const mode = dir ? 'resize' : selection.contains(e.target) ? 'move' : 'draw';
    const before = rect;
    if (mode === 'draw') rect = { x1: x, x2: x, y1: y, y2: y };
    drag = { mode, dir, x, y, before, start: { ...rect }, id: e.pointerId };
    layer.setPointerCapture(e.pointerId);
    render();
  });
  function move(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const { x, y } = point(e);
    const { start: r, dir, mode } = drag;
    if (mode === 'move') {
      const dx = clamp(x - drag.x, -r.x1, viewport.width - r.x2);
      const dy = clamp(y - drag.y, -r.y1, viewport.height - r.y2);
      rect = { x1: r.x1 + dx, y1: r.y1 + dy, x2: r.x2 + dx, y2: r.y2 + dy };
    } else if (mode === 'resize') {
      rect = { ...r };
      if (dir.includes('n')) rect.y1 = y;
      if (dir.includes('s')) rect.y2 = y;
      if (dir.includes('w')) rect.x1 = x;
      if (dir.includes('e')) rect.x2 = x;
    } else {
      rect = { ...r, x2: x, y2: y };
    }
    render();
  }
  function endPointer() {
    const id = drag.id;
    drag = null;
    if (layer.hasPointerCapture(id)) layer.releasePointerCapture(id);
  }
  listen(layer, 'pointermove', move);
  listen(layer, 'pointerup', e => {
    if (!drag || drag.id !== e.pointerId) return;
    move(e);
    endPointer();
    rect = edges(rect);
    if (rect.x2 - rect.x1 < MIN || rect.y2 - rect.y1 < MIN) rect = null;
    render();
  });
  listen(layer, 'pointercancel', e => {
    if (drag?.id !== e.pointerId) return;
    rect = drag.before;
    endPointer();
    render();
  });
  listen(layer, 'click', e => e.stopPropagation());
  listen(layer, 'contextmenu', e => {
    if (!e.isTrusted) return;
    e.preventDefault();
    e.stopPropagation();
    if (!pending) cleanup();
  });
  listen(copy, 'click', () => capture('copy'));
  listen(save, 'click', () => capture('save'));

  function onKey(e) {
    if (!e.isTrusted || e.isComposing) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const focused = root.activeElement;
    let action;
    if (key === 'escape') action = cleanup;
    else if (rect && !drag && key === 'tab') action = () =>
      (focused === copy || (focused !== save && e.shiftKey) ? save : copy).focus({ preventScroll: true });
    else if (rect && !drag && !e.altKey && !e.shiftKey) {
      if (mod && key === 's') action = () => capture('save');
      if (mod && key === 'c') action = () => capture('copy');
      if (!mod && key === 'p') action = () => capture('preview');
      if (!mod && (key === 'enter' || (key === ' ' && toolbar.contains(focused)))) {
        action = () => capture(focused === save ? 'save' : 'copy');
      }
    }
    if (action || [' ', 'pageup', 'pagedown', 'home', 'end', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(key)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat && (!pending || key === 'escape')) action?.();
    }
  }

  listen(window, 'keydown', onKey, { capture: true });
  listen(window, 'wheel', e => {
    // Ctrl+wheel and trackpad zoom must still reach the browser.
    e.stopImmediatePropagation();
    if (!e.ctrlKey && !e.metaKey) e.preventDefault();
  }, { capture: true, passive: false });
  for (const t of [window, vv]) {
    listen(t, 'resize', syncView);
    listen(t, 'scroll', syncView);
  }
  listen(window, 'pagehide', cleanup);

  function showError(message) {
    clearTimeout(timer);
    notice.hidden = false;
    notice.textContent = message;
    timer = setTimeout(() => { notice.hidden = true; }, 4500);
  }
  function success(text) {
    cleanup();
    const feedback = el('div');
    feedback.style.cssText = 'all:initial!important;position:fixed!important;z-index:2147483647!important;' +
      'pointer-events:none!important;left:0!important;top:0!important;';
    const shadow = feedback.attachShadow({ mode: 'closed' });
    const status = el('div', 'notice done');
    status.setAttribute('role', 'status');
    status.append(icon('m5 12 4 4L19 6'), el('span', '', text));
    status.style.left = viewport.left + viewport.width / viewport.scale / 2 + 'px';
    status.style.top = viewport.top + (viewport.height - 26) / viewport.scale + 'px';
    status.style.transform = 'translate(-50%, -100%) scale(' + (1 / viewport.scale) + ')';
    shadow.append(el('style', '', cssText), status);
    document.documentElement.append(feedback);
    function dismiss() {
      feedback.remove();
      if (window.__sxCleanup === dismiss) delete window.__sxCleanup;
    }
    window.__sxCleanup = dismiss;
    setTimeout(dismiss, 1450);
  }
  const waitForPaint = () => new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 52)));
    setTimeout(resolve, 450);
  });
  function pngBlob(url) {
    const data = atob(url.slice(url.indexOf(',') + 1));
    const bytes = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i);
    return new Blob([bytes], { type: 'image/png' });
  }

  async function capture(action) {
    if (pending || drag || !rect || signal.aborted) return;
    syncView();
    if (!rect) return;
    if (action === 'copy' && (!navigator.clipboard?.write || !window.ClipboardItem)) {
      showError('This page can’t copy images directly. Press P to copy from preview, or choose Save.');
      return;
    }
    const { x1, x2, y1, y2 } = rect;
    const { vw, vh } = viewport;
    const token = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    pending = { token, view: viewport };
    // Opacity hides every control without moving focus or triggering page hover effects.
    layer.style.opacity = '0';
    layer.style.cursor = 'wait';
    try {
      await waitForPaint();
      if (signal.aborted) return;
      const response = await chrome.runtime.sendMessage({
        type: 'AREA_CAPTURE', action, token, vw, vh, pixelRatio: screenRatio,
        rect: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 },
      });
      if (signal.aborted) return;
      if (!response?.ok) throw new Error(response?.error?.message || 'Could not take the screenshot. Try again.');
      if (action === 'copy') {
        const blob = pngBlob(response.png);
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        } catch {
          throw new Error('Copy was blocked. Try Save, or press P to copy from preview.');
        }
        if (!signal.aborted) success('Copied to clipboard');
      } else if (action === 'save') success(response.completed ? 'PNG saved' : 'Download started');
      else cleanup();
    } catch (err) {
      if (signal.aborted) return;
      pending = null;
      layer.style.opacity = '';
      layer.style.cursor = '';
      syncView();
      layer.focus({ preventScroll: true });
      showError(/context invalidated/i.test(err.message) ? 'Refresh this tab to use the updated extension.' : err.message);
    }
  }

  function cleanup() {
    if (signal.aborted) return;
    controller.abort();
    clearTimeout(timer);
    if (layer.hidePopover && layer.isConnected && layer.matches(':popover-open')) layer.hidePopover();
    host.remove();
    if (window.__sxCleanup === cleanup) {
      delete window.__sxCleanup;
      delete window.__sxValidate;
    }
    if (previousFocus?.isConnected && previousFocus !== document.body) previousFocus.focus?.({ preventScroll: true });
  }
  window.__sxCleanup = cleanup;
  window.__sxValidate = token => !!pending && token === pending.token &&
    !document.hidden && host.isConnected && sameView(pending.view, measure());
  syncView();
  layer.focus({ preventScroll: true });
})();
