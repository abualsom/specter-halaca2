import { getStarTemplate } from './starTemplates';
import type { StarDesignTemplate } from '../types';

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذر تحميل الصورة.'));
    img.src = src;
  });
}

function drawCoverCirclePortrait(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cx: number,
  cy: number,
  radius: number
) {
  const diameter = radius * 2;
  const imgRatio = img.naturalWidth / img.naturalHeight;
  let drawW = diameter;
  let drawH = diameter;
  let dx = cx - radius;
  let dy = cy - radius;

  if (imgRatio > 1) {
    drawH = diameter;
    drawW = diameter * imgRatio;
    dx = cx - drawW / 2;
  } else {
    drawW = diameter;
    drawH = diameter / imgRatio;
    dy = cy - radius - (drawH - diameter) * 0.16;
  }

  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function drawStarShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerRadius: number,
  innerRadius: number,
  fill: string
) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerRadius);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerRadius, cy + Math.sin(rot) * outerRadius);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerRadius, cy + Math.sin(rot) * innerRadius);
    rot += step;
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function drawFourPointSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  fill: string,
  alpha = 0.85
) {
  const i = size * 0.28;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(cx, cy - size);
  ctx.quadraticCurveTo(cx + i, cy - i, cx + size, cy);
  ctx.quadraticCurveTo(cx + i, cy + i, cx, cy + size);
  ctx.quadraticCurveTo(cx - i, cy + i, cx - size, cy);
  ctx.quadraticCurveTo(cx - i, cy - i, cx, cy - size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Generates a downloadable high-resolution honor certificate PNG matching
 * the redesigned arched sunburst Star of the Week certificates.
 */
export async function renderShareableHonorCard(params: {
  portraitDataUrl: string;
  studentName: string;
  circleName: string;
  weekLabel: string;
  encouragement: string;
  mosqueName: string;
  designTemplate?: StarDesignTemplate;
  showPhoto?: boolean;
}): Promise<string> {
  const spec = getStarTemplate(params.designTemplate);
  const showPhoto = params.showPhoto !== false;

  const W = 900;
  const H = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر إنشاء بطاقة التكريم.');

  // Gradient background
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, spec.swatchTop);
  grad.addColorStop(1, spec.swatchBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const cx = W / 2;
  const cy = 505;

  // Sunburst rays behind portrait
  const rays = 16;
  ctx.save();
  ctx.globalAlpha = spec.isLight ? 0.08 : 0.07;
  ctx.fillStyle = spec.accent;
  for (let i = 0; i < rays; i++) {
    const a1 = (i / rays) * Math.PI * 2;
    const a2 = ((i + 0.36) / rays) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a1) * 900, cy + Math.sin(a1) * 900);
    ctx.lineTo(cx + Math.cos(a2) * 900, cy + Math.sin(a2) * 900);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Spotlight glow behind portrait
  const radGlow = ctx.createRadialGradient(cx, cy, 40, cx, cy, 340);
  radGlow.addColorStop(0, spec.isLight ? 'rgba(255,255,255,0.85)' : spec.accent);
  radGlow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save();
  ctx.globalAlpha = spec.isLight ? 0.7 : 0.24;
  ctx.fillStyle = radGlow;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // Outer crisp certificate frame
  ctx.strokeStyle = spec.outerBorder;
  ctx.lineWidth = 6;
  drawRoundedRect(ctx, 26, 26, W - 52, H - 52, 46);
  ctx.stroke();

  // Inner arched dome diploma frame
  ctx.save();
  ctx.strokeStyle = spec.innerBorder;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(54, H - 54);
  ctx.lineTo(54, 250);
  ctx.quadraticCurveTo(54, 96, 200, 74);
  ctx.quadraticCurveTo(350, 54, cx, 42);
  ctx.quadraticCurveTo(550, 54, 700, 74);
  ctx.quadraticCurveTo(846, 96, 846, 250);
  ctx.lineTo(846, H - 54);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // Corner quarter medallions & dots
  ctx.save();
  ctx.strokeStyle = spec.outerBorder;
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.6;
  const corners: Array<[number, number, number, number]> = [
    [26, 26, 0, Math.PI / 2],
    [W - 26, 26, Math.PI / 2, Math.PI],
    [W - 26, H - 26, Math.PI, Math.PI * 1.5],
    [26, H - 26, Math.PI * 1.5, Math.PI * 2],
  ];
  for (const [x, y, s, e] of corners) {
    ctx.beginPath();
    ctx.arc(x, y, 56, s, e);
    ctx.stroke();
  }
  ctx.restore();
  drawFourPointSparkle(ctx, 118, 340, 22, spec.confettiColors[0]);
  drawFourPointSparkle(ctx, W - 118, 340, 24, spec.confettiColors[1]);
  drawFourPointSparkle(ctx, 148, 760, 18, spec.accent);
  drawFourPointSparkle(ctx, W - 148, 760, 18, spec.accentAlt);

  // Subtle laurel arcs beside portrait
  ctx.save();
  ctx.strokeStyle = spec.outerBorder;
  ctx.lineWidth = 3.5;
  ctx.globalAlpha = 0.52;
  ctx.beginPath();
  ctx.arc(cx, cy, 232, Math.PI * 0.62, Math.PI * 0.96);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 232, Math.PI * 0.04, Math.PI * 0.38);
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.direction = 'rtl';

  // Mosque name
  ctx.fillStyle = spec.metaColor;
  ctx.font = '600 26px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(params.mosqueName, cx, 126);

  // Folded ribbon banner wings
  ctx.save();
  ctx.fillStyle = spec.outerBorder;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(cx - 315, 168);
  ctx.lineTo(cx - 210, 168);
  ctx.lineTo(cx - 210, 236);
  ctx.lineTo(cx - 315, 236);
  ctx.lineTo(cx - 285, 202);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + 315, 168);
  ctx.lineTo(cx + 210, 168);
  ctx.lineTo(cx + 210, 236);
  ctx.lineTo(cx + 315, 236);
  ctx.lineTo(cx + 285, 202);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Main ribbon
  drawRoundedRect(ctx, cx - 250, 152, 500, 78, 39);
  ctx.fillStyle = spec.ribbonBg;
  ctx.fill();
  ctx.fillStyle = spec.ribbonText;
  ctx.font = '700 36px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('شهادة تكريم · نجم الأسبوع', cx, 204);

  // Week label
  ctx.fillStyle = spec.metaColor;
  ctx.font = '600 26px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(params.weekLabel, cx, 276);

  // Portrait ring
  const radius = 182;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 22, 0, Math.PI * 2);
  ctx.fillStyle = spec.accentSoft;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, radius + 14, 0, Math.PI * 2);
  ctx.fillStyle = spec.isLight ? '#ffffff' : 'rgba(255,255,255,0.2)';
  ctx.fill();
  ctx.strokeStyle = spec.outerBorder;
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (showPhoto && params.portraitDataUrl) {
    try {
      const portrait = await loadImage(params.portraitDataUrl);
      drawCoverCirclePortrait(ctx, portrait, cx, cy, radius);
    } catch {
      ctx.fillStyle = spec.emblemBg;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      drawStarShape(ctx, cx, cy, 5, 78, 34, spec.accent);
    }
  } else {
    ctx.fillStyle = spec.emblemBg;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    drawStarShape(ctx, cx, cy, 5, 86, 38, spec.accent);
  }
  ctx.restore();

  // Top medallion crest above portrait
  ctx.beginPath();
  ctx.arc(cx, cy - radius - 18, 28, 0, Math.PI * 2);
  ctx.fillStyle = spec.accent;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = spec.isLight ? '#ffffff' : spec.bg;
  ctx.stroke();
  drawStarShape(ctx, cx, cy - radius - 18, 5, 14, 6.5, '#ffffff');

  // Student name
  ctx.fillStyle = spec.nameColor;
  ctx.font = '700 66px "Amiri", serif';
  ctx.fillText(params.studentName, cx, 785);

  // Circle name
  ctx.fillStyle = spec.titleColor;
  ctx.font = '600 30px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(params.circleName, cx, 842);

  // Divider
  ctx.strokeStyle = spec.dividerColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 125, 878);
  ctx.lineTo(cx - 28, 878);
  ctx.moveTo(cx + 28, 878);
  ctx.lineTo(cx + 125, 878);
  ctx.stroke();
  drawStarShape(ctx, cx, 878, 5, 12, 5.5, spec.accent);

  // Encouragement message
  if (params.encouragement.trim()) {
    ctx.fillStyle = spec.bodyColor;
    ctx.font = '500 28px "IBM Plex Sans Arabic", sans-serif';
    const words = params.encouragement.trim().split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width > 640) {
        if (current) lines.push(current);
        current = w;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    let y = 940;
    for (const line of lines.slice(0, 3)) {
      ctx.fillText(line, cx, y);
      y += 48;
    }
  }

  // Bottom seal badge
  drawRoundedRect(ctx, cx - 135, 1082, 270, 50, 25);
  ctx.fillStyle = spec.accentSoft;
  ctx.fill();
  ctx.strokeStyle = spec.innerBorder;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = spec.titleColor;
  ctx.font = '700 23px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(spec.sealLabel, cx, 1115);

  return canvas.toDataURL('image/png');
}
