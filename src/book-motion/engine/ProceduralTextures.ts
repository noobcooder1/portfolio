import * as THREE from 'three';
import { CoverFinishKey, PageDetailContent, PaperFinishKey } from '../types/motion';

function configureColorTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function configureLinearTexture(canvas: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createLeatherBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = 115 + Math.floor((Math.random() - 0.5) * 65);
    img.data[i] = n;
    img.data[i + 1] = n;
    img.data[i + 2] = n;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = configureLinearTexture(canvas, true);
  tex.repeat.set(3, 4);
  return tex;
}

export function createPaperBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 4 + Math.random() * 14;
    const v = 115 + Math.floor(Math.random() * 35);
    ctx.strokeStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len * (Math.random() - 0.5), y + len * (Math.random() - 0.5));
    ctx.stroke();
  }
  const tex = configureLinearTexture(canvas, true);
  tex.repeat.set(2, 2);
  return tex;
}

export function createPageEdgeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ddd1b8';
  ctx.fillRect(0, 0, 128, 512);

  for (let y = 0; y < 512; y += 3) {
    const shade = 195 + Math.floor(Math.sin(y * 0.45) * 18 + Math.random() * 16);
    ctx.fillStyle = `rgb(${shade}, ${shade - 12}, ${shade - 28})`;
    ctx.fillRect(0, y, 128, 2);
  }
  const tex = configureColorTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function drawOrnateCorner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sx: number,
  sy: number,
  color: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 95);
  ctx.lineTo(0, 0);
  ctx.lineTo(95, 0);
  ctx.stroke();

  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(14, 72);
  ctx.quadraticCurveTo(14, 14, 72, 14);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(22, 22, 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function createProceduralCoverTexture(
  title: string,
  subtitle: string,
  finish: CoverFinishKey,
  isBack = false
): THREE.CanvasTexture {
  const w = 1024;
  const h = 1365;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const palette =
    finish === 'leather_gold'
      ? {
          bg1: '#1c1421',
          bg2: '#0e0a12',
          accent: '#e4be6c',
          accentSoft: 'rgba(228, 190, 108, 0.32)',
          text: '#f5dfaa',
        }
      : finish === 'modern_hardcover'
      ? {
          bg1: '#1d2430',
          bg2: '#11161f',
          accent: '#e2e8f0',
          accentSoft: 'rgba(226, 232, 240, 0.25)',
          text: '#f8fafc',
        }
      : {
          bg1: '#0a1929',
          bg2: '#050b14',
          accent: '#46f0ff',
          accentSoft: 'rgba(70, 240, 255, 0.34)',
          text: '#cbfbff',
        };

  const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, 60, w * 0.5, h * 0.5, h * 0.72);
  grad.addColorStop(0, palette.bg1);
  grad.addColorStop(1, palette.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle leather / cloth weave texture
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Spine crease shadow on left (or right for back cover)
  const creaseGrad = isBack
    ? ctx.createLinearGradient(w - 90, 0, w, 0)
    : ctx.createLinearGradient(0, 0, 90, 0);
  if (isBack) {
    creaseGrad.addColorStop(0, 'rgba(0,0,0,0)');
    creaseGrad.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = creaseGrad;
    ctx.fillRect(w - 90, 0, 90, h);
  } else {
    creaseGrad.addColorStop(0, 'rgba(0,0,0,0.55)');
    creaseGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = creaseGrad;
    ctx.fillRect(0, 0, 90, h);
  }

  // Outer & Inner frame
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(56, 56, w - 112, h - 112);
  ctx.strokeStyle = palette.accentSoft;
  ctx.lineWidth = 2;
  ctx.strokeRect(76, 76, w - 152, h - 152);

  // Ornate corners
  drawOrnateCorner(ctx, 84, 84, 1, 1, palette.accent);
  drawOrnateCorner(ctx, w - 84, 84, -1, 1, palette.accent);
  drawOrnateCorner(ctx, 84, h - 84, 1, -1, palette.accent);
  drawOrnateCorner(ctx, w - 84, h - 84, -1, -1, palette.accent);

  const cx = w * 0.52;
  const cy = isBack ? h * 0.5 : h * 0.45;

  // Central geometric astrolabe / sigil emblem
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, isBack ? 140 : 210, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = palette.accentSoft;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, isBack ? 115 : 178, 0, Math.PI * 2);
  ctx.stroke();

  const starRadius = isBack ? 110 : 170;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 2;
  for (let s = 0; s < 2; s++) {
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const a = (i * Math.PI) / 2 + (s * Math.PI) / 4;
      const px = Math.cos(a) * starRadius;
      const py = Math.sin(a) * starRadius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Sun / core rays
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI * 2) / 24;
    ctx.strokeStyle = i % 2 === 0 ? palette.accent : palette.accentSoft;
    ctx.lineWidth = i % 2 === 0 ? 2.5 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (starRadius * 0.35), Math.sin(a) * (starRadius * 0.35));
    ctx.lineTo(Math.cos(a) * (starRadius * 0.62), Math.sin(a) * (starRadius * 0.62));
    ctx.stroke();
  }

  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.textAlign = 'center';
  if (!isBack) {
    ctx.fillStyle = palette.accentSoft;
    ctx.font = '600 24px "Cinzel", Georgia, serif';
    ctx.fillText('EDITION ARCHIVE · PLACEHOLDER COVER', cx, 185);

    ctx.fillStyle = palette.text;
    ctx.font = '700 54px "Cinzel", Georgia, serif';
    const words = title.split(' ');
    if (words.length > 2) {
      const mid = Math.ceil(words.length / 2);
      ctx.fillText(words.slice(0, mid).join(' '), cx, h * 0.73);
      ctx.fillText(words.slice(mid).join(' '), cx, h * 0.785);
    } else {
      ctx.fillText(title, cx, h * 0.75);
    }

    ctx.fillStyle = palette.accent;
    ctx.font = '500 25px "Noto Sans KR", sans-serif';
    ctx.fillText(subtitle, cx, h * 0.845);

    ctx.fillStyle = palette.accentSoft;
    ctx.font = '400 20px "Noto Sans KR", sans-serif';
    ctx.fillText('추후 직접 만드신 표지 이미지로 언제든 교체하실 수 있습니다', cx, h - 115);
  } else {
    ctx.fillStyle = palette.accent;
    ctx.font = '600 28px "Cinzel", Georgia, serif';
    ctx.fillText('3D BOOK MOTION STUDIO', cx, h * 0.74);
    ctx.fillStyle = palette.accentSoft;
    ctx.font = '400 22px "Noto Sans KR", sans-serif';
    ctx.fillText('CUSTOM BACK COVER SLOT', cx, h * 0.785);
  }

  return configureColorTexture(canvas);
}

