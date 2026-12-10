import { BookSceneEngine } from './engine/BookSceneEngine';
import { BOOK_RATIO_DIMENSIONS } from './config/bookAssets';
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

const pageSize = BOOK_RATIO_DIMENSIONS.portrait_3_4;
type Vector = [number, number, number];

function frameBook(viewport: DOMRect, bounds: DOMRect, width: number, centerX: number, surfaceY: number, depthScale = 1) {
  if (!viewport.width || !viewport.height || !bounds.width || !bounds.height) {
    throw new Error('Book bounds are unavailable');
  }
  const fov = 36;
  const unitsPerPixel = Math.max(width / bounds.width, pageSize.height * depthScale / bounds.height);
  const distance = viewport.height * unitsPerPixel / (2 * Math.tan(fov * Math.PI / 360));
  const x = centerX - (bounds.left + bounds.width / 2 - viewport.left - viewport.width / 2) * unitsPerPixel;
  const z = -(bounds.top + bounds.height / 2 - viewport.top - viewport.height / 2) * unitsPerPixel;

  // Compensate for the studio rig's camera offsets and keep a slight overhead tilt.
  return {
    fov,
    pos: [x, surfaceY + distance - .26, z + distance * .07 - .52] as Vector,
    target: [x, surfaceY + .52, z] as Vector,
  };
}

function readingPreset(viewport: DOMRect, cover: DOMRect, stage: DOMRect, isSingle: boolean): BookOpenPreset {
  const coverBounds = cover.width ? cover : new DOMRect(
    stage.left + stage.width * .25, stage.top, stage.width / 2, stage.height,
  );
  const closed = frameBook(viewport, coverBounds, pageSize.width + .065, .03, .27);
  const openWidth = pageSize.width * (isSingle ? 1 : 2);
  const openDepthScale = (stage.height / stage.width) / (pageSize.height / openWidth);
  const open = frameBook(viewport, stage, openWidth, isSingle ? pageSize.width / 2 : 0, .20, openDepthScale);
  const midDistance = Math.max(5.2, 3.2 * viewport.height / viewport.width);
  return {
    ...openPreset,
    duration: 2.55,
    bookMotion: {
      ...openPreset.bookMotion,
      startPos: [0, 0, 0],
      startRot: [0, 0, 0],
      endRot: [0, 0, 0],
      endDepthScale: openDepthScale,
      spineGlowColor: '#bd91fc',
      spineGlowPeak: 1.45,
    },
    camera: {
      ...openPreset.camera,
      startPos: closed.pos,
      startTarget: closed.target,
      startFov: closed.fov,
      midPos: [.40, midDistance * .72, midDistance * .52],
      endPos: open.pos,
      endTarget: open.target,
      endFov: open.fov,
      orbitSweepDeg: 12,
    },
    effects: {
      ...openPreset.effects,
      rimLightColor: '#bd9ef7',
      particleColor: '#e6d8ff',
      magicRingColor: '#c7a2ed',
      bloomStrengthBase: .18,
      bloomStrengthPeak: .58,
      particleCount: 150,
    },
  };
}

function drawPageText(context: CanvasRenderingContext2D, element: Element, bounds: DOMRect) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const copy = node.textContent ?? '';
    if (!copy.trim()) continue;
    const style = getComputedStyle(node.parentElement ?? element);
    context.fillStyle = style.color;
    context.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
    context.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    const metrics = context.measureText('개M');
    const paintLine = (start: number, end: number, box: DOMRect) => {
      const opticalCenter = metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent;
      const baseline = box.top + (box.height + (Number.isFinite(opticalCenter) ? opticalCenter : box.height * .6)) / 2;
      context.fillText(copy.slice(start, end), box.left - bounds.left, baseline - bounds.top);
    };

    let lineStart = 0;
    let lineBox: DOMRect | undefined;
    // Range boxes preserve the browser's actual line breaks and positions.
    for (let offset = 0; offset < copy.length; offset += 1) {
      range.setStart(node, offset);
      range.setEnd(node, offset + 1);
      const box = range.getBoundingClientRect();
      if (!box.width) continue;
      if (lineBox && Math.abs(box.top - lineBox.top) > 1) {
        paintLine(lineStart, offset, lineBox);
        lineBox = undefined;
      }
      if (!lineBox) {
        lineStart = offset;
        lineBox = box;
      }
    }
    if (lineBox) paintLine(lineStart, copy.length, lineBox);
  }
}

