import * as THREE from 'three';
import { clamp01 } from '../presets/easing';

function gutterArch(distanceFromSpine: number, openAmount: number): number {
  return openAmount * 0.088 * Math.pow(Math.sin(distanceFromSpine * Math.PI * 0.92), 0.85);
}

export interface SheetCurveParams {
  flipProgress: number; // 0 = right side resting, 1 = left side resting
  curlHeight: number;
  cornerPeel: number;
  twistPhase: number;
  flutterAmp: number;
  flutterFreq: number;
  elapsedSec: number;
  openAmount: number; // 0..1
  pageLiftPull?: number; // extra portal suction bulge
}

/**
 * 실시간 3D 곡면 종이 지오메트리 (앞면/뒷면 분리 매핑 + 아치·모서리 비틀림·플러터 변형)
 * 책등(Spine)은 x = 0, Z축(-height/2 ~ +height/2)을 따라 놓입니다.
 */
export class CurvedSheetPair {
  public readonly frontGeo: THREE.BufferGeometry;
  public readonly backGeo: THREE.BufferGeometry;
  private readonly cols: number;
  private readonly rows: number;
  private width: number;
  private height: number;
  private readonly basePositions: Float32Array;
  private readonly normalsScratch: Float32Array;

  constructor(width: number, height: number, cols = 34, rows = 18) {
    this.width = width;
    this.height = height;
    this.cols = cols;
    this.rows = rows;

    const vertCount = (cols + 1) * (rows + 1);
    this.basePositions = new Float32Array(vertCount * 3);
    this.normalsScratch = new Float32Array(vertCount * 3);

    const frontUvs = new Float32Array(vertCount * 2);
    const backUvs = new Float32Array(vertCount * 2);

    let ptr = 0;
    let uvPtr = 0;
    for (let r = 0; r <= rows; r++) {
      const vNorm = r / rows; // 0 (bottom +Z) .. 1 (top -Z)
      for (let c = 0; c <= cols; c++) {
        const uNorm = c / cols; // 0 (spine) .. 1 (outer edge)
        this.basePositions[ptr++] = uNorm;
        this.basePositions[ptr++] = vNorm;
        this.basePositions[ptr++] = 0;

        frontUvs[uvPtr] = uNorm;
        frontUvs[uvPtr + 1] = vNorm;

        backUvs[uvPtr] = 1 - uNorm;
        backUvs[uvPtr + 1] = vNorm;
        uvPtr += 2;
      }
    }

    const frontIndices: number[] = [];
    const backIndices: number[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = a + 1;
        const d = (r + 1) * (cols + 1) + c;
        const e = d + 1;

        // +Y facing when flat on right side (top is -Z, bottom is +Z)
        frontIndices.push(a, b, e);
        frontIndices.push(a, e, d);

        // -Y facing when flat on right -> becomes +Y facing when flipped 180 deg to left
        backIndices.push(a, e, b);
        backIndices.push(a, d, e);
      }
    }

