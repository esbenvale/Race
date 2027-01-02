export interface XZPoint {
  position: { x: number; z: number };
}
type Node = {
  index: number;
  axis: 0 | 1;
  left: Node | null;
  right: Node | null;
};
/** Exact nearest-neighbour index for the same every-third-sample coarse search.
 * Shared by all bikes/terrain queries; no per-query arrays or full-route scans. */
export class NearestIndex {
  private root: Node | null;
  visits = 0;
  constructor(private points: readonly XZPoint[]) {
    const build = (indices: number[], depth: number): Node | null => {
      if (!indices.length) return null;
      const axis = (depth % 2) as 0 | 1,
        key = axis ? "z" : "x";
      indices.sort(
        (a, b) => points[a].position[key] - points[b].position[key] || a - b,
      );
      const mid = indices.length >> 1;
      return {
        index: indices[mid],
        axis,
        left: build(indices.slice(0, mid), depth + 1),
        right: build(indices.slice(mid + 1), depth + 1),
      };
    };
    this.root = build(
      Array.from({ length: Math.ceil(points.length / 3) }, (_, i) => i * 3),
      0,
    );
  }
  nearest(x: number, z: number) {
    let best = Infinity,
      index = 0;
    this.visits = 0;
    const search = (node: Node | null) => {
      if (!node) return;
      this.visits++;
      const p = this.points[node.index].position,
        dx = x - p.x,
        dz = z - p.z,
        d = dx * dx + dz * dz;
      if (d < best || (d === best && node.index < index)) {
        best = d;
        index = node.index;
      }
      const delta = node.axis ? dz : dx;
      search(delta < 0 ? node.left : node.right);
      if (delta * delta <= best) search(delta < 0 ? node.right : node.left);
    };
    search(this.root);
    return index;
  }
}
