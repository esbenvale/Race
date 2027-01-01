// Offline pinned CC0 material retrieval. No runtime third-party requests.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
const sources = [
  {
    set: "stone",
    asset: "Rock004",
    repo: "zuujis-cc0/ambientcg-materials-rock",
    ref: "0e7d720233d02bc13228acd2a88e401654b6899a",
  },
  {
    set: "wood",
    asset: "Wood001",
    repo: "zuujis-cc0/ambientcg-materials-wood",
    ref: "570ac46375400284215a535b863f34044aa6acde",
  },
];
const records = [];
for (const s of sources) {
  fs.mkdirSync(`public/assets/regional/${s.set}`, { recursive: true });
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
    fs.writeFileSync(`public/assets/regional/${file}`, bytes);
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
  "public/assets/regional/MANIFEST.json",
  JSON.stringify(records, null, 2) + "\n",
);
fs.copyFileSync(
  "public/assets/CC0-1.0.txt",
  "public/assets/regional/LICENSE.txt",
);
console.log(`Saved ${records.length} pinned CC0 photographic material maps.`);
