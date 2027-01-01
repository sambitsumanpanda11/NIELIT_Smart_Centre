import * as THREE from 'three';

function finalizeTexture(canvas, { isColor = true, repeat = null } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

/** Procedural butcher-block hardwood workbench texture (color + bump) */
export function createWoodBenchTextures() {
  const w = 1024;
  const h = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const c = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const b = bumpCanvas.getContext('2d');

  const strips = 8;
  const stripH = h / strips;
  const tones = ['#7d583a', '#8c6443', '#6e4c31', '#855f3e', '#755235', '#926947', '#785538', '#805a3c'];

  for (let s = 0; s < strips; s += 1) {
    const y0 = s * stripH;
    c.fillStyle = tones[s % tones.length];
    c.fillRect(0, y0, w, stripH);

    b.fillStyle = '#808080';
    b.fillRect(0, y0, w, stripH);

    // Subtle longitudinal wood grain
    for (let g = 0; g < 22; g += 1) {
      const gy = y0 + (g / 22) * stripH;
      const alpha = 0.04 + ((g * 17 + s * 13) % 10) * 0.008;
      c.fillStyle = g % 2 === 0 ? `rgba(38, 22, 10, ${alpha})` : `rgba(220, 180, 130, ${alpha * 0.7})`;
      c.fillRect(0, gy, w, 1.5);

      b.fillStyle = g % 2 === 0 ? 'rgba(60,60,60,0.22)' : 'rgba(180,180,180,0.18)';
      b.fillRect(0, gy, w, 1.5);
    }

    // Plank seam
    c.fillStyle = 'rgba(28, 16, 8, 0.45)';
    c.fillRect(0, y0, w, 2);
    b.fillStyle = '#383838';
    b.fillRect(0, y0, w, 2);
  }

  return {
    map: finalizeTexture(colorCanvas, { isColor: true, repeat: [2, 1] }),
    bumpMap: finalizeTexture(bumpCanvas, { isColor: false, repeat: [2, 1] }),
  };
}

/** Realistic blue/slate anti-static ESD mat with grid, metric ruler & NIELIT branding */
export function createEsdMatTexture() {
  const w = 1024;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Deep slate-blue matte rubber base
  ctx.fillStyle = '#1b3652';
  ctx.fillRect(0, 0, w, h);

  // Subtle speckled rubber texture
  for (let i = 0; i < 4000; i += 1) {
    const x = (i * 197) % w;
    const y = (i * 313) % h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Border frame
  ctx.strokeStyle = 'rgba(148, 210, 245, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  // Fine alignment grid
  ctx.strokeStyle = 'rgba(148, 210, 245, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 40; x <= w - 40; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 40);
    ctx.lineTo(x, h - 40);
    ctx.stroke();
  }
  for (let y = 40; y <= h - 40; y += 32) {
    ctx.beginPath();
    ctx.moveTo(40, y);
    ctx.lineTo(w - 40, y);
    ctx.stroke();
  }

  // Bottom metric ruler ticks
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'center';
  for (let i = 0; i <= 28; i += 1) {
    const tx = 64 + i * 32;
    const tickH = i % 5 === 0 ? 16 : 9;
    ctx.lineWidth = i % 5 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, h - 22);
    ctx.lineTo(tx, h - 22 - tickH);
    ctx.stroke();
    if (i % 5 === 0) {
      ctx.fillText(`${i} cm`, tx, h - 42);
    }
  }

  // NIELIT SMART CENTRE branding & ESD note
  ctx.textAlign = 'left';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = 'rgba(224, 242, 254, 0.58)';
  ctx.fillText('NIELIT SMART CENTRE', 44, 54);
  ctx.font = 'bold 12px monospace';
  ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
  ctx.fillText('ANTI-STATIC ESD WORK SURFACE · 10⁶–10⁹ Ω', 44, 74);

  // Subtle corner ESD grounding symbol
  ctx.textAlign = 'right';
  ctx.font = 'bold 12px monospace';
  ctx.fillStyle = 'rgba(253, 224, 71, 0.55)';
  ctx.fillText('⏚ ESD SAFE', w - 44, 54);

  return finalizeTexture(canvas, { isColor: true });
}

/** Perforated dark lab pegboard texture */
export function createPegboardTexture() {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#182233';
  ctx.fillRect(0, 0, s, s);

  for (let y = 16; y < s; y += 32) {
    for (let x = 16; x < s; x += 32) {
      ctx.fillStyle = '#090e18';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  return finalizeTexture(canvas, { isColor: true, repeat: [10, 4] });
}

/** Illustrative LCD display texture for multimeter / soldering station props */
export function createPropLcdTexture(mainText, subText, { bg = '#8fa38b', fg = '#111d13' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.font = 'bold 46px monospace';
  ctx.fillText(mainText, 128, 62);
  ctx.font = 'bold 16px monospace';
  ctx.fillText(subText, 128, 102);

  return finalizeTexture(canvas, { isColor: true });
}
