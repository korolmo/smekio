export const side = 320;

// U²-NetP expects normalised channels in CHW order. Use white behind transparent input.
export function modelInput(rgba: Uint8ClampedArray) {
  const count = rgba.length / 4;
  const input = new Float32Array(count * 3);
  const mean = [0.485, 0.456, 0.406], deviation = [0.229, 0.224, 0.225];
  let max = 1;
  for (let i = 0; i < count; i++) {
    const alpha = rgba[4 * i + 3] / 255;
    for (let channel = 0; channel < 3; channel++) {
      const value = rgba[4 * i + channel] * alpha + 255 * (1 - alpha);
      input[channel * count + i] = value;
      max = Math.max(max, value);
    }
  }
  for (let channel = 0; channel < 3; channel++) {
    for (let i = channel * count; i < (channel + 1) * count; i++)
      input[i] = (input[i] / max - mean[channel]) / deviation[channel];
  }
  return input;
}

export function maskPixels(values: Float32Array) {
  let min = Infinity, max = -Infinity;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (!Number.isFinite(max - min) || max - min < 0.15)
    throw Error("Не удалось выделить объект. Выберите фото с более чётким контуром.");
  const mask = new Uint8ClampedArray(values.length * 4).fill(255);
  for (let i = 0; i < values.length; i++) {
    const t = Math.min(1, Math.max(0, ((values[i] - min) / (max - min) - 0.06) / 0.88));
    mask[4 * i + 3] = 255 * t * t * (3 - 2 * t);
  }
  return mask;
}
