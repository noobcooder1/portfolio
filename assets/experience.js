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

if ('IntersectionObserver' in window) {
  const revealObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target;
      if (root.dataset.motion === 'on') element.dataset.revealed = '';
      revealObserver.unobserve(element);
    }
  }, { threshold: 0.13 });

  document.querySelectorAll('[data-reveal]').forEach(element => revealObserver.observe(element));
}

for (const surface of document.querySelectorAll('[data-tilt]')) {
  const boundary = surface.parentElement;

  boundary.addEventListener('pointermove', event => {
    if (root.dataset.motion !== 'on' || !finePointer.matches || event.pointerType === 'touch') return;

    const bounds = boundary.getBoundingClientRect();
    const horizontal = (event.clientX - bounds.left) / bounds.width - 0.5;
    const vertical = (event.clientY - bounds.top) / bounds.height - 0.5;
    surface.style.setProperty('--tilt-x', String(-vertical * 9) + 'deg');
    surface.style.setProperty('--tilt-y', String(horizontal * 9) + 'deg');
  });

  boundary.addEventListener('pointerleave', () => {
    surface.style.removeProperty('--tilt-x');
    surface.style.removeProperty('--tilt-y');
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
