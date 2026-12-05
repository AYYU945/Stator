/**
 * Pure Canvas Engines for Screenshot Mockup Studio & Multi-Image Collage / Stitcher.
 * 100% local, zero external assets or uploads.
 */

export type MockupFrameStyle = 'none' | 'macos-dark' | 'macos-light' | 'browser-minimal' | 'phone';
export type MockupAspect = 'auto' | '16:9' | '4:5' | '1:1' | '4:3';
export type MockupBackdropId = 'ivory' | 'graphite' | 'slate-mesh' | 'warm-stone' | 'custom' | 'transparent';

export interface MockupRenderConfig {
  frameStyle: MockupFrameStyle;
  aspect: MockupAspect;
  backdrop: MockupBackdropId;
  customBgStart: string;
  customBgEnd: string;
  paddingPct: number; // 4..24
  borderRadius: number; // 0..32
  shadowDepth: number; // 0..100
  browserUrl: string;
  scaleMultiplier: 1 | 2;
}

export const DEFAULT_MOCKUP_CONFIG: MockupRenderConfig = {
  frameStyle: 'macos-dark',
  aspect: '16:9',
  backdrop: 'graphite',
  customBgStart: '#23252A',
  customBgEnd: '#101112',
  paddingPct: 11,
  borderRadius: 14,
  shadowDepth: 60,
  browserUrl: 'stator.local/studio',
  scaleMultiplier: 1,
};

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function computeMockupCanvasSize(
  imgW: number,
  imgH: number,
  config: MockupRenderConfig
): { width: number; height: number } {
  const basePad = Math.round(Math.max(imgW, imgH) * (config.paddingPct / 100));
  const chromeTop =
    config.frameStyle === 'macos-dark' || config.frameStyle === 'macos-light'
      ? 38
      : config.frameStyle === 'browser-minimal'
      ? 46
      : config.frameStyle === 'phone'
      ? 36
      : 0;
  const chromeBottom = config.frameStyle === 'phone' ? 36 : 0;

  let width = imgW + basePad * 2;
  let height = imgH + chromeTop + chromeBottom + basePad * 2;

  if (config.aspect !== 'auto') {
    const ratioMap: Record<Exclude<MockupAspect, 'auto'>, number> = {
      '16:9': 16 / 9,
      '4:5': 4 / 5,
      '1:1': 1,
      '4:3': 4 / 3,
    };
    const targetRatio = ratioMap[config.aspect];
    if (width / height < targetRatio) {
      width = Math.round(height * targetRatio);
    } else {
      height = Math.round(width / targetRatio);
    }
  }

  // Cap at sensible browser canvas bounds
  const maxEdge = config.scaleMultiplier === 2 ? 3200 : 1920;
  const downscale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(64, Math.round(width * downscale)),
    height: Math.max(64, Math.round(height * downscale)),
  };
}

