/* Fullscreen image viewer: wheel / pinch to zoom, drag to pan, double-click to toggle zoom. */
(function () {
  let el, img, state, pointers;

  function build() {
    el = document.createElement('div');
    el.className = 'lightbox';
    el.innerHTML = `
      <img alt="">
      <div class="lb-bar">
        <button data-act="out" title="Zoom out">−</button>
        <span class="lb-zoom">100%</span>
        <button data-act="in" title="Zoom in">+</button>
        <button data-act="reset" title="Fit">Fit</button>
        <button data-act="close" title="Close (Esc)">✕</button>
      </div>`;
    img = el.querySelector('img');
    document.body.appendChild(el);

    el.addEventListener('click', e => {
      const act = e.target.dataset && e.target.dataset.act;
      if (act === 'close') close();
      else if (act === 'in') zoomAt(1.25);
      else if (act === 'out') zoomAt(0.8);
      else if (act === 'reset') reset();
      else if (e.target === el && !state.moved) close();
    });

    el.addEventListener('wheel', e => {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    }, { passive: false });

    img.addEventListener('dblclick', e => {
      if (state.scale > 1.01) reset(); else zoomAt(2.5, e.clientX, e.clientY);
    });

    el.addEventListener('pointerdown', e => {
      if (e.target.closest('.lb-bar')) return;
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      state.moved = false;
      if (pointers.size === 2) state.pinchDist = dist();
    });
    el.addEventListener('pointermove', e => {
      if (!pointers.has(e.pointerId)) return;
      const prev = pointers.get(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const d = dist();
        const c = center();
        if (state.pinchDist) zoomAt(d / state.pinchDist, c.x, c.y);
        state.pinchDist = d;
        state.moved = true;
      } else if (pointers.size === 1) {
        const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) state.moved = true;
        state.x += dx; state.y += dy;
        apply();
      }
    });
    const up = e => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) state.pinchDist = 0;
      // let the click handler see `moved`, then clear it
      setTimeout(() => { if (!pointers.size) state.moved = false; }, 0);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);

    document.addEventListener('keydown', e => {
      if (!el.classList.contains('open')) return;
      if (e.key === 'Escape') close();
      else if (e.key === '+' || e.key === '=') zoomAt(1.25);
      else if (e.key === '-') zoomAt(0.8);
      else if (e.key === '0') reset();
    });
  }

  const dist = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const center = () => { const [a, b] = [...pointers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };

  function zoomAt(factor, cx = innerWidth / 2, cy = innerHeight / 2) {
    const next = Math.min(20, Math.max(0.2, state.scale * factor));
    const f = next / state.scale;
    // keep the point under the cursor fixed (image is centred in the viewport)
    const ox = cx - innerWidth / 2, oy = cy - innerHeight / 2;
    state.x = ox - (ox - state.x) * f;
    state.y = oy - (oy - state.y) * f;
    state.scale = next;
    apply();
  }

  function reset() { state.scale = 1; state.x = 0; state.y = 0; apply(); }

  function apply() {
    img.style.transform = `translate(-50%, -50%) translate(${state.x}px, ${state.y}px) scale(${state.scale})`;
    el.querySelector('.lb-zoom').textContent = Math.round(state.scale * 100) + '%';
  }

  function open(src, alt) {
    if (!el) build();
    state = { scale: 1, x: 0, y: 0, moved: false, pinchDist: 0 };
    pointers = new Map();
    img.src = src;
    img.alt = alt || '';
    apply();
    el.classList.add('open');
  }

  function close() { el.classList.remove('open'); img.removeAttribute('src'); }

  window.Lightbox = { open, close, isOpen: () => !!el && el.classList.contains('open') };
})();
