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

/** Subtle woven FR-4 fiberglass bump texture */
export function createFiberglassBumpTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      const checker = ((x + y) / 4) % 2 === 0;
      ctx.fillStyle = checker ? '#929292' : '#707070';
      ctx.fillRect(x, y, 3, 2);
      ctx.fillStyle = checker ? '#6e6e6e' : '#8e8e8e';
      ctx.fillRect(x, y + 2, 2, 2);
    }
  }
  return finalizeTexture(c, { isColor: false, repeat: [6, 5] });
}

/** Subtle brushed stainless steel texture for USB/Ethernet shields & crystals */
export function createBrushedMetalTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d4d8df';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = 200 + ((y * 37) % 30);
    ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
    ctx.fillRect(0, y, 256, 1);
  }
  return finalizeTexture(c, { isColor: true });
}

/** Crisp laser-etched / printed IC or shield marking */
export function createMarkingTexture(lines, { bg = '#15181e', fg = '#d1d5db', width = 256, height = 128 } = {}) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  // Subtle micro-grain
  for (let i = 0; i < 400; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect((i * 53) % width, (i * 97) % height, 2, 2);
  }
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const count = lines.length;
  lines.forEach((line, idx) => {
    const fontSize = line.size || Math.round(height / (count + 2.2));
    ctx.font = `${line.bold ? 'bold ' : ''}${fontSize}px monospace`;
    const y = ((idx + 1) / (count + 1)) * height;
    ctx.fillText(line.text, width / 2, y);
  });
  return finalizeTexture(c, { isColor: true });
}

function drawTrace(ctx, pts, color = 'rgba(255,255,255,0.12)', width = 4) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

