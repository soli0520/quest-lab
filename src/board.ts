/** 한글 안내판. 패널 블록의 글꼴은 영문만 지원해서, 한글은 캔버스 텍스처로 그린다. */
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from '@iwsdk/core';

const FONT = '"Noto Sans KR","Noto Sans CJK KR","Noto Sans CJK",sans-serif';

export interface CheckItem {
  title: string;
  how: string;
  done: boolean;
}

export function createBoard(width: number, items: CheckItem[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;

  const redraw = () => {
    ctx.fillStyle = '#101722';
    ctx.fillRect(0, 0, 1024, 1024);
    const done = items.filter((i) => i.done).length;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 60px ${FONT}`;
    ctx.fillText('기능 테스트', 56, 84);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#7fe3c4';
    ctx.fillText(`${done} / ${items.length}`, 968, 84);
    ctx.textAlign = 'left';
    items.forEach((item, i) => {
      const y = 200 + i * 138;
      ctx.lineWidth = 6;
      ctx.strokeStyle = item.done ? '#7fe3c4' : '#5d6b80';
      ctx.strokeRect(58, y - 24, 48, 48);
      if (item.done) {
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(68, y);
        ctx.lineTo(80, y + 13);
        ctx.lineTo(99, y - 14);
        ctx.stroke();
      }
      ctx.fillStyle = item.done ? '#7fe3c4' : '#ffffff';
      ctx.font = `700 44px ${FONT}`;
      ctx.fillText(item.title, 138, y - 10);
      ctx.fillStyle = '#b9c4d6';
      ctx.font = `400 33px ${FONT}`;
      ctx.fillText(item.how, 138, y + 42);
    });
    texture.needsUpdate = true;
  };
  redraw();

  const mesh = new Mesh(
    new PlaneGeometry(width, width),
    new MeshBasicMaterial({ map: texture, toneMapped: false }),
  );
  mesh.name = 'check-board';
  return { mesh, redraw };
}

/** 물건 위에 띄우는 짧은 한글 이름표. */
export function createLabel(text: string, height = 0.07): Mesh {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `700 56px ${FONT}`;
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 56;
  canvas.height = 96;
  ctx.fillStyle = '#101722';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = font;
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 28, 50);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return new Mesh(
    new PlaneGeometry((height * canvas.width) / canvas.height, height),
    new MeshBasicMaterial({ map: texture, toneMapped: false }),
  );
}
