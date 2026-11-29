export const ALLOWED_IMAGE_MIME = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type InputModality = "text" | "screenshot";

/** Returns an inline error message, or null when the file may be uploaded. */
export function validateImageFile(file: { type: string; size: number }): string | null {
  if (!(ALLOWED_IMAGE_MIME as readonly string[]).includes(file.type)) {
    return "Use a PNG, JPEG, or WebP screenshot.";
  }
  if (file.size <= 0) return "That file is empty.";
  if (file.size > MAX_IMAGE_BYTES) return "That image is over 5 MB. Try a smaller crop.";
  return null;
}

export function stripDataUrlPrefix(dataUrl: string): string {
  const i = dataUrl.indexOf(",");
  return dataUrl.startsWith("data:") && i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
}

/** Modality returns to "text" only when the textarea is cleared. */
export function nextModality(current: InputModality, message: string): InputModality {
  return message.trim() === "" ? "text" : current;
}

interface ClipItem {
  kind: string;
  type: string;
  getAsFile(): File | null;
}

/** First image/* file on the clipboard, or null (text paste is left alone). */
export function firstImageFromClipboard(items: ArrayLike<ClipItem>): File | null {
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.kind === "file" && it.type.startsWith("image/")) {
      const f = it.getAsFile();
      if (f) return f;
    }
  }
  return null;
}

/** True when a newer OCR request (or a reset/clear) has superseded this one. */
export function isStaleResponse(startedId: number, currentId: number): boolean {
  return startedId !== currentId;
}
