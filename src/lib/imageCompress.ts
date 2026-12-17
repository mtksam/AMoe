/**
 * Compresses an uploaded image file client-side to WebP (<= 150 KB target)
 * for fast low-bandwidth uploads on Myanmar 3G/4G networks.
 */
export async function compressImageToWebP(
  file: File,
  maxWidth = 960,
  maxBytes = 150 * 1024,
): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bitmap.width);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to process image in browser.');
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  let quality = 0.8;
  let dataUrl = canvas.toDataURL('image/webp', quality);
  while (dataUrl.length * 0.75 > maxBytes && quality > 0.3) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL('image/webp', quality);
  }
  return dataUrl;
}