/** Arduino Uno Rev3 top & bottom procedural silkscreen + copper traces */
export function createUnoSilkscreenTextures() {
  const make = (isTop) => {
    const w = 1024;
    const h = 797;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = isTop ? '#00878F' : '#006d75';
    ctx.fillRect(0, 0, w, h);

    // Subtle copper traces beneath solder mask
    const tc = isTop ? 'rgba(56, 209, 214, 0.19)' : 'rgba(45, 190, 196, 0.2)';
    for (let i = 0; i < 12; i += 1) {
      drawTrace(ctx, [[320 + i * 24, 65], [320 + i * 24, 180 + (i % 3) * 35], [480 + i * 20, 320 + (i % 4) * 32], [560 + i * 16, 480]], tc, 5);
    }
    for (let i = 0; i < 8; i += 1) {
      drawTrace(ctx, [[360 + i * 38, 725], [360 + i * 38, 600], [450 + i * 30, 520]], tc, 5);
    }
    // White silkscreen border
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    if (isTop) {
      // Digital pin labels along top edge
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      const digital = ['SCL', 'SDA', 'AREF', 'GND', '13', '12', '~11', '~10', '~9', '8', '7', '~6', '~5', '4', '~3', '2', 'TX1', 'RX0'];
      digital.forEach((lbl, i) => {
        ctx.fillText(lbl, 292 + i * 36.5, 96);
      });
      // Power & Analog labels along bottom edge
      const bottom = ['IOREF', 'RST', '3.3V', '5V', 'GND', 'GND', 'VIN', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
      bottom.forEach((lbl, i) => {
        ctx.fillText(lbl, 315 + i * 47.5, h - 76);
      });
      // Board branding
      ctx.textAlign = 'left';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('ARDUINO', 235, 290);
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('UNO REV3', 235, 326);
      ctx.font = 'bold 16px monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillText('DIGITAL (PWM~)', 460, 128);
      ctx.fillText('POWER', 385, h - 108);
      ctx.fillText('ANALOG IN', 685, h - 108);
      ctx.fillText('L', 436, 178);
      ctx.fillText('ON', 680, 185);
      ctx.fillText('TX', 680, 215);
      ctx.fillText('RX', 680, 245);
      ctx.fillText('U1', 590, 440);
      ctx.fillText('Y1', 355, 385);
      ctx.fillText('ICSP', 895, 330);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.textAlign = 'center';
      ctx.font = 'bold 52px sans-serif';
      ctx.fillText('ARDUINO UNO', w / 2, h / 2 - 20);
      ctx.font = '24px monospace';
      ctx.fillText('REV3 · ATMEGA328P · 5V LOGIC', w / 2, h / 2 + 28);
    }

    return finalizeTexture(c, { isColor: true });
  };
  return { top: make(true), bottom: make(false) };
}

/** ESP32 DevKit (30-pin) matte black top & bottom silkscreen */
export function createEsp32SilkscreenTextures() {
  const make = (isTop) => {
    const w = 1024;
    const h = 522;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#151922';
    ctx.fillRect(0, 0, w, h);

    // Subtle dark copper traces
    const tc = 'rgba(110, 128, 155, 0.2)';
    for (let i = 0; i < 15; i += 1) {
      drawTrace(ctx, [[165 + i * 48, 38], [165 + i * 48, 110], [260 + i * 32, 220]], tc, 4);
      drawTrace(ctx, [[165 + i * 48, h - 38], [165 + i * 48, h - 110], [260 + i * 32, h - 220]], tc, 4);
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    if (isTop) {
      ctx.fillStyle = '#f1f5f9';
      ctx.font = 'bold 18px monospace';
      ctx.textAlign = 'center';
      const leftPins = ['EN', 'VP', 'VN', 'D34', 'D35', 'D32', 'D33', 'D25', 'D26', 'D27', 'D14', 'D12', 'D13', 'GND', 'VIN'];
      const rightPins = ['D23', 'D22', 'TX0', 'RX0', 'D21', 'D19', 'D18', 'D5', 'TX2', 'RX2', 'D4', 'D2', 'D15', 'GND', '3V3'];
      leftPins.forEach((p, i) => ctx.fillText(p, 155 + i * 51, 74));
      rightPins.forEach((p, i) => ctx.fillText(p, 155 + i * 51, h - 56));
      ctx.textAlign = 'left';
      ctx.font = 'bold 20px monospace';
      ctx.fillText('EN', 110, 128);
      ctx.fillText('BOOT', 100, h - 118);
      ctx.fillText('PWR', 210, h / 2 + 6);
    } else {
      ctx.fillStyle = 'rgba(241,245,249,0.85)';
      ctx.textAlign = 'center';
      ctx.font = 'bold 40px sans-serif';
      ctx.fillText('ESP32 DEVKIT V1', w / 2, h / 2 - 14);
      ctx.font = '22px monospace';
      ctx.fillText('30-PIN · 3.3V LOGIC · WI-FI / BLE', w / 2, h / 2 + 28);
    }
    return finalizeTexture(c, { isColor: true });
  };
  return { top: make(true), bottom: make(false) };
}

/** Raspberry Pi 4 Model B dark green (#0B6B3A) silkscreen */
export function createRpiSilkscreenTextures() {
  const make = (isTop) => {
    const w = 1024;
    const h = 675;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = isTop ? '#0B6B3A' : '#09582f';
    ctx.fillRect(0, 0, w, h);

    // Subtle green copper traces
    const tc = 'rgba(74, 212, 134, 0.16)';
    for (let i = 0; i < 16; i += 1) {
      drawTrace(ctx, [[160 + i * 32, 95], [160 + i * 32, 220], [340 + i * 18, 340]], tc, 4);
    }
    for (let i = 0; i < 10; i += 1) {
      drawTrace(ctx, [[300 + i * 28, 360], [500 + i * 18, 490], [680 + i * 14, 520]], tc, 4);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.58)';
    ctx.lineWidth = 3;
    ctx.strokeRect(16, 16, w - 32, h - 32);

    if (isTop) {
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Raspberry Pi 4 Model B', 120, 152);
      ctx.font = 'bold 16px monospace';
      ctx.fillText('GPIO (40-PIN · 3.3V)', 285, 112);
      ctx.fillText('PoE', 652, 158);
      ctx.fillText('DISPLAY', 58, 425);
      ctx.fillText('CAMERA', 518, 520);
      ctx.fillText('PWR', 110, 620);
      ctx.fillText('HDMI0', 310, 620);
      ctx.fillText('HDMI1', 420, 620);
      ctx.fillText('A/V', 640, 620);
    } else {
      ctx.fillStyle = 'rgba(248,250,252,0.82)';
      ctx.textAlign = 'center';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('Raspberry Pi 4 Model B', w / 2, h / 2 - 16);
      ctx.font = '22px monospace';
      ctx.fillText('BCM2711 · 5V/3A USB-C · 3.3V GPIO', w / 2, h / 2 + 26);
    }
    return finalizeTexture(c, { isColor: true });
  };
  return { top: make(true), bottom: make(false) };
}
