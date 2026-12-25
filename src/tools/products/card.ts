function scan(width: number, height: number, rows: (y: number, count: number) => Uint8ClampedArray) {
  let left = width, top = height, right = -1, bottom = -1, transparent = false;
  for (let start = 0; start < height; start += 128) {
    const count = Math.min(128, height - start), rgba = rows(start, count);
    for (let y = 0; y < count; y++) {
      for (let x = 0; x < width; x++) {
        const alpha = rgba[4 * (y * width + x) + 3];
        if (alpha < 255) transparent = true;
        if (!alpha) continue;
        left = Math.min(left, x); top = Math.min(top, start + y);
        right = Math.max(right, x); bottom = Math.max(bottom, start + y);
      }
    }
  }
  if (right < left) throw Error("На фото нет видимого объекта.");
  return { crop: { x: left, y: top, w: right - left + 1, h: bottom - top + 1 }, transparent };
}

export function contour(rgba: Uint8ClampedArray, width: number, height: number) {
  return scan(width, height, (y, count) => rgba.subarray(y * width * 4, (y + count) * width * 4)).crop;
}

export function placement(w: number, h: number, width: number, height: number, margin: number) {
  const fraction = 1 - 2 * margin / 100;
  const scale = Math.min(width * fraction / w, height * fraction / h);
  const dw = w * scale, dh = h * scale;
  return { x: (width - dw) / 2, y: (height - dh) / 2, w: dw, h: dh };
}

export function makeCard(source: HTMLCanvasElement, width: number, height: number, margin: number, requireTransparency = false) {
  const crop = productCrop(source, requireTransparency);
  const fit = placement(crop.w, crop.h, width, height, margin);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const output = canvas.getContext("2d")!;
  output.fillStyle = "white"; output.fillRect(0, 0, width, height);
  output.imageSmoothingQuality = "high";
  output.drawImage(source, crop.x, crop.y, crop.w, crop.h, fit.x, fit.y, fit.w, fit.h);
  return canvas;
}

export function productCrop(source: HTMLCanvasElement, requireTransparency: boolean) {
  const ctx = source.getContext("2d")!;
  const { crop, transparent } = scan(source.width, source.height, (y, count) => ctx.getImageData(0, y, source.width, count).data);
  if (requireTransparency && !transparent) throw Error("Нужен PNG с прозрачным фоном.");
  return crop;
}
