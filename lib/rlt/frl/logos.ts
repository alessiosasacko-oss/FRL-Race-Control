import sharp from "sharp";

/** Canvas of a normalised team logo; the theme's own team logos are square canvases, too. */
const CANVAS = 512;
/** Largest share of the canvas a logo may take, measured on the theme's logos (≈ 0.85–1.0 wide, ≤ 0.82 high). */
const MAX_W = 0.9;
const MAX_H = 0.82;

type Raw = { data: Buffer; width: number; height: number };

async function raw(buffer: Buffer): Promise<Raw> {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/**
 * A logo uploaded with a solid background (e.g. white emblem on a black square) has nothing
 * transparent to cut along: the background colour, taken from the corners, becomes transparent.
 */
function cutSolidBackground(image: Raw) {
  const { data, width, height } = image;
  let transparent = 0;
  for (let index = 3; index < data.length; index += 4) if (data[index] < 16) transparent++;
  if (transparent / (width * height) >= 0.05) return;
  const corners = [0, width - 1, (height - 1) * width, height * width - 1].map((pixel) => [data[pixel * 4], data[pixel * 4 + 1], data[pixel * 4 + 2]]);
  const [r, g, b] = corners[0];
  // Only when all four corners agree – otherwise it is a picture, not a background.
  if (corners.some(([cr, cg, cb]) => Math.hypot(cr - r, cg - g, cb - b) > 30)) return;
  for (let index = 0; index < data.length; index += 4) {
    const distance = Math.hypot(data[index] - r, data[index + 1] - g, data[index + 2] - b);
    if (distance < 40) data[index + 3] = 0;
    else if (distance < 80) data[index + 3] = Math.round(data[index + 3] * (distance - 40) / 40);
  }
}

/**
 * Brings an app team logo into the shape RLT themes use: background cut away, empty margins trimmed,
 * centred on a square transparent canvas with the theme's proportions. Without this a wide logo
 * (McLaren swoosh) is drawn twice as big as a square one, and an opaque one shows as a box.
 */
export async function normalizeTeamLogo(buffer: Buffer): Promise<Buffer | null> {
  try {
    const image = await raw(buffer);
    cutSolidBackground(image);
    const cleaned = sharp(image.data, { raw: { width: image.width, height: image.height, channels: 4 } });
    const trimmed = await cleaned.png().toBuffer().then((png) => sharp(png).trim({ threshold: 1 }).png().toBuffer()).catch(() => null);
    if (!trimmed) return null;
    const logo = await sharp(trimmed)
      .resize({ width: Math.round(CANVAS * MAX_W), height: Math.round(CANVAS * MAX_H), fit: "inside" })
      .png().toBuffer();
    return await sharp({ create: { width: CANVAS, height: CANVAS, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: logo, gravity: "center" }])
      .png().toBuffer();
  } catch {
    return null;
  }
}

/** Average colour of the visible pixels and how much of the logo is that one colour. */
export async function logoColour(buffer: Buffer) {
  const { data } = await sharp(buffer).ensureAlpha().resize(64, 64, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
  const pixels: Array<[number, number, number]> = [];
  let transparent = 0;
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3];
    if (alpha < 16) { transparent++; continue; }
    if (alpha >= 128) pixels.push([data[index], data[index + 1], data[index + 2]]);
  }
  if (!pixels.length) return null;
  const r = pixels.reduce((sum, p) => sum + p[0], 0) / pixels.length;
  const g = pixels.reduce((sum, p) => sum + p[1], 0) / pixels.length;
  const b = pixels.reduce((sum, p) => sum + p[2], 0) / pixels.length;
  const uniform = pixels.filter((p) => Math.hypot(p[0] - r, p[1] - g, p[2] - b) < 70).length / pixels.length;
  return { transparent: transparent / (data.length / 4), r, g, b, uniform };
}
