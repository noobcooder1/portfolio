import * as THREE from 'three';
import { PortalDivePreset } from '../types/motion';
import {
  createCyberGridTexture,
  createMagicSigilTexture,
  createSoftGlowSpriteTexture,
} from './ProceduralTextures';
import { clamp01 } from '../presets/easing';

/**
 * 1) 책 펼치기 마법진 / 스캔 레이저 링
 * 2) 페이지 클릭 시 포털 게이트, 볼류메트릭 광선, 충격파 링, 워프 터널을 그리는 전담 3D 이펙트 리그
 */
export class PortalEffects3D {
  public readonly floorGroup = new THREE.Group();
  public readonly group = new THREE.Group();

  // Floor / under-book arcane ring
  private readonly floorSigilMesh: THREE.Mesh;
  private readonly floorSigilMat: THREE.MeshBasicMaterial;

  // Scan laser bar over book
  private readonly scanLaserMesh: THREE.Mesh;
  private readonly scanLaserMat: THREE.MeshBasicMaterial;

  // Page-centered portal rig
  public readonly portalGroup = new THREE.Group();
  private readonly portalSigilMesh: THREE.Mesh;
  private readonly portalSigilMat: THREE.MeshBasicMaterial;
  private readonly portalCoreGlowMesh: THREE.Mesh;
  private readonly portalCoreGlowMat: THREE.MeshBasicMaterial;

