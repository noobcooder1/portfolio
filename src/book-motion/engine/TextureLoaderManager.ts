import * as THREE from 'three';
import { BookAssetsConfig } from '../types/motion';
import {
  createLeatherBumpTexture,
  createPageEdgeTexture,
  createPaperBumpTexture,
  createProceduralCoverTexture,
  createProceduralPageTexture,
  createProceduralSpineTexture,
} from './ProceduralTextures';

export interface LoadedBookTextures {
  coverFront: THREE.Texture;
  coverBack: THREE.Texture;
  spine: THREE.Texture;
  pages: THREE.Texture[];
  leatherBump: THREE.Texture;
  paperBump: THREE.Texture;
  pageEdge: THREE.Texture;
}

export class TextureLoaderManager {
  private loader = new THREE.TextureLoader();
  private leatherBump: THREE.Texture;
  private paperBump: THREE.Texture;
  private pageEdge: THREE.Texture;
  private customCache = new Map<string, THREE.Texture>();

  constructor() {
    this.leatherBump = createLeatherBumpTexture();
    this.paperBump = createPaperBumpTexture();
    this.pageEdge = createPageEdgeTexture();
  }

  private async loadImageOrFallback(
    url: string | undefined,
    createFallback: () => THREE.Texture
  ): Promise<THREE.Texture> {
    if (!url) {
      return createFallback();
    }
    const cached = this.customCache.get(url);
    if (cached) {
      return cached;
    }

    return new Promise((resolve) => {
      this.loader.setCrossOrigin('anonymous');
      this.loader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 8;
          tex.needsUpdate = true;
          this.customCache.set(url, tex);
          resolve(tex);
        },
        undefined,
        () => {
          // 지정된 경로에 아직 파일이 없으면 자동으로 고화질 기본 텍스처 사용
          resolve(createFallback());
        }
      );
    });
  }

  public async loadBookTextures(config: BookAssetsConfig): Promise<LoadedBookTextures> {
    const coverFrontPromise = this.loadImageOrFallback(config.coverFrontUrl, () =>
      createProceduralCoverTexture(config.bookTitle, config.bookSubtitle, config.coverFinish, false)
    );
    const coverBackPromise = this.loadImageOrFallback(config.coverBackUrl, () =>
      createProceduralCoverTexture(config.bookTitle, config.bookSubtitle, config.coverFinish, true)
    );
    const spinePromise = this.loadImageOrFallback(config.spineUrl, () =>
      createProceduralSpineTexture(config.bookTitle, config.coverFinish)
    );

    const pagePromises = config.pageUrls.map((url, idx) =>
      this.loadImageOrFallback(url, () =>
        createProceduralPageTexture(idx, config.paperFinish, config.pagesDetail[idx])
      )
    );

    const [coverFront, coverBack, spine, ...pages] = await Promise.all([
      coverFrontPromise,
      coverBackPromise,
      spinePromise,
      ...pagePromises,
    ]);

    return {
      coverFront,
      coverBack,
      spine,
      pages,
      leatherBump: this.leatherBump,
      paperBump: this.paperBump,
      pageEdge: this.pageEdge,
    };
  }

  public dispose(): void {
    this.leatherBump.dispose();
    this.paperBump.dispose();
    this.pageEdge.dispose();
    for (const tex of this.customCache.values()) {
      tex.dispose();
    }
    this.customCache.clear();
  }
}
