export interface CropTransform {
  /** 1 = the photo exactly fills the frame on its tight axis. */
  zoom: number;
  /** Pan in frame-relative units, -1..1 where 1 is half the frame width/height. */
  offsetX: number;
  offsetY: number;
}

export const IDENTITY_CROP: CropTransform = { zoom: 1, offsetX: 0, offsetY: 0 };

/**
 * Work out the source rectangle of `img` that should be drawn into a frame of
 * `frameW x frameH` under a cover fit plus the user's zoom and pan.
 *
 * Shared by the cropper preview and the renderer so that what the user positions
 * is exactly what gets turned into words.
 */
export function sourceRectFor(
  imgW: number,
  imgH: number,
  frameW: number,
  frameH: number,
  crop: CropTransform,
): { sx: number; sy: number; sw: number; sh: number } {
  const frameAspect = frameW / frameH;
  const imgAspect = imgW / imgH;

  // Cover fit: take the largest centred rect of the photo with the frame's aspect.
  let baseW: number;
  let baseH: number;
  if (imgAspect > frameAspect) {
    baseH = imgH;
    baseW = imgH * frameAspect;
  } else {
    baseW = imgW;
    baseH = imgW / frameAspect;
  }

  const zoom = Math.max(1, crop.zoom);
  const sw = baseW / zoom;
  const sh = baseH / zoom;

  // Pan is expressed relative to how much slack the zoom left us.
  const slackX = (imgW - sw) / 2;
  const slackY = (imgH - sh) / 2;
  const cx = imgW / 2 + clamp(crop.offsetX, -1, 1) * slackX;
  const cy = imgH / 2 + clamp(crop.offsetY, -1, 1) * slackY;

  return {
    sx: clamp(cx - sw / 2, 0, Math.max(0, imgW - sw)),
    sy: clamp(cy - sh / 2, 0, Math.max(0, imgH - sh)),
    sw,
    sh,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

