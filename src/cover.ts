import { tr } from "./i18n";
// A playlist's own picture: cut square and shrunk on the device before it is kept.

const SIZE = 320;
/** Characters of the stored picture. Saved data has limited room. */
export const MAX_COVER = 120_000;
export const MAX_ALL_COVERS = 2_000_000;

export const isCover = (value: unknown): value is string =>
  typeof value === "string" && value.length <= MAX_COVER && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value);

/** The middle square of a picture that is "width" by "height". */
export function middleSquare(width: number, height: number) {
  const side = Math.min(width, height);
  return { x: (width - side) / 2, y: (height - side) / 2, side };
}

export async function coverFromFile(file: File): Promise<string> {
  const picture = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  // Given back even when drawing fails: a photo can be very large.
  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error(tr("no canvas"));
    const { x, y, side } = middleSquare(picture.width, picture.height);
    context.drawImage(picture, x, y, side, side, 0, 0, SIZE, SIZE);
  } finally {
    picture.close();
  }
  for (const quality of [0.85, 0.7, 0.55, 0.4]) {
    const data = canvas.toDataURL("image/jpeg", quality);
    if (data.length <= MAX_COVER) return data;
  }
  throw new Error(tr("picture too detailed"));
}
