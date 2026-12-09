import { BookSceneEngine } from './engine/BookSceneEngine';
import { BOOK_OPEN_PRESETS, PAGE_FLIP_PRESETS, PORTAL_DIVE_PRESETS } from './presets';
import type { BookOpenPreset, EngineSnapshot } from './types/motion';

const openPreset = BOOK_OPEN_PRESETS[9];
const divePresets: Record<string, number> = {
  'profile-intro': 5,
  'profile-approach': 6,
  'haru-malsseum': 3,
  gyuple: 9,
  'project-index': 5,
};

type Side = 'left' | 'right' | 'single';
type Finish = () => void;

function readingPreset(aspect: number): BookOpenPreset {
  // Preserve the upright lift and orbit. Reframe the last camera waypoint for reading.
  const fit = Math.max(1, 1.1 / aspect);
  return {
    ...openPreset,
    duration: 2.55,
    bookMotion: { ...openPreset.bookMotion, spineGlowPeak: 1.45 },
    camera: {
      ...openPreset.camera,
      startFov: aspect < 0.8 ? 53 : 45,
      endPos: [0, 5.2 * fit, 4.1 * fit],
      endFov: 33,
    },
    effects: {
      ...openPreset.effects,
      bloomStrengthBase: .18,
      bloomStrengthPeak: .58,
      particleCount: 150,
    },
  };
}

function textureCanvas(background: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 720;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

function drawLines(context: CanvasRenderingContext2D, copy: string, x: number, y: number, width: number, height: number) {
  for (const paragraph of copy.split('\n')) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > width) {
        context.fillText(line, x, y);
        y += height;
        line = word;
      } else {
        line = next;
      }
    }
    context.fillText(line, x, y);
    y += height;
  }
  return y;
}

function coverTexture() {
  const { canvas, context } = textureCanvas('#382744');
  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, '#5b406b');
  gradient.addColorStop(1, '#291b37');
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#d6b486';
  context.lineWidth = 2;
  context.strokeRect(30, 32, 480, 656);
  context.strokeStyle = '#d6b48670';
  context.strokeRect(40, 42, 460, 636);
  context.textAlign = 'center';
  context.fillStyle = '#eacb9d';
  context.font = '650 23px system-ui, sans-serif';
  context.fillText('noobcooder1', 270, 274);
  context.fillStyle = '#fff3dc';
  context.font = '750 77px system-ui, sans-serif';
  context.fillText('개발 노트', 270, 373);
  context.fillStyle = '#eacb9d';
  context.font = '500 21px system-ui, sans-serif';
  context.fillText('웹 개발 포트폴리오', 270, 437);
  return canvas.toDataURL();
}

async function pageTexture(page: HTMLElement, cover: string) {
  if (page.dataset.bookArt) return page.dataset.bookArt;
  if (page.classList.contains('portfolio-book__cover')) return cover;

  const { canvas, context } = textureCanvas('#fbf1df');
  const value = (selector: string) => page.querySelector(selector)?.textContent?.trim() ?? '';
  const image = page.querySelector('img');
  const copyWidth = image ? 272 : 440;
  const bodyStart = image ? 298 : 266;
  context.strokeStyle = '#baa68a';
  context.strokeRect(24, 25, 492, 670);
  context.fillStyle = '#765980';
  context.font = '700 19px system-ui, sans-serif';
  context.fillText(value('.portfolio-book__label'), 52, bodyStart - 39);
  context.fillStyle = '#34243e';
  context.font = `750 ${image ? 52 : 38}px system-ui, sans-serif`;
  const headline = page.querySelector('h2');
  const title = headline ? [...headline.childNodes].map(node => node.nodeName === 'BR' ? '\n' : node.textContent).join('') : '';
  const bodyTop = drawLines(context, title, 52, bodyStart + 20, copyWidth, 47);
  context.font = '500 21px system-ui, sans-serif';
  drawLines(context, value('.portfolio-book__description'), 52, bodyTop + 24, copyWidth, 34);

  if (image) {
    try {
      await image.decode();
      const imageWidth = 130;
      const imageHeight = imageWidth * image.naturalHeight / image.naturalWidth;
      context.drawImage(image, 351, (canvas.height - imageHeight) / 2, imageWidth, imageHeight);
    } catch {
      // The project title and description still form a complete texture.
    }
  }
  return canvas.toDataURL();
}

