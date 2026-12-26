// Every scene by name, with the numbers that make it look as it does.
import type { Scene } from "../options";
import { falls } from "./falls";
import { facing, type Build } from "./kit";
import { rings, softRings } from "./rings";
import { globe, urchin } from "./spheres";
import { terrain } from "./terrain";
import { tunnel } from "./tunnel";

export const BUILDERS: Record<Scene, Build> = {
  funnel: rings(
    { kind: "funnel", rings: 36, dots: 530, spacing: 5.5, hue: 0, hueStep: 0, size: 0.95, wave: 0, ripple: 2.1, twist: 0, bow: 0.7, back: [0, 0, 0], stars: true },
    { axes: facing([-62.7, -76.7, 67.1], [-0.4, 1.1, -2.2]), fov: 75, need: 0.7, turn: 0.03 }
  ),
  lotus: rings(
    { kind: "bloom", rings: 22, dots: 1780, spacing: 5.5, hue: 0.333, hueStep: 0.1, size: 0.36, wave: 2.7, ripple: 0.08, twist: 0.78, bow: 0, back: [0, 0, 0], stars: false },
    // Straight up from underneath.
    { axes: { eye: [0, -131.8, 0], right: [0.084, 0, -0.996], up: [0.996, 0, 0.084], back: [0, -1, 0] }, fov: 75, need: 1, turn: 0 }
  ),
  beads: softRings(25, 84, { axes: facing([0, 82, 92], [0, -5, 0]), fov: 75, need: 0.85, turn: 0.04 }),
  urchin,
  hills: terrain,
  marble: globe,
  tunnel,
  embers: falls({ trails: 700, width: 1190, wall: 700, bend: 1, meander: 25, speed: 0.07, thick: 1.1, head: 0, colours: 2, roll: 0, aside: 0, fan: 0 }),
  // Calm and slow, the sides coming up with the music.
  night: falls({ trails: 420, width: 330, wall: 420, bend: 200, meander: 0, speed: 0.045, thick: 2.5, head: 0, colours: 0, roll: 0, aside: 0, fan: 1.3 }),
  // Quick and flashy.
  neon: falls({ trails: 495, width: 330, wall: 420, bend: 200, meander: 0, speed: 0.115, thick: 2.2, head: 2.8, colours: 1, roll: 0, aside: 0, fan: 1.3 }),
  cascade: falls({ trails: 700, width: 450, wall: 420, bend: 200, meander: 0, speed: -0.075, thick: 2.2, head: 2.0, colours: 3, roll: 0.36, aside: -0.12, fan: 1.1 }),
};
