/** Browser-only: rotate an image blob by a multiple of 90°, downscaling very large photos. */
export async function rotateImage(blob: Blob, degrees: 0 | 90 | 180 | 270, maxSide = 2400): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const swap = degrees === 90 || degrees === 270;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? h : w;
  canvas.height = swap ? w : h;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.drawImage(bmp, -w / 2, -h / 2, w, h);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode image'))), 'image/jpeg', 0.88));
}

/** Rough readability check: very small or very dark/flat images are flagged. */
export async function imageWarnings(blob: Blob): Promise<string[]> {
  const w: string[] = [];
  try {
    const bmp = await createImageBitmap(blob);
    if (Math.min(bmp.width, bmp.height) < 600) w.push('Low resolution: text may be hard to read. Consider retaking closer.');
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0, 64, 64);
    const d = ctx.getImageData(0, 0, 64, 64).data;
    let sum = 0, sq = 0;
    for (let i = 0; i < d.length; i += 4) { const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; sum += l; sq += l * l; }
    const n = d.length / 4, mean = sum / n, sd = Math.sqrt(sq / n - mean * mean);
    if (mean < 50) w.push('Very dark photo.');
    if (sd < 12) w.push('Very low contrast: the page may be blank or blurred.');
  } catch { w.push('Could not decode this image.'); }
  return w;
}