export function createProceduralSpineTexture(
  title: string,
  finish: CoverFinishKey
): THREE.CanvasTexture {
  const w = 256;
  const h = 1365;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bg =
    finish === 'leather_gold' ? '#160f1b' : finish === 'modern_hardcover' ? '#161c26' : '#081422';
  const accent =
    finish === 'leather_gold' ? '#e4be6c' : finish === 'modern_hardcover' ? '#e2e8f0' : '#46f0ff';

  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#070609');
  grad.addColorStop(0.25, bg);
  grad.addColorStop(0.5, bg);
  grad.addColorStop(0.75, bg);
  grad.addColorStop(1, '#070609');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Raised bookbinding bands
  const bandYs = [150, 290, 1075, 1215];
  for (const by of bandYs) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, by - 12, w, 24);
    ctx.fillStyle = accent;
    ctx.fillRect(16, by - 4, w - 32, 8);
  }

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.font = '700 34px "Cinzel", Georgia, serif';
  ctx.fillText(title, 0, 0);
  ctx.restore();

  return configureColorTexture(canvas);
}

export function createProceduralPageTexture(
  pageIndex: number,
  paperFinish: PaperFinishKey,
  detail?: PageDetailContent
): THREE.CanvasTexture {
  const w = 1024;
  const h = 1365;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const isLeft = pageIndex % 2 === 0;
  const paperPalette =
    paperFinish === 'parchment'
      ? { base: '#f4ead3', edge: '#dfcca6', ink: '#2c2218', sub: '#6f593e' }
      : paperFinish === 'matte_editorial'
      ? { base: '#f6f6f4', edge: '#e3e4e0', ink: '#18181b', sub: '#52525b' }
      : paperFinish === 'satin_art'
      ? { base: '#fbfaf7', edge: '#e9e4da', ink: '#171923', sub: '#4a5568' }
      : { base: '#efe8d8', edge: '#d9ccb2', ink: '#27221d', sub: '#665b4c' };

  ctx.fillStyle = paperPalette.base;
  ctx.fillRect(0, 0, w, h);

  // Subtle paper vignette + spine gutter shading
  const gutterGrad = isLeft
    ? ctx.createLinearGradient(w - 140, 0, w, 0)
    : ctx.createLinearGradient(0, 0, 140, 0);
  if (isLeft) {
    gutterGrad.addColorStop(0, 'rgba(0,0,0,0)');
    gutterGrad.addColorStop(1, 'rgba(55,38,18,0.22)');
    ctx.fillStyle = gutterGrad;
    ctx.fillRect(w - 140, 0, 140, h);
  } else {
    gutterGrad.addColorStop(0, 'rgba(55,38,18,0.22)');
    gutterGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gutterGrad;
    ctx.fillRect(0, 0, 140, h);
  }

  // Micro paper grain
  for (let i = 0; i < 3800; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(130,100,60,0.035)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }

  const accent = detail?.accentColor ?? '#c89b3c';

  // Inner editorial frame
  ctx.strokeStyle = 'rgba(120, 96, 62, 0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 72, w - 144, h - 144);

  // Header metadata
  ctx.fillStyle = paperPalette.sub;
  ctx.textAlign = 'center';
  ctx.font = '600 20px "Cinzel", Georgia, serif';
  ctx.fillText(detail?.chapterLabel ?? `CHAPTER ${pageIndex + 1}`, w / 2, 132);

  // Illustrated plate card on page
  const cardX = 128;
  const cardY = 175;
  const cardW = w - 256;
  const cardH = 520;

  const plateGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  plateGrad.addColorStop(0, '#141724');
  plateGrad.addColorStop(1, '#231b2c');
  ctx.fillStyle = plateGrad;
  ctx.fillRect(cardX, cardY, cardW, cardH);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(cardX + 12, cardY + 12, cardW - 24, cardH - 24);

  // Draw distinct geometric illustration per page index
  ctx.save();
  ctx.translate(w / 2, cardY + cardH / 2);
  const motif = pageIndex % 6;

  // Background aura inside illustration plate
  const aura = ctx.createRadialGradient(0, 0, 10, 0, 0, 210);
  aura.addColorStop(0, `${accent}55`);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, 210, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  if (motif === 0) {
    // Astrolabe Rings
    for (const r of [60, 115, 165]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 30, Math.sin(a) * 30);
      ctx.lineTo(Math.cos(a) * 185, Math.sin(a) * 185);
      ctx.stroke();
    }
  } else if (motif === 1) {
    // Celestial Constellation Diamond
    ctx.beginPath();
    ctx.arc(0, 0, 150, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const b = ((i + 2) * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 150, Math.sin(a) * 150);
      ctx.lineTo(Math.cos(b) * 150, Math.sin(b) * 150);
      ctx.stroke();
    }
  } else if (motif === 2) {
    // Rising Flame / Sunburst Crest
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI * 2) / 16;
      const r = i % 2 === 0 ? 170 : 95;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.stroke();
  } else if (motif === 3) {
    // Prism Triangle Stack
    for (let k = 0; k < 3; k++) {
      const r = 70 + k * 42;
      ctx.beginPath();
      for (let i = 0; i <= 3; i++) {
        const a = (i * Math.PI * 2) / 3 - Math.PI / 2 + k * 0.25;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (motif === 4) {
    // Botanical Arch / Moon
    ctx.beginPath();
    ctx.arc(0, 20, 130, Math.PI, 0);
    ctx.lineTo(130, 150);
    ctx.lineTo(-130, 150);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -35, 48, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Eclipse Corona
    ctx.fillStyle = '#09090d';
    ctx.beginPath();
    ctx.arc(0, 0, 82, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (const r of [110, 145, 178]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Page Title & Copy
  ctx.fillStyle = paperPalette.ink;
  ctx.textAlign = 'center';
  ctx.font = '700 40px "Noto Serif KR", Georgia, serif';
  ctx.fillText(detail?.title ?? `페이지 ${pageIndex + 1}`, w / 2, 790);

  ctx.fillStyle = paperPalette.sub;
  ctx.font = '500 24px "Noto Sans KR", sans-serif';
  ctx.fillText(detail?.subtitle ?? '커스텀 디자인 슬롯', w / 2, 845);

  // Decorative divider
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 120, 890);
  ctx.lineTo(w / 2 + 120, 890);
  ctx.stroke();

  // Simulated clean text lines + interactive hint pill
  ctx.fillStyle = 'rgba(60, 48, 34, 0.72)';
  ctx.font = '400 23px "Noto Sans KR", sans-serif';
  const summary =
    detail?.summary ??
    '직접 제작하신 이미지로 이 페이지를 교체하실 수 있습니다. 클릭하면 상세 페이지로 이동합니다.';
  wrapText(ctx, summary, w / 2, 955, w - 250, 38);

  // Click Hint Pill
  ctx.fillStyle = 'rgba(22, 20, 28, 0.88)';
  roundRect(ctx, w / 2 - 205, 1145, 410, 56, 28);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  roundRect(ctx, w / 2 - 205, 1145, 410, 56, 28);
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = '600 21px "Noto Sans KR", sans-serif';
  ctx.fillText('✦ 클릭하여 빛과 함께 상세 페이지 진입', w / 2, 1181);

  // Page number footer
  ctx.fillStyle = paperPalette.sub;
  ctx.font = '600 22px "Cinzel", Georgia, serif';
  ctx.fillText(`— ${pageIndex + 1} —`, w / 2, h - 102);

  return configureColorTexture(canvas);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const chars = Array.from(text);
  let line = '';
  let currentY = y;
  let lines = 0;

  for (let i = 0; i < chars.length; i++) {
    const testLine = line + chars[i];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && i > 0) {
      ctx.fillText(line.trim(), x, currentY);
      line = chars[i];
      currentY += lineHeight;
      lines++;
      if (lines >= 4) break;
    } else {
      line = testLine;
    }
  }
  if (lines < 4 && line.trim()) {
    ctx.fillText(line.trim(), x, currentY);
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createSoftGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return configureColorTexture(canvas);
}

export function createMagicSigilTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(cx, cy);

  const glow = ctx.createRadialGradient(0, 0, 40, 0, 0, 480);
  glow.addColorStop(0, 'rgba(255,255,255,0.38)');
  glow.addColorStop(0.65, 'rgba(255,255,255,0.08)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 480, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  for (const [r, lw] of [
    [450, 5],
    [420, 2],
    [350, 4],
    [255, 2],
    [160, 4],
  ]) {
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 12-point star + ticks
  for (let i = 0; i < 72; i++) {
    const a = (i * Math.PI * 2) / 72;
    const inner = i % 6 === 0 ? 350 : 395;
    ctx.lineWidth = i % 6 === 0 ? 4 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * 420, Math.sin(a) * 420);
    ctx.stroke();
  }

  // Two rotated triangles (hexagram)
  ctx.lineWidth = 3.5;
  for (let s = 0; s < 2; s++) {
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = (i * Math.PI * 2) / 3 + (s * Math.PI) / 3;
      const px = Math.cos(a) * 348;
      const py = Math.sin(a) * 348;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Inner square rotations
  ctx.lineWidth = 2.5;
  for (let s = 0; s < 2; s++) {
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const a = (i * Math.PI) / 2 + (s * Math.PI) / 4;
      const px = Math.cos(a) * 252;
      const py = Math.sin(a) * 252;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  ctx.restore();
  return configureColorTexture(canvas);
}

export function createCyberGridTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2;
  const step = 32;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, size - 8, size - 8);
  return configureColorTexture(canvas);
}

export function createStudioEnvTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#3a4664');
  grad.addColorStop(0.45, '#191d2b');
  grad.addColorStop(1, '#090a10');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft studio highlight strips for realistic gold & cover reflections
  const strips = [
    { x: 120, y: 55, rx: 95, ry: 22, color: 'rgba(255,235,200,0.65)' },
    { x: 390, y: 70, rx: 75, ry: 28, color: 'rgba(130,210,255,0.5)' },
    { x: 256, y: 24, rx: 140, ry: 16, color: 'rgba(255,255,255,0.45)' },
  ];
  for (const s of strips) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.scale(1, s.ry / s.rx);
    const rg = ctx.createRadialGradient(0, 0, 2, 0, 0, s.rx);
    rg.addColorStop(0, s.color);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, s.rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = configureColorTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}
