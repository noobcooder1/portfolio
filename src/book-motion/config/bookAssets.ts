import type { BookAssetsConfig } from "../types/motion";


export const BOOK_RATIO_DIMENSIONS: Record<
  BookAssetsConfig['aspectRatio'],
  { label: string; width: number; height: number }
> = {
  portrait_3_4: { label: '표준 단행본 (3:4)', width: 1.95, height: 2.6 },
  square_1_1: { label: '정사각 아트북 (1:1)', width: 2.25, height: 2.25 },
  landscape_4_3: { label: '가로형 화보집 (4:3)', width: 2.55, height: 1.92 },
  tarot_2_3: { label: '타로·세로형 마도서 (2:3)', width: 1.75, height: 2.62 },
};
