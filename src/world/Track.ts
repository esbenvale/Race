import { NearestIndex } from "./NearestIndex";
import * as T from "three";
import { clamp } from "../core/math";
export interface TrackInfo {
  id: string;
  name: string;
  location: string;
  type: string;
  lengthLabel: string;
  turns: number;
  difficulty: string;
  description: string;
  points: number[][];
  width: number;
  elevation: number;
  bank: number;
  sky: number;
  ground: number;
  accent: number;
  biome?: "forest" | "desert" | "alpine";
  scenery?: string;
}
export const TRACKS: TrackInfo[] = [
  {
    id: "vallelunga",
    name: "Valle Veloce",
    location: "TUSCANY, ITALY",
    type: "Grand Prix circuit",
    lengthLabel: "1.8",
    turns: 12,
    difficulty: "INTERMEDIATE",
    description: "Fast sweepers. Late apexes. Pure Italian rhythm.",
    points: [
      [0, 0],
      [0, 260],
      [-75, 340],
      [-200, 330],
      [-240, 230],
      [-150, 160],
      [-230, 80],
      [-320, 120],
      [-380, 20],
      [-310, -100],
      [-140, -140],
      [-30, -100],
    ],
    width: 15,
    elevation: 4,
    bank: 0.025,
    sky: 0xc9d7d1,
    ground: 0x707c4c,
    accent: 0xc1f663,
  },
  {
    id: "alpine",
    name: "Col de l’Aigle",
    location: "SWISS ALPS",
    type: "Mountain pass",
    lengthLabel: "2.1",
    turns: 14,
    difficulty: "EXPERT",
    description: "Thin air. Tight hairpins. Nothing left on the table.",
    points: [
      [0, 0],
      [0, 200],
      [100, 280],
      [200, 220],
      [130, 140],
      [240, 80],
      [320, 150],
      [400, 80],
      [360, -60],
      [220, -130],
      [140, -40],
      [80, -130],
      [-30, -160],
      [-80, -80],
    ],
    width: 12,
    elevation: 32,
    bank: 0.06,
    sky: 0xcbd9df,
    ground: 0x78877a,
    accent: 0x98d3e0,
  },
  {
    id: "coastal",
    name: "Costa del Sol",
    location: "ALGARVE, PORTUGAL",
    type: "Coastal highway",
    lengthLabel: "2.4",
    turns: 9,
    difficulty: "FLOWING",
    description: "Ocean air and endless blue. Keep the throttle open.",
    points: [
      [0, 0],
      [0, 300],
      [-90, 430],
      [-250, 380],
      [-330, 230],
      [-450, 100],
      [-430, -90],
      [-260, -200],
      [-100, -160],
      [-50, -70],
    ],
    width: 16,
    elevation: 9,
    bank: 0.035,
    sky: 0xc1e0e5,
    ground: 0x8f9a67,
    accent: 0x54d5d0,
  },
  {
    id: "metro",
    name: "Midnight District",
    location: "OSAKA, JAPAN",
    type: "Urban circuit",
    lengthLabel: "1.7",
    turns: 10,
    difficulty: "TECHNICAL",
    description: "Concrete canyons. Neon reflections. No room for error.",
    points: [
      [0, 0],
      [0, 260],
      [-100, 290],
      [-110, 170],
      [-240, 170],
      [-250, 290],
      [-370, 260],
      [-380, 10],
      [-260, -90],
      [-100, -70],
    ],
    width: 14,
    elevation: 2,
    bank: 0.012,
    sky: 0x253442,
    ground: 0x414b4b,
    accent: 0xff8d7b,
  },
  {
    id: "technical",
    name: "Sierra Kartódromo",
    location: "ANDALUSIA, SPAIN",
    type: "Technical circuit",
    lengthLabel: "1.5",
    turns: 16,
    difficulty: "EXPERT",
    description: "A succession of hairpins. Precision beats horsepower.",
    points: [
      [0, 0],
      [0, 220],
      [-80, 260],
      [-130, 210],
      [-60, 130],
      [-130, 80],
      [-200, 180],
      [-290, 180],
      [-240, 60],
      [-320, -10],
      [-260, -100],
      [-150, -60],
      [-100, -130],
      [-20, -100],
    ],
    width: 13,
    elevation: 8,
    bank: 0.04,
    sky: 0xded8c4,
    ground: 0xa49466,
    accent: 0xf2b66f,
  },
  {
    id: "blackwood",
    name: "Blackwood Endurance",
    location: "SCOTTISH BORDERS, UK",
    type: "Forest endurance road",
    lengthLabel: "",
    turns: 15,
    difficulty: "ENDURANCE",
    description:
      "Long woodland straights, stone cottages and fast open sweepers.",
    points: [
      [0, 0],
      [0, 720],
      [-220, 1120],
      [-610, 1300],
      [-980, 1100],
      [-1200, 780],
      [-1020, 420],
      [-1380, 100],
      [-1490, -280],
      [-1160, -620],
      [-720, -730],
      [-400, -510],
      [-80, -620],
      [180, -380],
    ],
    width: 14,
    elevation: 22,
    bank: 0.035,
    sky: 0xb7cbd8,
    ground: 0x526944,
    accent: 0x9fcb98,
    biome: "forest",
  },
  {
    id: "redmesa",
    name: "Red Mesa Run",
    location: "ARIZONA, USA",
    type: "Desert canyon loop",
    lengthLabel: "",
    turns: 14,
    difficulty: "HIGH SPEED",
    description:
      "Layered sandstone, exposed ridges and a kilometre-long back straight.",
    points: [
      [0, 0],
      [0, 900],
      [-240, 1380],
      [-740, 1540],
      [-1180, 1340],
      [-1420, 900],
      [-1310, 430],
      [-1600, 40],
      [-1540, -520],
      [-1100, -840],
      [-580, -910],
      [-160, -720],
      [260, -810],
      [480, -340],
    ],
    width: 16,
    elevation: 35,
    bank: 0.045,
    sky: 0xd5d8ce,
    ground: 0xad855d,
    accent: 0xe8ae73,
    biome: "desert",
  },
  {
    id: "fjordline",
    name: "Fjordline Tourist",
    location: "VESTLAND, NORWAY",
    type: "Highland touring circuit",
    lengthLabel: "",
    turns: 16,
    difficulty: "EXPERT",
    description:
      "An extended mountain lap through pine forests, lakes and highland villages.",
    points: [
      [0, 0],
      [0, 1000],
      [-280, 1500],
      [-800, 1700],
      [-1280, 1580],
      [-1600, 1200],
      [-1510, 740],
      [-1840, 360],
      [-1960, -180],
      [-1670, -680],
      [-1130, -1080],
      [-560, -1150],
      [-220, -860],
      [210, -1020],
      [560, -640],
      [410, -200],
    ],
    width: 13,
    elevation: 65,
    bank: 0.05,
    sky: 0xbdcedb,
    ground: 0x64786a,
    accent: 0xa6d5df,
    biome: "alpine",
  },
  {
    id: "cedar",
    name: "Cedar Reservoir",
    location: "PACIFIC NORTHWEST · FICTIONAL",
    type: "Woodland reservoir circuit",
    lengthLabel: "",
    turns: 13,
    difficulty: "FLOWING",
    description:
      "Cedar corridors open onto fast ridge sweepers. A double-apex return rewards patient throttle.",
    points: [
      [0, 0],
      [0, 529],
      [-161, 839],
      [-494, 977],
      [-805, 839],
      [-977, 552],
      [-1265, 460],
      [-1403, 138],
      [-1219, -150],
      [-920, -184],
      [-690, -483],
      [-345, -586],
      [-80, -345],
    ],
    width: 15,
    elevation: 19,
    bank: 0.035,
    sky: 0xb9d5d6,
    ground: 0x526b4d,
    accent: 0x78d6ac,
    biome: "forest",
    scenery: "blackwood",
  },
  {
    id: "basalt",
    name: "Basalt Ridge",
    location: "NORTH ATLANTIC · FICTIONAL",
    type: "Volcanic highland loop",
    lengthLabel: "",
    turns: 15,
    difficulty: "EXPERT",
    description:
      "Exposed ridge, three linked hairpins and a long descending arc. Brake before the crest.",
    points: [
      [0, 0],
      [0, 441],
      [189, 714],
      [410, 651],
      [430, 410],
      [693, 472],
      [934, 714],
      [1176, 556],
      [1197, 189],
      [966, -74],
      [777, -52],
      [682, -326],
      [368, -546],
      [94, -462],
      [-158, -189],
    ],
    width: 14,
    elevation: 34,
    bank: 0.048,
    sky: 0xb8c9d6,
    ground: 0x65716a,
    accent: 0x93badd,
    biome: "alpine",
    scenery: "fjordline",
  },
  {
    id: "solstice",
    name: "Solstice Valley",
    location: "DECCAN PLATEAU · FICTIONAL",
    type: "Open valley grand tour",
    lengthLabel: "",
    turns: 12,
    difficulty: "HIGH SPEED",
    description:
      "Broad red-earth valley straights narrow into an offset technical return. Carry speed, not brake heat.",
    points: [
      [0, 0],
      [0, 760],
      [-220, 1060],
      [-640, 1160],
      [-1020, 910],
      [-1150, 530],
      [-960, 240],
      [-1140, -90],
      [-890, -430],
      [-480, -510],
      [-180, -690],
      [150, -350],
    ],
    width: 16,
    elevation: 20,
    bank: 0.032,
    sky: 0xded5bd,
    ground: 0x9b8056,
    accent: 0xf0c26c,
    biome: "desert",
    scenery: "redmesa",
  },
  {
    id: "cypress",
    name: "Cypress Estate",
    location: "MEDITERRANEAN HILLS · FICTIONAL",
    type: "Estate road circuit",
    lengthLabel: "",
    turns: 14,
    difficulty: "INTERMEDIATE",
    description:
      "Vineyard bends, a stone gate and a fast downhill braking zone. Four linked direction changes decide the lap.",
    points: [
      [0, 0],
      [0, 480],
      [-144, 744],
      [-444, 720],
      [-588, 492],
      [-864, 564],
      [-1164, 360],
      [-1188, 48],
      [-948, -108],
      [-1032, -408],
      [-744, -612],
      [-444, -516],
      [-240, -708],
      [36, -360],
    ],
    width: 15,
    elevation: 15,
    bank: 0.03,
    sky: 0xd8dbca,
    ground: 0x7c8553,
    accent: 0xcad776,
    scenery: "vallelunga",
  },
];
export interface RoadPoint {
  position: T.Vector3;
  tangent: T.Vector3;
  normal: T.Vector3;
  bank: number;
  curvature: number;
  index: number;
  t: number;
  distance: number;
}
export class Track {
  curve: T.CatmullRomCurve3;
  samples: RoadPoint[] = [];
  private nearestIndex: NearestIndex;
  length: number;
  count = 1200;
  constructor(public info: TrackInfo) {
    const n = info.points.length;
    const points = info.points.map(
      ([x, z], i) =>
        new T.Vector3(
          x,
          Math.sin((i / n) * Math.PI * 4) * info.elevation +
            Math.sin((i / n) * Math.PI * 2) * info.elevation * 0.5,
          z,
        ),
    );
    this.curve = new T.CatmullRomCurve3(points, true, "catmullrom", 0.35);
    this.curve.arcLengthDivisions = 3000;
    this.curve.updateArcLengths();
    this.length = this.curve.getLength();
    // Preserve ~1.5m road detail on the long routes without changing physics units.
    this.count = Math.max(1200, Math.ceil(this.length / 1.5 / 3) * 3);
    for (let i = 0; i < this.count; i++) {
      const t = i / this.count,
        p = this.curve.getPointAt(t),
        tangent = this.curve.getTangentAt(t).normalize();
      const before = this.curve.getTangentAt((t - 0.002 + 1) % 1),
        after = this.curve.getTangentAt((t + 0.002) % 1);
      const curvature =
        (before.z * after.x - before.x * after.z) / (0.004 * this.length);
      this.samples.push({
        position: p,
        tangent,
        normal: new T.Vector3(tangent.z, 0, -tangent.x).normalize(),
        bank: clamp(-curvature * 20, -info.bank * 3, info.bank * 3),
        curvature,
        index: i,
        t,
        distance: 0,
      });
    }
    this.nearestIndex = new NearestIndex(this.samples);
  }
  at(t: number): RoadPoint {
    return this.samples[
      ((Math.floor(t * this.count) % this.count) + this.count) % this.count
    ];
  }
  nearest(x: number, z: number, hint?: number): RoadPoint {
    let best = Infinity,
      idx = 0;
    const scan = (i: number) => {
      i = (i + this.count) % this.count;
      const p = this.samples[i].position,
        d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) {
        best = d;
        idx = i;
      }
    };
    if (hint !== undefined) {
      for (let i = hint - 65; i <= hint + 65; i++) scan(i);
      if (best > 10000) scan(this.nearestIndex.nearest(x, z));
    } else scan(this.nearestIndex.nearest(x, z));
    const base = idx;
    for (let i = base - 3; i <= base + 3; i++) scan(i);
    const s = this.samples[idx];
    return {
      ...s,
      distance:
        (x - s.position.x) * s.normal.x + (z - s.position.z) * s.normal.z,
    };
  }
  groundAt(p: RoadPoint) {
    return (
      p.position.y +
      Math.sin(p.bank) *
        clamp(p.distance, -this.info.width * 0.65, this.info.width * 0.65)
    );
  }
}

// Display measured spline lengths, never hand-entered marketing numbers.
for (const info of TRACKS)
  info.lengthLabel = (new Track(info).length / 1000).toFixed(1);