  private readonly shockwaves: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private readonly warpRings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private readonly godRayCones: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];

  private readonly sigilTex: THREE.CanvasTexture;
  private readonly gridTex: THREE.CanvasTexture;
  private readonly glowTex: THREE.CanvasTexture;

  constructor() {
    this.sigilTex = createMagicSigilTexture();
    this.gridTex = createCyberGridTexture();
    this.glowTex = createSoftGlowSpriteTexture();

    // 1. Floor Sigil
    const floorGeo = new THREE.PlaneGeometry(5.6, 5.6);
    this.floorSigilMat = new THREE.MeshBasicMaterial({
      map: this.sigilTex,
      color: '#56dcff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.floorSigilMesh = new THREE.Mesh(floorGeo, this.floorSigilMat);
    this.floorSigilMesh.rotation.x = -Math.PI / 2;
    this.floorGroup.add(this.floorSigilMesh);

    // 2. Scan Laser Line
    const laserGeo = new THREE.PlaneGeometry(2.3, 0.08);
    this.scanLaserMat = new THREE.MeshBasicMaterial({
      color: '#00f6ff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.scanLaserMesh = new THREE.Mesh(laserGeo, this.scanLaserMat);
    this.scanLaserMesh.rotation.x = -Math.PI / 2;
    this.group.add(this.scanLaserMesh);

    // 3. Portal Sigil Plane (lies just above clicked page facing +Y)
    const portalGeo = new THREE.PlaneGeometry(2.4, 2.4);
    this.portalSigilMat = new THREE.MeshBasicMaterial({
      map: this.sigilTex,
      color: '#ffd86b',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.portalSigilMesh = new THREE.Mesh(portalGeo, this.portalSigilMat);
    this.portalSigilMesh.rotation.x = -Math.PI / 2;
    this.portalGroup.add(this.portalSigilMesh);

    // 4. Intense Core Glow Sphere / Sprite
    const coreGeo = new THREE.PlaneGeometry(3.2, 3.2);
    this.portalCoreGlowMat = new THREE.MeshBasicMaterial({
      map: this.glowTex,
      color: '#fff6d8',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.portalCoreGlowMesh = new THREE.Mesh(coreGeo, this.portalCoreGlowMat);
    this.portalCoreGlowMesh.rotation.x = -Math.PI / 2;
    this.portalGroup.add(this.portalCoreGlowMesh);

    // 5. Shockwave Rings (3x)
    const ringGeo = new THREE.RingGeometry(0.45, 0.56, 48);
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      this.portalGroup.add(mesh);
      this.shockwaves.push({ mesh, mat });
    }

    // 6. Warp Tunnel Rings (6x stacked upward toward viewer)
    const warpGeo = new THREE.RingGeometry(0.65, 0.74, 48);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#80ecff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(warpGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      this.portalGroup.add(mesh);
      this.warpRings.push({ mesh, mat });
    }

    // 7. Volumetric God-Ray Cones (6 shafts pointing outward from page)
    const rayGeo = new THREE.ConeGeometry(0.9, 3.2, 16, 1, true);
    rayGeo.translate(0, -1.6, 0); // tip at origin, opens upward when rotated
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffe59c',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(rayGeo, mat);
      mesh.rotation.z = (i - 2.5) * 0.14;
      mesh.rotation.x = Math.PI + (i % 2 === 0 ? 0.12 : -0.12);
      this.portalGroup.add(mesh);
      this.godRayCones.push({ mesh, mat });
    }

    this.group.add(this.portalGroup);
  }

  public resetAll(): void {
    this.floorSigilMat.opacity = 0;
    this.scanLaserMat.opacity = 0;
    this.portalSigilMat.opacity = 0;
    this.portalCoreGlowMat.opacity = 0;
    for (const sw of this.shockwaves) sw.mat.opacity = 0;
    for (const wr of this.warpRings) wr.mat.opacity = 0;
    for (const ray of this.godRayCones) ray.mat.opacity = 0;
  }

  public updateOpenAura(
    active: boolean,
    progress: number,
    magicRing: boolean,
    magicColor: string,
    scanLaser: boolean,
    scanColor: string
  ): void {
    if (!active) {
      this.floorSigilMat.opacity *= 0.88;
      this.scanLaserMat.opacity *= 0.85;
      return;
    }
    const bell = Math.sin(clamp01(progress) * Math.PI);
    if (magicRing) {
      this.floorSigilMat.color.set(magicColor);
      this.floorSigilMat.opacity = bell * 0.62;
      this.floorSigilMesh.rotation.z = progress * Math.PI * 1.4;
      const s = 0.75 + bell * 0.35;
      this.floorSigilMesh.scale.set(s, s, 1);
    } else {
      this.floorSigilMat.opacity = 0;
    }

    if (scanLaser) {
      const scanWin = clamp01(progress / 0.55);
      const scanFade = Math.sin(scanWin * Math.PI);
      this.scanLaserMat.color.set(scanColor);
      this.scanLaserMat.opacity = scanFade * 0.85;
      this.scanLaserMesh.position.set(1.0, 0.32, (scanWin - 0.5) * 2.5);
    } else {
      this.scanLaserMat.opacity = 0;
    }
  }

  public updateFlipScan(active: boolean, progress: number, color: string): void {
    if (!active) {
      this.scanLaserMat.opacity *= 0.85;
      return;
    }
    const bell = Math.sin(clamp01(progress) * Math.PI);
    this.scanLaserMat.color.set(color);
    this.scanLaserMat.opacity = bell * 0.9;
    const x = Math.cos(progress * Math.PI) * 1.1;
    const y = Math.sin(progress * Math.PI) * 0.95 + 0.12;
    this.scanLaserMesh.position.set(x, y, 0);
    this.scanLaserMesh.rotation.y = Math.PI / 2;
    this.scanLaserMesh.rotation.z = progress * Math.PI;
  }

  public updatePortalDive(
    preset: PortalDivePreset,
    progress: number,
    pageCenterLocal: THREE.Vector3
  ): void {
    const { dive } = preset;
    this.portalGroup.position.copy(pageCenterLocal);
    this.portalGroup.position.y += 0.06;

    const p = clamp01(progress);
    const charge = clamp01(p / dive.chargeRatio);
    const divePhase = clamp01((p - dive.chargeRatio) / (1 - dive.chargeRatio));

    // Switch texture between cyber grid & arcane sigil
    const targetMap = dive.portalStyle === 'cyber_grid' ? this.gridTex : this.sigilTex;
    if (this.portalSigilMat.map !== targetMap) {
      this.portalSigilMat.map = targetMap;
      this.portalSigilMat.needsUpdate = true;
    }

    this.portalSigilMat.color.set(dive.secondaryColor);
    const sigilPulse = Math.sin(clamp01(p * 1.1) * Math.PI);
    this.portalSigilMat.opacity = Math.min(0.95, charge * 0.9 + divePhase * 0.5) * (1 - Math.pow(p, 5));
    const sigilScale = 0.35 + charge * 0.85 + divePhase * 1.25;
    this.portalSigilMesh.scale.set(sigilScale, sigilScale, 1);
    this.portalSigilMesh.rotation.z = p * Math.PI * (dive.portalStyle === 'prism_shatter' ? 3.5 : 1.8);

    // Core Bright Flash Sphere/Disc
    this.portalCoreGlowMat.color.set(dive.secondaryColor);
    const coreOpacity = Math.min(1, charge * 0.55 + Math.pow(divePhase, 1.5) * 1.35);
    this.portalCoreGlowMat.opacity = coreOpacity * 0.44;
    const coreScale = 0.45 + divePhase * 2.1;
    this.portalCoreGlowMesh.scale.set(coreScale, coreScale, 1);
    this.portalCoreGlowMesh.position.y = 0.05 + divePhase * 0.4;

    // Shockwave Rings
    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      if (i >= dive.shockwaveRings) {
        sw.mat.opacity = 0;
        continue;
      }
      const startT = 0.15 + i * 0.18;
      const localT = clamp01((p - startT) / 0.55);
      sw.mat.color.set(i % 2 === 0 ? dive.secondaryColor : dive.flashColor);
      sw.mat.opacity = localT > 0 && localT < 1 ? (1 - localT) * 0.88 : 0;
      const s = 0.4 + localT * 5.2;
      sw.mesh.scale.set(s, s, 1);
      sw.mesh.position.y = 0.08 + localT * 0.6;
    }

    // Warp Tunnel Rings flying toward camera
    const showWarp =
      dive.portalStyle === 'warp_tunnel' ||
      dive.portalStyle === 'arcane_sigil' ||
      dive.portalStyle === 'prism_shatter' ||
      dive.portalStyle === 'vortex_funnel' ||
      dive.portalStyle === 'cyber_grid';

    for (let i = 0; i < this.warpRings.length; i++) {
      const wr = this.warpRings[i];
      if (!showWarp || divePhase <= 0.01) {
        wr.mat.opacity = 0;
        continue;
      }
      const ringProgress = (divePhase * 1.8 + i / this.warpRings.length) % 1;
      wr.mat.color.set(i % 2 === 0 ? dive.secondaryColor : dive.flashColor);
      wr.mat.opacity = Math.sin(ringProgress * Math.PI) * 0.54 * Math.min(1, divePhase * 2);
      wr.mesh.position.y = 0.2 + ringProgress * 3.8;
      const s = 0.55 + ringProgress * 2.2;
      wr.mesh.scale.set(s, s, 1);
      if (dive.portalStyle === 'prism_shatter') {
        wr.mesh.rotation.z = ringProgress * Math.PI + i;
      }
    }

    // God-ray cones shooting out of page
    for (let i = 0; i < this.godRayCones.length; i++) {
      const ray = this.godRayCones[i];
      if (!dive.godRays) {
        ray.mat.opacity = 0;
        continue;
      }
      ray.mat.color.set(i % 2 === 0 ? dive.flashColor : dive.secondaryColor);
      ray.mat.opacity = (0.12 + sigilPulse * 0.35 + divePhase * 0.45) * 0.28;
      ray.mesh.rotation.y = p * 1.2 + (i * Math.PI) / 3;
      const scaleY = 0.6 + charge * 0.8 + divePhase * 1.5;
      ray.mesh.scale.set(0.8 + divePhase * 0.9, scaleY, 0.8 + divePhase * 0.9);
    }
  }

  public dispose(): void {
    this.floorSigilMesh.geometry.dispose();
    this.floorSigilMat.dispose();
    this.scanLaserMesh.geometry.dispose();
    this.scanLaserMat.dispose();
    this.portalSigilMesh.geometry.dispose();
    this.portalSigilMat.dispose();
    this.portalCoreGlowMesh.geometry.dispose();
    this.portalCoreGlowMat.dispose();
    for (const sw of this.shockwaves) {
      sw.mesh.geometry.dispose();
      sw.mat.dispose();
    }
    for (const wr of this.warpRings) {
      wr.mesh.geometry.dispose();
      wr.mat.dispose();
    }
    for (const ray of this.godRayCones) {
      ray.mesh.geometry.dispose();
      ray.mat.dispose();
    }
    this.sigilTex.dispose();
    this.gridTex.dispose();
    this.glowTex.dispose();
  }
}
