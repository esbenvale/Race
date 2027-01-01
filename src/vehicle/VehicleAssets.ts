import * as T from "three";
/** Reference-counted photo maps shared by every visible bike/rider, not cloned
 * for each opponent. The final owner releases the GPU texture on teardown. */
const textures = new Map<string, { texture: T.Texture; owners: number }>();
const keys = new WeakMap<T.Texture, string>();
export function vehicleTexture(path: string, repeat = 1): T.Texture | null {
  if (typeof document === "undefined") return null;
  const key = `${path}:${repeat}`;
  let entry = textures.get(key);
  if (!entry) {
    const texture = new T.TextureLoader().load(
      `${import.meta.env.BASE_URL}assets/${path}`,
    );
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.repeat.set(repeat, repeat);
    texture.anisotropy = 8;
    texture.colorSpace = path.endsWith("-color.jpg")
      ? T.SRGBColorSpace
      : T.NoColorSpace;
    entry = { texture, owners: 0 };
    textures.set(key, entry);
    keys.set(texture, key);
  }
  entry.owners++;
  return entry.texture;
}
/** Imported GLTF textures share the same final-owner disposal contract. */
export function retainExternalVehicleTexture(texture: T.Texture) {
  let key = keys.get(texture);
  if (!key) {
    key = `imported:${texture.uuid}`;
    keys.set(texture, key);
    textures.set(key, { texture, owners: 0 });
  }
  textures.get(key)!.owners++;
}
export function releaseVehicleTexture(texture: T.Texture) {
  const key = keys.get(texture);
  if (!key) return false;
  const entry = textures.get(key);
  if (entry && --entry.owners === 0) {
    entry.texture.dispose();
    textures.delete(key);
    keys.delete(texture);
  }
  return true;
}
