import * as T from "three";

/** Small deterministic, locally generated micro-surfaces; no runtime asset requests. */
export function microSurface(kind: "leather" | "carbon" | "rubber") {
  const size = 128,
    data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      const noise = n - Math.floor(n);
      const weave = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? x % 4 : y % 4;
      const value =
        kind === "carbon"
          ? 92 + weave * 24 + noise * 12
          : kind === "leather"
            ? 112 + noise * 52 - (x % 12 === 0 && y % 12 === 0 ? 65 : 0)
            : 110 + noise * 32;
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
  const texture = new T.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.repeat.set(kind === "leather" ? 3 : 2, 3);
  texture.needsUpdate = true;
  return texture;
}