    this.frontGeo = new THREE.BufferGeometry();
    this.frontGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3));
    this.frontGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3));
    this.frontGeo.setAttribute('uv', new THREE.BufferAttribute(frontUvs, 2));
    this.frontGeo.setIndex(frontIndices);

    this.backGeo = new THREE.BufferGeometry();
    this.backGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3));
    this.backGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3));
    this.backGeo.setAttribute('uv', new THREE.BufferAttribute(backUvs, 2));
    this.backGeo.setIndex(backIndices);
  }

  public setDimensions(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  public updateTurning(params: SheetCurveParams): void {
    const {
      flipProgress,
      curlHeight,
      cornerPeel,
      twistPhase,
      flutterAmp,
      flutterFreq,
      elapsedSec,
      openAmount,
      pageLiftPull = 0,
    } = params;

    const p = clamp01(flipProgress);
    const bell = Math.sin(p * Math.PI); // 0 at ends, 1 at apex
    const cols = this.cols;
    const rows = this.rows;

    const frontPos = this.frontGeo.attributes.position.array as Float32Array;
    const backPos = this.backGeo.attributes.position.array as Float32Array;
    const frontNorm = this.frontGeo.attributes.normal.array as Float32Array;
    const backNorm = this.backGeo.attributes.normal.array as Float32Array;

    // 1. Compute base mid-surface vertex positions
    for (let r = 0; r <= rows; r++) {
      const vNorm = r / rows; // 0 = bottom (+Z), 1 = top (-Z)
      const zBase = (0.5 - vNorm) * this.height;

      for (let c = 0; c <= cols; c++) {
        const idx = (r * (cols + 1) + c) * 3;
        const uNorm = c / cols; // 0 = spine, 1 = outer

        // Gutter arch at start/end when open
        const gutterLift = gutterArch(uNorm, openAmount);

        // Local phase lag so bottom corner peels earlier and top lags gracefully
        const cornerAdvance = (1 - vNorm) * (cornerPeel * 0.24 + twistPhase * 0.42);
        const edgeLag = uNorm * twistPhase * 0.28 + (1 - uNorm) * 0.08;
        const localOffset = bell * (cornerAdvance - edgeLag);
        const pLocal = clamp01(p + localOffset * 0.48);

        // Rotation angle from +X (0) to -X (PI)
        const theta = pLocal * Math.PI;
        const rDist = uNorm * this.width;

        // Arch bulge perpendicular to chord during mid-flight
        const sheetBow = bell * curlHeight * 0.34 * Math.sin(uNorm * Math.PI);
        const flutter =
          bell * flutterAmp * Math.sin(elapsedSec * flutterFreq + uNorm * 4.5 + vNorm * 2.2) * uNorm;

        // Normal to the rotated radial vector (-sin(theta), cos(theta))
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        const x = rDist * cosT - (sheetBow + flutter) * sinT * 0.35;
        const y =
          rDist * sinT +
          (sheetBow + flutter) * cosT * 0.35 +
          gutterLift * (1 - bell) +
          bell * curlHeight * 0.16 * uNorm +
          pageLiftPull * Math.sin(uNorm * Math.PI) * Math.sin(vNorm * Math.PI);

        // Subtle longitudinal Z ripple on corner peel
        const zWarp = bell * cornerPeel * 0.045 * Math.sin(uNorm * Math.PI) * (0.5 - vNorm);

        this.normalsScratch[idx] = x;
        this.normalsScratch[idx + 1] = y;
        this.normalsScratch[idx + 2] = zBase + zWarp;
      }
    }

    // 2. Compute smooth surface normals via central differences & offset front/back surfaces
    const halfThick = 0.0011;
    for (let r = 0; r <= rows; r++) {
      const rPrev = Math.max(0, r - 1);
      const rNext = Math.min(rows, r + 1);
      for (let c = 0; c <= cols; c++) {
        const cPrev = Math.max(0, c - 1);
        const cNext = Math.min(cols, c + 1);

        const idx = (r * (cols + 1) + c) * 3;
        const iLeft = (r * (cols + 1) + cPrev) * 3;
        const iRight = (r * (cols + 1) + cNext) * 3;
        const iDown = (rPrev * (cols + 1) + c) * 3;
        const iUp = (rNext * (cols + 1) + c) * 3;

        // Tangent along +u (spine -> edge)
        const tux = this.normalsScratch[iRight] - this.normalsScratch[iLeft];
        const tuy = this.normalsScratch[iRight + 1] - this.normalsScratch[iLeft + 1];
        const tuz = this.normalsScratch[iRight + 2] - this.normalsScratch[iLeft + 2];

        // Tangent along +v (bottom +Z -> top -Z)
        const tvx = this.normalsScratch[iUp] - this.normalsScratch[iDown];
        const tvy = this.normalsScratch[iUp + 1] - this.normalsScratch[iDown + 1];
        const tvz = this.normalsScratch[iUp + 2] - this.normalsScratch[iDown + 2];

        // Cross(tu, tv): when flat (+X x -Z) = +Y!
        let nx = tuy * tvz - tuz * tvy;
        let ny = tuz * tvx - tux * tvz;
        let nz = tux * tvy - tuy * tvx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;

        const px = this.normalsScratch[idx];
        const py = this.normalsScratch[idx + 1];
        const pz = this.normalsScratch[idx + 2];

        frontPos[idx] = px + nx * halfThick;
        frontPos[idx + 1] = py + ny * halfThick;
        frontPos[idx + 2] = pz + nz * halfThick;

        backPos[idx] = px - nx * halfThick;
        backPos[idx + 1] = py - ny * halfThick;
        backPos[idx + 2] = pz - nz * halfThick;

        frontNorm[idx] = nx;
        frontNorm[idx + 1] = ny;
        frontNorm[idx + 2] = nz;

        backNorm[idx] = -nx;
        backNorm[idx + 1] = -ny;
        backNorm[idx + 2] = -nz;
      }
    }

    this.frontGeo.attributes.position.needsUpdate = true;
    this.frontGeo.attributes.normal.needsUpdate = true;
    this.backGeo.attributes.position.needsUpdate = true;
    this.backGeo.attributes.normal.needsUpdate = true;
    this.frontGeo.computeBoundingSphere();
    this.backGeo.computeBoundingSphere();
  }

  public dispose(): void {
    this.frontGeo.dispose();
    this.backGeo.dispose();
  }
}

