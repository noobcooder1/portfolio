import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  BookAssetsConfig,
  BookLifecycleState,
  BookOpenPreset,
  EngineSnapshot,
  PageFlipPreset,
  PortalDivePreset,
} from '../types/motion';
import { BOOK_RATIO_DIMENSIONS } from '../config/bookAssets';
import { BOOK_OPEN_PRESETS, PAGE_FLIP_PRESETS, PORTAL_DIVE_PRESETS, clamp01, evaluateEasing, lerp, smoothstep } from '../presets';
import { LoadedBookTextures, TextureLoaderManager } from './TextureLoaderManager';
import { CurvedSheetPair, RestingPageGeometry } from './CurvedPageGeometry';
import { ParticleBehaviorMode, ParticleSystem3D } from './ParticleSystem3D';
import { PortalEffects3D } from './PortalEffects3D';
import { createStudioEnvTexture } from './ProceduralTextures';

export interface BookEngineCallbacks {
  onSnapshot?: (snapshot: EngineSnapshot) => void;
  onFlashUpdate?: (opacity: number, color: string) => void;
  onDetailEnter?: (pageIndex: number, side: 'left' | 'right', preset: PortalDivePreset) => void;
}

interface ActiveSheetInstance {
  pair: CurvedSheetPair;
  group: THREE.Group;
  frontMesh: THREE.Mesh;
  backMesh: THREE.Mesh;
  frontMat: THREE.MeshStandardMaterial;
  backMat: THREE.MeshStandardMaterial;
}

interface OpenAnimationJob {
  kind: 'open';
  preset: BookOpenPreset;
  elapsed: number;
  cascadeTriggered: boolean;
  impactFired: boolean;
}

interface CloseAnimationJob {
  kind: 'close';
  elapsed: number;
  duration: number;
  startDepthScale: number;
}

interface FlipAnimationJob {
  kind: 'flip';
  preset: PageFlipPreset;
  direction: 1 | -1;
  elapsed: number;
  startSpread: number;
  targetSpread: number;
  revealedUnderneath: boolean;
  completedLanding: boolean;
  trailAccum: number;
}

interface DiveAnimationJob {
  kind: 'dive';
  preset: PortalDivePreset;
  side: 'left' | 'right';
  pageIndex: number;
  elapsed: number;
  detailDispatched: boolean;
  startCamPos: THREE.Vector3;
  startCamTarget: THREE.Vector3;
  startBookPos: THREE.Vector3;
  startBookRot: THREE.Euler;
}

type ActiveJob = OpenAnimationJob | CloseAnimationJob | FlipAnimationJob | DiveAnimationJob | null;

