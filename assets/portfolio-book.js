const portfolioBook = document.querySelector('[data-book]');

if (portfolioBook) {
  const stage = portfolioBook.querySelector('[data-book-stage]');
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

  let pageIndex = readLocation();
  let turn;
  let departure;
  let gesture;
  let suppressClickUntil = 0;
  let horizontalScroll = { lastTime: -Infinity, distance: 0, consumed: false };

  function readLocation() {
    const savedPage = window.history.state?.[historyKey];
    if (Number.isInteger(savedPage)) return pageLimit(savedPage);

    const fragment = window.location.hash.slice(1);
    if (!fragment) return 0;
    return Math.max(0, pages.findIndex(page => page.id === fragment || page.dataset.bookPage === fragment));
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

    for (const [index, page] of pages.entries()) {
      page.hidden = index < start || index >= start + size;
      if (!page.hidden) {
        page.dataset.bookSide = size === 1 ? 'single' : index === start ? 'left' : 'right';
      }
    }

    previous.disabled = start === 0;
    next.disabled = start + size >= pages.length;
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
    if (turn || departure) return;
    const from = spreadStart(pageIndex);
    const to = spreadStart(pageLimit(target));
    if (from === to) return;

    if (canAnimate()) animateTurn(from, to, Math.sign(to - from));
    pageIndex = to;
    showSpread(true);
    rememberPage(pageIndex);
  }

  function step(direction) {
    moveTo(spreadStart(pageIndex) + direction * pagesPerSpread());
  }

  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));

  portfolioBook.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    switch (event.key) {
      case 'ArrowLeft': step(-1); break;
      case 'ArrowRight': step(1); break;
      case 'Home': moveTo(0); break;
      case 'End': moveTo(pages.length - 1); break;
      default: return;
    }
    event.preventDefault();
  });

  stage.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClickUntil = 0;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null };
  });

  window.addEventListener('pointermove', event => {
    if (event.pointerId !== gesture?.id) return;

    const dx = Math.abs(event.clientX - gesture.x);
    const dy = Math.abs(event.clientY - gesture.y);
    if (!gesture.axis && Math.max(dx, dy) >= 12) {
      gesture.axis = dx > dy * 1.15 ? 'horizontal' : 'vertical';
      if (gesture.axis === 'horizontal' && !stage.hasPointerCapture(event.pointerId)) {
        stage.setPointerCapture(event.pointerId);
      }
    }
    if (gesture.axis === 'horizontal' && event.cancelable) event.preventDefault();
  }, { passive: false });

  function endGesture(event) {
    if (event.pointerId !== gesture?.id) return;

    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    const threshold = Math.min(64, Math.max(36, stage.clientWidth * .075));
    const movement = Math.max(Math.abs(dx), Math.abs(dy));
    const horizontal = gesture.axis !== 'vertical' && Math.abs(dx) > Math.abs(dy) * 1.15;
    if (gesture.axis || movement >= 12) suppressClickUntil = performance.now() + 750;
    gesture = undefined;

    if (event.type === 'pointerup' && horizontal && Math.abs(dx) >= threshold) {
      step(dx < 0 ? 1 : -1);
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

    if (turn || departure) {
      event.preventDefault();
      return;
    }

    rememberPage(pages.indexOf(link));
    if (!canAnimate()) return;
    event.preventDefault();

    link.dataset.bookDestination = '';
    const angle = link.dataset.bookSide === 'left' ? 13 : -13;
    const animation = link.animate(
      [
        { transform: 'perspective(850px) rotateY(0deg) translateZ(0)' },
        { transform: `perspective(850px) rotateY(${angle}deg) translateZ(28px)` },
      ],
      { duration: 240, easing: 'ease-in-out', fill: 'forwards' },
    );
    departure = { link, animation };
    const navigate = () => {
      if (departure?.animation === animation) window.location.assign(destination.href);
    };
    animation.finished.then(navigate, navigate);
  }, true);

  singlePage.addEventListener('change', () => {
    finishTurn();
    showSpread(false);
  });

  function stopMotionWhenDisabled() {
    if (canAnimate()) return;
    finishTurn();
    departure?.animation.cancel();
  }

  const motionObserver = new MutationObserver(stopMotionWhenDisabled);
  motionObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  reducedMotion.addEventListener('change', stopMotionWhenDisabled);

  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;

    finishTurn();
    if (departure) {
      const { link, animation } = departure;
      departure = undefined;
      animation.cancel();
      delete link.dataset.bookDestination;
    }
    pageIndex = readLocation();
    showSpread(false);
  });

  showSpread(false);
  portfolioBook.dataset.bookReady = '';
}
