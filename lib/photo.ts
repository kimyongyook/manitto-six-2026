import sharp from "sharp";

export const MAX_UPLOAD_BYTES = 1_572_864;
export const MAX_PHOTO_BYTES = 1_048_576;
export const MAX_PHOTO_SIDE = 1600;

export class PhotoError extends Error {}

/** Decode and re-encode every upload. Never retain filenames, EXIF, or source bytes. */
export async function normalizePhoto(file: File) {
  if (!file.size || file.size > MAX_UPLOAD_BYTES) {
    throw new PhotoError("사진 용량이 너무 커요. 더 작은 사진을 선택해 주세요.");
  }
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new PhotoError("JPG, PNG, WebP 사진을 선택해 주세요.");
  }
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const options = { limitInputPixels: 40_000_000, failOn: "error" as const };
    const metadata = await sharp(bytes, options).metadata();
    if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format) || (metadata.pages ?? 1) > 1) {
      throw new Error("Unsupported image");
    }
    for (const quality of [80, 70, 60, 50]) {
      const result = await sharp(bytes, options).rotate()
        .resize(MAX_PHOTO_SIDE, MAX_PHOTO_SIDE, { fit: "inside", withoutEnlargement: true })
        .webp({ quality }).toBuffer({ resolveWithObject: true });
      if (result.data.length <= MAX_PHOTO_BYTES) {
        return { bytes: result.data, contentType: "image/webp" as const, size: result.data.length,
          width: result.info.width, height: result.info.height };
      }
    }
  } catch {
    throw new PhotoError("사진을 읽지 못했어요. JPG, PNG, WebP 사진으로 다시 선택해 주세요.");
  }
  throw new PhotoError("사진을 줄이지 못했어요. 더 작은 사진을 선택해 주세요.");
}
