(() => {
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pad = (n) => String(n).padStart(2, "0");
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /**
   * One slider = a [data-slider] root containing a .track with link items.
   * data-slider="center": active item sits in the middle, neighbours shrink + dim (projects).
   * data-slider="start":  items align left, several are visible, no scaling (tools).
   */
  function initSlider(root) {
    const track = root.querySelector(".track");
    if (!track) return;
    const center = root.dataset.slider === "center";
    const items = [...track.children].filter((el) => el.tagName === "A");
    if (!items.length) return;
    const imgs = items.map((el) => el.querySelector("img"));
    const medias = items.map((el) => el.querySelector("img")?.parentElement);
    const currentEl = root.querySelector(".js-current");
    const totalEl = root.querySelector(".js-total");
    const fill = root.querySelector(".js-fill");
    const ticksEl = root.querySelector(".timeline-ticks");
    const prevBtn = root.querySelector('.nav-btn[data-dir="-1"]');
    const nextBtn = root.querySelector('.nav-btn[data-dir="1"]');

    let anchors = []; // scroll position at which each item is "active"
    let centers = [];
    let step = 1;
    let active = -1;
    let ticking = false;

    if (totalEl) totalEl.textContent = pad(items.length);
    root.style.setProperty("--n", items.length);

    const ticks = ticksEl
      ? items.map((item, i) => {
          const li = document.createElement("li");
          const btn = document.createElement("button");
          btn.type = "button";
          btn.textContent = item.dataset.date || pad(i + 1);
          btn.setAttribute("aria-label", `${i + 1}: ${item.querySelector("h2, h3")?.textContent ?? ""}`);
          btn.addEventListener("click", () => goTo(i));
          li.append(btn);
          ticksEl.append(li);
          return li;
        })
      : [];

    /* measuring happens only on resize, never per frame */
    function measure() {
      const padLeft = parseFloat(getComputedStyle(track).scrollPaddingLeft) || 0;
      centers = items.map((el) => el.offsetLeft + el.offsetWidth / 2);
      anchors = items.map((el, i) => (center ? centers[i] - track.clientWidth / 2 : el.offsetLeft - padLeft));
      step = items.length > 1 ? centers[1] - centers[0] : 1;
      render();
    }

    function render() {
      ticking = false;
      const x = track.scrollLeft;
      const mid = x + track.clientWidth / 2;
      for (let i = 0; i < items.length; i++) {
        const p = clamp((centers[i] - mid) / step, -2, 2);
        if (center) {
          const k = Math.min(Math.abs(p), 1);
          items[i].style.transform = `scale(${(1 - k * 0.1).toFixed(4)})`;
          items[i].style.setProperty("--k", k.toFixed(3));
        }
        if (!reduceMotion && imgs[i]) imgs[i].style.transform = `translate3d(${(p * (center ? -9 : -6)).toFixed(2)}%,0,0)`;
      }
      const max = track.scrollWidth - track.clientWidth;
      let idx = clamp(Math.round((x - anchors[0]) / step), 0, items.length - 1);
      if (!center && x >= max - 2) idx = items.length - 1;
      const progress = center
        ? (mid - centers[0]) / Math.max(1, centers[items.length - 1] - centers[0])
        : x / Math.max(1, max);
      if (fill) fill.style.setProperty("--progress", clamp(progress, 0, 1).toFixed(4));
      if (prevBtn) prevBtn.disabled = x <= 2;
      if (nextBtn) nextBtn.disabled = x >= max - 2;
      if (idx !== active) setActive(idx);
    }

    function setActive(idx) {
      if (active > -1) {
        items[active].classList.remove("is-active");
        ticks[active]?.classList.remove("is-active");
        resetHover(active);
      }
      active = idx;
      items[idx].classList.add("is-active");
      ticks[idx]?.classList.add("is-active");
      if (currentEl) currentEl.textContent = pad(idx + 1);
    }

    function resetHover(i) {
      medias[i]?.style.removeProperty("--mx");
      medias[i]?.style.removeProperty("--my");
    }

    const schedule = () => {
      if (!ticking) { ticking = true; requestAnimationFrame(render); }
    };

    function goTo(i) {
      i = clamp(i, 0, items.length - 1);
      track.scrollTo({ left: anchors[i], behavior: reduceMotion ? "auto" : "smooth" });
    }

    // step relative to the real scroll position, so "start" mode never gets stuck
    // on items that can't reach the left edge near the end of the track
    function goBy(dir) {
      if (center) return goTo(active + dir);
      const x = track.scrollLeft;
      const i = dir > 0 ? anchors.findIndex((a) => a > x + 2) : anchors.findLastIndex((a) => a < x - 2);
      if (i > -1) goTo(i);
    }

    track.addEventListener("scroll", schedule, { passive: true });
    new ResizeObserver(measure).observe(track);
    prevBtn?.addEventListener("click", () => goBy(-1));
    nextBtn?.addEventListener("click", () => goBy(1));

    track.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { e.preventDefault(); goBy(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); goBy(-1); }
    });

    /* click: in center mode a side card comes to the middle instead of opening */
    let suppressClick = false;
    track.addEventListener("click", (e) => {
      if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; return; }
      if (!center) return;
      const i = items.indexOf(e.target.closest("a"));
      if (i > -1 && i !== active) { e.preventDefault(); goTo(i); }
    }, true);

    /* mouse drag (touch + trackpad use native scrolling) */
    let drag = null;

    track.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      drag = { x: e.clientX, start: track.scrollLeft, lastX: e.clientX, lastT: e.timeStamp, v: 0, moved: false, id: e.pointerId };
    });

    track.addEventListener("pointermove", (e) => {
      if (drag && e.pointerId === drag.id) {
        const dx = e.clientX - drag.x;
        if (!drag.moved && Math.abs(dx) > 4) {
          drag.moved = true;
          track.setPointerCapture(e.pointerId);
          track.classList.add("is-dragging");
        }
        if (drag.moved) {
          track.scrollLeft = drag.start - dx;
          const dt = e.timeStamp - drag.lastT;
          if (dt > 0) drag.v = 0.8 * ((e.clientX - drag.lastX) / dt) + 0.2 * drag.v;
          drag.lastX = e.clientX;
          drag.lastT = e.timeStamp;
        }
        return;
      }
      // subtle hover shift of the image under the mouse
      if (e.pointerType !== "mouse" || reduceMotion) return;
      const i = items.indexOf(e.target.closest("a"));
      if (i < 0 || (center && i !== active) || !medias[i]) return;
      const r = items[i].getBoundingClientRect();
      medias[i].style.setProperty("--mx", `${((e.clientX - r.left) / r.width - 0.5) * -14}px`);
      medias[i].style.setProperty("--my", `${((e.clientY - r.top) / r.height - 0.5) * -10}px`);
    });

    track.addEventListener("pointerout", (e) => {
      const a = e.target.closest?.("a");
      if (a && !a.contains(e.relatedTarget)) resetHover(items.indexOf(a));
    });

    const endDrag = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      if (!d.moved) return;
      suppressClick = true;
      setTimeout(() => (suppressClick = false), 0);
      // fling: project the release velocity forward, then snap
      const recent = e.timeStamp - d.lastT < 80 ? d.v : 0;
      const projected = track.scrollLeft - recent * 180;
      const target = clamp(Math.round((projected - anchors[0]) / step), active - 2, active + 2);
      goTo(target);
      const release = () => track.classList.remove("is-dragging");
      if ("onscrollend" in window) track.addEventListener("scrollend", release, { once: true });
      setTimeout(release, 700);
    };
    track.addEventListener("pointerup", endDrag);
    track.addEventListener("pointercancel", endDrag);
    track.addEventListener("dragstart", (e) => e.preventDefault());

    measure();
  }

  document.querySelectorAll("[data-slider]").forEach(initSlider);
})();
