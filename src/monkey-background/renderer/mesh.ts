// Four authored 4x4 Hermite layouts. Keep the perimeter fixed, and move the
// interior anchors through broad ribbon, cove, diagonal and fan compositions.
// References and timing: docs/mesh-gradient.md. No runtime randomness.
export const SIZE = 4;
// The surface is rasterized into a bounded 768px target. 32 samples per
// Hermite cell are enough for smooth contours there and halve vertex work.
const STEPS = 32;
export const SIDE = (SIZE - 1) * STEPS + 1;
export const DURATION = 8;
export const layouts = [
  [[0.22, 0.29], [0.62, 0.20], [0.39, 0.76], [0.78, 0.63]], // Ribbon
  [[0.36, 0.20], [0.76, 0.39], [0.23, 0.62], [0.61, 0.79]], // Cove
  [[0.23, 0.38], [0.60, 0.25], [0.39, 0.73], [0.77, 0.59]], // Diagonal
  [[0.39, 0.28], [0.75, 0.25], [0.23, 0.70], [0.61, 0.76]], // Fan
] as const;

// Interior tangent direction/length controls the bend and width of each ribbon,
// rather than deriving every curve from anchor position alone.
export const tangents = [
  [[-0.35, 0.30, 1.20, 0.55], [0.30, -0.40, 0.70, 1.15], [0.40, -0.30, 0.65, 1.10], [-0.30, 0.35, 1.25, 0.60]],
  [[0.30, -0.35, 0.70, 1.20], [-0.40, 0.25, 1.15, 0.60], [-0.25, 0.40, 1.20, 0.65], [0.35, -0.30, 0.60, 1.20]],
  [[-0.30, 0.40, 1.25, 0.65], [0.35, -0.25, 0.65, 1.20], [0.25, -0.35, 0.75, 1.15], [-0.40, 0.30, 1.15, 0.65]],
  [[0.35, -0.30, 0.65, 1.20], [-0.25, 0.35, 1.20, 0.70], [-0.35, 0.25, 1.15, 0.60], [0.30, -0.40, 0.70, 1.25]],
] as const;

/** Immutable grid topology; the production vertex shader derives UVs from IDs. */
export const triangles = (side = SIDE) => {
  const indices = new Uint16Array((side - 1) * (side - 1) * 6);
  // Nearby triangles reuse transformed vertices in the GPU's small cache.
  // Full-width rows evicted most of the next row before it was drawn.
  // The geometry/winding stays identical; higher-u tiles are drawn first so
  // the existing depth test can also reject hidden parts of a local fold.
  let offset = 0;
  for (let right = side - 1; right > 0; right -= 8) {
    for (let top = 0; top < side - 1; top += 8) {
      for (let y = top; y < Math.min(top + 8, side - 1); y++) {
        for (let x = right - 1; x >= Math.max(0, right - 8); x--) {
          const p = y * side + x;
          indices.set([p, p + 1, p + side, p + 1, p + side + 1, p + side], offset);
          offset += 6;
        }
      }
    }
  }
  return indices;
};

export type Color = [number, number, number];

export const palette = (input: Color[]): Float32Array => {
  const colors = input.length ? input : [[0.30, 0.16, 0.43], [0.67, 0.31, 0.40], [0.13, 0.25, 0.40], [0.24, 0.15, 0.35]] as Color[];
  // Keep the no-artwork fallback broad when the geometric grid is refined.
  const data = new Float32Array(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++) {
    const v = y / (SIZE - 1);
    for (let x = 0; x < SIZE; x++) {
      const u = x / (SIZE - 1);
      for (let c = 0; c < 3; c++) {
        const top = colors[0][c] * (1 - u) + colors[1 % colors.length][c] * u;
        const bottom = colors[2 % colors.length][c] * (1 - u) + colors[3 % colors.length][c] * u;
        data[(y * SIZE + x) * 3 + c] = top * (1 - v) + bottom * v;
      }
    }
  }
  return data;
};
