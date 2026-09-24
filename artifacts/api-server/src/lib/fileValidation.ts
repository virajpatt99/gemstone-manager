const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
};

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
};

function startsWithBytes(buf: Buffer, bytes: number[]): boolean {
  if (buf.length < bytes.length) return false;
  return bytes.every((b, i) => buf[i] === b);
}

/** Detect MIME from magic bytes; returns null if unknown. */
export function detectMimeFromBuffer(buffer: Buffer): string | null {
  if (buffer.length < 4) return null;
  if (startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (startsWithBytes(buffer, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWithBytes(buffer, [0x25, 0x50, 0x44, 0x46])) return "application/pdf";
  if (startsWithBytes(buffer, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function extensionForMime(mime: string): string {
  return EXT_BY_MIME[mime] ?? "bin";
}

export function normalizeExtension(originalName: string, mime: string): string {
  const fromName = originalName.split(".").pop()?.toLowerCase() ?? "";
  const fromMime = extensionForMime(mime);
  if (fromName && MIME_BY_EXT[fromName] === mime) return fromName;
  return fromMime;
}

export interface ValidatedUpload {
  contentType: string;
  extension: string;
}

export function validateUploadBuffer(
  buffer: Buffer,
  declaredMime: string,
  allowedMimeTypes: readonly string[],
  maxBytes: number,
): ValidatedUpload | string {
  if (buffer.length <= 0) return "Empty file";
  if (buffer.length > maxBytes) return `File exceeds maximum size of ${Math.round(maxBytes / 1024 / 1024)} MB`;

  const declared = declaredMime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!allowedMimeTypes.includes(declared)) {
    return "File type is not allowed";
  }

  const detected = detectMimeFromBuffer(buffer);
  if (!detected) return "Could not verify file content type";
  if (!allowedMimeTypes.includes(detected)) return "File content type is not allowed";
  if (detected !== declared && !(detected === "image/jpeg" && declared === "image/jpg")) {
    return "File content does not match declared type";
  }

  return {
    contentType: detected,
    extension: extensionForMime(detected),
  };
}
