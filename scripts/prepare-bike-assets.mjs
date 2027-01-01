// Pinned build-time extraction via GitHub CLI. No third-party runtime requests.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as T from "three";
const repo = "PandhuWibowo/asia-3d-assets",
  ref = "a29684a11f6a017744e3649552e932bbcfac76cf";
const get = (path) => {
  const m = JSON.parse(
    execFileSync("gh", ["api", `repos/${repo}/contents/${path}?ref=${ref}`], {
      maxBuffer: 8e6,
    }),
  );
  return execFileSync(
    "gh",
    [
      "api",
      "-H",
      "Accept: application/vnd.github.raw",
      `repos/${repo}/git/blobs/${m.sha}`,
    ],
    { maxBuffer: 12e6 },
  );
};
const root = "public/assets/models/bike";
fs.mkdirSync(root, { recursive: true });
const input = get("assets/characters/ojol_rider/ojol_rider_no_jacket.glb");
const jsonSize = input.readUInt32LE(12),
  gltf = JSON.parse(input.subarray(20, 20 + jsonSize));
const bin = input.subarray(28 + jsonSize);
function accessor(i) {
  const a = gltf.accessors[i],
    v = gltf.bufferViews[a.bufferView],
    types = {
      5126: Float32Array,
      5123: Uint16Array,
      5125: Uint32Array,
      5121: Uint8Array,
    },
    size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const C = types[a.componentType],
    n = size[a.type],
    out = new C(a.count * n),
    stride = v.byteStride ?? n * C.BYTES_PER_ELEMENT;
  for (let i = 0; i < a.count; i++)
    for (let k = 0; k < n; k++) {
      const offset =
        (v.byteOffset ?? 0) +
        (a.byteOffset ?? 0) +
        i * stride +
        k * C.BYTES_PER_ELEMENT;
      out[i * n + k] =
        a.componentType === 5126
          ? bin.readFloatLE(offset)
          : a.componentType === 5123
            ? bin.readUInt16LE(offset)
            : a.componentType === 5125
              ? bin.readUInt32LE(offset)
              : bin[offset];
    }
  return out;
}
const primitive = gltf.meshes[0].primitives[0]; // head_main only; no body, helmet or animation
const skin = gltf.skins[0],
  head = skin.joints.findIndex((i) => gltf.nodes[i].name === "head");
const inverse = new T.Matrix4().fromArray(
  accessor(skin.inverseBindMatrices),
  head * 16,
);
const positions = accessor(primitive.attributes.POSITION),
  normals = accessor(primitive.attributes.NORMAL),
  p = new T.Vector3(),
  n = new T.Vector3();
const normalMatrix = new T.Matrix3().getNormalMatrix(inverse);
for (let i = 0; i < positions.length; i += 3) {
  p.fromArray(positions, i).applyMatrix4(inverse);
  n.fromArray(normals, i).applyMatrix3(normalMatrix).normalize();
  // Fit inside the existing full-face shell, in the original head bone frame.
  p.multiplyScalar(0.96);
  p.y -= 0.035;
  p.z += 0.015;
  p.toArray(positions, i);
  n.toArray(normals, i);
}
const chunks = [],
  views = [],
  accessors = [];
let length = 0;
function add(bytes) {
  const data = Buffer.from(
    bytes.buffer ?? bytes,
    bytes.byteOffset ?? 0,
    bytes.byteLength ?? bytes.length,
  );
  const index = views.length;
  views.push({ buffer: 0, byteOffset: length, byteLength: data.length });
  chunks.push(data);
  length += data.length;
  const pad = (4 - (length % 4)) % 4;
  if (pad) {
    chunks.push(Buffer.alloc(pad));
    length += pad;
  }
  return index;
}
function attr(array, type, componentType = 5126) {
  const index = accessors.length;
  accessors.push({
    bufferView: add(array),
    componentType,
    count: array.length / { VEC3: 3, VEC2: 2, SCALAR: 1 }[type],
    type,
  });
  return index;
}
const attrs = {
  POSITION: attr(positions, "VEC3"),
  NORMAL: attr(normals, "VEC3"),
  TEXCOORD_0: attr(accessor(primitive.attributes.TEXCOORD_0), "VEC2"),
};
const indices = accessor(primitive.indices),
  index = attr(indices, "SCALAR", indices instanceof Uint32Array ? 5125 : 5123);
