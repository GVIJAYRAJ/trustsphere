import * as THREE from 'three';

export function createGroundPlazaTexture(
  maxAnisotropy: number,
  isDark: boolean
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Base asphalt / plaza tone
    ctx.fillStyle = isDark ? '#0f172a' : '#dbe3ee';
    ctx.fillRect(0, 0, size, size);

    // Subtle stone/asphalt grain
    for (let i = 0; i < 4200; i++) {
      const gx = (i * 73) % size;
      const gy = (i * 137) % size;
      ctx.fillStyle =
        i % 2 === 0
          ? isDark
            ? 'rgba(56, 189, 248, 0.035)'
            : 'rgba(15, 23, 42, 0.03)'
          : isDark
          ? 'rgba(255, 255, 255, 0.025)'
          : 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(gx, gy, 2, 2);
    }

    // Major avenue grid lines
    const step = 128;
    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(51, 65, 85, 0.16)';
    ctx.lineWidth = 4;
    for (let p = 0; p <= size; p += step) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Sub-grid telemetry ticks
    ctx.strokeStyle = isDark ? 'rgba(30, 58, 138, 0.25)' : 'rgba(100, 116, 139, 0.12)';
    ctx.lineWidth = 1.5;
    for (let p = 32; p < size; p += 32) {
      if (p % step === 0) continue;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Crosswalk dashes along main center intersections
    ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(255, 255, 255, 0.45)';
    for (let d = 18; d < size; d += 64) {
      ctx.fillRect(size / 2 - 14, d, 28, 10);
      ctx.fillRect(d, size / 2 - 14, 10, 28);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.needsUpdate = true;
  return texture;
}

export function createRadialShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.05,
      size / 2,
      size / 2,
      size * 0.5
    );
    grad.addColorStop(0, 'rgba(2, 6, 23, 0.55)');
    grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.22)');
    grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createBrushedMetalRoughnessTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#525252';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const v = 64 + ((y * 37) % 44);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.needsUpdate = true;
  return texture;
}
