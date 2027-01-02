export const ROUTE_IDENTITIES: Record<
  string,
  {
    sectors: [string, string, string];
    landmark: string;
    kind: "tower" | "arch" | "beacon" | "windmill";
  }
> = {
  vallelunga: {
    sectors: ["Cypress Gate", "The Aqueduct", "Vineyard Sweep"],
    landmark: "Veloce Aqueduct",
    kind: "arch",
  },
  alpine: {
    sectors: ["Climber’s Gate", "Eagle Observatory", "Glacier Descent"],
    landmark: "Eagle Observatory",
    kind: "tower",
  },
  coastal: {
    sectors: ["Marina Approach", "Farol Point", "Atlantic Sweep"],
    landmark: "Farol Lighthouse",
    kind: "beacon",
  },
  metro: {
    sectors: ["Foundry Row", "Signal Tower", "Market Loop"],
    landmark: "District Signal",
    kind: "tower",
  },
  technical: {
    sectors: ["Olive Grove", "Molino Hairpins", "Sierra Esses"],
    landmark: "Molino Windmill",
    kind: "windmill",
  },
  blackwood: {
    sectors: ["Stonebridge", "Border Watch", "Pine Hollow"],
    landmark: "Border Watchtower",
    kind: "tower",
  },
  redmesa: {
    sectors: ["Canyon Mouth", "Sunstone Arch", "Mesa Runout"],
    landmark: "Sunstone Gateway",
    kind: "arch",
  },
  fjordline: {
    sectors: ["Lake Approach", "North Beacon", "Highland Descent"],
    landmark: "North Beacon",
    kind: "beacon",
  },
  cedar: {
    sectors: ["Cedar Gate", "Reservoir Ridge", "Double Apex"],
    landmark: "Reservoir Watch",
    kind: "tower",
  },
  basalt: {
    sectors: ["Basalt Climb", "Three Hairpins", "Atlantic Descent"],
    landmark: "Ridge Beacon",
    kind: "beacon",
  },
  solstice: {
    sectors: ["Valley Launch", "Red Earth Arch", "Plateau Return"],
    landmark: "Solstice Arch",
    kind: "arch",
  },
  cypress: {
    sectors: ["Estate Gate", "Stone Terrace", "Vineyard Esses"],
    landmark: "Cypress Gate",
    kind: "arch",
  },
};
export function sectorName(id: string, t: number) {
  const i = Math.min(2, Math.max(0, Math.floor((((t % 1) + 1) % 1) * 3)));
  return `S${i + 1} · ${ROUTE_IDENTITIES[id].sectors[i]}`;
}
