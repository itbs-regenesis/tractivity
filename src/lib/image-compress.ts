/**
 * Makes a photo from the tablet small enough to upload over a mobile connection: the long edge is
 * brought down to `maxEdge` and the picture is saved as JPEG. A picture that is already small is
 * left alone. If the browser cannot decode or draw it, the original file is returned and the
 * server (which checks every picture by its first bytes) has the last word.
 */
export async function prepareImage(
  file: File,
  options: { maxEdge?: number; quality?: number; keepBelowBytes?: number } = {},
): Promise<File> {
  const { maxEdge = 1920, quality = 0.85, keepBelowBytes = 1_200_000 } = options;
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const longest = Math.max(bitmap.width, bitmap.height);
    if (file.size <= keepBelowBytes && longest <= maxEdge && file.type === 'image/jpeg') {
      bitmap.close();
      return file;
    }
    const scale = Math.min(1, maxEdge / longest);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close();
      return file;
    }
    // a transparent PNG would turn black as a JPEG
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    );
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, '') || 'foto';
    return new File([blob], `${name}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file;
  }
}