/**
 * 펼쳐진 책의 좌측/우측 고정 페이지 상단 곡면 메쉬 (책등 쪽으로 자연스럽게 말려 들어가는 아치형 + 포털 부풀림 지원)
 */
export class RestingPageGeometry {
  public readonly geometry: THREE.BufferGeometry;
  private readonly cols: number;
  private readonly rows: number;
  private readonly side: 'left' | 'right';
  private width: number;
  private height: number;

  constructor(side: 'left' | 'right', width: number, height: number, cols = 28, rows = 14) {
    this.side = side;
    this.width = width;
    this.height = height;
    this.cols = cols;
    this.rows = rows;

    const vertCount = (cols + 1) * (rows + 1);
    const uvs = new Float32Array(vertCount * 2);
    let ptr = 0;
    for (let r = 0; r <= rows; r++) {
      const vNorm = r / rows;
      for (let c = 0; c <= cols; c++) {
        const uNorm = c / cols;
        uvs[ptr++] = uNorm;
        uvs[ptr++] = vNorm;
      }
    }

    const indices: number[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = a + 1;
        const d = (r + 1) * (cols + 1) + c;
        const e = d + 1;
        indices.push(a, b, e);
        indices.push(a, e, d);
      }
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geometry.setIndex(indices);
    this.update(1, 0, 0);
  }

  public setDimensions(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  public update(openAmount: number, portalLift = 0, landingBounce = 0): void {
    const pos = this.geometry.attributes.position.array as Float32Array;
    const cols = this.cols;
    const rows = this.rows;

    for (let r = 0; r <= rows; r++) {
      const vNorm = r / rows;
      const z = (0.5 - vNorm) * this.height;
      const vBell = Math.sin(vNorm * Math.PI);

      for (let c = 0; c <= cols; c++) {
        const idx = (r * (cols + 1) + c) * 3;
        const uNorm = c / cols; // 0 (leftmost) .. 1 (rightmost)

        // Normalized distance from spine (0 at spine, 1 at outer edge)
        const distFromSpine = this.side === 'right' ? uNorm : 1 - uNorm;
        const x = this.side === 'right' ? distFromSpine * this.width : -distFromSpine * this.width;

        // Open-book spine gutter arch + outer paper settle
        const arch =
          gutterArch(distFromSpine, openAmount) +
          landingBounce * Math.sin(distFromSpine * Math.PI) * 0.45;

        // Portal suction dome effect when user clicks this page
        const dome =
          portalLift * Math.sin(distFromSpine * Math.PI) * vBell;

        pos[idx] = x;
        pos[idx + 1] = arch + dome;
        pos[idx + 2] = z;
      }
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
  }

  public dispose(): void {
    this.geometry.dispose();
  }
}
