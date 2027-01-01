// Offline pinned CC0 material retrieval. No runtime third-party requests.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
const sources = [
  {
    set: "concrete",
    asset: "Concrete023",
    repo: "zuujis-cc0/ambientcg-materials-concrete",
    ref: "d1ceaaa85373c38fa812616db114e285edd8365a",
  },
  {
    set: "paving",
    asset: "PavingStones001",
    repo: "zuujis-cc0/ambientcg-materials-paving-stones",
    ref: "da62ac0b2a4186f7498a96b3d510bdbad06cb685",
  },
];
const records = [];
for (const s of sources) {
  fs.mkdirSync(`public/assets/urban/${s.set}`, { recursive: true });
  const files = JSON.parse(
    execFileSync(
      "gh",
      ["api", `repos/${s.repo}/contents/${s.asset}/1K-JPG?ref=${s.ref}`],
      { maxBuffer: 8e6 },
    ),
  );
  for (const [channel, suffix] of [
    ["color", "Color"],
    ["normal", "NormalGL"],
    ["roughness", "Roughness"],
  ]) {
    const name = `${s.asset}_1K-JPG_${suffix}.jpg`,
      source = files.find((f) => f.name === name);
    if (!source) throw new Error(`Missing ${name}`);
    const bytes = execFileSync(
      "gh",
      [
        "api",
        "-H",
        "Accept: application/vnd.github.raw",
        `repos/${s.repo}/git/blobs/${source.sha}`,
      ],
      { maxBuffer: 8e6 },
    );
    const file = `${s.set}/${channel}.jpg`;
    fs.writeFileSync(`public/assets/urban/${file}`, bytes);
    records.push({
      file,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      license: "CC0-1.0",
      creator: "ambientCG",
      original: `https://ambientcg.com/a/${s.asset}`,
      repo: s.repo,
      ref: s.ref,
      source: `${s.asset}/1K-JPG/${name}`,
      channel,
      modifications: "Renamed only",
    });
  }
}
fs.writeFileSync(
  "public/assets/urban/MANIFEST.json",
  JSON.stringify(records, null, 2) + "\n",
);
fs.copyFileSync("public/assets/CC0-1.0.txt", "public/assets/urban/LICENSE.txt");
console.log(`Saved ${records.length} pinned CC0 photographic material maps.`);
