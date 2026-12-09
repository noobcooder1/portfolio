const motionKey = 'portfolio-motion';
const root = document.documentElement;
const motionButton = document.querySelector('[data-motion-toggle]');
const systemMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

function readPreference() {
  try {
    const value = localStorage.getItem(motionKey);
    return value === 'on' || value === 'off' ? value : null;
  } catch {
    return null;
  }
}

let motionPreference = readPreference();

function applyMotionPreference() {
  const motionEnabled = (motionPreference ?? (systemMotion.matches ? 'off' : 'on')) === 'on';
  root.dataset.motion = motionEnabled ? 'on' : 'off';
  if (motionButton) {
    motionButton.hidden = false;
    motionButton.setAttribute('aria-pressed', String(motionEnabled));
  }
}

motionButton?.addEventListener('click', () => {
  motionPreference = root.dataset.motion === 'on' ? 'off' : 'on';
  try {
    localStorage.setItem(motionKey, motionPreference);
  } catch {
    // The button still applies to this page when storage is unavailable.
  }
  applyMotionPreference();
});
systemMotion.addEventListener('change', applyMotionPreference);
window.addEventListener('pageshow', () => {
  motionPreference = readPreference() ?? motionPreference;
  applyMotionPreference();
});
applyMotionPreference();

// Navigation still succeeds if the browser abandons a shared transition.
function ignoreSkippedTransition(event) {
  event.viewTransition?.ready.catch(() => {});
}
window.addEventListener('pageswap', ignoreSkippedTransition);
window.addEventListener('pagereveal', ignoreSkippedTransition);

if ('IntersectionObserver' in window) {
  const revealObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target;
      if (root.dataset.motion === 'on') {
        if (element.hasAttribute('data-reveal')) element.dataset.revealed = '';
        if (element.hasAttribute('data-trace')) element.dataset.traced = '';
      }
      revealObserver.unobserve(element);
    }
  }, { threshold: 0.13 });

  document.querySelectorAll('[data-reveal], [data-trace]').forEach(element => revealObserver.observe(element));
}

for (const object of document.querySelectorAll('[data-motion-object]')) {
  const stage = object.querySelector('[data-object-stage]');
  const toggle = object.querySelector('[data-object-toggle]');
  const front = object.querySelector('[data-object-front]');
  const back = object.querySelector('[data-object-back]');
  toggle.hidden = false;
  stage.dataset.interactive = '';

  toggle.addEventListener('click', () => {
    const open = object.toggleAttribute('data-object-open');
    toggle.setAttribute('aria-pressed', String(open));
    front.setAttribute('aria-hidden', String(open));
    back.setAttribute('aria-hidden', String(!open));
  });
  stage.addEventListener('click', () => toggle.click());
}

for (const card of document.querySelectorAll('[data-card-light]')) {
  card.addEventListener('pointermove', event => {
    if (root.dataset.motion !== 'on' || !finePointer.matches || event.pointerType === 'touch') return;

    const bounds = card.getBoundingClientRect();
    card.style.setProperty('--light-x', `${event.clientX - bounds.left}px`);
    card.style.setProperty('--light-y', `${event.clientY - bounds.top}px`);
  });

  card.addEventListener('pointerleave', () => {
    card.style.removeProperty('--light-x');
    card.style.removeProperty('--light-y');
  });
}

const progress = document.querySelector('[data-reading-progress]');
if (progress) {
  let frame;
  function updateReadingProgress() {
    const distance = root.scrollHeight - window.innerHeight;
    const fraction = distance > 0 ? Math.min(1, Math.max(0, window.scrollY / distance)) : 1;
    progress.style.setProperty('--read-progress', fraction);
    frame = undefined;
  }

  function scheduleProgress() {
    frame ??= window.requestAnimationFrame(updateReadingProgress);
  }

  window.addEventListener('scroll', scheduleProgress, { passive: true });
  window.addEventListener('resize', scheduleProgress);
  window.addEventListener('pageshow', scheduleProgress);
  scheduleProgress();
}
