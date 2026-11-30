import sharp from "sharp";
import { ResultGraphicType } from "@/domain/enums";
import {
  classificationGraphic, frontRowPoster, gridGraphic, podiumGraphic, resetGraphicIds, soloPoster, standingsGraphic,
} from "./templates/broadcast";
import type { ResultGraphicRenderData } from "./templates/types";
export type { GraphicDriver, ResultGraphicRenderData } from "./templates/types";

export const RESULT_GRAPHIC_MAX_BYTES = 8 * 1024 * 1024;
/** Bump when the design changes so stored graphics are rendered again. */
export const RESULT_GRAPHIC_RENDERING_VERSION = 4;

function build(data: ResultGraphicRenderData) {
  resetGraphicIds();
  switch (data.template) {
    case "POLE":
    case "WINNER":
    case "FASTEST_LAP":
      return soloPoster(data);
    case "FRONT_ROW":
      return frontRowPoster(data);
    case "PODIUM":
      return podiumGraphic(data);
    case "GRID":
      return gridGraphic(data);
    case ResultGraphicType.DriverChampionship:
      return standingsGraphic(data, false);
    case ResultGraphicType.ConstructorChampionship:
      return standingsGraphic(data, true);
    case ResultGraphicType.QualifyingClassification:
      return classificationGraphic(data, false);
    default:
      return classificationGraphic(data, true);
  }
}

export function resultGraphicDimensions(data: ResultGraphicRenderData) {
  const { width, height } = build(data);
  return { width, height };
}

export function resultGraphicSvg(data: ResultGraphicRenderData): string {
  return build(data).svg;
}

export async function renderResultGraphicPng(data: ResultGraphicRenderData): Promise<Buffer> {
  const png = await sharp(Buffer.from(resultGraphicSvg(data)))
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  if (png.length > RESULT_GRAPHIC_MAX_BYTES) {
    // Very large tables with many photos: fall back to a palette PNG before giving up.
    const smaller = await sharp(png).png({ compressionLevel: 9, palette: true, quality: 90 }).toBuffer();
    if (smaller.length > RESULT_GRAPHIC_MAX_BYTES) throw new Error("RESULT_GRAPHIC_TOO_LARGE");
    return smaller;
  }
  return png;
}
