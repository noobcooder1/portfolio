export type EasingName =
  | 'linear'
  | 'easeOutCubic'
  | 'easeInOutCubic'
  | 'easeOutQuint'
  | 'easeInOutQuint'
  | 'easeOutBack'
  | 'easeInExpo'
  | 'easeOutExpo'
  | 'easeInOutQuart'
  | 'springSoft';

export type CategoryTag =
  | '클래식'
  | '판타지'
  | '시네마틱'
  | 'SF/테크'
  | '감성/스토리'
  | '모던/미니멀'
  | '게임 UI'
  | '럭셔리';

export interface BookOpenPreset {
  id: string;
  index: number;
  name: string;
  nameEn: string;
  categoryTag: CategoryTag;
  styleGroup: 'classic_cinematic' | 'fantasy_magic';
  description: string;
  duration: number;
  bookMotion: {
    startPos: [number, number, number];
    endPos: [number, number, number];
    startRot: [number, number, number];
    endRot: [number, number, number];
    endDepthScale?: number;
    dropImpact?: boolean;
    impactAt?: number;
    impactShake?: number;
    hoverFloatAmp: number;
    hoverFloatSpeed: number;
    standTiltAngle?: number;
    coverOpenEasing: EasingName;
    coverOvershoot?: number;
    spineGlowColor: string;
    spineGlowPeak: number;
    cascadePagesAfterOpen?: number;
  };
  camera: {
    startPos: [number, number, number];
    midPos?: [number, number, number];
    endPos: [number, number, number];
    startTarget: [number, number, number];
    endTarget: [number, number, number];
    startFov: number;
    endFov: number;
    orbitSweepDeg?: number;
  };
  effects: {
    ambientColor: string;
    keyLightColor: string;
    keyLightIntensity: number;
    rimLightColor: string;
    rimLightIntensity: number;
    bloomStrengthBase: number;
    bloomStrengthPeak: number;
    particleStyle:
      | 'none'
      | 'gold_dust'
      | 'arcane_spiral'
      | 'ember_rise'
      | 'cyber_bits'
      | 'starlight_fall';
    particleColor: string;
    particleCount: number;
    magicRing: boolean;
    magicRingColor: string;
    scanLaser: boolean;
    scanColor: string;
  };
}

export interface PageFlipPreset {
  id: string;
  index: number;
  name: string;
  nameEn: string;
  categoryTag: CategoryTag;
  styleGroup: 'classic_cinematic' | 'fantasy_magic';
  description: string;
  duration: number;
  physics: {
    curlHeight: number;
    cornerPeel: number;
    twistPhase: number;
    flutterAmp: number;
    flutterFreq: number;
    easing: EasingName;
    multiPageCount: number;
    multiPageStagger: number;
    hoverPauseAtMid?: number;
    landingBounce: number;
  };
  camera: {
    trackPanX: number;
    trackTilt: number;
    zoomPulse: number;
  };
  effects: {
    edgeGlowColor: string;
    edgeGlowIntensity: number;
    bloomBoost: number;
    particleStyle:
      | 'none'
      | 'rune_trail'
      | 'ember_trail'
      | 'firefly'
      | 'cyber_spark'
      | 'air_dust';
    particleColor: string;
    scanLine: boolean;
    scanColor: string;
  };
}

export interface PortalDivePreset {
  id: string;
  index: number;
  name: string;
  nameEn: string;
  categoryTag: CategoryTag;
  styleGroup: 'classic_cinematic' | 'fantasy_magic';
  description: string;
  duration: number;
  dive: {
    chargeRatio: number;
    flashColor: string;
    secondaryColor: string;
    flashPeakAt: number;
    flashIntensity: number;
    bloomPeak: number;
    fovStart: number;
    fovEnd: number;
    cameraRollDeg: number;
    spiralVortex: number;
    bookTiltOnLock: number;
    pageLiftPull: number;
    darkenEnvironment: boolean;
    portalStyle:
      | 'arcane_sigil'
      | 'warp_tunnel'
      | 'sunburst_rays'
      | 'prism_shatter'
      | 'vortex_funnel'
      | 'cyber_grid'
      | 'eclipse_corona'
      | 'starlight_halo';
    particleMode: 'suck_in' | 'warp_streaks' | 'burst_out' | 'swirl_ascend';
    particleCount: number;
    godRays: boolean;
    shockwaveRings: number;
  };
}

export type BookRatioKey = 'portrait_3_4' | 'square_1_1' | 'landscape_4_3' | 'tarot_2_3';

export type PaperFinishKey = 'parchment' | 'matte_editorial' | 'satin_art' | 'linen_classic';

export type CoverFinishKey = 'leather_gold' | 'modern_hardcover' | 'holo_arcane';

export interface PageDetailContent {
  pageNumber: number;
  chapterLabel: string;
  title: string;
  subtitle: string;
  summary: string;
  bodyParagraphs: string[];
  accentColor: string;
  tags: string[];
  meta: { label: string; value: string }[];
}

export interface BookAssetsConfig {
  bookTitle: string;
  bookSubtitle: string;
  aspectRatio: BookRatioKey;
  paperFinish: PaperFinishKey;
  coverFinish: CoverFinishKey;
  coverFrontUrl?: string;
  coverBackUrl?: string;
  spineUrl?: string;
  pageUrls: (string | undefined)[];
  pagesDetail: PageDetailContent[];
}

export type ActiveMotionTab = 'open' | 'flip' | 'dive';

export type BookLifecycleState =
  | 'closed'
  | 'opening'
  | 'closing'
  | 'open'
  | 'flipping'
  | 'diving'
  | 'detail';

export interface EngineSnapshot {
  lifecycle: BookLifecycleState;
  currentSpreadIndex: number; // 0 = pages [0,1], 1 = pages [2,3], 2 = pages [4,5]
  totalSpreads: number;
  clickedPageSide: 'left' | 'right' | null;
  clickedPageIndex: number;
  activeEffectLabel: string | null;
}
