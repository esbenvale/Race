// Offline, reproducible extraction. Runtime never contacts GitHub or Poly Haven.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { MeshoptDecoder, MeshoptSimplifier } from "meshoptimizer";

const cache = ".artifacts/asset-sources";
const output = "public/assets/models/nature";
fs.mkdirSync(cache, { recursive: true });
fs.mkdirSync(output, { recursive: true });
const forestRepo = "BabylonJS/Assets";
const forestRef = "45ed004fdd76b7291b6ce89c511554ecd1ca1eb5";
const rockRepo = "zuujis-cc0/polyhaven-models-nature";
const rockRef = "5ee24cbc9ecffd4b83c6ef56191fc839acadd397";
function download(repo, ref, source, dest) {
  if (fs.existsSync(dest)) return fs.readFileSync(dest);
  const meta = JSON.parse(
    execFileSync("gh", ["api", `repos/${repo}/contents/${source}?ref=${ref}`], {
      maxBuffer: 4 * 1024 * 1024,
    }),
  );
  const data = execFileSync(
    "gh",
    [
      "api",
      "-H",
      "Accept: application/vnd.github.raw",
      `repos/${repo}/git/blobs/${meta.sha}`,
    ],
    { maxBuffer: 100 * 1024 * 1024 },
  );
  fs.writeFileSync(dest, data);
  return data;
}
await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const forest = download(
  forestRepo,
  forestRef,
  "meshes/PineForest/pine-forest-ruins-f35-b10.glb",
  `${cache}/pine-forest.glb`,
);
const jsonLength = forest.readUInt32LE(12);
const scene = JSON.parse(forest.subarray(20, 20 + jsonLength));
const binary = forest.subarray(28 + jsonLength);
const views = new Map();
function view(j, bin, id) {
  if (j === scene && views.has(id)) return views.get(id);
  const v = j.bufferViews[id],
    e = v.extensions?.EXT_meshopt_compression;
  let data;
  if (e) {
    data = new Uint8Array(e.count * e.byteStride);
    MeshoptDecoder.decodeGltfBuffer(
      data,
      e.count,
      e.byteStride,
      bin.subarray(e.byteOffset, e.byteOffset + e.byteLength),
      e.mode,
      e.filter,
    );
  } else
    data = bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
  if (j === scene) views.set(id, data);
  return data;
}
function accessor(j, bin, id) {
  const a = j.accessors[id],
    v = j.bufferViews[a.bufferView],
    bytes = view(j, bin, a.bufferView);
  const [width, getter, divisor] = {
    5120: [1, "getInt8", 127],
    5121: [1, "getUint8", 255],
    5122: [2, "getInt16", 32767],
    5123: [2, "getUint16", 65535],
    5125: [4, "getUint32", 4294967295],
    5126: [4, "getFloat32", 1],
  }[a.componentType];
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const result =
    a.type === "SCALAR"
      ? new Uint32Array(a.count)
      : new Float32Array(a.count * size);
  for (let i = 0; i < a.count; i++)
    for (let c = 0; c < size; c++) {
      const raw = data[getter](
        (a.byteOffset || 0) + i * (v.byteStride || size * width) + c * width,
        true,
      );
      result[i * size + c] = a.normalized ? Math.max(-1, raw / divisor) : raw;
    }
  return result;
}
const records = [];
function makeModel(
  name,
  j,
  bin,
  meshIndex,
  imageData,
  targetHeight,
  triangleBudget,
  license = "CC0-1.0",
) {
  const primitives = j.meshes[meshIndex].primitives.map((p) => ({
    material: p.material,
    position: accessor(j, bin, p.attributes.POSITION),
    normal: accessor(j, bin, p.attributes.NORMAL),
    uv: accessor(j, bin, p.attributes.TEXCOORD_0),
    indices: accessor(j, bin, p.indices),
  }));
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (const p of primitives)
    for (let i = 0; i < p.position.length; i++) {
      min[i % 3] = Math.min(min[i % 3], p.position[i]);
      max[i % 3] = Math.max(max[i % 3], p.position[i]);
    }
  const scale = targetHeight / (max[1] - min[1]);
  for (const p of primitives)
    for (let i = 0; i < p.position.length; i++)
      p.position[i] =
        (p.position[i] -
          (i % 3 === 1 ? min[1] : (max[i % 3] + min[i % 3]) / 2)) *
        scale;
  const out = {
    asset: {
      version: "2.0",
      generator: "Race offline nature extraction",
      copyright:
        license === "CC0-1.0"
          ? "Poly Haven, CC0-1.0"
          : "BabylonJS Assets contributors, CC-BY-4.0",
    },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name }],
    meshes: [{ primitives: [] }],
    accessors: [],
    bufferViews: [],
    buffers: [],
    materials: [],
    textures: [],
    images: [],
    samplers: [
      { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 },
    ],
  };
  const parts = [];
  let length = 0;
  function addView(data, target) {
    const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const id = out.bufferViews.length;
    out.bufferViews.push({
      buffer: 0,
      byteOffset: length,
      byteLength: b.length,
      ...(target ? { target } : {}),
    });
    parts.push(b);
    length += b.length;
    const pad = (4 - (length % 4)) % 4;
    if (pad) {
      parts.push(Buffer.alloc(pad));
      length += pad;
    }
    return id;
  }
  function addAccessor(data, size, indices = false) {
    const id = out.accessors.length;
    const a = {
      bufferView: addView(data, indices ? 34963 : 34962),
      componentType: indices ? 5125 : 5126,
      count: data.length / size,
      type: { 1: "SCALAR", 2: "VEC2", 3: "VEC3" }[size],
    };
    if (size === 3 && !indices) {
      a.min = [Infinity, Infinity, Infinity];
      a.max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < data.length; i++) {
        a.min[i % 3] = Math.min(a.min[i % 3], data[i]);
        a.max[i % 3] = Math.max(a.max[i % 3], data[i]);
      }
    }
    out.accessors.push(a);
    return id;
  }
  const materialMap = new Map(),
    textureMap = new Map();
  function texture(id) {
    if (textureMap.has(id)) return textureMap.get(id);
    const t = j.textures[id],
      image = j.images[t.extensions?.KHR_texture_basisu?.source ?? t.source];
    const source = out.images.length;
    out.images.push({
      mimeType: image.mimeType || "image/jpeg",
      bufferView: addView(imageData(image)),
      name: image.name,
    });
    const mapped = out.textures.length;
    out.textures.push(
      image.mimeType === "image/ktx2"
        ? { sampler: 0, extensions: { KHR_texture_basisu: { source } } }
        : { sampler: 0, source },
    );
    if (image.mimeType === "image/ktx2") {
      out.extensionsUsed = ["KHR_texture_basisu"];
      out.extensionsRequired = ["KHR_texture_basisu"];
    }
    textureMap.set(id, mapped);
    return mapped;
  }
  function material(id) {
    if (materialMap.has(id)) return materialMap.get(id);
    const m = structuredClone(j.materials[id]);
    function remap(o) {
      for (const [k, v] of Object.entries(o)) {
        if (k.endsWith("Texture") && v?.index !== undefined)
          v.index = texture(v.index);
        else if (v && typeof v === "object") remap(v);
      }
    }
    remap(m);
    delete m.extensions;
    const mapped = out.materials.length;
    out.materials.push(m);
    materialMap.set(id, mapped);
    return mapped;
  }
  let triangles = 0;
  for (const p of primitives) {
    const target =
      Math.max(
        60,
        Math.floor(
          (triangleBudget * p.indices.length) /
            primitives.reduce((sum, x) => sum + x.indices.length, 0),
        ),
      ) * 3;
    if (
      p.indices.length > target &&
      j.materials[p.material].alphaMode !== "MASK"
    ) {
      const [simplified] = MeshoptSimplifier.simplifyWithAttributes(
        p.indices,
        p.position,
        3,
        p.uv,
        2,
        [0.2, 0.2],
        null,
        target,
        0.008,
        ["Permissive"],
      );
      p.indices = simplified;
    }
    // Compact vertices without changing UV seams or alpha-card orientation.
    const map = new Map(),
      positions = [],
      normals = [],
      uvs = [];
    for (let i = 0; i < p.indices.length; i++) {
      const old = p.indices[i];
      if (!map.has(old)) {
        map.set(old, map.size);
        positions.push(...p.position.subarray(old * 3, old * 3 + 3));
        normals.push(...p.normal.subarray(old * 3, old * 3 + 3));
        uvs.push(...p.uv.subarray(old * 2, old * 2 + 2));
      }
      p.indices[i] = map.get(old);
    }
    triangles += p.indices.length / 3;
    out.meshes[0].primitives.push({
      attributes: {
        POSITION: addAccessor(new Float32Array(positions), 3),
        NORMAL: addAccessor(new Float32Array(normals), 3),
        TEXCOORD_0: addAccessor(new Float32Array(uvs), 2),
      },
      indices: addAccessor(p.indices, 1, true),
      material: material(p.material),
    });
  }
  out.buffers.push({ byteLength: length });
  let json = Buffer.from(JSON.stringify(out));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const header = Buffer.alloc(20);
  header.write("glTF");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + length, 8);
  header.writeUInt32LE(json.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(length);
  binHeader.writeUInt32LE(0x004e4942, 4);
  const result = Buffer.concat([header, json, binHeader, ...parts]);
  fs.writeFileSync(`${output}/${name}.glb`, result);
  const record = {
    file: `${name}.glb`,
    bytes: result.length,
    sha256: crypto.createHash("sha256").update(result).digest("hex"),
    triangles,
    height: targetHeight,
    license,
  };
  records.push(record);
  console.log(record);
}
for (const [name, mesh, budget] of [
  ["pine", 153, 12000],
  ["fir", 156, 10000],
  ["ground-pine", 149, 2200],
]) {
  makeModel(
    name,
    scene,
    binary,
    mesh,
    (image) => view(scene, binary, image.bufferView),
    1,
    budget,
  );
}
const rockPath = "boulder_01/1k";
const rock = JSON.parse(
  download(
    rockRepo,
    rockRef,
    `${rockPath}/boulder_01_1k.gltf`,
    `${cache}/boulder.gltf`,
  ),
);
const rockBin = download(
  rockRepo,
  rockRef,
  `${rockPath}/boulder_01.bin`,
  `${cache}/boulder.bin`,
);
makeModel(
  "boulder",
  rock,
  rockBin,
  0,
  (image) =>
    download(
      rockRepo,
      rockRef,
      `${rockPath}/${image.uri}`,
      `${cache}/${path.basename(image.uri)}`,
    ),
  1,
  2200,
);
// Babylon's broadleaf uses its own CC-BY-4.0 license, NOT Poly Haven's CC0.
const broadleaf = JSON.parse(
  download(
    forestRepo,
    forestRef,
    "meshes/Trees/rawtrees.babylon",
    `${cache}/rawtrees.babylon`,
  ),
);
const tree = broadleaf.meshes.find((m) => m.name === "Tree1_LOD0");
const converted = {
  accessors: [],
  bufferViews: [],
  textures: [],
  images: [],
  materials: [],
  meshes: [{ primitives: [] }],
};
const arrays = [];
let offset = 0;
function pack(array, size, componentType) {
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
  const v = converted.bufferViews.length;
  converted.bufferViews.push({
    buffer: 0,
    byteOffset: offset,
    byteLength: bytes.length,
  });
  arrays.push(bytes);
  offset += bytes.length;
  const pad = (4 - (offset % 4)) % 4;
  if (pad) {
    arrays.push(Buffer.alloc(pad));
    offset += pad;
  }
  converted.accessors.push({
    bufferView: v,
    componentType,
    count: array.length / size,
    type: { 1: "SCALAR", 2: "VEC2", 3: "VEC3" }[size],
  });
  return converted.accessors.length - 1;
}
const positions = new Float32Array(tree.positions),
  normals = new Float32Array(tree.normals),
  uvs = new Float32Array(tree.uvs);