export async function createPortfolioScene(
  mount: HTMLElement,
  flash: HTMLElement,
  cover: HTMLElement,
  pages: HTMLElement[],
  isSingle: boolean,
) {
  const front = cover.dataset.bookArt || coverTexture();
  const textures = await Promise.all(pages.map(page => pageTexture(page, front)));
  const pageUrls = isSingle
    ? textures.flatMap((texture, index) => [textures[Math.max(0, index - 1)], texture])
    : textures;
  let completion: { state: EngineSnapshot['lifecycle']; finish: Finish } | undefined;
  let available = true;

  const engine = new BookSceneEngine(mount, {
    bookTitle: '개발 노트',
    bookSubtitle: '웹 개발 포트폴리오',
    aspectRatio: 'portrait_3_4',
    paperFinish: 'matte_editorial',
    coverFinish: 'modern_hardcover',
    coverFrontUrl: front,
    coverBackUrl: front,
    pageUrls,
    pagesDetail: [],
  }, {
    onSnapshot({ lifecycle }) {
      if (completion?.state !== lifecycle) return;
      const { finish } = completion;
      completion = undefined;
      finish();
    },
    onFlashUpdate(opacity, color) {
      flash.style.opacity = String(opacity);
      flash.style.backgroundColor = color;
    },
  });

  const canvas = mount.querySelector('canvas');
  canvas?.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    available = false;
    const finish = completion?.finish;
    completion = undefined;
    engine.pauseRendering();
    finish?.();
  });

  try {
    await engine.ready;
  } catch (error) {
    engine.dispose();
    throw error;
  }

  const currentOpen = () => readingPreset(mount.clientWidth / Math.max(1, mount.clientHeight));
  const spreadNumber = (page: number) => isSingle ? page : page / 2;
  const start = (state: EngineSnapshot['lifecycle'], finish: Finish, play: () => void) => {
    if (!available) throw new Error('Book renderer is unavailable');
    play();
    completion = { state, finish };
    engine.startRendering();
  };

  return {
    open(finish: Finish) {
      start('open', finish, () => engine.playBookOpen(currentOpen(), isSingle ? 1 : 0));
    },
    flip(from: number, to: number, index: number, finish: Finish) {
      const direction = to > from ? 1 : -1;
      const preset = PAGE_FLIP_PRESETS[index - 1];
      start('open', finish, () => {
        engine.setReadingSpread(spreadNumber(from), currentOpen());
        engine.playPageFlip({
          ...preset,
          duration: index === 4 ? .9 : Math.min(preset.duration, .84),
          effects: {
            ...preset.effects,
            bloomBoost: preset.effects.bloomBoost * .35,
            edgeGlowIntensity: preset.effects.edgeGlowIntensity * .52,
          },
        }, direction, spreadNumber(to));
      });
    },
    dive(from: number, side: Side, destination: string, finish: Finish) {
      const index = divePresets[destination];
      if (!index) return false;
      const preset = PORTAL_DIVE_PRESETS[index - 1];
      const reading = currentOpen();
      start('detail', finish, () => {
        engine.setReadingSpread(spreadNumber(from), reading);
        engine.playPortalDive({
          ...preset,
          duration: .88,
          dive: {
            ...preset.dive,
            fovStart: reading.camera.endFov,
            cameraRollDeg: Math.max(-16, Math.min(16, preset.dive.cameraRollDeg)),
            flashIntensity: .12,
            bloomPeak: Math.min(.56, preset.dive.bloomPeak),
            particleCount: Math.min(120, preset.dive.particleCount),
          },
        }, side === 'single' ? 'right' : side);
      });
      return true;
    },
    pause() {
      completion = undefined;
      engine.pauseRendering();
      flash.style.opacity = '0';
    },
    dispose() {
      completion = undefined;
      engine.dispose();
    },
  };
}
