export interface RouteLook {
  name: string;
  sun: number;
  fill: number;
  ground: number;
  sunPower: number;
  fillPower: number;
  exposure: number;
  haze: number;
  mist: number;
  environment: number;
  direction: [number, number, number];
}
/** Art-directed daylight, not seven copies of the city night rig. */
export const ROUTE_LOOKS: Record<string, RouteLook> = {
  vallelunga: {
    name: "Tuscan late afternoon",
    sun: 0xffdeb0,
    fill: 0xc2d9ed,
    ground: 0x514a32,
    sunPower: 2.5,
    fillPower: 0.64,
    exposure: 0.86,
    haze: 0.0018,
    mist: 0.00035,
    environment: 0.45,
    direction: [-80, 82, 48],
  },
  alpine: {
    name: "Clear alpine morning",
    sun: 0xffedda,
    fill: 0xb8d7f2,
    ground: 0x3c4948,
    sunPower: 2.8,
    fillPower: 0.76,
    exposure: 0.86,
    haze: 0.0016,
    mist: 0.00035,
    environment: 0.52,
    direction: [-65, 115, 45],
  },
  coastal: {
    name: "Atlantic afternoon",
    sun: 0xffe4c4,
    fill: 0xb2e0ef,
    ground: 0x4f594b,
    sunPower: 2.65,
    fillPower: 0.76,
    exposure: 0.88,
    haze: 0.0015,
    mist: 0.0003,
    environment: 0.5,
    direction: [-88, 100, -35],
  },
  technical: {
    name: "Andalusian golden hour",
    sun: 0xffd49d,
    fill: 0xd0ddeb,
    ground: 0x594831,
    sunPower: 2.4,
    fillPower: 0.58,
    exposure: 0.86,
    haze: 0.0021,
    mist: 0.0004,
    environment: 0.43,
    direction: [-100, 64, 48],
  },
  blackwood: {
    name: "Soft Border daylight",
    sun: 0xe8edf4,
    fill: 0xbdcfe0,
    ground: 0x303e32,
    sunPower: 1.5,
    fillPower: 0.95,
    exposure: 0.93,
    haze: 0.0025,
    mist: 0.0008,
    environment: 0.48,
    direction: [-70, 105, 40],
  },
  redmesa: {
    name: "Canyon evening",
    sun: 0xffcc99,
    fill: 0xc4d6eb,
    ground: 0x68472d,
    sunPower: 2.7,
    fillPower: 0.64,
    exposure: 0.85,
    haze: 0.0014,
    mist: 0.00035,
    environment: 0.42,
    direction: [-105, 67, -45],
  },
  fjordline: {
    name: "Nordic blue daylight",
    sun: 0xe5efff,
    fill: 0xb9d5ef,
    ground: 0x354a43,
    sunPower: 1.9,
    fillPower: 0.85,
    exposure: 0.91,
    haze: 0.0018,
    mist: 0.00065,
    environment: 0.48,
    direction: [-80, 100, 65],
  },
};
