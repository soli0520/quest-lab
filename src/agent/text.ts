/** 한글 글자판. 패널 블록의 글꼴은 영문만 지원해서 캔버스에 그린다. */
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from '@iwsdk/core';

const FONT = '"Noto Sans KR","Noto Sans CJK KR","Noto Sans CJK",sans-serif';
const PX_PER_M = 1400;

export interface Sheet {
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** 배경을 칠하고 draw를 실행한 뒤 텍스처를 갱신한다. */
  paint(bg: string, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): void;
  dispose(): void;
}

export function createSheet(width: number, height: number, name: string, radius = 36): Sheet {
  const canvas = document.createElement('canvas');
  const w = (canvas.width = Math.round(width * PX_PER_M));
  const h = (canvas.height = Math.round(height * PX_PER_M));
  const ctx = canvas.getContext('2d')!;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new Mesh(
    new PlaneGeometry(width, height),
    new MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.05, toneMapped: false }),
  );
  mesh.name = name;
  return {
    mesh, ctx, w, h,
    paint(bg, draw) {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(0, 0, w, h, radius);
      ctx.fill();
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      draw(ctx, w, h);
      texture.needsUpdate = true;
    },
    dispose() {
      mesh.geometry.dispose();
      mesh.material.dispose();
      texture.dispose();
    },
  };
}

export const font = (px: number, weight = 700): string => `${weight} ${px}px ${FONT}`;

/** 띄어쓰기 단위로 줄을 나눈다. 너무 긴 낱말은 글자 단위로 자른다. */
export function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= max) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const ch of word) {
      if (line && ctx.measureText(line + ch).width > max) {
        lines.push(line);
        line = '';
      }
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** 가운데 정렬된 여러 줄 글. */
export function paintCentered(sheet: Sheet, text: string, px: number, bg: string, fg: string, pad = 40): void {
  sheet.paint(bg, (ctx, w, h) => {
    ctx.font = font(px);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    const lines = wrap(ctx, text, w - pad * 2);
    const gap = px * 1.38;
    lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * gap));
  });
}
