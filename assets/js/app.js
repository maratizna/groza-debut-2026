/* ГРОЗА · (НЕ)ОДИНОКИЕ — логика книги.
   Две подачи одной и той же книги:
   spread — разворот на две страницы с 3D-переворотом листа (настольные браузеры);
   page   — горизонтальная лента по одной странице со scroll-snap (телефоны). */

(function () {
  "use strict";

  var doc = document;
  var $ = function (sel) { return doc.querySelector(sel); };

  var pages = window.BOOK_PAGES || [];
  var chapters = window.BOOK_CHAPTERS || [];
  var LAST = pages.length ? pages.length - 1 : 15;
  var LAST_SPREAD = 8;

  var app = $("#app");
  var loader = $("#loader");
  var loaderBar = $("#loaderBar");
  var brand = $("#brand");
  var chapterEl = $("#chapter");
  var menuBtn = $("#menuBtn");
  var stage = $("#stage");
  var book = $("#book");
  var spread = $("#spread");
  var pageLeft = $("#pageLeft");
  var pageRight = $("#pageRight");
  var solo = $("#solo");
  var soloImg = $("#soloImg");
  var folioText = $("#folioText");
  var folioAction = $("#folioAction");
  var leaf = $("#leaf");
  var leafFront = $("#leafFront");
  var leafBack = $("#leafBack");
  var rail = $("#rail");
  var prevZone = $("#prevZone");
  var nextZone = $("#nextZone");
  var prevBtn = $("#prevBtn");
  var nextBtn = $("#nextBtn");
  var ticksEl = $("#ticks");
  var folioEl = $("#folio");
  var hint = $("#hint");
  var menu = $("#menu");
  var menuList = $("#menuList");
  var menuClose = $("#menuClose");

  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  var reduced = motionQuery.matches;
  var TURN = reduced ? 1 : 950;
  var SLIDE = reduced ? 1 : 470;
  var EASE_TURN = "cubic-bezier(.46,.03,.3,1)";
  var EASE_SLIDE = "cubic-bezier(.32,.72,.28,1)";

  var mode = doc.documentElement.getAttribute("data-mode") === "page" ? "page" : "spread";
  var state = 0;
  var page = 0;
  var busy = false;
  var started = false;
  var bootAt = performance.now();

  var ICON_ARROW = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
  var ICON_RESTART = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5"/></svg>';

  /* ---------- картинки: blur-up ---------- */

  var IMG_BASE = "assets/img/";
  var preloaded = new Map();
  var tokenSeq = 0;

  function preload(i) {
    if (!pages[i]) return Promise.resolve(false);
    if (preloaded.has(i)) return preloaded.get(i);
    var promise = new Promise(function (resolve) {
      var im = new Image();
      im.onload = function () { resolve(true); };
      im.onerror = function () { resolve(false); };
      im.src = IMG_BASE + pages[i].file;
    });
    preloaded.set(i, promise);
    return promise;
  }

  function assign(img, i) {
    if (!img || i == null || !pages[i]) return;
    var key = String(i);
    if (img.dataset.page === key) return;
    var data = pages[i];
    var token = String(++tokenSeq);
    img.dataset.page = key;
    img.dataset.token = token;
    img.alt = data.alt || "";

    var holder = img.parentElement;
    if (holder) {
      holder.style.backgroundImage = 'url("' + data.ph + '")';
      holder.style.backgroundSize = "cover";
      holder.style.backgroundPosition = "center";
    }

    img.classList.remove("is-loaded");
    img.src = IMG_BASE + data.file;

    var reveal = function () {
      if (img.dataset.token === token) img.classList.add("is-loaded");
    };
    if (img.complete && img.naturalWidth) reveal();
    else img.addEventListener("load", reveal, { once: true });
  }

  /* ---------- базовые сцены ---------- */

  function setPageImg(img, i) {
    var fig = img.parentElement;
    if (i == null || !pages[i]) {
      fig.style.visibility = "hidden";
      return;
    }
    fig.style.visibility = "";
    assign(img, i);
  }

  function showSpread(left, right) {
    solo.style.display = "none";
    spread.style.display = "flex";
    setPageImg(pageLeft, left);
    setPageImg(pageRight, right);
  }

  function showSolo(i) {
    spread.style.display = "none";
    solo.style.display = "block";
    solo.classList.toggle("is-cover", i === 0);
    solo.classList.toggle("is-back", i === LAST);
    assign(soloImg, i);
  }

  function applyState(s) {
    leaf.style.visibility = "hidden";
    book.style.transform = "";
    if (s <= 0) showSolo(0);
    else if (s >= LAST_SPREAD) showSolo(LAST);
    else showSpread(2 * s - 1, 2 * s);
  }

  function stateFromPage(p) {
    if (p <= 0) return 0;
    if (p >= LAST) return LAST_SPREAD;
    return Math.ceil(p / 2);
  }

  function pageFromState(s) {
    if (s <= 0) return 0;
    if (s >= LAST_SPREAD) return LAST;
    return 2 * s - 1;
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function animate(el, from, to, duration, easing) {
    el.style.transform = from;
    if (duration <= 1) {
      el.style.transform = to;
      return Promise.resolve();
    }
    var anim = el.animate(
      [{ transform: from }, { transform: to }],
      { duration: duration, easing: easing || EASE_TURN, fill: "forwards" }
    );
    return anim.finished.catch(function () {}).then(function () {
      anim.cancel();
      el.style.transform = to;
    });
  }

  /* ---------- обложки: книга «встаёт» по центру при открытии ---------- */

  async function animateCover(opening) {
    var bookFrom = opening ? "translateX(-25%)" : "translateX(0)";
    var bookTo = opening ? "translateX(0)" : "translateX(-25%)";
    var leafFrom = opening ? "rotateY(0deg)" : "rotateY(-180deg)";
    var leafTo = opening ? "rotateY(-180deg)" : "rotateY(0deg)";

    book.style.transform = bookFrom;
    leaf.style.transform = leafFrom;

    if (TURN <= 1) {
      book.style.transform = bookTo;
      leaf.style.transform = leafTo;
      return;
    }

    var bookAnim = book.animate(
      [{ transform: bookFrom }, { transform: bookTo }],
      { duration: TURN, easing: EASE_TURN, fill: "forwards" }
    );
    var leafAnim = leaf.animate(
      [{ transform: leafFrom }, { transform: leafTo }],
      { duration: TURN, easing: EASE_TURN, fill: "forwards" }
    );

    await Promise.all([
      bookAnim.finished.catch(function () {}),
      leafAnim.finished.catch(function () {})
    ]);

    bookAnim.cancel();
    leafAnim.cancel();
    book.style.transform = bookTo;
    leaf.style.transform = leafTo;
  }

  async function openFrontCover() {
    solo.style.display = "none";
    showSpread(null, 2);
    assign(leafFront, 0);
    assign(leafBack, 1);
    leaf.style.visibility = "visible";

    await animateCover(true);

    showSpread(1, 2);
    leaf.style.visibility = "hidden";
    book.style.transform = "";
    state = 1;
    chrome();
    writeHash(pageFromState(1));
  }

  async function closeFrontCover() {
    showSpread(null, 2);
    assign(leafFront, 0);
    assign(leafBack, 1);
    leaf.style.visibility = "visible";

    await animateCover(false);

    showSolo(0);
    book.style.transform = "";
    leaf.style.visibility = "hidden";
    state = 0;
    chrome();
    writeHash(0);
  }

  /* ---------- перелистывание ---------- */

  async function stepForward() {
    if (busy || state >= LAST_SPREAD) return;
    busy = true;
    var from = state;
    var to = from + 1;

    if (from === 0) {
      await openFrontCover();
    } else if (from === LAST_SPREAD - 1) {
      await closeBook();
    } else {
      var curLeft = 2 * from - 1;
      var curRight = 2 * from;
      var nextLeft = 2 * to - 1;
      var nextRight = 2 * to;

      showSpread(curLeft, nextRight);
      assign(leafFront, curRight);
      assign(leafBack, nextLeft);
      leaf.style.transform = "rotateY(0deg)";
      leaf.style.visibility = "visible";

      await animate(leaf, "rotateY(0deg)", "rotateY(-180deg)", TURN);

      showSpread(nextLeft, nextRight);
      leaf.style.visibility = "hidden";
      state = to;
      chrome();
      writeHash(pageFromState(to));
    }

    busy = false;
  }

  async function stepBackward() {
    if (busy || state <= 0) return;
    busy = true;
    var from = state;
    var to = from - 1;

    if (from === LAST_SPREAD) {
      await openBackCover();
    } else if (from === 1) {
      await closeFrontCover();
    } else {
      var destLeft = to === 0 ? null : 2 * to - 1;
      var destRight = to === 0 ? 0 : 2 * to;
      var curLeft = 2 * from - 1;
      var curRight = 2 * from;

      showSpread(destLeft, curRight);
      assign(leafFront, destRight);
      assign(leafBack, curLeft);
      leaf.style.transform = "rotateY(-180deg)";
      leaf.style.visibility = "visible";

      await animate(leaf, "rotateY(-180deg)", "rotateY(0deg)", TURN);

      if (to === 0) showSolo(0);
      else showSpread(destLeft, destRight);
      leaf.style.visibility = "hidden";
      state = to;
      chrome();
      writeHash(pageFromState(to));
    }

    busy = false;
  }

  async function closeBook() {
    var leftPage = 2 * (LAST_SPREAD - 1) - 1;
    var lastPage = LAST - 1;
    showSpread(leftPage, null);
    assign(leafFront, lastPage);
    assign(leafBack, LAST);
    leaf.style.transform = "rotateY(0deg)";
    leaf.style.visibility = "visible";

    await animate(leaf, "rotateY(0deg)", "rotateY(-180deg)", TURN);

    spread.style.display = "none";
    await animate(
      leaf,
      "rotateY(-180deg)",
      "translateX(50%) rotateY(-180deg)",
      SLIDE,
      EASE_SLIDE
    );

    showSolo(LAST);
    leaf.style.visibility = "hidden";
    state = LAST_SPREAD;
    chrome();
    writeHash(LAST);
  }

  async function openBackCover() {
    var leftPage = 2 * (LAST_SPREAD - 1) - 1;
    var lastPage = LAST - 1;

    showSolo(LAST);
    assign(leafFront, lastPage);
    assign(leafBack, LAST);
    leaf.style.transform = "translateX(50%) rotateY(-180deg)";
    leaf.style.visibility = "visible";
    solo.style.display = "none";

    showSpread(leftPage, null);
    pageLeft.parentElement.style.visibility = "hidden";

    await animate(
      leaf,
      "translateX(50%) rotateY(-180deg)",
      "rotateY(-180deg)",
      SLIDE,
      EASE_SLIDE
    );

    pageLeft.parentElement.style.visibility = "";
    await animate(leaf, "rotateY(-180deg)", "rotateY(0deg)", TURN);

    showSpread(leftPage, lastPage);
    leaf.style.visibility = "hidden";
    state = LAST_SPREAD - 1;
    chrome();
    writeHash(pageFromState(state));
  }

  async function goToState(target) {
    if (!started || busy) return;
    target = Math.max(0, Math.min(LAST_SPREAD, target));
    if (target === state) return;

    if (target === state + 1) { await stepForward(); return; }
    if (target === state - 1) { await stepBackward(); return; }

    busy = true;
    book.classList.add("is-fading");
    await wait(reduced ? 0 : 180);
    state = target;
    applyState(state);
    chrome();
    writeHash(pageFromState(state));
    book.classList.remove("is-fading");
    await wait(reduced ? 0 : 220);
    busy = false;
  }

  function next() {
    if (!started || busy) return;
    hideHint();
    if (mode === "spread") stepForward();
    else scrollToPage(page + 1, true);
  }

  function prev() {
    if (!started || busy) return;
    hideHint();
    if (mode === "spread") stepBackward();
    else scrollToPage(page - 1, true);
  }

  function home() {
    if (!started || busy) return;
    hideHint();
    if (mode === "spread") goToState(0);
    else scrollToPage(0, true);
  }

  /* ---------- мобильная лента ---------- */

  var railBuilt = false;

  function buildRail() {
    if (railBuilt || !pages.length) return;
    railBuilt = true;
    pages.forEach(function (data, i) {
      var slide = doc.createElement("figure");
      slide.className = "rail__slide";
      slide.dataset.page = String(i);

      var frame = doc.createElement("div");
      frame.className = "slide__frame";

      var img = doc.createElement("img");
      img.width = 1500;
      img.height = 1500;
      img.decoding = "async";
      img.loading = i < 3 ? "eager" : "lazy";
      assign(img, i);

      frame.appendChild(img);

      slide.appendChild(frame);
      rail.appendChild(slide);
    });
  }

  function scrollToPage(i, smooth) {
    if (!started && !railBuilt) return;
    i = Math.max(0, Math.min(LAST, i));
    page = i;
    rail.scrollTo({
      left: i * rail.clientWidth,
      behavior: smooth && !reduced ? "smooth" : "auto"
    });
    chrome();
    writeHash(i);
    warmAround(i);
  }

  function pageFromScroll() {
    return Math.round(rail.scrollLeft / Math.max(1, rail.clientWidth));
  }

  function alignRail() {
    rail.scrollLeft = page * rail.clientWidth;
  }

  function onRailScroll() {
    if (mode !== "page") return;
    var p = Math.max(0, Math.min(LAST, pageFromScroll()));
    if (p === page) return;
    page = p;
    chrome();
    writeHash(p);
    warmAround(p);
  }

  function warmAround(p) {
    if (mode !== "page") return;
    [p - 1, p + 1, p + 2].forEach(function (i) {
      if (i >= 0 && i <= LAST) preload(i);
    });
  }

  /* ---------- интерфейс ---------- */

  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function chapterIndex() {
    return mode === "spread" ? state : stateFromPage(page);
  }

  function chrome() {
    var ci = chapterIndex();
    var chapter = chapters[ci] || {};
    var atStart = mode === "spread" ? state === 0 : page === 0;
    var atEnd = mode === "spread" ? state === LAST_SPREAD : page === LAST;

    var chapterLabel = ci > 0 && ci < LAST_SPREAD ? (chapter.title || "") : "";
    chapterEl.textContent = chapterLabel;
    chapterEl.hidden = !chapterLabel;

    var menuRows = menuList.querySelectorAll(".menu__row");
    for (var m = 0; m < menuRows.length; m++) {
      menuRows[m].classList.toggle("is-current", m === ci);
    }

    var onCover = mode === "spread" ? state === 0 : page === 0;
    var onBack = mode === "spread" ? state === LAST_SPREAD : page === LAST;

    if (onCover || onBack) {
      folioText.hidden = true;
      folioAction.hidden = false;
      var label = onCover ? "Открыть книгу" : "Начать сначала";
      if (folioAction.dataset.label !== label) {
        folioAction.dataset.label = label;
        folioAction.innerHTML = "<span>" + label + "</span>" + (onCover ? ICON_ARROW : ICON_RESTART);
      }
    } else {
      folioAction.hidden = true;
      folioText.hidden = false;
      if (mode === "spread") {
        folioText.textContent = "Стр. " + pad(2 * state - 1) + "–" + pad(2 * state);
      } else {
        folioText.textContent = "Стр. " + pad(page) + (chapter.title ? " · " + chapter.title : "");
      }
    }

    prevBtn.disabled = atStart;
    nextBtn.disabled = atEnd;
    prevZone.disabled = atStart;
    nextZone.disabled = atEnd;

    var active = mode === "spread" ? state : page;
    Array.prototype.forEach.call(ticksEl.children, function (tick, i) {
      tick.classList.toggle("is-active", i === active);
    });

    Array.prototype.forEach.call(menuList.children, function (row, i) {
      var button = row.firstElementChild;
      if (button) button.classList.toggle("is-current", i === ci);
    });
  }

  function tickLabel(i) {
    if (mode === "page") {
      if (i === 0) return "Обложка";
      if (i === LAST) return "Задняя обложка";
      return (pages[i] && pages[i].label) || "Страница " + i;
    }
    if (i === 0) return "Обложка";
    if (i === LAST_SPREAD) return "Задняя обложка";
    return (chapters[i] && chapters[i].title) || "Разворот " + i;
  }

  function buildTicks() {
    var count = mode === "spread" ? LAST_SPREAD + 1 : pages.length;
    ticksEl.innerHTML = "";
    for (var i = 0; i < count; i++) {
      var tick = doc.createElement("button");
      tick.type = "button";
      tick.className = "tick";
      tick.setAttribute("aria-label", tickLabel(i));
      tick.title = tickLabel(i);
      (function (index) {
        tick.addEventListener("click", function () {
          if (!started || busy) return;
          hideHint();
          if (mode === "spread") goToState(index);
          else scrollToPage(index, true);
        });
      })(i);
      ticksEl.appendChild(tick);
    }
  }

  function buildMenu() {
    menuList.innerHTML = "";
    chapters.forEach(function (chapter, i) {
      var row = doc.createElement("li");
      var button = doc.createElement("button");
      button.type = "button";
      button.className = "menu__row";

      var num = doc.createElement("span");
      num.className = "menu__num";
      num.textContent = pad(i + 1);

      var title = doc.createElement("span");
      title.className = "menu__title";
      title.textContent = chapter.title;

      var range = doc.createElement("span");
      range.className = "menu__pages";
      range.textContent = i === 0 || i === LAST_SPREAD
        ? (i === 0 ? "Обложка" : "Задняя обложка")
        : chapter.from + "–" + chapter.to;

      button.appendChild(num);
      button.appendChild(title);
      button.appendChild(range);
      button.addEventListener("click", function () {
        closeMenu();
        hideHint();
        if (mode === "spread") {
          goToState(i);
        } else {
          scrollToPage(i === 0 ? 0 : i === LAST_SPREAD ? LAST : chapter.from, true);
        }
      });

      row.appendChild(button);
      menuList.appendChild(row);
    });
  }

  /* ---------- меню ---------- */

  var lastFocus = null;

  function openMenu() {
    if (!menu.hidden) return;
    lastFocus = doc.activeElement;
    menu.hidden = false;
    app.classList.add("is-menu");
    menuBtn.setAttribute("aria-expanded", "true");
    menuClose.focus({ preventScroll: true });
  }

  function closeMenu() {
    if (menu.hidden) return;
    menu.hidden = true;
    app.classList.remove("is-menu");
    menuBtn.setAttribute("aria-expanded", "false");
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    else menuBtn.focus({ preventScroll: true });
  }

  function trapMenuFocus(event) {
    if (event.key !== "Tab" || menu.hidden) return;
    var focusable = menu.querySelectorAll("button:not([disabled])");
    if (!focusable.length) return;
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (event.shiftKey && doc.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && doc.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ---------- hash ---------- */

  function parseHash() {
    var match = /^#p(\d+)$/.exec(window.location.hash || "");
    if (!match) return 0;
    var value = parseInt(match[1], 10);
    return isNaN(value) ? 0 : Math.max(0, Math.min(LAST, value));
  }

  function writeHash(p) {
    var hash = "#p" + p;
    if (window.location.hash === hash) return;
    try {
      window.history.replaceState(null, "", hash);
    } catch (e) {
      /* file:// и старые браузеры — не критично */
    }
  }

  function applyPage(p, smooth) {
    p = Math.max(0, Math.min(LAST, p));
    if (mode === "spread") {
      state = stateFromPage(p);
      applyState(state);
      chrome();
    } else {
      scrollToPage(p, !!smooth);
    }
  }

  /* ---------- подсказка ---------- */

  var hintTimer = 0;

  function hideHint() {
    hint.classList.add("is-hidden");
    if (hintTimer) clearTimeout(hintTimer);
  }

  function scheduleHint() {
    if (mode !== "spread" || page !== 0 || state !== 0) {
      hideHint();
      return;
    }
    hint.classList.remove("is-hidden");
    hintTimer = setTimeout(hideHint, 9000);
  }

  /* ---------- режим ---------- */

  var modeQuery = window.matchMedia("(min-width: 1024px) and (min-height: 560px) and (pointer: fine)");

  function setMode(nextMode) {
    if (nextMode === mode) return;
    var p = mode === "spread" ? pageFromState(state) : page;
    mode = nextMode;
    doc.documentElement.setAttribute("data-mode", mode);
    busy = false;
    book.classList.remove("is-fading");
    leaf.style.visibility = "hidden";

    if (mode === "spread") {
      state = stateFromPage(p);
      applyState(state);
    } else {
      page = p;
      window.requestAnimationFrame(function () {
        alignRail();
      });
    }

    buildTicks();
    chrome();
    if (mode === "page") hideHint();
    else scheduleHint();
  }

  function onModeQuery(event) {
    setMode(event.matches ? "spread" : "page");
  }

  /* ---------- загрузка ---------- */

  var loaderDone = false;

  function finishLoader() {
    if (loaderDone) return;
    loaderDone = true;
    var elapsed = performance.now() - bootAt;
    var delay = reduced ? 0 : Math.max(0, 520 - elapsed);

    setTimeout(function () {
      loaderBar.style.width = "100%";
      loader.classList.add("is-done");
      loader.setAttribute("aria-hidden", "true");
      started = true;

      if (mode === "page") alignRail();

      var start = parseHash();
      applyPage(start, false);
      scheduleHint();

      pumpPreload();
    }, delay);
  }

  function startLoader() {
    app.dataset.screen = "ready";
    var critical = [0, 1, 2].filter(function (i) { return !!pages[i]; });
    if (!critical.length) {
      finishLoader();
      return;
    }
    var done = 0;
    critical.forEach(function (i) {
      preload(i).then(function () {
        done++;
        loaderBar.style.width = Math.round((done / critical.length) * 100) + "%";
        if (done >= critical.length) finishLoader();
      });
    });
    setTimeout(finishLoader, 4000);
  }

  function pumpPreload() {
    if (mode !== "spread") return;
    var i = 3;
    var step = function () {
      if (i > LAST) return;
      var batch = [];
      for (var k = 0; k < 2 && i <= LAST; k++) batch.push(preload(i++));
      Promise.all(batch).then(function () {
        setTimeout(step, 320);
      });
    };
    setTimeout(step, 500);
  }

  /* ---------- события ---------- */

  menuBtn.addEventListener("click", openMenu);
  menuClose.addEventListener("click", closeMenu);
  menu.addEventListener("keydown", trapMenuFocus);
  menu.addEventListener("click", function (event) {
    if (event.target === menu) closeMenu();
  });

  prevBtn.addEventListener("click", prev);
  nextBtn.addEventListener("click", next);
  prevZone.addEventListener("click", prev);
  nextZone.addEventListener("click", next);
  brand.addEventListener("click", function (event) {
    event.preventDefault();
    home();
  });

  folioAction.addEventListener("click", function () {
    if (!started || busy) return;
    hideHint();
    if (mode === "spread") {
      if (state === 0) stepForward();
      else if (state === LAST_SPREAD) goToState(0);
    } else {
      if (page === 0) scrollToPage(1, true);
      else if (page === LAST) scrollToPage(0, true);
    }
  });

  solo.addEventListener("click", function (event) {
    if (busy || !started) return;
    if (event.target.closest("button")) return;
    if (state === 0) stepForward();
  });

  doc.addEventListener("keydown", function (event) {
    if (!menu.hidden) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu();
      }
      return;
    }
    if (event.defaultPrevented) return;

    var onControl = event.target && event.target.closest
      ? event.target.closest("button, a, input, textarea, select")
      : null;

    switch (event.key) {
      case "ArrowRight":
      case "PageDown":
        event.preventDefault();
        next();
        break;
      case "ArrowLeft":
      case "PageUp":
        event.preventDefault();
        prev();
        break;
      case " ":
        if (onControl) return;
        event.preventDefault();
        next();
        break;
      case "Home":
        event.preventDefault();
        home();
        break;
      case "End":
        event.preventDefault();
        if (mode === "spread") goToState(LAST_SPREAD);
        else scrollToPage(LAST, true);
        break;
    }
  });

  var wheelLock = 0;

  stage.addEventListener("wheel", function (event) {
    if (mode !== "spread" || !started || busy) return;
    var delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (Math.abs(delta) < 22) return;
    var now = Date.now();
    if (now < wheelLock) return;
    wheelLock = now + 900;
    if (delta > 0) next();
    else prev();
  }, { passive: true });

  var touchStart = null;

  stage.addEventListener("pointerdown", function (event) {
    if (mode !== "spread" || event.pointerType === "mouse" || busy) return;
    if (event.target.closest("button, a")) return;
    touchStart = { x: event.clientX, y: event.clientY };
  });

  stage.addEventListener("pointerup", function (event) {
    if (!touchStart) return;
    var dx = event.clientX - touchStart.x;
    var dy = event.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) next();
    else prev();
  });

  stage.addEventListener("pointercancel", function () {
    touchStart = null;
  });

  rail.addEventListener("scroll", onRailScroll, { passive: true });

  var resizeTimer = 0;
  window.addEventListener("resize", function () {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (mode === "page") alignRail();
    }, 160);
  });

  if (modeQuery.addEventListener) modeQuery.addEventListener("change", onModeQuery);
  else if (modeQuery.addListener) modeQuery.addListener(onModeQuery);

  window.addEventListener("hashchange", function () {
    applyPage(parseHash(), false);
  });

  /* ---------- старт ---------- */

  buildRail();
  buildMenu();
  buildTicks();

  state = stateFromPage(parseHash());
  page = parseHash();

  if (mode === "spread") applyState(state);
  chrome();
  startLoader();
})();