for (let i = 2; i < positions.length; i += 3) {
  positions[i] *= -1;
  normals[i] *= -1;
}
// Babylon's texture invertY=true corresponds to OpenGL UVs; glTF images use top-left UVs.
for (let i = 1; i < uvs.length; i += 2) uvs[i] = 1 - uvs[i];
const attributes = {
  POSITION: pack(positions, 3, 5126),
  NORMAL: pack(normals, 3, 5126),
  TEXCOORD_0: pack(uvs, 2, 5126),
};
for (const file of [
  "Broadleaf_Desktop_Atlas.png",
  "Broadleaf_Desktop_Atlas_Normal.png",
  "BroadleafBark.jpg",
  "BroadleafBark_Normal.png",
]) {
  converted.textures.push({ source: converted.images.length });
  converted.images.push({
    uri: file,
    mimeType: file.endsWith("png") ? "image/png" : "image/jpeg",
  });
}
converted.materials = [
  {
    name: "Broadleaf leaf atlas",
    alphaMode: "MASK",
    alphaCutoff: 0.33,
    doubleSided: true,
    pbrMetallicRoughness: {
      metallicFactor: 0,
      roughnessFactor: 0.92,
      baseColorTexture: { index: 0 },
    },
    normalTexture: { index: 1 },
  },
  {
    name: "Broadleaf bark",
    pbrMetallicRoughness: {
      metallicFactor: 0,
      roughnessFactor: 0.95,
      baseColorTexture: { index: 2 },
    },
    normalTexture: { index: 3 },
  },
];
const multi = broadleaf.multiMaterials.find((m) => m.id === tree.materialId);
for (const sub of tree.subMeshes) {
  const source = broadleaf.materials.find(
    (m) => m.id === multi.materials[sub.materialIndex],
  );
  const indices = new Uint32Array(
    tree.indices.slice(sub.indexStart, sub.indexStart + sub.indexCount),
  );
  for (let i = 0; i < indices.length; i += 3)
    [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  converted.meshes[0].primitives.push({
    attributes,
    indices: pack(indices, 1, 5125),
    material: source.albedoTexture.name.includes("Atlas") ? 0 : 1,
  });
}
makeModel(
  "broadleaf",
  converted,
  Buffer.concat(arrays),
  0,
  (image) =>
    download(
      forestRepo,
      forestRef,
      `meshes/Trees/${image.uri}`,
      `${cache}/${image.uri}`,
    ),
  1,
  20000,
  "CC-BY-4.0",
);
fs.writeFileSync(
  `${output}/MANIFEST.json`,
  JSON.stringify(
    {
      licenses: ["CC0-1.0", "CC-BY-4.0"],
      sources: [
        {
          repo: forestRepo,
          ref: forestRef,
          path: "meshes/Trees/rawtrees.babylon",
          license: "CC-BY-4.0",
          credit: "BabylonJS Assets contributors",
          original:
            "https://github.com/BabylonJS/Assets/tree/45ed004fdd76b7291b6ce89c511554ecd1ca1eb5/meshes/Trees",
        },
        {
          repo: forestRepo,
          ref: forestRef,
          path: "meshes/PineForest/pine-forest-ruins-f35-b10.glb",
          original: "https://polyhaven.com/collections/pine_forest",
          license: "CC0-1.0",
          objects: [
            "pine_sapling_medium_b",
            "fir_sapling_medium_c",
            "pine_sapling_small_c",
          ],
        },
        {
          repo: rockRepo,
          ref: rockRef,
          path: rockPath,
          original: "https://polyhaven.com/a/boulder_01",
          license: "CC0-1.0",
        },
      ],
      modifications:
        "Extracted individual prototypes; removed scene transforms/instances and unused resources; normalized base and height; UV-aware bark/rock mesh simplification (twig/leaf geometry preserved); broadleaf handedness/winding and UV conversion; embedded original textures. Same geometry on all devices.",
      assets: records,
    },
    null,
    2,
  ) + "\n",
);
for (const file of ["basis_transcoder.js", "basis_transcoder.wasm"])
  fs.copyFileSync(
    `node_modules/three/examples/jsm/libs/basis/${file}`,
    `${output}/${file}`,
  );
fs.copyFileSync(
  "node_modules/three/examples/jsm/libs/basis/README.md",
  `${output}/BASIS-README.md`,
);
fs.copyFileSync("node_modules/three/LICENSE", `${output}/THREE-LICENSE.txt`);
fs.writeFileSync(
  `${output}/BASIS-LICENSE.txt`,
  download(
    "BinomialLLC/basis_universal",
    "b63954fcf451dfb0222771cbba2e3865ccf1c176",
    "LICENSE",
    `${cache}/basis-LICENSE.txt`,
  ),
);
fs.copyFileSync("public/assets/CC-BY-4.0.txt", `${output}/CC-BY-4.0.txt`);
fs.copyFileSync("public/assets/CC0-1.0.txt", `${output}/CC0-1.0.txt`);
fs.writeFileSync(
  `${output}/LICENSE.txt`,
  "Broadleaf tree and textures: BabylonJS Assets contributors, CC-BY-4.0.\nhttps://creativecommons.org/licenses/by/4.0/\nSource and changes recorded in MANIFEST.json.\n\nPoly Haven nature models and their textures: CC0 1.0 Universal.\nhttps://creativecommons.org/publicdomain/zero/1.0/\nhttps://polyhaven.com/license\n\nForest redistribution explicitly licensed CC0:\nhttps://github.com/BabylonJS/Assets/blob/45ed004fdd76b7291b6ce89c511554ecd1ca1eb5/meshes/PineForest/LICENSE.txt\n\nBasis Universal transcoder: Apache License 2.0; copyright Binomial LLC.\nhttps://github.com/BinomialLLC/basis_universal/blob/master/LICENSE\nThree.js integration: MIT, see THREE-LICENSE.txt.\n",
);