export class BookSceneEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: BookEngineCallbacks;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;

  private readonly envTexture: THREE.CanvasTexture;
  private readonly textureManager = new TextureLoaderManager();
  private textures!: LoadedBookTextures;
  private config: BookAssetsConfig;

  // Lights
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.SpotLight;
  private readonly corePointLight: THREE.PointLight;

  // Floor pedestal
  private readonly floorMesh: THREE.Mesh;

  // Book rig
  private readonly bookRoot = new THREE.Group();
  private readonly bookShakeGroup = new THREE.Group();
  private readonly frontCoverPivot = new THREE.Group();
  private readonly leftBlockPivot = new THREE.Group();
  private readonly spinePivot = new THREE.Group();

  private frontCoverMesh!: THREE.Mesh;
  private backCoverMesh!: THREE.Mesh;
  private spineMesh!: THREE.Mesh;
  private rightBlockMesh!: THREE.Mesh;
  private leftBlockMesh!: THREE.Mesh;

  private rightRestingGeo!: RestingPageGeometry;
  private leftRestingGeo!: RestingPageGeometry;
  private rightRestingMesh!: THREE.Mesh;
  private leftRestingMesh!: THREE.Mesh;
  private rightRestingMat!: THREE.MeshStandardMaterial;
  private leftRestingMat!: THREE.MeshStandardMaterial;

  private coverOuterMat!: THREE.MeshStandardMaterial;
  private coverBackOuterMat!: THREE.MeshStandardMaterial;
  private coverInnerMat!: THREE.MeshStandardMaterial;
  private spineMat!: THREE.MeshStandardMaterial;
  private coverEdgeMat!: THREE.MeshStandardMaterial;
  private pageEdgeMat!: THREE.MeshStandardMaterial;

  private readonly sheetPool: ActiveSheetInstance[] = [];
  private readonly particles: ParticleSystem3D;
  private readonly portalEffects: PortalEffects3D;

  // Book dimensions
  private pageWidth = 1.95;
  private pageHeight = 2.6;
  private readonly coverThickness = 0.064;
  private readonly blockThickness = 0.21;
  private readonly coverOverhang = 0.065;

  // Runtime state
  private lifecycle: BookLifecycleState = 'closed';
  private openAmount = 0; // 0 = closed, 1 = open
  private currentSpreadIndex = 0;
  private totalSpreads = 3;
  private activeJob: ActiveJob = null;
  private pendingOpenPreset: BookOpenPreset = BOOK_OPEN_PRESETS[0];
  private pendingFlipPreset: PageFlipPreset = PAGE_FLIP_PRESETS[0];
  private pendingDivePreset: PortalDivePreset = PORTAL_DIVE_PRESETS[0];

  // Camera & idle tracking
  private readonly dockTargetOffsetY = -0.52;
  private readonly defaultCamPos = new THREE.Vector3(0, 2.35, 5.75);
  private readonly camTarget = new THREE.Vector3(0, -0.52, 0);
  private readonly baseCamPos = new THREE.Vector3(0, 2.35, 5.75);
  private readonly baseBookRot = new THREE.Euler(0.3, 0, 0);
  private readonly baseBookPos = new THREE.Vector3(0, 0, 0);
  private landingBounceDecay = 0;

  public readonly ready: Promise<void>;
  private animFrameId = 0;
  private lastTime = 0;
  private globalElapsed = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialConfig: BookAssetsConfig,
    callbacks: BookEngineCallbacks = {}
  ) {
    this.container = container;
    this.config = initialConfig;
    this.callbacks = callbacks;
    this.totalSpreads = Math.max(1, Math.floor(initialConfig.pageUrls.length / 2));

    const dims = BOOK_RATIO_DIMENSIONS[initialConfig.aspectRatio];
    this.pageWidth = dims.width;
    this.pageHeight = dims.height;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // Scene & Environment
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#151221');
    this.scene.fog = new THREE.FogExp2('#151221', 0.045);

    this.envTexture = createStudioEnvTexture();
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.62;

    // Camera
    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.camTarget);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'default',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.renderScale(width, height));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    container.appendChild(this.renderer.domElement);

    // Post-Processing Composer + Bloom
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.25, 0.55, 1.05);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Lights
    this.hemiLight = new THREE.HemisphereLight('#e2ebff', '#1f1914', 0.88);
    this.scene.add(this.hemiLight);

    const frontFillLight = new THREE.DirectionalLight('#e8efff', 0.72);
    frontFillLight.position.set(-1.5, 2.2, 5.5);
    this.scene.add(frontFillLight);

    this.keyLight = new THREE.DirectionalLight('#fff2da', 2.4);
    this.keyLight.position.set(3.2, 6.2, 4.1);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 18;
    const d = 4.2;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.SpotLight('#ffd27d', 1.6, 18, Math.PI / 4, 0.55, 1.2);
    this.rimLight.position.set(-4.2, 4.4, -3.5);
    this.scene.add(this.rimLight);

    this.corePointLight = new THREE.PointLight('#ffd27d', 0, 7.5, 1.6);
    this.corePointLight.position.set(0, 0.6, 0.2);
    this.scene.add(this.corePointLight);

    // Subtle Studio Floor
    const floorGeo = new THREE.CircleGeometry(14, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#1c1728',
      roughness: 0.90,
      metalness: 0.03,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = -0.58;
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);

    // Effects & Particles
    this.particles = new ParticleSystem3D();
    this.scene.add(this.particles.points);

    this.portalEffects = new PortalEffects3D();
    // Keep the opening circle parallel to the floor while the book tilts.
    this.portalEffects.floorGroup.position.y = this.floorMesh.position.y + 0.015;
    this.scene.add(this.portalEffects.floorGroup);
    this.bookShakeGroup.add(this.portalEffects.group);

    this.bookRoot.add(this.bookShakeGroup);
    this.scene.add(this.bookRoot);

    window.addEventListener('resize', this.handleResize);
    this.ready = this.initAsync(initialConfig);
  }

  private async initAsync(config: BookAssetsConfig): Promise<void> {
    this.textures = await this.textureManager.loadBookTextures(config);
    if (this.disposed) return;

    this.buildBookRig();
    this.resetToClosedInstant();
  }

  private getMaterialProps() {
    const { coverFinish, paperFinish } = this.config;
    const coverRoughness =
      coverFinish === 'leather_gold' ? 0.52 : coverFinish === 'modern_hardcover' ? 0.68 : 0.34;
    const coverMetalness =
      coverFinish === 'leather_gold' ? 0.24 : coverFinish === 'modern_hardcover' ? 0.12 : 0.42;

    const paperRoughness =
      paperFinish === 'satin_art' ? 0.46 : paperFinish === 'matte_editorial' ? 0.85 : 0.76;

    return { coverRoughness, coverMetalness, paperRoughness };
  }

  private buildBookRig(): void {
    const { coverRoughness, coverMetalness, paperRoughness } = this.getMaterialProps();
    const coverW = this.pageWidth + this.coverOverhang;
    const coverH = this.pageHeight + this.coverOverhang * 1.3;
    const halfBlock = this.blockThickness * 0.5;

    this.coverOuterMat = new THREE.MeshStandardMaterial({
      map: this.textures.coverFront,
      emissive: '#ffffff',
      emissiveMap: this.textures.coverFront,
      emissiveIntensity: 0.17,
      bumpMap: this.textures.leatherBump,
      bumpScale: 0.015,
      roughness: coverRoughness,
      metalness: coverMetalness,
    });

    this.coverBackOuterMat = new THREE.MeshStandardMaterial({
      map: this.textures.coverBack,
      bumpMap: this.textures.leatherBump,
      bumpScale: 0.015,
      roughness: coverRoughness,
      metalness: coverMetalness,
    });

    this.coverInnerMat = new THREE.MeshStandardMaterial({
      map: this.textures.coverBack,
      bumpMap: this.textures.paperBump,
      bumpScale: 0.008,
      roughness: 0.85,
      metalness: 0.05,
    });

    this.coverEdgeMat = new THREE.MeshStandardMaterial({
      color: '#191521',
      roughness: 0.72,
      metalness: 0.22,
    });

    this.spineMat = new THREE.MeshStandardMaterial({
      map: this.textures.spine,
      bumpMap: this.textures.leatherBump,
      bumpScale: 0.015,
      roughness: coverRoughness,
      metalness: coverMetalness,
    });

    this.pageEdgeMat = new THREE.MeshStandardMaterial({
      map: this.textures.pageEdge,
      roughness: 0.84,
      metalness: 0.02,
    });

    // 1. Back Cover (fixed on right side at y = -coverThickness/2)
    const coverGeo = new THREE.BoxGeometry(coverW, this.coverThickness, coverH);
    const backMats = [
      this.coverEdgeMat,
      this.coverEdgeMat,
      this.coverInnerMat, // +Y inner
      this.coverBackOuterMat, // -Y outer back
      this.coverEdgeMat,
      this.coverEdgeMat,
    ];
    this.backCoverMesh = new THREE.Mesh(coverGeo, backMats);
    this.backCoverMesh.position.set(coverW * 0.5, -this.coverThickness * 0.5, 0);
    this.backCoverMesh.castShadow = true;
    this.backCoverMesh.receiveShadow = true;
    this.bookShakeGroup.add(this.backCoverMesh);

    // 2. Front Cover (pivots around spine at y = halfBlock)
    this.frontCoverPivot.position.set(0, halfBlock, 0);
    const frontMats = [
      this.coverEdgeMat,
      this.coverEdgeMat,
      this.coverOuterMat, // +Y outer front when closed
      this.coverInnerMat, // -Y inner endpaper (becomes +Y when open!)
      this.coverEdgeMat,
      this.coverEdgeMat,
    ];
    this.frontCoverMesh = new THREE.Mesh(coverGeo, frontMats);
    this.frontCoverMesh.position.set(coverW * 0.5, halfBlock + this.coverThickness * 0.5, 0);
    this.frontCoverMesh.castShadow = true;
    this.frontCoverMesh.receiveShadow = true;
    this.frontCoverPivot.add(this.frontCoverMesh);
    this.bookShakeGroup.add(this.frontCoverPivot);

    // 3. Spine
    const spineHeight = this.blockThickness + this.coverThickness * 1.7;
    const spineGeo = new THREE.BoxGeometry(this.coverThickness, spineHeight, coverH);
    const spineMats = [
      this.coverInnerMat,
      this.spineMat, // -X outward face
      this.coverEdgeMat,
      this.coverEdgeMat,
      this.coverEdgeMat,
      this.coverEdgeMat,
    ];
    this.spineMesh = new THREE.Mesh(spineGeo, spineMats);
    this.spinePivot.add(this.spineMesh);
    this.bookShakeGroup.add(this.spinePivot);

    // 4. Right Half Page Block
    const blockGeo = new THREE.BoxGeometry(this.pageWidth, halfBlock, this.pageHeight);
    this.rightBlockMesh = new THREE.Mesh(blockGeo, this.pageEdgeMat);
    this.rightBlockMesh.position.set(this.pageWidth * 0.5, halfBlock * 0.5, 0);
    this.rightBlockMesh.castShadow = true;
    this.rightBlockMesh.receiveShadow = true;
    this.bookShakeGroup.add(this.rightBlockMesh);

    // 5. Left Half Page Block (folds from upper right half to left side during opening!)
    this.leftBlockPivot.position.set(0, halfBlock, 0);
    this.leftBlockMesh = new THREE.Mesh(blockGeo, this.pageEdgeMat);
    this.leftBlockMesh.position.set(this.pageWidth * 0.5, halfBlock * 0.5, 0);
    this.leftBlockMesh.castShadow = true;
    this.leftBlockMesh.receiveShadow = true;
    this.leftBlockPivot.add(this.leftBlockMesh);
    this.bookShakeGroup.add(this.leftBlockPivot);

    // 6. Resting Curved Top Pages (Left & Right)
    this.rightRestingGeo = new RestingPageGeometry('right', this.pageWidth, this.pageHeight);
    this.leftRestingGeo = new RestingPageGeometry('left', this.pageWidth, this.pageHeight);

    this.rightRestingMat = new THREE.MeshStandardMaterial({
      map: this.getPageTexture(1),
      bumpMap: this.textures.paperBump,
      bumpScale: 0.008,
      roughness: paperRoughness,
      metalness: 0.02,
      emissive: new THREE.Color('#000000'),
      emissiveIntensity: 0,
    });
    this.leftRestingMat = new THREE.MeshStandardMaterial({
      map: this.getPageTexture(0),
      bumpMap: this.textures.paperBump,
      bumpScale: 0.008,
      roughness: paperRoughness,
      metalness: 0.02,
      emissive: new THREE.Color('#000000'),
      emissiveIntensity: 0,
    });

    this.rightRestingMesh = new THREE.Mesh(this.rightRestingGeo.geometry, this.rightRestingMat);
    this.rightRestingMesh.position.set(0, halfBlock + 0.003, 0);
    this.rightRestingMesh.castShadow = true;
    this.rightRestingMesh.receiveShadow = true;
    this.bookShakeGroup.add(this.rightRestingMesh);

    this.leftRestingMesh = new THREE.Mesh(this.leftRestingGeo.geometry, this.leftRestingMat);
    this.leftRestingMesh.position.set(0, halfBlock + 0.003, 0);
    this.leftRestingMesh.castShadow = true;
    this.leftRestingMesh.receiveShadow = true;
    this.bookShakeGroup.add(this.leftRestingMesh);

    // 7. Turning Sheet Pool (5 sheets for multi-wave cascades)
    for (let i = 0; i < 5; i++) {
      const pair = new CurvedSheetPair(this.pageWidth, this.pageHeight);
      const frontMat = new THREE.MeshStandardMaterial({
        map: this.getPageTexture(1),
        bumpMap: this.textures.paperBump,
        bumpScale: 0.008,
        roughness: paperRoughness,
        metalness: 0.02,
        emissive: new THREE.Color('#000000'),
        emissiveIntensity: 0,
      });
      const backMat = new THREE.MeshStandardMaterial({
        map: this.getPageTexture(2),
        bumpMap: this.textures.paperBump,
        bumpScale: 0.008,
        roughness: paperRoughness,
        metalness: 0.02,
        emissive: new THREE.Color('#000000'),
        emissiveIntensity: 0,
      });

      const frontMesh = new THREE.Mesh(pair.frontGeo, frontMat);
      frontMesh.castShadow = true;
      frontMesh.receiveShadow = true;

      const backMesh = new THREE.Mesh(pair.backGeo, backMat);
      backMesh.castShadow = true;
      backMesh.receiveShadow = true;

      const group = new THREE.Group();
      group.position.set(0, halfBlock + 0.007 + i * 0.0025, 0);
      group.visible = false;
      group.add(frontMesh);
      group.add(backMesh);
      this.bookShakeGroup.add(group);

      this.sheetPool.push({ pair, group, frontMesh, backMesh, frontMat, backMat });
    }
  }

  private getPageTexture(pageIndex: number): THREE.Texture {
    const len = this.textures.pages.length;
    if (len === 0) return this.textures.coverFront;
    const safeIdx = ((pageIndex % len) + len) % len;
    return this.textures.pages[safeIdx];
  }

  private syncRestingSpreadTextures(spreadIdx: number): void {
    const leftIdx = spreadIdx * 2;
    const rightIdx = spreadIdx * 2 + 1;
    this.leftRestingMat.map = this.getPageTexture(leftIdx);
    this.rightRestingMat.map = this.getPageTexture(rightIdx);
    this.leftRestingMat.needsUpdate = true;
    this.rightRestingMat.needsUpdate = true;
  }

  public async updateAssetsConfig(nextConfig: BookAssetsConfig): Promise<void> {
    const ratioChanged = nextConfig.aspectRatio !== this.config.aspectRatio;
    this.config = nextConfig;
    this.totalSpreads = Math.max(1, Math.floor(nextConfig.pageUrls.length / 2));
    this.currentSpreadIndex = Math.min(this.currentSpreadIndex, this.totalSpreads - 1);

    this.textures = await this.textureManager.loadBookTextures(nextConfig);
    if (this.disposed) return;

    if (ratioChanged) {
      const dims = BOOK_RATIO_DIMENSIONS[nextConfig.aspectRatio];
      this.pageWidth = dims.width;
      this.pageHeight = dims.height;
      this.rebuildGeometryForRatio();
    }

    const { coverRoughness, coverMetalness, paperRoughness } = this.getMaterialProps();
    this.coverOuterMat.map = this.textures.coverFront;
    this.coverOuterMat.emissiveMap = this.textures.coverFront;
    this.coverInnerMat.map = this.textures.coverBack;
    this.coverInnerMat.needsUpdate = true;
    this.coverOuterMat.roughness = coverRoughness;
    this.coverOuterMat.metalness = coverMetalness;
    this.coverOuterMat.needsUpdate = true;

    this.coverBackOuterMat.map = this.textures.coverBack;
    this.coverBackOuterMat.roughness = coverRoughness;
    this.coverBackOuterMat.metalness = coverMetalness;
    this.coverBackOuterMat.needsUpdate = true;

    this.spineMat.map = this.textures.spine;
    this.spineMat.roughness = coverRoughness;
    this.spineMat.metalness = coverMetalness;
    this.spineMat.needsUpdate = true;

    this.leftRestingMat.roughness = paperRoughness;
    this.rightRestingMat.roughness = paperRoughness;
    this.syncRestingSpreadTextures(this.currentSpreadIndex);
    this.emitSnapshot();
  }

  private rebuildGeometryForRatio(): void {
    const coverW = this.pageWidth + this.coverOverhang;
    const coverH = this.pageHeight + this.coverOverhang * 1.3;
    const halfBlock = this.blockThickness * 0.5;

    const newCoverGeo = new THREE.BoxGeometry(coverW, this.coverThickness, coverH);
    this.backCoverMesh.geometry.dispose();
    this.backCoverMesh.geometry = newCoverGeo;
    this.backCoverMesh.position.set(coverW * 0.5, -this.coverThickness * 0.5, 0);

    this.frontCoverMesh.geometry = newCoverGeo;
    this.frontCoverMesh.position.set(coverW * 0.5, halfBlock + this.coverThickness * 0.5, 0);

    const spineHeight = this.blockThickness + this.coverThickness * 1.7;
    this.spineMesh.geometry.dispose();
    this.spineMesh.geometry = new THREE.BoxGeometry(this.coverThickness, spineHeight, coverH);

    const newBlockGeo = new THREE.BoxGeometry(this.pageWidth, halfBlock, this.pageHeight);
    this.rightBlockMesh.geometry.dispose();
    this.rightBlockMesh.geometry = newBlockGeo;
    this.rightBlockMesh.position.set(this.pageWidth * 0.5, halfBlock * 0.5, 0);

    this.leftBlockMesh.geometry = newBlockGeo;
    this.leftBlockMesh.position.set(this.pageWidth * 0.5, halfBlock * 0.5, 0);

    this.rightRestingGeo.setDimensions(this.pageWidth, this.pageHeight);
    this.leftRestingGeo.setDimensions(this.pageWidth, this.pageHeight);
    this.rightRestingGeo.update(this.openAmount, 0, 0);
    this.leftRestingGeo.update(this.openAmount, 0, 0);

    for (const s of this.sheetPool) {
      s.pair.setDimensions(this.pageWidth, this.pageHeight);
    }
  }

  // ==========================
  // Public Motion Controls
  // ==========================

  public setSelectedPresets(
    openPreset?: BookOpenPreset,
    flipPreset?: PageFlipPreset,
    divePreset?: PortalDivePreset
  ): void {
    if (openPreset) this.pendingOpenPreset = openPreset;
    if (flipPreset) this.pendingFlipPreset = flipPreset;
    if (divePreset) this.pendingDivePreset = divePreset;
  }

  public playBookOpen(preset: BookOpenPreset, spread = 0): void {
    this.pendingOpenPreset = preset;
    this.currentSpreadIndex = spread;
    this.resetToClosedInstant();
    this.lifecycle = 'opening';
    this.activeJob = {
      kind: 'open',
      preset,
      elapsed: 0,
      cascadeTriggered: false,
      impactFired: false,
    };
    this.particles.setAttractor(new THREE.Vector3(0, 0.25, 0));
    this.particles.setMode(
      preset.effects.particleStyle === 'none' ? 'idle' : preset.effects.particleStyle,
      preset.effects.particleColor,
      preset.effects.particleStyle === 'none' ? 0 : preset.effects.particleCount
    );
    this.callbacks.onFlashUpdate?.(0, '#ffffff');
    this.emitSnapshot(preset.name);
  }

  public closeBook(): void {
    if (this.lifecycle === 'closed') return;
    this.hideAllTurningSheets();
    this.portalEffects.resetAll();
    this.lifecycle = 'closing';
    this.activeJob = {
      kind: 'close',
      elapsed: 0,
      duration: 0.9,
      startDepthScale: this.bookRoot.scale.z,
    };
    this.emitSnapshot('책 덮기');
  }

  public playPageFlip(preset: PageFlipPreset, direction: 1 | -1 = 1, destination?: number): void {
    this.pendingFlipPreset = preset;

    // 책이 덮여 있으면 즉시 펼친 상태에서 페이지 넘김 시연
    if (this.openAmount < 0.95) {
      this.applyOpenStateGeometry(1);
      this.openAmount = 1;
      this.baseBookPos.set(0, 0, 0);
      this.baseBookRot.set(0.3, 0, 0);
      this.baseCamPos.copy(this.defaultCamPos);
      this.camTarget.set(0, this.dockTargetOffsetY, 0);
    }

    this.hideAllTurningSheets();
    this.portalEffects.resetAll();

    const startSpread = this.currentSpreadIndex;
    const targetSpread = destination ??
      (this.currentSpreadIndex + direction + this.totalSpreads) % this.totalSpreads;

    this.lifecycle = 'flipping';
    this.activeJob = {
      kind: 'flip',
      preset,
      direction,
      elapsed: 0,
      startSpread,
      targetSpread,
      revealedUnderneath: false,
      completedLanding: false,
      trailAccum: 0,
    };

    const pMode: ParticleBehaviorMode =
      preset.effects.particleStyle === 'rune_trail'
        ? 'arcane_spiral'
        : preset.effects.particleStyle === 'ember_trail'
        ? 'ember_rise'
        : preset.effects.particleStyle === 'firefly'
        ? 'gold_dust'
        : preset.effects.particleStyle === 'cyber_spark'
        ? 'cyber_bits'
        : preset.effects.particleStyle === 'air_dust'
        ? 'gold_dust'
        : 'idle';

    this.particles.setMode(
      pMode,
      preset.effects.particleColor,
      preset.effects.particleStyle === 'none' ? 20 : 95
    );

    this.emitSnapshot(preset.name);
  }

  public playPortalDive(
    preset: PortalDivePreset,
    side: 'left' | 'right' = 'right'
  ): void {
    this.pendingDivePreset = preset;

    if (this.openAmount < 0.95) {
      this.applyOpenStateGeometry(1);
      this.openAmount = 1;
      this.baseBookPos.set(0, 0, 0);
      this.baseBookRot.set(0.3, 0, 0);
      this.baseCamPos.copy(this.defaultCamPos);
      this.camTarget.set(0, this.dockTargetOffsetY, 0);
    }

    this.hideAllTurningSheets();
    const pageIndex =
      side === 'left' ? this.currentSpreadIndex * 2 : this.currentSpreadIndex * 2 + 1;

    this.lifecycle = 'diving';
    this.activeJob = {
      kind: 'dive',
      preset,
      side,
      pageIndex,
      elapsed: 0,
      detailDispatched: false,
      startCamPos: this.camera.position.clone(),
      startCamTarget: this.camTarget.clone(),
      startBookPos: this.bookRoot.position.clone(),
      startBookRot: this.bookRoot.rotation.clone(),
    };

    const pageLocalCenter = new THREE.Vector3(
      side === 'right' ? this.pageWidth * 0.5 : -this.pageWidth * 0.5,
      this.blockThickness * 0.5 + 0.08,
      0
    );
    const worldCenter = pageLocalCenter.clone().applyMatrix4(this.bookRoot.matrixWorld);
    this.particles.setAttractor(worldCenter);
    this.particles.setMode(
      preset.dive.particleMode,
      preset.dive.secondaryColor,
      preset.dive.particleCount
    );

    this.emitSnapshot(preset.name, side, pageIndex);
  }

  public returnFromDetail(): void {
    this.activeJob = null;
    this.portalEffects.resetAll();
    this.callbacks.onFlashUpdate?.(0, '#ffffff');
    this.rightRestingMat.emissiveIntensity = 0;
    this.leftRestingMat.emissiveIntensity = 0;

    this.applyOpenStateGeometry(1);
    this.openAmount = 1;
    this.lifecycle = 'open';
    this.camera.fov = 40;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.baseCamPos);
    this.camera.rotation.set(0, 0, 0);
    this.camTarget.set(0, this.dockTargetOffsetY, 0);
    this.camera.lookAt(this.camTarget);
    this.bookRoot.position.copy(this.baseBookPos);
    this.bookRoot.rotation.copy(this.baseBookRot);
    this.bloomPass.strength = 0.25;
    this.keyLight.intensity = 2.4;
    this.hemiLight.intensity = 0.88;
    this.corePointLight.intensity = 0;

    this.particles.setAttractor(new THREE.Vector3(0, 0.2, 0));
    this.particles.setMode('idle', '#e6d8ff', 35);
    this.emitSnapshot(null, null);
  }

  public resetToClosedInstant(): void {
    this.activeJob = null;
    this.hideAllTurningSheets();
    this.portalEffects.resetAll();
    this.openAmount = 0;
    this.lifecycle = 'closed';
    this.applyOpenStateGeometry(0);
    this.bookRoot.position.set(-this.pageWidth * 0.5, 0, 0);
    this.bookRoot.rotation.set(0.38, 0.2, 0);
    this.bookRoot.scale.z = 1;
    this.bookShakeGroup.position.set(0, 0, 0);
    this.camera.fov = 40;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.defaultCamPos);
    this.camTarget.set(0, this.dockTargetOffsetY, 0);
    this.camera.lookAt(this.camTarget);
    this.bloomPass.strength = 0.22;
    this.corePointLight.intensity = 0;
    this.rightRestingMat.emissiveIntensity = 0;
    this.leftRestingMat.emissiveIntensity = 0;
    this.syncRestingSpreadTextures(this.currentSpreadIndex);
    this.emitSnapshot();
  }

  private hideAllTurningSheets(): void {
    for (const s of this.sheetPool) {
      s.group.visible = false;
      s.frontMat.emissiveIntensity = 0;
      s.backMat.emissiveIntensity = 0;
    }
  }

  private applyOpenStateGeometry(openAmt: number): void {
    const t = clamp01(openAmt);
    this.openAmount = t;

    // Front cover rotates 0 -> PI around Z
    const coverAngle = t * Math.PI;
    this.frontCoverPivot.rotation.z = coverAngle;

    // Left block follows right behind front cover (starts moving slightly after cover lifts)
    const blockT = smoothstep(0.08, 0.92, t);
    this.leftBlockPivot.rotation.z = blockT * Math.PI;

    // Spine bridges smoothly from vertical (-X side) to horizontal bottom (-Y)
    const halfBlock = this.blockThickness * 0.5;
    this.spinePivot.position.set(
      lerp(-this.coverThickness * 0.5, 0, t),
      lerp(halfBlock, -this.coverThickness * 0.5, t),
      0
    );
    this.spinePivot.rotation.z = lerp(0, Math.PI * 0.5, t);

    // Top resting pages become visible once opened past threshold so they don't z-fight while closed
    this.rightRestingMesh.visible = t > 0.16;
    this.leftRestingMesh.visible = t > 0.72;

    this.rightRestingGeo.update(t, 0, this.landingBounceDecay);
    this.leftRestingGeo.update(t, 0, this.landingBounceDecay);
  }

  private applyBookTransform(openAmt: number): void {
    // Closed book centers cover at x=0; open spread centers spine at x=0
    const centerCompX = -(1 - clamp01(openAmt)) * (this.pageWidth * 0.5);
    this.bookRoot.position.x = this.baseBookPos.x + centerCompX;
    this.bookRoot.position.y = this.baseBookPos.y;
    this.bookRoot.position.z = this.baseBookPos.z;
    this.bookRoot.rotation.copy(this.baseBookRot);
  }

  // ==========================
  // Frame Update Loop
  // ==========================

  public startRendering(): void {
    if (this.disposed || this.animFrameId) return;
    this.lastTime = performance.now();
    this.animFrameId = requestAnimationFrame(this.loop);
  }

  public pauseRendering(): void {
    cancelAnimationFrame(this.animFrameId);
    this.animFrameId = 0;
  }

  public setReadingSpread(index: number, preset: BookOpenPreset): void {
    this.activeJob = null;
    this.currentSpreadIndex = index;
    this.lifecycle = 'open';
    this.landingBounceDecay = 0;
    this.hideAllTurningSheets();
    this.portalEffects.resetAll();
    this.applyOpenStateGeometry(1);
    this.baseBookPos.set(...preset.bookMotion.endPos);
    this.baseBookRot.set(...preset.bookMotion.endRot);
    this.bookRoot.scale.z = preset.bookMotion.endDepthScale ?? 1;
    this.applyBookTransform(1);
    this.bookShakeGroup.position.set(0, 0, 0);
    this.rightRestingMat.emissiveIntensity = 0;
    this.leftRestingMat.emissiveIntensity = 0;
    this.syncRestingSpreadTextures(index);

    const { endPos, endTarget, endFov } = preset.camera;
    this.baseCamPos.set(endPos[0], endPos[1] + 0.26, endPos[2] + 0.52);
    this.camTarget.set(endTarget[0], endTarget[1] + this.dockTargetOffsetY, endTarget[2]);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.camTarget);
    this.camera.fov = endFov;
    this.camera.updateProjectionMatrix();

    this.hemiLight.intensity = 0.76;
    this.corePointLight.position.set(0, 0.6, 0.2);
    this.keyLight.color.set('#f5e8ff');
    this.keyLight.intensity = 1.75;
    this.rimLight.color.set('#bd9ef7');
    this.rimLight.intensity = 1.6;
    this.corePointLight.intensity = 0;
    this.bloomPass.strength = 0.25;
    this.particles.setMode('idle', '#e6d8ff', 28);
    this.callbacks.onFlashUpdate?.(0, '#ffffff');
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.animFrameId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.1, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.globalElapsed += dt;

    if (this.landingBounceDecay > 0.0005) {
      this.landingBounceDecay *= Math.exp(-8 * dt);
      this.rightRestingGeo.update(this.openAmount, 0, this.landingBounceDecay);
      this.leftRestingGeo.update(this.openAmount, 0, this.landingBounceDecay);
    } else {
      this.landingBounceDecay = 0;
    }

    if (this.activeJob) {
      this.stepActiveJob(dt);
    }

    this.particles.update(dt, this.globalElapsed);
    this.composer.render();
  };

  private stepActiveJob(dt: number): void {
    const job = this.activeJob;
    if (!job) return;
    job.elapsed += dt;

    if (job.kind === 'open') {
      this.stepOpenJob(job);
    } else if (job.kind === 'close') {
      const t = clamp01(job.elapsed / job.duration);
      const eased = evaluateEasing('easeInOutCubic', t);
      this.bookRoot.scale.z = lerp(job.startDepthScale, 1, eased);
      this.applyOpenStateGeometry(1 - eased);
      this.applyBookTransform(1 - eased);
      if (t >= 1) {
        this.activeJob = null;
        this.lifecycle = 'closed';
        this.emitSnapshot(null);
      }
    } else if (job.kind === 'flip') {
      this.stepFlipJob(job, dt);
    } else if (job.kind === 'dive') {
      this.stepDiveJob(job);
    }
  }

  private stepOpenJob(job: OpenAnimationJob): void {
    const { preset } = job;
    const rawT = clamp01(job.elapsed / preset.duration);
    const { bookMotion, camera: camCfg, effects } = preset;

    // Cover opening progress (starts slightly delayed on dropImpact / stargate)
    const openDelay = bookMotion.dropImpact ? 0.34 : bookMotion.standTiltAngle ? 0.22 : 0.08;
    const openWindow = clamp01((rawT - openDelay) / (0.88 - openDelay));
    const coverT = evaluateEasing(bookMotion.coverOpenEasing, openWindow);
    const overshoot =
      bookMotion.coverOvershoot && openWindow > 0.65
        ? Math.sin(((openWindow - 0.65) / 0.35) * Math.PI) * bookMotion.coverOvershoot
        : 0;
    const clampedOpen = clamp01(coverT + overshoot * 0.45);
    this.applyOpenStateGeometry(clampedOpen);
    this.bookRoot.scale.z = lerp(1, bookMotion.endDepthScale ?? 1, clampedOpen);

    // Book vertical drop / stand-up / lerp transform
    let bx = lerp(bookMotion.startPos[0], bookMotion.endPos[0], evaluateEasing('easeOutCubic', rawT));
    let by = lerp(bookMotion.startPos[1], bookMotion.endPos[1], evaluateEasing('easeOutCubic', rawT));
    let bz = lerp(bookMotion.startPos[2], bookMotion.endPos[2], evaluateEasing('easeOutCubic', rawT));

    if (bookMotion.dropImpact) {
      const impT = bookMotion.impactAt ?? 0.32;
      if (rawT < impT) {
        const fallP = evaluateEasing('easeInExpo', rawT / impT);
        by = lerp(bookMotion.startPos[1], bookMotion.endPos[1], fallP);
      } else {
        const reboundP = clamp01((rawT - impT) / 0.28);
        by = bookMotion.endPos[1] + Math.sin(reboundP * Math.PI) * 0.14 * (1 - reboundP);
      }
    }

    if (bookMotion.hoverFloatAmp > 0) {
      by += Math.sin(this.globalElapsed * bookMotion.hoverFloatSpeed) * bookMotion.hoverFloatAmp * Math.sin(rawT * Math.PI);
    }

    const rotT = evaluateEasing('easeInOutCubic', rawT);
    let rx = lerp(bookMotion.startRot[0], bookMotion.endRot[0], rotT);
    let ry = lerp(bookMotion.startRot[1], bookMotion.endRot[1], rotT);
    const rz = lerp(bookMotion.startRot[2], bookMotion.endRot[2], rotT);

    if (bookMotion.standTiltAngle) {
      rx += Math.sin(rawT * Math.PI) * bookMotion.standTiltAngle;
    }

    // Impact shake & burst
    if (bookMotion.impactAt && rawT >= bookMotion.impactAt) {
      if (!job.impactFired) {
        job.impactFired = true;
        this.particles.emitBurst(
          new THREE.Vector3(0, 0.05, 0),
          effects.particleColor,
          55,
          2.2
        );
      }
      const shakeAge = rawT - bookMotion.impactAt;
      if (shakeAge < 0.25 && bookMotion.impactShake) {
        const mag = bookMotion.impactShake * (1 - shakeAge / 0.25);
        this.bookShakeGroup.position.set(
          (Math.random() - 0.5) * mag,
          (Math.random() - 0.5) * mag,
          (Math.random() - 0.5) * mag
        );
      } else {
        this.bookShakeGroup.position.set(0, 0, 0);
      }
    }

    this.baseBookPos.set(bx, by, bz);
    this.baseBookRot.set(rx, ry, rz);
    this.applyBookTransform(clampedOpen);
    this.portalEffects.floorGroup.position.x = bx;
    this.portalEffects.floorGroup.position.z = bz;

    // Camera choreography (with optional mid-point spline arc & orbit sweep)
    const camT = evaluateEasing('easeInOutCubic', rawT);
    const camPos = new THREE.Vector3();
    if (camCfg.midPos) {
      if (camT < 0.5) {
        const k = camT * 2;
        camPos.set(
          lerp(camCfg.startPos[0], camCfg.midPos[0], k),
          lerp(camCfg.startPos[1], camCfg.midPos[1], k),
          lerp(camCfg.startPos[2], camCfg.midPos[2], k)
        );
      } else {
        const k = (camT - 0.5) * 2;
        camPos.set(
          lerp(camCfg.midPos[0], camCfg.endPos[0], k),
          lerp(camCfg.midPos[1], camCfg.endPos[1], k),
          lerp(camCfg.midPos[2], camCfg.endPos[2], k)
        );
      }
    } else {
      camPos.set(
        lerp(camCfg.startPos[0], camCfg.endPos[0], camT),
        lerp(camCfg.startPos[1], camCfg.endPos[1], camT),
        lerp(camCfg.startPos[2], camCfg.endPos[2], camT)
      );
    }

    if (camCfg.orbitSweepDeg) {
      const angle = THREE.MathUtils.degToRad(camCfg.orbitSweepDeg) * Math.sin(camT * Math.PI);
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const ox = camPos.x * cosA - camPos.z * sinA;
      const oz = camPos.x * sinA + camPos.z * cosA;
      camPos.set(ox, camPos.y, oz);
    }

    this.camera.position.set(camPos.x, camPos.y + 0.26, camPos.z + 0.52);
    this.camTarget.set(
      lerp(camCfg.startTarget[0], camCfg.endTarget[0], camT),
      lerp(camCfg.startTarget[1], camCfg.endTarget[1], camT) + this.dockTargetOffsetY,
      lerp(camCfg.startTarget[2], camCfg.endTarget[2], camT)
    );
    this.camera.lookAt(this.camTarget);
    this.camera.fov = lerp(camCfg.startFov, camCfg.endFov, camT);
    this.camera.updateProjectionMatrix();

    // Lighting & Bloom
    const bell = Math.sin(rawT * Math.PI);
    this.hemiLight.color.set(effects.ambientColor).lerp(new THREE.Color('#ffffff'), 0.45);
    this.keyLight.color.set(effects.keyLightColor);
    this.keyLight.intensity = effects.keyLightIntensity;
    this.rimLight.color.set(effects.rimLightColor);
    this.rimLight.intensity = effects.rimLightIntensity;

    this.corePointLight.color.set(bookMotion.spineGlowColor);
    this.corePointLight.intensity = bell * bookMotion.spineGlowPeak;
    this.bloomPass.strength = lerp(effects.bloomStrengthBase, effects.bloomStrengthPeak, bell);

    this.portalEffects.updateOpenAura(
      true,
      rawT,
      effects.magicRing,
      effects.magicRingColor,
      effects.scanLaser,
      effects.scanColor
    );

    // Optional cascade pages right as cover finishes opening
    if (
      bookMotion.cascadePagesAfterOpen &&
      !job.cascadeTriggered &&
      rawT >= 0.94
    ) {
      job.cascadeTriggered = true;
      this.baseCamPos.set(camCfg.endPos[0], camCfg.endPos[1] + 0.26, camCfg.endPos[2] + 0.52);
      this.camTarget.set(
        camCfg.endTarget[0],
        camCfg.endTarget[1] + this.dockTargetOffsetY,
        camCfg.endTarget[2]
      );
      this.baseBookRot.set(...bookMotion.endRot);
      this.baseBookPos.set(...bookMotion.endPos);
      const cascadePreset = {
        ...PAGE_FLIP_PRESETS[3],
        physics: {
          ...PAGE_FLIP_PRESETS[3].physics,
          multiPageCount: bookMotion.cascadePagesAfterOpen,
          curlHeight: 0.78,
        },
        duration: 1.05,
      };
      this.playPageFlip(cascadePreset, 1);
      return;
    }

    if (rawT >= 1) {
      this.baseCamPos.set(camCfg.endPos[0], camCfg.endPos[1] + 0.26, camCfg.endPos[2] + 0.52);
      this.camTarget.set(
        camCfg.endTarget[0],
        camCfg.endTarget[1] + this.dockTargetOffsetY,
        camCfg.endTarget[2]
      );
      this.applyOpenStateGeometry(1);
      this.activeJob = null;
      this.lifecycle = 'open';
      this.particles.setMode('idle', '#e6d8ff', 36);
      this.portalEffects.updateOpenAura(false, 1, false, '#fff', false, '#fff');
      this.emitSnapshot(null);
    }
  }

  private stepFlipJob(job: FlipAnimationJob, dt: number): void {
    const { preset, direction } = job;
    const rawT = clamp01(job.elapsed / preset.duration);
    const { physics, camera: camCfg, effects } = preset;
    const count = Math.min(this.sheetPool.length, Math.max(1, physics.multiPageCount));

    // On start, switch the underlying resting page on the origin side so turning exposes next spread
    if (!job.revealedUnderneath && rawT > 0.04) {
      job.revealedUnderneath = true;
      if (direction === 1) {
        // Turning from right -> left: right resting becomes target right page
        this.rightRestingMat.map = this.getPageTexture(job.targetSpread * 2 + 1);
        this.rightRestingMat.needsUpdate = true;
      } else {
        // Turning from left -> right: left resting becomes target left page
        this.leftRestingMat.map = this.getPageTexture(job.targetSpread * 2);
        this.leftRestingMat.needsUpdate = true;
      }
    }

    const totalSpan = 1 + (count - 1) * physics.multiPageStagger;

    for (let i = 0; i < this.sheetPool.length; i++) {
      const slot = this.sheetPool[i];
      if (i >= count) {
        slot.group.visible = false;
        continue;
      }

      const sheetRaw = clamp01((rawT * totalSpan - i * physics.multiPageStagger));
      if (sheetRaw <= 0 || sheetRaw >= 1) {
        slot.group.visible = false;
        continue;
      }

      slot.group.visible = true;

      // Map intermediate sheets and final sheet textures cleanly
      const distance = Math.abs(job.targetSpread - job.startSpread);
      const spreadA = job.startSpread + direction * Math.floor(i * distance / count);
      const spreadB = job.startSpread + direction * Math.floor((i + 1) * distance / count);

      if (direction === 1) {
        slot.frontMat.map = this.getPageTexture(spreadA * 2 + 1);
        slot.backMat.map = this.getPageTexture(spreadB * 2);
      } else {
        // Flipping left -> right: sheet starts on left (flipProgress 1 -> 0)
        slot.backMat.map = this.getPageTexture(spreadA * 2);
        slot.frontMat.map = this.getPageTexture(spreadB * 2 + 1);
      }

      // Optional mid-air hover pause (e.g. Arcane Rune Lift)
      let shapedT = sheetRaw;
      if (physics.hoverPauseAtMid && physics.hoverPauseAtMid > 0) {
        const pause = physics.hoverPauseAtMid;
        if (sheetRaw < 0.5 - pause * 0.5) {
          shapedT = (sheetRaw / (0.5 - pause * 0.5)) * 0.48;
        } else if (sheetRaw > 0.5 + pause * 0.5) {
          shapedT = 0.52 + ((sheetRaw - (0.5 + pause * 0.5)) / (0.5 - pause * 0.5)) * 0.48;
        } else {
          const midLocal = (sheetRaw - (0.5 - pause * 0.5)) / pause;
          shapedT = 0.48 + midLocal * 0.04;
        }
      }

      let flipProgress = evaluateEasing(physics.easing, shapedT);
      if (direction === -1) {
        flipProgress = 1 - flipProgress;
      }

      slot.pair.updateTurning({
        flipProgress,
        curlHeight: physics.curlHeight,
        cornerPeel: physics.cornerPeel,
        twistPhase: physics.twistPhase,
        flutterAmp: physics.flutterAmp,
        flutterFreq: physics.flutterFreq,
        elapsedSec: this.globalElapsed + i * 0.4,
        openAmount: this.openAmount,
      });

      const bell = Math.sin(sheetRaw * Math.PI);
      slot.frontMat.emissive.set(effects.edgeGlowColor);
      slot.backMat.emissive.set(effects.edgeGlowColor);
      slot.frontMat.emissiveIntensity = bell * effects.edgeGlowIntensity * 0.35;
      slot.backMat.emissiveIntensity = bell * effects.edgeGlowIntensity * 0.35;
    }

    // Subtle camera tracking + bloom boost
    const bellAll = Math.sin(rawT * Math.PI);
    const dirSign = direction === 1 ? -1 : 1;
    this.camera.position.set(
      this.baseCamPos.x + dirSign * camCfg.trackPanX * bellAll,
      this.baseCamPos.y - camCfg.zoomPulse * 0.25 * bellAll,
      this.baseCamPos.z - camCfg.zoomPulse * bellAll
    );
    this.camera.lookAt(this.camTarget);
    this.camera.rotation.z = dirSign * camCfg.trackTilt * bellAll;

    this.bloomPass.strength = 0.12 + bellAll * effects.bloomBoost;
    this.corePointLight.color.set(effects.edgeGlowColor);
    this.corePointLight.intensity = bellAll * effects.edgeGlowIntensity * 0.85;

    if (effects.scanLine) {
      this.portalEffects.updateFlipScan(true, rawT, effects.scanColor);
    } else {
      this.portalEffects.updateFlipScan(false, rawT, effects.scanColor);
    }

    // Trail burst particles from turning page apex
    if (effects.particleStyle !== 'none') {
      job.trailAccum += dt;
      if (job.trailAccum > 0.055 && rawT > 0.1 && rawT < 0.88) {
        job.trailAccum = 0;
        const angle = (direction === 1 ? rawT : 1 - rawT) * Math.PI;
        const apexPos = new THREE.Vector3(
          Math.cos(angle) * this.pageWidth * 0.65,
          Math.sin(angle) * physics.curlHeight + 0.15,
          (Math.random() - 0.5) * 0.9
        ).applyMatrix4(this.bookRoot.matrixWorld);
        this.particles.emitBurst(apexPos, effects.particleColor, 5, 0.55);
      }
    }

    if (rawT >= 1) {
      this.hideAllTurningSheets();
      this.currentSpreadIndex = job.targetSpread;
      this.syncRestingSpreadTextures(this.currentSpreadIndex);
      this.landingBounceDecay = physics.landingBounce;
      this.activeJob = null;
      this.lifecycle = 'open';
      this.portalEffects.updateFlipScan(false, 1, effects.scanColor);
      this.particles.setMode('idle', '#e6d8ff', 35);
      this.emitSnapshot(null);
    }
  }

  private stepDiveJob(job: DiveAnimationJob): void {
    const { preset, side } = job;
    const { dive } = preset;
    const rawT = clamp01(job.elapsed / preset.duration);

    const pageLocalX = side === 'right' ? this.pageWidth * 0.5 : -this.pageWidth * 0.5;
    const pageLocalCenter = new THREE.Vector3(pageLocalX, this.blockThickness * 0.5 + 0.05, 0);

    // 1. Tilt book forward so the clicked page faces camera dramatically
    const chargeT = smoothstep(0, dive.chargeRatio, rawT);
    const diveT = smoothstep(dive.chargeRatio, 1.0, rawT);
    const diveAccel = evaluateEasing('easeInExpo', diveT);

    this.bookRoot.rotation.x = lerp(
      job.startBookRot.x,
      job.startBookRot.x + dive.bookTiltOnLock,
      chargeT
    );
    this.bookRoot.rotation.y = lerp(
      job.startBookRot.y,
      side === 'right' ? -0.14 : 0.14,
      chargeT
    );
    this.bookRoot.position.x = lerp(job.startBookPos.x, -pageLocalX * 0.32, chargeT);

    // 2. Lift / dome the clicked resting page like an energy membrane
    const liftAmt = (chargeT * 0.45 + diveAccel * 0.75) * dive.pageLiftPull;
    if (side === 'right') {
      this.rightRestingGeo.update(this.openAmount, liftAmt, 0);
      this.rightRestingMat.emissive.set(dive.secondaryColor);
      this.rightRestingMat.emissiveIntensity = chargeT * 0.24 + diveAccel * 0.77;
    } else {
      this.leftRestingGeo.update(this.openAmount, liftAmt, 0);
      this.leftRestingMat.emissive.set(dive.secondaryColor);
      this.leftRestingMat.emissiveIntensity = chargeT * 0.24 + diveAccel * 0.77;
    }

    this.bookRoot.updateMatrixWorld(true);
    const worldPageCenter = pageLocalCenter.clone().applyMatrix4(this.bookRoot.matrixWorld);
    const pageWorldNormal = new THREE.Vector3(0, 1, 0)
      .transformDirection(this.bookRoot.matrixWorld)
      .normalize();

    this.particles.setAttractor(worldPageCenter);

    // 3. Camera Lock-on then Dive Straight into Page Core
    const lockCamPos = worldPageCenter
      .clone()
      .addScaledVector(pageWorldNormal, 2.85)
      .add(new THREE.Vector3(0, 0.2, 0.35));

    const entryPoint = worldPageCenter.clone().addScaledVector(pageWorldNormal, 0.06);

    const spiralAngle = diveT * Math.PI * 3.5;
    const spiralRadius = dive.spiralVortex * (1 - diveT) * Math.sin(diveT * Math.PI);
    const spiralOffset = new THREE.Vector3(
      Math.cos(spiralAngle) * spiralRadius,
      Math.sin(spiralAngle) * spiralRadius,
      0
    );

    const camPos = new THREE.Vector3();
    if (rawT <= dive.chargeRatio) {
      camPos.lerpVectors(job.startCamPos, lockCamPos, chargeT);
    } else {
      camPos.lerpVectors(lockCamPos, entryPoint, diveAccel).add(spiralOffset);
    }

    const lookTarget = new THREE.Vector3().lerpVectors(
      job.startCamTarget,
      worldPageCenter,
      Math.min(1, chargeT * 1.15)
    );

    this.camera.position.copy(camPos);
    this.camera.lookAt(lookTarget);
    this.camera.rotation.z +=
      THREE.MathUtils.degToRad(dive.cameraRollDeg) * evaluateEasing('easeInOutCubic', diveT);

    this.camera.fov = lerp(dive.fovStart, dive.fovEnd, diveAccel);
    this.camera.updateProjectionMatrix();

    // 4. Lighting, Eclipse Dimming, & Intense Bloom Flash
    if (dive.darkenEnvironment) {
      const darkFactor = 1 - Math.sin(chargeT * Math.PI * 0.5) * 0.78;
      this.hemiLight.intensity = 0.65 * darkFactor;
      this.keyLight.intensity = 2.4 * darkFactor;
    }

    this.corePointLight.color.set(dive.secondaryColor);
    this.corePointLight.position.copy(worldPageCenter).addScaledVector(pageWorldNormal, 0.45);
    this.corePointLight.intensity = 0.24 + chargeT * 0.8 + diveAccel * 2.15;

    this.bloomPass.strength = lerp(0.3, dive.bloomPeak, Math.pow(rawT, 1.35));

    this.portalEffects.updatePortalDive(preset, rawT, pageLocalCenter);

    // 5. Screen Flash Curve peaking at flashPeakAt -> Dispatch Detail View!
    const peak = dive.flashPeakAt;
    let flashOpacity = 0;
    if (rawT < peak) {
      flashOpacity = Math.pow(smoothstep(peak - 0.28, peak, rawT), 1.4) * dive.flashIntensity;
    } else {
      flashOpacity = dive.flashIntensity;
    }
    this.callbacks.onFlashUpdate?.(flashOpacity, dive.flashColor);

    if (!job.detailDispatched && rawT >= peak) {
      job.detailDispatched = true;
      this.lifecycle = 'detail';
      this.callbacks.onDetailEnter?.(job.pageIndex, job.side, preset);
    }

    if (rawT >= 1) {
      this.activeJob = null;
      this.emitSnapshot(null, job.side, job.pageIndex);
    }
  }

  // ==========================
  // Pointer Interaction (Raycasting + Parallax)
  // ==========================

  private renderScale(width: number, height: number): number {
    return Math.min(window.devicePixelRatio, 1.25, 1150 / width, 800 / height);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.renderScale(width, height));
    this.composer.setPixelRatio(this.renderScale(width, height));
    this.composer.setSize(width, height);
  };

  private emitSnapshot(
    activeEffectLabel: string | null = null,
    clickedPageSide: 'left' | 'right' | null = null,
    clickedPageIndex = -1
  ): void {
    this.callbacks.onSnapshot?.({
      lifecycle: this.lifecycle,
      currentSpreadIndex: this.currentSpreadIndex,
      totalSpreads: this.totalSpreads,
      clickedPageSide,
      clickedPageIndex,
      activeEffectLabel,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.pauseRendering();
    window.removeEventListener('resize', this.handleResize);

    this.rightRestingGeo?.dispose();
    this.leftRestingGeo?.dispose();
    for (const s of this.sheetPool) {
      s.pair.dispose();
      s.frontMat.dispose();
      s.backMat.dispose();
    }
    this.particles.dispose();
    this.portalEffects.dispose();
    this.textureManager.dispose();
    this.envTexture.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
