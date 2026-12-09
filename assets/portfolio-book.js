const portfolioBook = document.querySelector('[data-book-open]')?.closest('[data-book]');

if (portfolioBook) {
  const stage = portfolioBook.querySelector('[data-book-stage]');
  const cover = portfolioBook.querySelector('[data-book-open]');
  const coverHint = cover.querySelector('[data-book-open-hint]');
  const sceneLayer = document.querySelector('[data-book-scene]');
  const sceneMount = sceneLayer.querySelector('[data-book-scene-canvas]');
  const flash = sceneLayer.querySelector('[data-book-scene-flash]');
  const pages = [...stage.querySelectorAll(':scope > [data-book-page]')];
  const previous = portfolioBook.querySelector('[data-book-step="-1"]');
  const next = portfolioBook.querySelector('[data-book-step="1"]');
  const position = portfolioBook.querySelector('[data-book-position]');
  const announcement = portfolioBook.querySelector('[data-book-announcement]');
  const singlePage = window.matchMedia('(max-width: 43rem)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const historyKey = 'portfolioBookPage';

  const pagesPerSpread = () => singlePage.matches ? 1 : 2;
  const spreadStart = index => index - index % pagesPerSpread();
  const pageLimit = index => Math.max(0, Math.min(pages.length - 1, index));

  let pageIndex = readLocation() ?? 0;
  let isOpen = readLocation() !== undefined;
  let opening;
  let scene;
  let sceneLoad;
  let sceneMotion;
  let turn;
  let departure;
  let gesture;
  let suppressClickUntil = 0;
  let horizontalScroll = { lastTime: -Infinity, distance: 0, consumed: false };

  function readLocation() {
    const savedPage = window.history.state?.[historyKey];
    if (Number.isInteger(savedPage)) return pageLimit(savedPage);

    const fragment = window.location.hash.slice(1);
    const index = pages.findIndex(page => page.id && page.id === fragment);
    return index < 0 ? undefined : index;
  }

  function rememberPage(index) {
    try {
      const state = { ...window.history.state, [historyKey]: index };
      window.history.replaceState(state, '');
    } catch {
      // The book can still be read when the browser limits history updates.
    }
  }

  function canAnimate() {
    const motion = document.documentElement.dataset.motion;
    return typeof stage.animate === 'function' && (motion ? motion === 'on' : !reducedMotion.matches);
  }

  function showSpread(announce) {
    const start = spreadStart(pageIndex);
    const size = pagesPerSpread();
    const active = document.activeElement;

    portfolioBook.toggleAttribute('data-book-closed', !isOpen);
    cover.hidden = isOpen;
    cover.setAttribute('aria-expanded', String(isOpen));
    stage.inert = !isOpen;

    for (const [index, page] of pages.entries()) {
      page.hidden = index < start || index >= start + size;
      if (!page.hidden) {
        page.dataset.bookSide = size === 1 ? 'single' : index === start ? 'left' : 'right';
      }
    }

    previous.disabled = !isOpen || start === 0;
    next.disabled = !isOpen || start + size >= pages.length;
    const spread = start / size + 1;
    const total = Math.ceil(pages.length / size);
    position.textContent = `${spread} / ${total}`;

    if (announce) {
      const visible = pages.slice(start, start + size);
      announcement.textContent = `${spread} / ${total}. ${visible.map(page => page.dataset.bookTitle).join(', ')}`;
    }

    if (active && (active.closest('[data-book-page][hidden]') || active === previous && previous.disabled || active === next && next.disabled)) {
      stage.focus({ preventScroll: true });
    }
  }

  function loadScene() {
    if (!canAnimate()) return;
    if (sceneLoad) return sceneLoad;

    const size = pagesPerSpread();
    const pending = import('./book-scene.js')
      .then(({ createPortfolioScene }) => {
        if (sceneLoad !== pending) return;
        return createPortfolioScene(sceneMount, flash, cover, pages, size === 1);
      })
      .then(loaded => {
        if (sceneLoad === pending) scene = loaded;
        else loaded?.dispose();
        return scene;
      })
      .catch(() => undefined);
    sceneLoad = pending;
    return pending;
  }

  function finishScene(keepFrame = false) {
    if (!sceneMotion) return;
    const motion = sceneMotion;
    sceneMotion = undefined;
    clearTimeout(motion.timeout);
    scene?.pause();
    if (!keepFrame) delete sceneLayer.dataset.sceneActive;
  }

  function playScene(play, complete, maxDuration, keepFrame = false) {
    if (!scene) return false;

    const motion = { complete };
    sceneMotion = motion;
    const finish = () => {
      if (sceneMotion !== motion) return;
      finishScene(keepFrame);
      complete();
    };

    try {
      if (play(finish) === false) {
        finishScene();
        return false;
      }
    } catch {
      finishScene();
      return false;
    }
    motion.timeout = setTimeout(finish, maxDuration);
    requestAnimationFrame(() => {
      if (sceneMotion === motion) sceneLayer.dataset.sceneActive = '';
    });
    return true;
  }

  function openBook() {
    if (isOpen || opening) return;
    const request = {};
    opening = request;
    cover.setAttribute('aria-busy', 'true');

    const settle = () => {
      if (opening !== request) return;
      opening = undefined;
      cover.removeAttribute('aria-busy');
      coverHint.textContent = '표지를 누르거나 왼쪽으로 밀기 ←';
      isOpen = true;
      pageIndex = singlePage.matches ? 1 : 0;
      showSpread(true);
      rememberPage(pageIndex);
      stage.focus({ preventScroll: true });
    };
    request.settle = settle;

    const play = () => {
      if (opening !== request) return;
      if (!canAnimate()) {
        settle();
        return;
      }
      if (playScene(finish => scene.open(finish), settle, 4700)) return;
      request.animation = cover.animate([
        { transform: 'perspective(1250px) rotateY(0) scale(1)' },
        { transform: 'perspective(1250px) rotateY(-74deg) scale(1.03)', opacity: .65 },
        { transform: 'perspective(1250px) rotateY(-100deg) scale(.99)', opacity: 0 },
      ], { duration: 580, easing: 'cubic-bezier(.4, .1, .25, 1)' });
      request.animation.finished.then(settle, settle);
    };

    if (!canAnimate() || scene) {
      play();
      return;
    }
    coverHint.textContent = '모션 준비 중';
    const timeout = new Promise(resolve => setTimeout(resolve, 1350));
    Promise.race([loadScene(), timeout]).then(play);
  }

  function flipNumber(from, to) {
    const size = pagesPerSpread();
    if (Math.abs(to - from) > size) return 4;
    const gyuple = pages.findIndex(page => page.dataset.projectTransition === 'gyuple');
    if (to > from && to <= gyuple && gyuple < to + size) return 9;
    if (to > from && from <= (size === 1 ? 1 : 0)) return 5;
    const haru = pages.findIndex(page => page.dataset.projectTransition === 'haru-malsseum');
    if (to <= haru && haru < to + size) return 7;
    return 6;
  }

  function copyPage(page) {
    const copy = page.cloneNode(true);
    for (const element of [copy, ...copy.querySelectorAll('*')]) {
      element.removeAttribute('id');
      element.removeAttribute('name');
      element.removeAttribute('href');
      element.removeAttribute('tabindex');
      element.removeAttribute('data-project-transition');
      element.removeAttribute('data-book-destination');
    }
    copy.hidden = false;
    return copy;
  }

  function animationLayer(className, page, side = page?.dataset.bookSide) {
    const layer = document.createElement('div');
    layer.className = className;
    layer.setAttribute('aria-hidden', 'true');
    layer.inert = true;
    if (page) {
      const copy = copyPage(page);
      copy.dataset.bookSide = side;
      layer.append(copy);
    }
    return layer;
  }

  function finishTurn() {
    if (!turn) return;
    const { sheet, underlay, animation } = turn;
    turn = undefined;
    animation.cancel();
    sheet.remove();
    underlay?.remove();
    delete portfolioBook.dataset.bookTurning;
  }

  function animateTurn(from, to, direction) {
    const size = pagesPerSpread();
    const forward = direction > 0;
    const departing = pages[forward ? from + size - 1 : from];
    const arriving = pages[forward ? to : to + size - 1] ?? pages[to];
    const sheet = animationLayer(`book-turn book-turn--${forward ? 'forward' : 'back'}`);
    sheet.append(
      animationLayer('book-turn-side book-turn-front', departing),
      animationLayer('book-turn-side book-turn-back', arriving, size === 1 ? 'single' : forward ? 'left' : 'right'),
    );

    let underlay;
    if (size === 2 && pages[from + 1]) {
      const side = forward ? 'left' : 'right';
      underlay = animationLayer(`book-turn-underlay book-turn-underlay--${side}`, pages[forward ? from : from + 1]);
      stage.append(underlay);
    }
    stage.append(sheet);
    portfolioBook.dataset.bookTurning = '';

    const animation = sheet.animate(
      [{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${forward ? -180 : 180}deg)` }],
      { duration: 560, easing: 'cubic-bezier(.28, .68, .26, 1)', fill: 'both' },
    );
    turn = { sheet, underlay, animation };
    const cleanup = () => {
      if (turn?.animation === animation) finishTurn();
    };
    animation.finished.then(cleanup, cleanup);
  }

  function moveTo(target) {
    if (!isOpen || turn || departure || sceneMotion) return;
    const from = spreadStart(pageIndex);
    const to = spreadStart(pageLimit(target));
    if (from === to) return;

    const settle = () => {
      pageIndex = to;
      showSpread(true);
      rememberPage(pageIndex);
    };
    if (canAnimate()) {
      loadScene();
      if (playScene(finish => scene.flip(from, to, flipNumber(from, to), finish), settle, 2400)) return;
      animateTurn(from, to, Math.sign(to - from));
    }
    settle();
  }

  function step(direction) {
    moveTo(spreadStart(pageIndex) + direction * pagesPerSpread());
  }

  cover.addEventListener('click', event => {
    if (event.detail === 0 || performance.now() >= suppressClickUntil) openBook();
  });
  cover.addEventListener('pointerenter', loadScene, { once: true });
  cover.addEventListener('focus', loadScene, { once: true });
  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));

  portfolioBook.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    if (!isOpen) {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        openBook();
      }
      return;
    }

    switch (event.key) {
      case 'ArrowLeft': step(-1); break;
      case 'ArrowRight': step(1); break;
      case 'Home': moveTo(0); break;
      case 'End': moveTo(pages.length - 1); break;
      default: return;
    }
    event.preventDefault();
  });

  portfolioBook.addEventListener('pointerdown', event => {
    const surface = isOpen ? stage : cover;
    if (!event.isPrimary || event.button !== 0 || !surface.contains(event.target)) return;
    suppressClickUntil = 0;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null, surface };
  });

  window.addEventListener('pointermove', event => {
    if (event.pointerId !== gesture?.id) return;

    const dx = Math.abs(event.clientX - gesture.x);
    const dy = Math.abs(event.clientY - gesture.y);
    if (!gesture.axis && Math.max(dx, dy) >= 12) {
      gesture.axis = dx > dy * 1.15 ? 'horizontal' : 'vertical';
      if (gesture.axis === 'horizontal' && !gesture.surface.hasPointerCapture(event.pointerId)) {
        gesture.surface.setPointerCapture(event.pointerId);
      }
    }
    if (gesture.axis === 'horizontal' && event.cancelable) event.preventDefault();
  }, { passive: false });

  function endGesture(event) {
    if (event.pointerId !== gesture?.id) return;

    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    const threshold = Math.min(64, Math.max(36, gesture.surface.clientWidth * .075));
    const movement = Math.max(Math.abs(dx), Math.abs(dy));
    const horizontal = gesture.axis !== 'vertical' && Math.abs(dx) > Math.abs(dy) * 1.15;
    if (gesture.axis || movement >= 12) suppressClickUntil = performance.now() + 750;
    gesture = undefined;

    if (event.type === 'pointerup' && horizontal && Math.abs(dx) >= threshold) {
      if (isOpen) step(dx < 0 ? 1 : -1);
      else if (dx < 0) openBook();
    }
  }

  window.addEventListener('pointerup', endGesture);
  window.addEventListener('pointercancel', endGesture);
  window.addEventListener('blur', () => {
    gesture = undefined;
  });

  stage.addEventListener('wheel', event => {
    if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    if (event.cancelable) event.preventDefault();

    const now = performance.now();
    if (now - horizontalScroll.lastTime > 180) {
      horizontalScroll = { lastTime: now, distance: 0, consumed: false };
    }
    horizontalScroll.lastTime = now;
    if (horizontalScroll.consumed) return;

    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientWidth : 1;
    horizontalScroll.distance += event.deltaX * unit;
    if (Math.abs(horizontalScroll.distance) >= 44) {
      horizontalScroll.consumed = true;
      step(Math.sign(horizontalScroll.distance));
    }
  }, { passive: false });

  stage.addEventListener('dragstart', event => event.preventDefault());

  stage.addEventListener('click', event => {
    if ((event.detail > 0 || event.pointerType) && performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    const link = event.target.closest('[data-book-page][href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey ||
        event.metaKey || event.shiftKey || link.hasAttribute('download') ||
        link.target && link.target.toLowerCase() !== '_self') return;

    const destination = new URL(link.href);
    if (destination.origin !== window.location.origin ||
        destination.pathname === window.location.pathname && destination.search === window.location.search) return;

    if (turn || departure || sceneMotion) {
      event.preventDefault();
      return;
    }

    rememberPage(pages.indexOf(link));
    if (!canAnimate()) return;
    event.preventDefault();

    loadScene();
    departure = { link, destination };
    const navigate = () => {
      if (departure?.link === link) window.location.assign(destination.href);
    };
    const play = finish => scene.dive(spreadStart(pageIndex), link.dataset.bookSide, link.dataset.projectTransition, finish);
    if (playScene(play, navigate, 2100, true)) return;

    link.dataset.bookDestination = '';
    const angle = link.dataset.bookSide === 'left' ? 13 : -13;
    const animation = link.animate(
      [
        { transform: 'perspective(850px) rotateY(0deg) translateZ(0)' },
        { transform: `perspective(850px) rotateY(${angle}deg) translateZ(28px)` },
      ],
      { duration: 240, easing: 'ease-in-out', fill: 'forwards' },
    );
    departure.animation = animation;
    animation.finished.then(navigate, navigate);
  }, true);

  function settleCurrentMotion() {
    finishTurn();
    const complete = sceneMotion?.complete;
    finishScene();
    if (complete) {
      complete();
      return;
    }
    if (opening) {
      opening.animation?.cancel();
      opening.settle();
    }
    if (departure) window.location.assign(departure.destination.href);
  }

  singlePage.addEventListener('change', () => {
    settleCurrentMotion();
    scene?.dispose();
    scene = undefined;
    sceneLoad = undefined;
    showSpread(false);
    loadScene();
  });

  function stopMotionWhenDisabled() {
    if (canAnimate()) {
      loadScene();
      return;
    }
    settleCurrentMotion();
  }

  const motionObserver = new MutationObserver(stopMotionWhenDisabled);
  motionObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  reducedMotion.addEventListener('change', stopMotionWhenDisabled);

  window.addEventListener('pageswap', event => {
    // A browser can abandon a cross-document view transition while still following the link.
    event.viewTransition?.ready.catch(() => {});
  });

  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;

    finishTurn();
    finishScene();
    delete sceneLayer.dataset.sceneActive;
    if (departure) {
      const { link, animation } = departure;
      departure = undefined;
      animation?.cancel();
      delete link.dataset.bookDestination;
    }
    pageIndex = readLocation() ?? 0;
    isOpen = readLocation() !== undefined;
    showSpread(false);
  });

  showSpread(false);
  portfolioBook.dataset.bookReady = '';
  setTimeout(loadScene, 280);
}
