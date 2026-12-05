/**
 * Browser-only: turns an iPhone HEIC/HEIF photo into a JPEG on this device.
 * Safari (iPhone, iPad, Mac) decodes HEIC itself; other browsers use a bundled
 * decoder that is only downloaded when a HEIC file is actually picked.
 */
export async function heicToJpeg(file: Blob, maxSide = 2400): Promise<Blob> {
  const native = await viaBrowser(file, maxSide).catch(() => null);
  if (native) return native;
  const { heicTo } = await import('heic-to');
  const jpeg = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.9 });
  // Re-encode through a canvas so very large photos are scaled down like other images.
  return (await viaBrowser(jpeg, maxSide).catch(() => null)) ?? jpeg;
}

async function viaBrowser(blob: Blob, maxSide: number): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  try {
    if (!bmp.width || !bmp.height) throw new Error('empty image');
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode image'))), 'image/jpeg', 0.9));
  } finally { bmp.close(); }
}
