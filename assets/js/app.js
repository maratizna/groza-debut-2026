/* ГРОЗА · (НЕ)ОДИНОКИЕ — движок книги
   Один и тот же набор страниц живёт в двух режимах:
   spread — разворот из двух страниц с 3D-переворотом листа,
   single — по одной странице (телефон / планшет / окно поуже). */

(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;

  const PAGES = Array.isArray(window.BOOK_PAGES) ? window.BOOK_PAGES : [];
  const CHAPTERS = Array.isArray(window.BOOK_CHAPTERS) ? window.BOOK_CHAPTERS : [];
  const N = PAGES.length;
  if (!N) return;

  /* 0 — обложка, 1..LAST-1 — развороты, LAST — задняя обложка */
  const LAST = 1 + Math.max(0, (N - 2) / 2);
  const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const el = {
    app: $("app"), loader: $("loader"), loaderBar: $("loaderBar"),
    book: $("book"), spread: $("spread"), leaf: $("leaf"),
    leftFig: $("pageLeftFig"), rightFig: $("pageRightFig"),
    bleedA: $("bleedA"), bleedB: $("bleedB"),
    left: $("pageLeft"), right: $("pageRight"),
    leafFront: $("leafFront"), leafBack: $("leafBack"),
    solo: $("solo"), soloImg: $("soloImg"),
    chapter: $("chapter"), modeBtn: $("modeBtn"), menuBtn: $("menuBtn"),
    prevBtn: $("prevBtn"), nextBtn: $("nextBtn"), ticks: $("ticks"),
    folioText: $("folioText"), folioAction: $("folioAction"),
    menu: $("menu"), menuList: $("menuList"), menuClose: $("menuClose"),
    zoom: $("zoom"), zoomStage: $("zoomStage"), zoomImg: $("zoomImg"),
    zoomOut: $("zoomOut"), zoomIn: $("zoomIn"), zoomPct: $("zoomPct"), zoomClose: $("zoomClose"),
    zoomFab: $("zoomFab"), stage: $("stage"), finale: $("finale"),
    hint: $("modeHint"), hintText: $("modeHintText"),
    turnR: document.querySelector(".turnshade--right"),
    turnL: document.querySelector(".turnshade--left"),
    leafEdges: Array.from(document.querySelectorAll(".leaf__edge")),
    prevZone: $("prevZone"), nextZone: $("nextZone"), brand: $("brand")
  };

  /* вторая «полка» для одиночного режима: кроссфейд между страницами */
  const soloB = document.createElement("img");
  soloB.alt = "";
  soloB.decoding = "async";
  soloB.width = 1800;
  soloB.height = 1800;
  el.solo.appendChild(soloB);
  const SOLO = [el.soloImg, soloB];
  const BLEED = [el.bleedA, el.bleedB];
  let bleedFront = 0;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const pad = (n) => String(n).padStart(2, "0");
  /* большой файл — только для зума, на показ идёт лёгкий 1280 */ 
  const srcOf = (i) => "assets/img/" + PAGES[i].file;
  const srcSmall = (i) => "assets/img/" + (PAGES[i].s || PAGES[i].file);

  let layout = root.dataset.layout === "single" ? "single" : "spread";
  let state = 0;
  let busy = false;
  let queued = 0;
  let soloFront = 0;
  let pinned = false;
  let suppressClick = false;

  const maxState = () => (layout === "single" ? N - 1 : LAST);

  /* ---------------- изображения ---------------- */

  const preloads = new Map();
  const loadedSrc = new Set();

  /* грузим заранее и сразу декодируем: иначе первый показ картинки
     съедает кадр и переворот дёргается */
  function load(i) {
    return loadSrc(srcSmall(i));
  }

  function loadHi(i) {
    return loadSrc(srcOf(i));
  }

  function loadSrc(src) {
    if (!src) return Promise.resolve();
    let p = preloads.get(src);
    if (p) return p;
    p = new Promise((resolve) => {
      const im = new Image();
      im.decoding = "async";
      im.onload = () => {
        loadedSrc.add(src);
        (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(resolve, resolve);
      };
      im.onerror = () => resolve();
      im.src = src;
    });
    preloads.set(src, p);
    return p;
  }

  function setImg(img, idx) {
    if (idx == null || !PAGES[idx]) {
      img.removeAttribute("src");
      img.style.backgroundImage = "none";
      img.alt = "";
      img.dataset.idx = "";
      img.classList.remove("is-loaded");
      return;
    }
    const page = PAGES[idx];
    const src = srcSmall(idx);
    img.style.backgroundImage = 'url("' + page.ph + '")';
    if (img.dataset.idx === String(idx)) {
      if (loadedSrc.has(src)) img.classList.add("is-loaded");
      return;
    }
    img.dataset.idx = String(idx);
    img.alt = page.alt || "";
    img.classList.remove("is-loaded");
    img.src = src;
    /* страница уже в памяти — показываем сразу, без плавного проявления */
    if (loadedSrc.has(src) || (img.complete && img.naturalWidth)) img.classList.add("is-loaded");
  }

  [el.left, el.right, el.soloImg, soloB].forEach((img) => {
    img.addEventListener("load", () => {
      const s = img.getAttribute("src");
      if (s) loadedSrc.add(s);
      img.classList.add("is-loaded");
    });
  });

  /* ---------------- отрисовка ---------------- */

  function paintSpread(st) {
    el.book.dataset.state = String(st);
    el.book.classList.toggle("is-edge", st === 0 || st === LAST);
    if (st === 0) {
      setImg(el.left, null);
      el.leftFig.classList.add("is-empty");
      setImg(el.right, 0);
      el.rightFig.classList.remove("is-empty");
    } else if (st === LAST) {
      setImg(el.left, N - 1);
      el.leftFig.classList.remove("is-empty");
      setImg(el.right, null);
      el.rightFig.classList.add("is-empty");
    } else {
      setImg(el.left, 2 * st - 1);
      el.leftFig.classList.remove("is-empty");
      setImg(el.right, 2 * st);
      el.rightFig.classList.remove("is-empty");
    }
    el.leaf.style.visibility = "hidden";
    el.leaf.style.transform = "";
    el.spread.style.transform = "";
  }

  function paintSolo(st, dir) {
    el.book.dataset.state = String(st);
    el.book.classList.toggle("is-edge", st === 0 || st === maxState());
    const incoming = SOLO[soloFront ^ 1];
    const outgoing = SOLO[soloFront];

    setImg(incoming, st);
    paintBleed(st);

    if (!dir || REDUCED) {
      outgoing.style.opacity = "0";
      outgoing.style.transform = "none";
      incoming.style.opacity = "1";
      incoming.style.transform = "none";
      soloFront ^= 1;
      return;
    }

    incoming.style.opacity = "1";
    incoming.style.transform = "none";
    outgoing.style.opacity = "0";
    outgoing.style.transform = "none";

    const inA = incoming.animate(
      [
        { opacity: 0, transform: "translateX(" + dir * 7 + "%) scale(.992)" },
        { opacity: 1, transform: "translateX(0) scale(1)" }
      ],
      { duration: 380, easing: "cubic-bezier(.22,.61,.36,1)" }
    );
    inA.onfinish = () => inA.cancel();

    const outA = outgoing.animate(
      [
        { opacity: 1, transform: "translateX(0) scale(1)" },
        { opacity: 0, transform: "translateX(" + dir * -5 + "%) scale(.986)" }
      ],
      { duration: 300, easing: "cubic-bezier(.4,0,.6,1)" }
    );
    outA.onfinish = () => outA.cancel();

    soloFront ^= 1;
  }

  /* мягкий свет страницы на фоне — только в режиме одной страницы */
  function paintBleed(st) {
    if (layout !== "single" || !BLEED[0]) return;
    const lay = BLEED[bleedFront ^ 1];
    lay.style.backgroundImage = 'url("' + srcSmall(st) + '")';
    lay.classList.add("is-on");
    BLEED[bleedFront].classList.remove("is-on");
    bleedFront ^= 1;
  }

  /* ---------------- переворот листа ---------------- */

  async function turnTo(dir) {
    if (busy) { queued = dir; return; }
    const cur = state;
    const next = cur + dir;
    if (next < 0 || next > LAST) return;

    busy = true;
    const frontIdx = dir > 0 ? (cur === 0 ? 0 : 2 * cur) : 2 * (cur - 1);
    const backIdx = frontIdx + 1;
    const rightIdx = dir > 0 ? (next <= LAST - 1 ? 2 * next : null) : (cur <= LAST - 1 ? 2 * cur : null);
    const leftIdx = dir > 0 ? (cur >= 1 ? 2 * cur - 1 : null) : (next >= 1 ? 2 * next - 1 : null);

    /* сеть не держит переворот: если страница ещё в пути — начинаем сразу
       с blur-заглушкой, картинка подставится по мере загрузки */
    const ready = Promise.all([load(frontIdx), load(backIdx)]);
    if (!loadedSrc.has(srcSmall(frontIdx)) || !loadedSrc.has(srcSmall(backIdx))) {
      await Promise.race([ready, new Promise((r) => setTimeout(r, 90))]);
    }

    setImg(el.leafFront, frontIdx);
    setImg(el.leafBack, backIdx);

    setImg(el.right, rightIdx);
    el.rightFig.classList.toggle("is-empty", rightIdx == null);
    setImg(el.left, leftIdx);
    el.leftFig.classList.toggle("is-empty", leftIdx == null);

    const from = dir > 0 ? 0 : -180;
    const to = dir > 0 ? -180 : 0;
    el.leaf.style.visibility = "visible";
    el.leaf.style.transform = "rotateY(" + from + "deg)";
    void el.leaf.offsetWidth;

    /* на обложках сначала лист открывается или закрывается, и только потом
       книга центрируется: два движения подряд читаются спокойнее, чем
       одновременный переворот и сдвиг. Центровку делает CSS-переход --shift,
       он стартует после смены data-state в конце переворота */
    const edgeMove = cur === 0 || next === LAST;
    const dur = REDUCED ? 1 : (edgeMove ? 680 : 780);
    const leafA = el.leaf.animate(
      [{ transform: "rotateY(" + from + "deg)" }, { transform: "rotateY(" + to + "deg)" }],
      { duration: dur, easing: "cubic-bezier(.46,.02,.22,1)" }
    );

    /* у самой кромки лист виден с ребра: страница сжимается в несколько
       пикселей и начинает рябить муаром. Притеняем лист по косинусу угла
       (той же кривой, что и сам поворот), — широкая страница не темнеет
       раньше времени, а к 90° остаётся ровная тёмная кромка */
    const edgeShade = [];
    if (!REDUCED && el.leafEdges.length) {
      const frames = [];
      for (let i = 0; i <= 40; i++) {
        const p = i / 40;
        const c = Math.abs(Math.cos(p * Math.PI));
        frames.push({ offset: p, opacity: Math.max(0, Math.min(1, (0.26 - c) / 0.17)) });
      }
      el.leafEdges.forEach((node) => {
        edgeShade.push(node.animate(frames, {
          duration: dur, easing: "cubic-bezier(.46,.02,.22,1)", fill: "both"
        }));
      });
    }

    /* тень от поднимающегося листа: сначала на правой странице, потом на левой */
    const shadeIn = [[0, 0], [0.18, 0.62], [0.46, 0.34], [0.64, 0], [1, 0]];
    const shadeOut = [[0, 0], [0.42, 0], [0.64, 0.3], [0.82, 0.5], [1, 0]];
    const shades = (dir > 0
      ? [[el.turnR, shadeIn], [el.turnL, shadeOut]]
      : [[el.turnL, shadeIn], [el.turnR, shadeOut]]
    ).filter((s) => s[0]);

    const shadeAnims = REDUCED ? [] : shades.map(([node, frames]) =>
      node.animate(frames.map(([offset, opacity]) => ({ offset, opacity })), {
        duration: dur, easing: "linear", fill: "both"
      })
    );

    try {
      await leafA.finished;
    } catch (e) { /* отменено — просто дорисуем состояние */ }

    leafA.cancel();
    edgeShade.forEach((a) => { try { a.cancel(); } catch (e) {} });
    shadeAnims.forEach((a) => { try { a.cancel(); } catch (e) {} });

    state = next;
    /* смена data-state запускает CSS-переход центровки (--shift) */
    if (layout === "spread") paintSpread(next);
    sync();
    preloadAround();

    const settle = REDUCED || layout !== "spread" || !edgeMove ? 0 : 580;
    const done = () => {
      busy = false;
      if (queued) {
        const q = queued;
        queued = 0;
        step(q);
      }
    };
    if (settle) setTimeout(done, settle); else done();
  }

  function jumpTo(target, dir) {
    if (busy) return;
    busy = true;
    el.book.classList.add("is-fading");
    const reduce = REDUCED;
    /* заранее тянем страницы цели: иначе после прыжка видна blur-заглушка */
    const need = target === 0 ? [0] : target === LAST ? [N - 1] : [2 * target - 1, 2 * target];
    const ready = Promise.all(need.map(load));
    setTimeout(async () => {
      await Promise.race([ready, new Promise((r) => setTimeout(r, 520))]);
      state = target;
      /* после прыжка книга появляется уже на месте: без переезда */
      el.book.classList.add("is-snap");
      if (layout === "spread") paintSpread(target);
      else paintSolo(target, dir || 0);
      sync();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => el.book.classList.remove("is-snap"));
        el.book.classList.remove("is-fading");
        setTimeout(() => { busy = false; preloadAround(); }, reduce ? 40 : 300);
      });
    }, reduce ? 40 : 200);
  }

  function step(dir) {
    if (dir === 0) return;
    const target = clamp(state + dir, 0, maxState());
    if (target === state) return;
    if (layout === "spread" && Math.abs(target - state) === 1) {
      turnTo(dir);
      return;
    }
    if (busy) return;
    state = target;
    if (layout === "spread") {
      paintSpread(state);
      sync();
      preloadAround();
    } else {
      paintSolo(state, dir);
      sync();
      preloadAround();
    }
  }

  function goTo(target) {
    target = clamp(target, 0, maxState());
    if (target === state) return;
    const dir = target > state ? 1 : -1;
    if (layout === "spread") {
      if (Math.abs(target - state) === 1) turnTo(dir);
      else jumpTo(target, dir);
      return;
    }
    if (busy) return;
    state = target;
    paintSolo(state, dir);
    sync();
    preloadAround();
  }

  /* ---------------- хром ---------------- */

  const chapterOf = (st) => {
    const idx = layout === "single" ? st : st === 0 ? 0 : st === LAST ? N - 1 : 2 * st - 1;
    if (idx === 0) return 0;
    if (idx === N - 1) return CHAPTERS.length - 1;
    for (let i = 0; i < CHAPTERS.length; i++) {
      const c = CHAPTERS[i];
      if (c.from != null && idx >= c.from && idx <= c.to) return i;
    }
    return 0;
  };

  const chapterState = (ci) => {
    const c = CHAPTERS[ci];
    if (layout === "single") {
      if (ci === 0) return 0;
      if (ci === CHAPTERS.length - 1) return N - 1;
      return c.from;
    }
    return clamp(ci, 0, LAST);
  };

  function folioLabel() {
    if (state === 0) return "Обложка";
    if (state === maxState()) return "Задняя обложка";
    if (layout === "single") return CHAPTERS[chapterOf(state)].title + " · " + pad(state);
    return pad(2 * state - 1) + " — " + pad(2 * state);
  }

  function sync() {
    const ci = chapterOf(state);
    const ch = CHAPTERS[ci];
    el.chapter.textContent = ch ? ch.title : "";
    el.chapter.title = ch ? ch.title : "";

    el.folioText.textContent = folioLabel();

    const edge = state === 0 || state === maxState();
    el.app.classList.toggle("is-end", state === maxState());
    el.folioAction.hidden = !edge;
    if (edge) {
      el.folioAction.innerHTML = (state === 0 ? "Открыть книгу" : "В начало") +
        ' <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5"/></svg>';
    }

    el.prevBtn.disabled = state <= 0;
    el.nextBtn.disabled = state >= maxState();
    el.prevZone.disabled = el.prevBtn.disabled;
    el.nextZone.disabled = el.nextBtn.disabled;

    Array.from(el.ticks.children).forEach((t, i) => {
      const on = i === ci;
      t.classList.toggle("is-active", on);
      if (on) t.setAttribute("aria-current", "true");
      else t.removeAttribute("aria-current");
    });

    Array.from(el.menuList.children).forEach((row, i) => {
      row.classList.toggle("is-current", i === ci);
      row.setAttribute("aria-current", i === ci ? "true" : "false");
    });

    const hash = "#p" + (layout === "single" ? state + 1 : state === 0 ? 1 : state === LAST ? N : 2 * state);
    if (location.hash !== hash) {
      try { history.replaceState(null, "", hash); } catch (e) { /* file:// */ }
    }
  }

  function preloadState(st) {
    if (layout === "single") { load(st); return; }
    if (st === 0) { load(0); return; }
    if (st === LAST) { load(N - 1); return; }
    load(2 * st - 1);
    load(2 * st);
  }

  function preloadAround() {
    const list = [];
    if (layout === "spread") {
      [state - 2, state - 1, state + 1, state + 2].forEach((s) => {
        if (s < 0 || s > LAST) return;
        if (s === 0) list.push(0);
        else if (s === LAST) list.push(N - 1);
        else list.push(2 * s - 1, 2 * s);
      });
    } else {
      [state - 1, state + 1, state + 2].forEach((s) => {
        if (s >= 0 && s < N) list.push(s);
      });
    }
    list.forEach(load);
  }

  /* ---------------- режим ---------------- */

  function indexOfState(st) {
    if (layout === "single") return st;
    if (st === 0) return 0;
    if (st === LAST) return N - 1;
    return 2 * st - 1;
  }

  function stateOfIndex(idx) {
    if (layout === "single") return clamp(idx, 0, N - 1);
    if (idx === 0) return 0;
    if (idx >= N - 1) return LAST;
    return clamp(Math.ceil(idx / 2), 1, LAST - 1);
  }

  function applyLayout(next, pin) {
    if (next === layout || busy) return;
    hideHint();
    const idx = indexOfState(state);
    layout = next;
    root.dataset.layout = layout;
    el.book.dataset.state = "";
    state = stateOfIndex(idx);
    if (pin) { pinned = true; saveLayout(layout); }

    if (layout === "spread") paintSpread(state);
    else paintSolo(state, 0);

    syncModeBtn();
    sync();
    preloadAround();
  }

  function saveLayout(v) {
    try { localStorage.setItem("groza:layout", v); } catch (e) { /* приватный режим */ }
  }

  function syncModeBtn() {
    const toSingle = layout === "spread";
    el.modeBtn.setAttribute("aria-label", toSingle ? "Показать по одной странице" : "Показать разворот из двух страниц");
    el.modeBtn.title = toSingle ? "По одной странице" : "Разворот";
  }

  /* ---------------- мягкая подсказка про режим ---------------- */

  let hintTimer = 0, hintShown = false;

  function hideHint() {
    if (!el.hint) return;
    clearTimeout(hintTimer);
    el.hint.classList.remove("is-on");
    hintTimer = setTimeout(() => { el.hint.hidden = true; }, 620);
  }

  function showHint() {
    if (!el.hint || hintShown) return;
    hintShown = true;
    el.hintText.textContent = layout === "spread"
      ? "Можно листать по одной странице"
      : "Можно листать разворотами";
    const r = el.modeBtn.getBoundingClientRect();
    el.hint.style.top = Math.round(r.bottom + 12) + "px";
    el.hint.style.right = Math.max(12, Math.round(window.innerWidth - r.right - 2)) + "px";
    el.hint.hidden = false;
    requestAnimationFrame(() => el.hint.classList.add("is-on"));
    hintTimer = setTimeout(hideHint, 8200);
  }

  /* ---------------- зум ---------------- */

  const z = { open: false, s: 1, x: 0, y: 0, idx: -1, pts: new Map(), drag: false, sx: 0, sy: 0, ox: 0, oy: 0, base: 1, pd: 0 };

  function zApply() {
    el.zoomImg.style.transform = "translate(" + z.x + "px," + z.y + "px) scale(" + z.s + ")";
    el.zoomPct.textContent = Math.round(z.s * 100) + "%";
  }

  function zClamp() {
    const W = el.zoomStage.clientWidth;
    const H = el.zoomStage.clientHeight;
    const iw = el.zoomImg.naturalWidth || 1;
    const ih = el.zoomImg.naturalHeight || 1;
    const fit = Math.min(W / iw, H / ih);
    const mx = Math.max(0, (iw * fit * z.s - W) / 2);
    const my = Math.max(0, (ih * fit * z.s - H) / 2);
    z.x = clamp(z.x, -mx, mx);
    z.y = clamp(z.y, -my, my);
  }

  function zZoomTo(s2, cx, cy) {
    s2 = clamp(s2, 1, 5);
    if (Math.abs(s2 - z.s) < 0.001) return;
    const W = el.zoomStage.clientWidth;
    const H = el.zoomStage.clientHeight;
    const ratio = s2 / z.s;
    const dx = cx - W / 2;
    const dy = cy - H / 2;
    z.x = dx - (dx - z.x) * ratio;
    z.y = dy - (dy - z.y) * ratio;
    z.s = s2;
    zClamp();
    zApply();
  }

  function openZoom(idx) {
    if (idx == null || !PAGES[idx]) return;
    hideHint();
    z.idx = idx;
    z.open = true;
    z.s = layout === "single" ? 1.5 : 1;
    z.x = 0; z.y = 0;
    el.zoomImg.src = srcSmall(idx);
    el.zoomImg.alt = PAGES[idx].alt || "";
    el.zoom.hidden = false;
    el.app.classList.add("is-zoomed");
    zApply();
    /* подтягиваем полноразмер и подменяем, когда догрузится */
    loadHi(idx).then(() => {
      if (z.open && z.idx === idx) el.zoomImg.src = srcOf(idx);
    });
    el.zoomClose.focus({ preventScroll: true });
  }

  function closeZoom() {
    if (!z.open) return;
    z.open = false;
    el.zoom.hidden = true;
    el.app.classList.remove("is-zoomed");
    el.zoomFab.focus({ preventScroll: true });
  }

  function zoomCurrent() {
    if (layout === "single") return openZoom(state);
    if (state === 0) return openZoom(0);
    if (state === LAST) return openZoom(N - 1);
    openZoom(2 * state);
  }

  el.zoomFab.addEventListener("click", (e) => { e.stopPropagation(); zoomCurrent(); });
  el.zoomClose.addEventListener("click", closeZoom);
  el.zoomImg.addEventListener("load", () => { zClamp(); zApply(); });
  el.zoomOut.addEventListener("click", () => zZoomTo(z.s / 1.4, el.zoomStage.clientWidth / 2, el.zoomStage.clientHeight / 2));
  el.zoomIn.addEventListener("click", () => zZoomTo(z.s * 1.4, el.zoomStage.clientWidth / 2, el.zoomStage.clientHeight / 2));
  el.zoomPct.addEventListener("click", () => { z.s = 1; z.x = 0; z.y = 0; zApply(); });

  el.zoomStage.addEventListener("dblclick", (e) => {
    const r = el.zoomStage.getBoundingClientRect();
    if (z.s > 1.05) { z.s = 1; z.x = 0; z.y = 0; zApply(); }
    else zZoomTo(2.2, e.clientX - r.left, e.clientY - r.top);
  });

  el.zoomStage.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = el.zoomStage.getBoundingClientRect();
    zZoomTo(z.s * Math.exp(-e.deltaY * 0.0016), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  el.zoomStage.addEventListener("pointerdown", (e) => {
    el.zoomStage.setPointerCapture(e.pointerId);
    z.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (z.pts.size === 1) {
      z.drag = true;
      z.sx = e.clientX; z.sy = e.clientY;
      z.ox = z.x; z.oy = z.y;
      el.zoomStage.classList.add("is-dragging");
    } else if (z.pts.size === 2) {
      z.drag = false;
      const p = Array.from(z.pts.values());
      z.pd = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      z.base = z.s;
    }
  });

  el.zoomStage.addEventListener("pointermove", (e) => {
    if (!z.pts.has(e.pointerId)) return;
    z.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = Array.from(z.pts.values());
    if (pts.length >= 2) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (z.pd > 0) {
        const r = el.zoomStage.getBoundingClientRect();
        const mx = (pts[0].x + pts[1].x) / 2 - r.left;
        const my = (pts[0].y + pts[1].y) / 2 - r.top;
        zZoomTo(z.base * (d / z.pd), mx, my);
      }
      return;
    }
    if (z.drag && z.s > 1.02) {
      z.x = z.ox + (e.clientX - z.sx);
      z.y = z.oy + (e.clientY - z.sy);
      zClamp();
      zApply();
    }
  });

  const endPointer = (e) => {
    z.pts.delete(e.pointerId);
    if (z.pts.size === 0) {
      z.drag = false;
      el.zoomStage.classList.remove("is-dragging");
    } else if (z.pts.size === 1) {
      const p = Array.from(z.pts.values())[0];
      z.drag = true;
      z.sx = p.x; z.sy = p.y; z.ox = z.x; z.oy = z.y;
    }
  };
  el.zoomStage.addEventListener("pointerup", endPointer);
  el.zoomStage.addEventListener("pointercancel", endPointer);

  /* ---------------- меню ---------------- */

  let menuOpen = false;

  function buildMenu() {
    el.menuList.innerHTML = "";
    CHAPTERS.forEach((c, i) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "menu__row";
      b.innerHTML =
        '<span class="menu__num">' + pad(i + 1) + '</span>' +
        '<span class="menu__title">' + c.title + '</span>' +
        '<span class="menu__pages">' + (c.from != null ? pad(c.from) + " — " + pad(c.to) : (c.kind === "cover" ? "обложка" : "конец")) + '</span>';
      const pre = () => preloadState(chapterState(i));
      b.addEventListener("click", () => { closeMenu(); goTo(chapterState(i)); });
      b.addEventListener("pointerenter", pre);
      li.appendChild(b);
      el.menuList.appendChild(li);

      const t = document.createElement("button");
      t.type = "button";
      t.className = "tick";
      t.setAttribute("aria-label", c.title);
      t.title = c.title;
      t.addEventListener("click", () => goTo(chapterState(i)));
      t.addEventListener("pointerenter", pre);
      el.ticks.appendChild(t);
    });
  }

  function openMenu() {
    if (menuOpen) return;
    hideHint();
    menuOpen = true;
    el.menu.hidden = false;
    el.app.classList.add("is-menu");
    el.menuBtn.setAttribute("aria-expanded", "true");
    el.menuClose.focus({ preventScroll: true });
  }

  function closeMenu() {
    if (!menuOpen) return;
    menuOpen = false;
    el.menu.hidden = true;
    el.app.classList.remove("is-menu");
    el.menuBtn.setAttribute("aria-expanded", "false");
    el.menuBtn.focus({ preventScroll: true });
  }

  el.menuBtn.addEventListener("click", () => (menuOpen ? closeMenu() : openMenu()));
  el.menuClose.addEventListener("click", closeMenu);
  el.menu.addEventListener("click", (e) => { if (e.target === el.menu) closeMenu(); });

  /* ---------------- навигация мышью / пальцем ---------------- */

  el.prevBtn.addEventListener("click", () => step(-1));
  el.nextBtn.addEventListener("click", () => step(1));
  el.prevZone.addEventListener("click", () => step(-1));
  el.nextZone.addEventListener("click", () => step(1));
  el.folioAction.addEventListener("click", () => (state === 0 ? step(1) : goTo(0)));
  el.brand.addEventListener("click", (e) => { e.preventDefault(); goTo(0); });

  el.stage.addEventListener("click", (e) => {
    if (suppressClick) { suppressClick = false; return; }
    if (menuOpen || z.open) return;
    const page = e.target.closest(".page");
    if (page && !page.classList.contains("is-empty")) {
      if (busy) return;
      const idx = page === el.leftFig ? (state === 0 ? null : 2 * state - 1) : (state === LAST ? null : 2 * state);
      openZoom(idx);
      return;
    }
    if (e.target.closest(".solo")) {
      if (!busy) openZoom(state);
      return;
    }
    if (e.target.closest(".zoomfab") || e.target.closest("button") || e.target.closest("a")) return;
    const r = el.book.getBoundingClientRect();
    if (e.clientX < r.left) step(-1);
    else if (e.clientX > r.right) step(1);
  });

  let wheelAcc = 0;
  let wheelLock = 0;
  el.stage.addEventListener("wheel", (e) => {
    if (z.open || menuOpen) return;
    const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const now = performance.now();
    if (now < wheelLock) return;
    wheelAcc += d;
    if (Math.abs(wheelAcc) < 64) return;
    const dir = wheelAcc > 0 ? 1 : -1;
    wheelAcc = 0;
    wheelLock = now + 560;
    step(dir);
  }, { passive: true });

  let downX = 0, downY = 0, tracking = false;
  el.stage.addEventListener("pointerdown", (e) => {
    if (z.open || menuOpen) return;
    tracking = true;
    downX = e.clientX;
    downY = e.clientY;
  });
  window.addEventListener("pointerup", (e) => {
    if (!tracking) return;
    tracking = false;
    if (z.open || menuOpen) return;
    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.1) return;
    suppressClick = true;
    step(dx < 0 ? 1 : -1);
    setTimeout(() => { suppressClick = false; }, 320);
  });

  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;

    if (z.open) {
      if (k === "Escape") { closeZoom(); return; }
      if (k === "+" || k === "=") { e.preventDefault(); zZoomTo(z.s * 1.35, el.zoomStage.clientWidth / 2, el.zoomStage.clientHeight / 2); return; }
      if (k === "-" || k === "_") { e.preventDefault(); zZoomTo(z.s / 1.35, el.zoomStage.clientWidth / 2, el.zoomStage.clientHeight / 2); return; }
      if (k === "0") { e.preventDefault(); z.s = 1; z.x = 0; z.y = 0; zApply(); return; }
      if (k === "ArrowLeft" || k === "ArrowRight" || k === "ArrowUp" || k === "ArrowDown") {
        if (z.s <= 1.02) return;
        e.preventDefault();
        const dx = k === "ArrowLeft" ? 46 : k === "ArrowRight" ? -46 : 0;
        const dy = k === "ArrowUp" ? 46 : k === "ArrowDown" ? -46 : 0;
        z.x += dx; z.y += dy; zClamp(); zApply();
        return;
      }
      return;
    }

    if (k === "Escape") {
      if (menuOpen) { closeMenu(); return; }
      return;
    }

    if (k === "ArrowRight" || k === "PageDown" || k === " ") { e.preventDefault(); step(1); return; }
    if (k === "ArrowLeft" || k === "PageUp") { e.preventDefault(); step(-1); return; }
    if (k === "Home") { e.preventDefault(); goTo(0); return; }
    if (k === "End") { e.preventDefault(); goTo(maxState()); return; }
    if (k === "z" || k === "Z" || k === "я" || k === "Я") { e.preventDefault(); zoomCurrent(); return; }
    if (k === "m" || k === "M" || k === "ь" || k === "Ь") { e.preventDefault(); menuOpen ? closeMenu() : openMenu(); return; }
  });

  /* ---------------- смена режима и ресайз ---------------- */

  el.modeBtn.addEventListener("click", () => {
    applyLayout(layout === "spread" ? "single" : "spread", true);
  });

  el.hint.addEventListener("click", () => {
    hideHint();
    applyLayout(layout === "spread" ? "single" : "spread", true);
  });

  const wide = window.matchMedia("(min-width: 900px) and (min-height: 520px) and (orientation: landscape)");
  const onWide = (e) => {
    if (pinned) return;
    if (busy) return;
    applyLayout(e.matches ? "spread" : "single", false);
  };
  if (wide.addEventListener) wide.addEventListener("change", onWide);
  else if (wide.addListener) wide.addListener(onWide);

  window.addEventListener("hashchange", () => {
    if (busy) return;
    const st = stateForHash(location.hash);
    if (st !== state) goTo(st);
  });

  function stateForHash(h) {
    const m = /^#p(\d{1,2})$/.exec(h || "");
    if (!m) return 0;
    const idx = clamp(parseInt(m[1], 10) - 1, 0, N - 1);
    if (layout === "single") return idx;
    if (idx === 0) return 0;
    if (idx >= N - 1) return LAST;
    return clamp(Math.ceil(idx / 2), 1, LAST - 1);
  }

  /* ---------------- старт ---------------- */

  function boot() {
    buildMenu();
    syncModeBtn();

    const q = /[?&]p=(\d{1,2})/.exec(location.search);
    state = stateForHash(location.hash || (q ? "#p" + q[1] : ""));
    if (layout === "spread") paintSpread(state);
    else paintSolo(state, 0);
    sync();

    const fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    const first = layout === "spread" ? [0, 1, 2] : [state, state + 1].filter((i) => i >= 0 && i < N);
    let done = 0;
    first.forEach((i) => load(i).then(() => {
      done++;
      el.loaderBar.style.width = Math.round((done / first.length) * 100) + "%";
    }));

    // не держим заставку дольше разумного: на медленной сети показываем книгу
    // с blur-заглушками, а картинки продолжают догружаться
    const cap = new Promise((res) => setTimeout(res, 1400));

    Promise.race([Promise.all([fonts, Promise.all(first.map(load))]), cap]).then(() => {
      el.loaderBar.style.width = "100%";
      setTimeout(() => {
        root.dataset.screen = "ready";
        el.app.dataset.screen = "ready";
        el.loader.classList.add("is-done");
        setTimeout(() => { el.loader.style.display = "none"; }, 900);
        preloadAround();
        /* через 10 секунд — мягкая подсказка, что режим можно сменить */
        setTimeout(showHint, 10000);
        setTimeout(() => {
          for (let i = 0; i < N; i++) load(i);
          /* постер футажа в конце книги: без этого карточка «прыгает» */
          loadSrc("assets/img/footage.webp");
        }, 1400);
      }, REDUCED ? 60 : 240);
    });
  }

  boot();
})();