const sourceMat = gltf.materials[0],
  images = [],
  textures = [];
for (const old of [
  sourceMat.pbrMetallicRoughness.baseColorTexture.index,
  sourceMat.normalTexture.index,
  sourceMat.pbrMetallicRoughness.metallicRoughnessTexture.index,
]) {
  const image = gltf.images[gltf.textures[old].source],
    view = gltf.bufferViews[image.bufferView];
  images.push({
    bufferView: add(
      bin.subarray(view.byteOffset, view.byteOffset + view.byteLength),
    ),
    mimeType: image.mimeType,
  });
  textures.push({ source: images.length - 1 });
}
const out = {
  asset: {
    version: "2.0",
    generator: "RACE licensed head extraction; source MIT Rocketbox",
  },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ name: "Imported Rocketbox rider head", mesh: 0 }],
  meshes: [
    { primitives: [{ attributes: attrs, indices: index, material: 0 }] },
  ],
  materials: [
    {
      name: "Rocketbox photographic face",
      pbrMetallicRoughness: {
        baseColorTexture: { index: 0 },
        metallicFactor: 0,
        roughnessFactor: 0.85,
        metallicRoughnessTexture: { index: 2 },
      },
      normalTexture: { index: 1, scale: 0.6 },
    },
  ],
  images,
  textures,
  buffers: [{ byteLength: length }],
  bufferViews: views,
  accessors,
};
const j = Buffer.from(JSON.stringify(out));
const jp = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]),
  bp = Buffer.concat(chunks);
const header = Buffer.alloc(20),
  bh = Buffer.alloc(8);
header.writeUInt32LE(0x46546c67);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + jp.length + bp.length, 8);
header.writeUInt32LE(jp.length, 12);
header.writeUInt32LE(0x4e4f534a, 16);
bh.writeUInt32LE(bp.length);
bh.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(`${root}/rider-head.glb`, Buffer.concat([header, jp, bh, bp]));
const partPath =
  "assets/parts/motorcycle_brake_caliper/motorcycle_brake_caliper_lod1.glb";
fs.writeFileSync(`${root}/brake-caliper.glb`, get(partPath));
fs.writeFileSync(`${root}/ROCKETBOX-MIT.txt`, get("LICENSE-Rocketbox.txt"));
fs.writeFileSync(
  `${root}/CC-BY-4.0.txt`,
  get("LICENSE").toString().trimEnd() + "\n",
);
const entries = [
  {
    file: "rider-head.glb",
    source: "assets/characters/ojol_rider/ojol_rider_no_jacket.glb",
    license: "MIT",
    creator: "Microsoft Rocketbox / Asia 3D Assets contributors",
    modifications:
      "Extracted head_main primitive only; rigid head-bone binding replaces original face rig; fitted to existing helmet. Body, animations, original helmet and other textures omitted.",
  },
  {
    file: "brake-caliper.glb",
    source: partPath,
    license: "CC-BY-4.0",
    creator: "Pandhu Wibowo / Asia 3D Assets contributors",
    modifications:
      "Unmodified source file, renamed. Runtime fitting and material customization.",
  },
].map((e) => {
  const b = fs.readFileSync(`${root}/${e.file}`);
  return {
    ...e,
    repo,
    ref,
    bytes: b.length,
    sha256: createHash("sha256").update(b).digest("hex"),
  };
});
fs.writeFileSync(
  `${root}/MANIFEST.json`,
  JSON.stringify(entries, null, 2) + "\n",
);
console.log(entries.map((e) => `${e.file}: ${e.bytes} bytes`).join("\n"));