function pageTexture(page: HTMLElement) {
  if (page.dataset.bookArt) return page.dataset.bookArt;
  const image = page.querySelector('img');
  if (page.classList.contains('portfolio-book__cover')) return image?.src;

  const bounds = page.getBoundingClientRect();
  const scale = Math.min(2, 1024 / bounds.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(bounds.width * scale);
  canvas.height = Math.ceil(bounds.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  context.scale(scale, scale);
  context.fillStyle = getComputedStyle(page).backgroundColor;
  context.fillRect(0, 0, bounds.width, bounds.height);
  for (const element of page.querySelectorAll('.portfolio-book__label, h2, .portfolio-book__description, .portfolio-book__action')) {
    drawPageText(context, element, bounds);
  }
  if (image?.naturalWidth) {
    const imageBox = image.getBoundingClientRect();
    context.drawImage(image, imageBox.left - bounds.left, imageBox.top - bounds.top, imageBox.width, imageBox.height);
  }
  return canvas.toDataURL('image/webp', .9);
}

function withReadingLayout<T>(cover: HTMLElement, pages: HTMLElement[], measure: () => T) {
  const book = cover.closest('[data-book]')!;
  const closed = book.hasAttribute('data-book-closed');
  const coverPosition = cover.style.position;
  const saved = pages.map(page => ({ hidden: page.hidden, side: page.dataset.bookSide }));

  // Temporarily expose the reading layout before any paint.
  try {
    book.removeAttribute('data-book-closed');
    cover.style.position = 'absolute';
    return measure();
  } finally {
    for (const [index, page] of pages.entries()) {
      page.hidden = saved[index].hidden;
      if (saved[index].side) page.dataset.bookSide = saved[index].side;
      else delete page.dataset.bookSide;
    }
    cover.style.position = coverPosition;
    book.toggleAttribute('data-book-closed', closed);
  }
}

function exposeSpread(pages: HTMLElement[], start: number, count: number) {
  for (const [index, page] of pages.entries()) {
    page.hidden = index < start || index >= start + count;
    if (!page.hidden) page.dataset.bookSide = count === 1 ? 'single' : index === start ? 'left' : 'right';
  }
}

export async function createPortfolioScene(
  mount: HTMLElement,
  flash: HTMLElement,
  cover: HTMLElement,
  pages: HTMLElement[],
  isSingle: boolean,
) {
  const stage = pages[0].parentElement!;
  const front = cover.dataset.bookArt || cover.querySelector('img')?.src;
  const binding = pages[0].querySelector('img')?.src;
  const images = stage.querySelectorAll<HTMLImageElement>('.portfolio-book__preview');
  await Promise.all([...images].map(image => image.decode().catch(() => undefined)));
  const pageCount = isSingle ? 1 : 2;
  const textures = withReadingLayout(cover, pages, () => {
    const result: (string | undefined)[] = [];
    for (let start = 0; start < pages.length; start += pageCount) {
      exposeSpread(pages, start, pageCount);
      result.push(...pages.slice(start, start + pageCount).map(pageTexture));
    }
    return result;
  });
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
    coverBackUrl: binding,
    spineUrl: binding,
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

  const currentOpen = (spread?: number) => {
    const coverBounds = cover.querySelector('img')?.getBoundingClientRect() ?? cover.getBoundingClientRect();
    const readingBounds = spread === undefined ? stage.getBoundingClientRect() : withReadingLayout(cover, pages, () => {
      exposeSpread(pages, spread * pageCount, pageCount);
      return stage.getBoundingClientRect();
    });
    return readingPreset(mount.getBoundingClientRect(), coverBounds, readingBounds, isSingle);
  };
  const spreadNumber = (page: number) => isSingle ? page : page / 2;
  const start = (state: EngineSnapshot['lifecycle'], finish: Finish, play: () => void) => {
    if (!available) throw new Error('Book renderer is unavailable');
    play();
    completion = { state, finish };
    engine.startRendering();
  };

  return {
    open(finish: Finish) {
      const firstSpread = isSingle ? 1 : 0;
      start('open', finish, () => engine.playBookOpen(currentOpen(firstSpread), firstSpread));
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