export function renderScreenshotMockup(
  canvas: HTMLCanvasElement,
  source: HTMLImageElement | ImageBitmap,
  config: MockupRenderConfig
): { width: number; height: number } {
  const srcW = 'naturalWidth' in source ? source.naturalWidth : source.width;
  const srcH = 'naturalHeight' in source ? source.naturalHeight : source.height;
  const { width, height } = computeMockupCanvasSize(srcW, srcH, config);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { width, height };

  ctx.clearRect(0, 0, width, height);

  // 1. Draw backdrop
  if (config.backdrop !== 'transparent') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    if (config.backdrop === 'ivory') {
      grad.addColorStop(0, '#F7F6F3');
      grad.addColorStop(1, '#E6E4DE');
    } else if (config.backdrop === 'graphite') {
      grad.addColorStop(0, '#22242A');
      grad.addColorStop(1, '#101113');
    } else if (config.backdrop === 'slate-mesh') {
      grad.addColorStop(0, '#2C313C');
      grad.addColorStop(0.5, '#1B1E26');
      grad.addColorStop(1, '#121318');
    } else if (config.backdrop === 'warm-stone') {
      grad.addColorStop(0, '#ECE9E2');
      grad.addColorStop(1, '#D6D2C8');
    } else {
      grad.addColorStop(0, config.customBgStart || '#22242A');
      grad.addColorStop(1, config.customBgEnd || '#101113');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // 2. Compute framed card geometry
  const padX = Math.round(width * (config.paddingPct / 100));
  const padY = Math.round(height * (config.paddingPct / 100));
  const availW = Math.max(64, width - padX * 2);
  const availH = Math.max(64, height - padY * 2);

  const isPhone = config.frameStyle === 'phone';
  const hasTopBar =
    config.frameStyle === 'macos-dark' ||
    config.frameStyle === 'macos-light' ||
    config.frameStyle === 'browser-minimal';
  const chromeTop = hasTopBar
    ? Math.max(28, Math.round(Math.min(width, height) * 0.042))
    : isPhone
    ? Math.max(22, Math.round(Math.min(width, height) * 0.032))
    : 0;
  const chromeBottom = isPhone ? Math.max(22, Math.round(Math.min(width, height) * 0.032)) : 0;
  const bezelPad = isPhone ? Math.max(8, Math.round(Math.min(width, height) * 0.012)) : 0;

  const imgFitScale = Math.min(
    (availW - bezelPad * 2) / Math.max(1, srcW),
    (availH - chromeTop - chromeBottom - bezelPad * 2) / Math.max(1, srcH)
  );
  const drawW = Math.max(32, Math.round(srcW * imgFitScale));
  const drawH = Math.max(32, Math.round(srcH * imgFitScale));

  const frameW = drawW + bezelPad * 2;
  const frameH = drawH + chromeTop + chromeBottom + bezelPad * 2;
  const frameX = Math.round((width - frameW) / 2);
  const frameY = Math.round((height - frameH) / 2);
  const radius = isPhone ? Math.max(24, config.borderRadius + 10) : config.borderRadius;

  // 3. Drop Shadow
  ctx.save();
  if (config.shadowDepth > 0) {
    const s = config.shadowDepth / 100;
    ctx.shadowColor = `rgba(0, 0, 0, ${(0.18 + s * 0.42).toFixed(2)})`;
    ctx.shadowBlur = Math.round(18 + s * 56);
    ctx.shadowOffsetY = Math.round(10 + s * 28);
  }
  drawRoundedRectPath(ctx, frameX, frameY, frameW, frameH, radius);
  ctx.fillStyle =
    config.frameStyle === 'macos-light'
      ? '#F4F3F0'
      : config.frameStyle === 'none'
      ? 'rgba(0,0,0,0.01)'
      : '#18191C';
  ctx.fill();
  ctx.restore();

  // 4. Clip to outer frame
  ctx.save();
  drawRoundedRectPath(ctx, frameX, frameY, frameW, frameH, radius);
  ctx.clip();

  if (hasTopBar) {
    const isLight = config.frameStyle === 'macos-light';
    ctx.fillStyle = isLight ? '#EFECE6' : '#1E2025';
    ctx.fillRect(frameX, frameY, frameW, chromeTop);

    // Subtle divider under chrome bar
    ctx.fillStyle = isLight ? 'rgba(25,26,29,0.1)' : 'rgba(255,255,255,0.08)';
    ctx.fillRect(frameX, frameY + chromeTop - 1, frameW, 1);

    // Monochrome/subtle macOS dots
    const dotY = frameY + chromeTop / 2;
    const dotR = Math.max(4, Math.round(chromeTop * 0.145));
    const dotGap = Math.round(dotR * 3.1);
    const dotColors = isLight
      ? ['#D66B66', '#DFB656', '#69B56F']
      : ['#52555E', '#44474F', '#393B42'];
    dotColors.forEach((col, i) => {
      ctx.beginPath();
      ctx.arc(frameX + Math.round(chromeTop * 0.52) + i * dotGap, dotY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    });

    if (config.frameStyle === 'browser-minimal') {
      const barW = Math.min(frameW * 0.46, 360);
      const barH = Math.round(chromeTop * 0.56);
      const barX = frameX + (frameW - barW) / 2;
      const barY = frameY + (chromeTop - barH) / 2;
      drawRoundedRectPath(ctx, barX, barY, barW, barH, 6);
      ctx.fillStyle = '#141518';
      ctx.fill();
      ctx.fillStyle = '#9A9DA6';
      ctx.font = `500 ${Math.max(10, Math.round(barH * 0.52))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        (config.browserUrl || 'stator.local').slice(0, 38),
        barX + barW / 2,
        barY + barH / 2 + 0.5
      );
    }
  } else if (isPhone) {
    ctx.fillStyle = '#141517';
    ctx.fillRect(frameX, frameY, frameW, frameH);
    // Top speaker notch
    const notchW = Math.round(frameW * 0.24);
    const notchH = Math.max(5, Math.round(chromeTop * 0.24));
    drawRoundedRectPath(
      ctx,
      frameX + (frameW - notchW) / 2,
      frameY + (chromeTop - notchH) / 2,
      notchW,
      notchH,
      notchH / 2
    );
    ctx.fillStyle = '#2B2D33';
    ctx.fill();
    // Bottom home bar
    const homeW = Math.round(frameW * 0.28);
    drawRoundedRectPath(
      ctx,
      frameX + (frameW - homeW) / 2,
      frameY + frameH - chromeBottom / 2 - 2,
      homeW,
      4,
      2
    );
    ctx.fillStyle = '#3B3E46';
    ctx.fill();
  }

  // Draw screenshot inside frame
  ctx.drawImage(source, frameX + bezelPad, frameY + chromeTop + bezelPad, drawW, drawH);
  ctx.restore();

  // Crisp hairline outer rim
  if (config.frameStyle !== 'none') {
    ctx.save();
    drawRoundedRectPath(ctx, frameX + 0.5, frameY + 0.5, frameW - 1, frameH - 1, radius);
    ctx.strokeStyle =
      config.frameStyle === 'macos-light'
        ? 'rgba(25,26,29,0.14)'
        : 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  return { width, height };
}

// ---------------------------------------------------------------------------
// MULTI-IMAGE COLLAGE & STITCHER ENGINE
// ---------------------------------------------------------------------------

export type CollageLayoutMode = 'horizontal' | 'vertical' | 'grid-2x2' | 'grid-3x3' | 'auto-grid' | 'bento';

export interface CollageConfig {
  layout: CollageLayoutMode;
  gap: number; // 0..48 px
  padding: number; // 0..64 px
  borderRadius: number; // 0..28 px
  bgColor: string;
  fit: 'cover' | 'contain';
  outputWidth: number; // 800..2400
}

export const DEFAULT_COLLAGE_CONFIG: CollageConfig = {
  layout: 'horizontal',
  gap: 12,
  padding: 20,
  borderRadius: 10,
  bgColor: '#101112',
  fit: 'cover',
  outputWidth: 1600,
};

export interface CollageCellRect {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Pure layout solver for collage & stitcher cells.
 */
export function computeCollageLayout(
  items: Array<{ width: number; height: number }>,
  config: CollageConfig
): { canvasWidth: number; canvasHeight: number; cells: CollageCellRect[] } {
  const n = items.length;
  if (n === 0) return { canvasWidth: 800, canvasHeight: 600, cells: [] };

  const pad = Math.max(0, Math.round(config.padding));
  const gap = Math.max(0, Math.round(config.gap));
  const outW = Math.max(400, Math.min(3200, Math.round(config.outputWidth || 1600)));
  const innerW = Math.max(200, outW - pad * 2);

  if (config.layout === 'horizontal') {
    const cellW = Math.max(40, Math.floor((innerW - gap * (n - 1)) / n));
    const avgRatio =
      items.reduce((acc, it) => acc + it.height / Math.max(1, it.width), 0) / n;
    const cellH = Math.max(80, Math.min(1400, Math.round(cellW * Math.min(1.6, Math.max(0.55, avgRatio)))));
    const cells: CollageCellRect[] = items.map((_, idx) => ({
      index: idx,
      x: pad + idx * (cellW + gap),
      y: pad,
      w: cellW,
      h: cellH,
    }));
    return {
      canvasWidth: pad * 2 + cellW * n + gap * (n - 1),
      canvasHeight: pad * 2 + cellH,
      cells,
    };
  }

  if (config.layout === 'vertical') {
    let cursorY = pad;
    const cells: CollageCellRect[] = items.map((it, idx) => {
      const h = Math.max(
        80,
        Math.min(1800, Math.round(innerW * (it.height / Math.max(1, it.width))))
      );
      const cell = { index: idx, x: pad, y: cursorY, w: innerW, h };
      cursorY += h + gap;
      return cell;
    });
    return {
      canvasWidth: outW,
      canvasHeight: Math.max(200, cursorY - gap + pad),
      cells,
    };
  }

  if (config.layout === 'bento' && n >= 2) {
    // Hero left cell (60% width) + stacked right column (40% width)
    const leftW = Math.round((innerW - gap) * 0.6);
    const rightW = innerW - gap - leftW;
    const rightCount = Math.min(n - 1, 3);
    const totalH = Math.round(innerW * 0.62);
    const rightCellH = Math.floor((totalH - gap * (rightCount - 1)) / rightCount);
    const cells: CollageCellRect[] = [
      { index: 0, x: pad, y: pad, w: leftW, h: totalH },
    ];
    for (let i = 0; i < rightCount; i++) {
      cells.push({
        index: i + 1,
        x: pad + leftW + gap,
        y: pad + i * (rightCellH + gap),
        w: rightW,
        h: rightCellH,
      });
    }
    return { canvasWidth: outW, canvasHeight: totalH + pad * 2, cells };
  }

  // Grid modes
  const cols =
    config.layout === 'grid-2x2'
      ? 2
      : config.layout === 'grid-3x3'
      ? 3
      : Math.max(2, Math.ceil(Math.sqrt(n)));
  const rows = Math.ceil(n / cols);
  const cellW = Math.max(40, Math.floor((innerW - gap * (cols - 1)) / cols));
  const cellH = Math.round(cellW * 0.78);

  const cells: CollageCellRect[] = items.map((_, idx) => {
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    return {
      index: idx,
      x: pad + c * (cellW + gap),
      y: pad + r * (cellH + gap),
      w: cellW,
      h: cellH,
    };
  });

  return {
    canvasWidth: pad * 2 + cols * cellW + (cols - 1) * gap,
    canvasHeight: pad * 2 + rows * cellH + (rows - 1) * gap,
    cells,
  };
}

export function renderCollageCanvas(
  canvas: HTMLCanvasElement,
  sources: Array<HTMLImageElement | ImageBitmap>,
  config: CollageConfig
): { width: number; height: number } {
  const dims = sources.map((s) => ({
    width: 'naturalWidth' in s ? s.naturalWidth : s.width,
    height: 'naturalHeight' in s ? s.naturalHeight : s.height,
  }));
  const layout = computeCollageLayout(dims, config);
  canvas.width = layout.canvasWidth;
  canvas.height = layout.canvasHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) return { width: layout.canvasWidth, height: layout.canvasHeight };

  ctx.fillStyle = config.bgColor || '#101112';
  ctx.fillRect(0, 0, layout.canvasWidth, layout.canvasHeight);

  for (const cell of layout.cells) {
    const src = sources[cell.index];
    if (!src) continue;
    const sw = 'naturalWidth' in src ? src.naturalWidth : src.width;
    const sh = 'naturalHeight' in src ? src.naturalHeight : src.height;

    ctx.save();
    drawRoundedRectPath(ctx, cell.x, cell.y, cell.w, cell.h, config.borderRadius);
    ctx.clip();

    if (config.fit === 'cover') {
      const scale = Math.max(cell.w / Math.max(1, sw), cell.h / Math.max(1, sh));
      const dw = sw * scale;
      const dh = sh * scale;
      ctx.drawImage(src, cell.x + (cell.w - dw) / 2, cell.y + (cell.h - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.fillRect(cell.x, cell.y, cell.w, cell.h);
      const scale = Math.min(cell.w / Math.max(1, sw), cell.h / Math.max(1, sh));
      const dw = sw * scale;
      const dh = sh * scale;
      ctx.drawImage(src, cell.x + (cell.w - dw) / 2, cell.y + (cell.h - dh) / 2, dw, dh);
    }
    ctx.restore();
  }

  return { width: layout.canvasWidth, height: layout.canvasHeight };
}
