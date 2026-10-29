import { AppError } from '@/domain/errors';

/** Most files an .xlsx may hold. A real workbook has a dozen. */
const MAX_ENTRIES = 200;
/** Most bytes the whole archive may expand to. A real report of 5 MB expands to about 30 MB. */
export const MAX_UNCOMPRESSED_BYTES = 60_000_000;

const EOCD = 0x06054b50;
const CENTRAL_ENTRY = 0x02014b50;

/**
 * Reads the central directory of a zip archive (without inflating anything) and refuses one that
 * would expand to more than MAX_UNCOMPRESSED_BYTES, has too many files, or is a zip64 archive. A
 * "zip bomb" is a small file that is huge once opened, so this runs before the workbook library
 * sees the bytes. Sizes in the directory are claims; the library still checks them while inflating.
 */
export function assertSafeZip(bytes: Uint8Array): void {
  const bomb = () => new AppError('FILE_UNREADABLE', { reason: 'xlsx_too_large_when_opened' });
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let eocd = -1;
  const lowest = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= lowest; i--) {
    if (view.getUint32(i, true) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new AppError('FILE_UNREADABLE', { reason: 'xlsx_unreadable' });

  const entries = view.getUint16(eocd + 10, true);
  const directorySize = view.getUint32(eocd + 12, true);
  const directoryOffset = view.getUint32(eocd + 16, true);
  if (entries === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    throw bomb();
  }
  if (entries > MAX_ENTRIES) throw bomb();
  if (directoryOffset + directorySize > bytes.length) {
    throw new AppError('FILE_UNREADABLE', { reason: 'xlsx_unreadable' });
  }

  let total = 0;
  let at = directoryOffset;
  for (let n = 0; n < entries; n++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== CENTRAL_ENTRY) {
      throw new AppError('FILE_UNREADABLE', { reason: 'xlsx_unreadable' });
    }
    const uncompressed = view.getUint32(at + 24, true);
    if (uncompressed === 0xffffffff) throw bomb();
    total += uncompressed;
    if (total > MAX_UNCOMPRESSED_BYTES) throw bomb();
    at +=
      46 +
      view.getUint16(at + 28, true) +
      view.getUint16(at + 30, true) +
      view.getUint16(at + 32, true);
  }
}
