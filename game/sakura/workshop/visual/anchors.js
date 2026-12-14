// Where the visible parts sit on each car: one row per car of cars.js, by its key. Plain data, no code.
// Everything is in the body's own measure, as fleet.js sets the model down: x to the right, y up, z to the tail,
// 0 on the ground between the axles, metres, at stock ride height. The rows were measured from the models'
// points (the body's outline at bumper, sill and lid height, the wheel openings) and then set by eye in the
// workshop; the models themselves are never changed.
//
//   wheel  radius;  width: the tyre's;  x: [front, rear] the hubs' distance from the middle;  z: [front, rear]
//   arch   x: [front, rear] where the wing stands over the wheel;  r: [front, rear] the opening's radius round the hub
//   body   half: half the body's width between the wheels
//   nose   [z of the bumper's front, y of its lower edge, half width at its corners, how far back the corners lie]
//   sill   [y of the lower edge, half width behind the front wheel, half width before the rear wheel]
//   tail   [z of the bumper's rear, y of its lower edge, half width]
//   deck   [z of the lid's rear edge, y there, half width, slope: metres the lid rises per metre towards the front]
//   pipe   the tail pipes: [x, y, z of the bumper's face there] each
//   own    what the model already has and the workshop therefore does not add:
//          wing (a rear wing: none of ours fits), duck (a lip on the lid: no second one), lip (a front lip),
//          wide (wide arches)
export const anchors = {
  'ae-black': {
    wheel: { radius: 0.311, width: 0.205, x: [0.713, 0.713], z: [-1.195, 1.195] },
    arch: { x: [0.838, 0.843], r: [0.362, 0.362] },
    body: { half: 0.84 },
    nose: [-2.059, 0.196, 0.736, 0.2],
    sill: [0.2, 0.806, 0.807],
    tail: [2.292, 0.24, 0.753],
    deck: [2.06, 0.95, 0.6, 0],
    pipe: [[-0.45, 0.2, 2.25]],
    own: { duck: true }
  },
  'bmw-m3': {
    wheel: { radius: 0.317, width: 0.245, x: [0.833, 0.834], z: [-1.384, 1.384] },
    arch: { x: [0.986, 1.005], r: [0.37, 0.375] },
    body: { half: 0.99 },
    nose: [-2.161, 0.146, 0.925, 0.3],
    sill: [0.15, 0.88, 0.942],
    tail: [2.421, 0.3, 0.745],
    deck: [2.3, 1.04, 0.7, 0],
    pipe: [[-0.3, 0.25, 2.38]],
    own: { wing: true, wide: true }
  },
  s13: {
    wheel: { radius: 0.299, width: 0.195, x: [0.731, 0.731], z: [-1.231, 1.231] },
    arch: { x: [0.84, 0.842], r: [0.379, 0.354] },
    body: { half: 0.837 },
    nose: [-2.2, 0.181, 0.772, 0.19],
    sill: [0.187, 0.826, 0.834],
    tail: [2.27, 0.202, 0.779],
    deck: [2.14, 0.865, 0.66, 0.04],
    pipe: [[-0.486, 0.231, 2.127]]
  },
  r34: {
    wheel: { radius: 0.324, width: 0.235, x: [0.709, 0.709], z: [-1.33, 1.33] },
    arch: { x: [0.886, 0.891], r: [0.372, 0.372] },
    body: { half: 0.885 },
    nose: [-2.254, 0.128, 0.797, 0.34],
    sill: [0.189, 0.885, 0.878],
    tail: [2.346, 0.238, 0.789],
    deck: [2.2, 1.0, 0.69, 0],
    pipe: [[-0.45, 0.278, 2.286]],
    own: { wing: true, lip: true }
  },
  rx7: {
    wheel: { radius: 0.326, width: 0.235, x: [0.728, 0.728], z: [-1.218, 1.218] },
    arch: { x: [0.888, 0.896], r: [0.361, 0.377] },
    body: { half: 0.876 },
    nose: [-2.046, 0.169, 0.85, 0.27],
    sill: [0.203, 0.884, 0.899],
    tail: [2.225, 0.267, 0.805],
    deck: [2.1, 1.0, 0.64, 0],
    pipe: [[-0.45, 0.307, 2.165]],
    own: { wing: true }
  },
  mx5: {
    wheel: { radius: 0.299, width: 0.212, x: [0.721, 0.721], z: [-1.157, 1.157] },
    arch: { x: [0.853, 0.851], r: [0.328, 0.333] },
    body: { half: 0.842 },
    nose: [-1.953, 0.212, 0.757, 0.34],
    sill: [0.22, 0.812, 0.822],
    tail: [2.017, 0.262, 0.747],
    deck: [1.93, 0.829, 0.55, 0.09],
    pipe: [[-0.45, 0.302, 1.957]]
  },
  '180sx': {
    wheel: { radius: 0.313, width: 0.2, x: [0.721, 0.721], z: [-1.238, 1.238] },
    arch: { x: [0.838, 0.845], r: [0.379, 0.362] },
    body: { half: 0.84 },
    nose: [-2.207, 0.183, 0.715, 0.19],
    sill: [0.205, 0.83, 0.838],
    tail: [2.313, 0.25, 0.794],
    deck: [2.17, 0.934, 0.6, 0.09],
    pipe: [[-0.486, 0.281, 2.212]]
  },
  p930: {
    wheel: { radius: 0.318, width: 0.235, x: [0.714, 0.728], z: [-1.139, 1.139] },
    arch: { x: [0.854, 0.883], r: [0.35, 0.348] },
    body: { half: 0.806 },
    nose: [-2.06, 0.154, 0.822, 0.4],
    sill: [0.205, 0.814, 0.869],
    tail: [2.231, 0.28, 0.763],
    deck: [2.2, 0.983, 0.63, 0],
    pipe: [[-0.45, 0.32, 2.171]],
    own: { wing: true }
  },
  sileighty: {
    wheel: { radius: 0.312, width: 0.2, x: [0.721, 0.721], z: [-1.227, 1.227] },
    arch: { x: [0.837, 0.845], r: [0.383, 0.362] },
    body: { half: 0.839 },
    nose: [-2.189, 0.197, 0.769, 0.19],
    sill: [0.203, 0.827, 0.838],
    tail: [2.301, 0.249, 0.793],
    deck: [2.16, 0.933, 0.6, 0.09],
    pipe: [[-0.486, 0.281, 2.2]]
  },
  onevia: {
    wheel: { radius: 0.299, width: 0.195, x: [0.723, 0.731], z: [-1.232, 1.232] },
    arch: { x: [0.834, 0.842], r: [0.379, 0.355] },
    body: { half: 0.838 },
    nose: [-2.217, 0.153, 0.711, 0.19],
    sill: [0.169, 0.824, 0.832],
    tail: [2.273, 0.202, 0.78],
    deck: [2.14, 0.866, 0.66, 0.04],
    pipe: [[-0.486, 0.232, 2.129]]
  },
  e30: {
    wheel: { radius: 0.304, width: 0.216, x: [0.733, 0.721], z: [-1.287, 1.287] },
    arch: { x: [0.837, 0.849], r: [0.316, 0.31] },
    body: { half: 0.824 },
    nose: [-2.047, 0.139, 0.82, 0.27],
    sill: [0.132, 0.817, 0.822],
    tail: [2.295, 0.201, 0.813],
    deck: [2.2, 1.004, 0.62, 0],
    pipe: [[-0.45, 0.241, 2.235]],
    own: { wing: true }
  },
  nsx: {
    wheel: { radius: 0.295, width: 0.224, x: [0.777, 0.777], z: [-1.263, 1.263] },
    arch: { x: [0.913, 0.903], r: [0.32, 0.343] },
    body: { half: 0.904 },
    nose: [-2.172, 0.111, 0.799, 0.27],
    sill: [0.144, 0.904, 0.9],
    tail: [2.232, 0.173, 0.832],
    deck: [2.13, 0.918, 0.68, 0],
    pipe: [[-0.45, 0.213, 2.172]],
    own: { wing: true }
  },
  '300zx': {
    wheel: { radius: 0.321, width: 0.235, x: [0.761, 0.774], z: [-1.219, 1.219] },
    arch: { x: [0.912, 0.924], r: [0.334, 0.353] },
    body: { half: 0.909 },
    nose: [-2.14, 0.136, 0.782, 0.27],
    sill: [0.167, 0.894, 0.898],
    tail: [2.157, 0.222, 0.857],
    deck: [2.07, 1.0, 0.65, 0],
    pipe: [[-0.45, 0.262, 2.097]]
  }
};

// Does this car's model already have what a part's look would add? (Then the workshop does not fit it.)
export function has(key, look) {
  const own = anchors[key]?.own;
  if (!own || !look) return false;
  return !!((look.wing && (own.wing || (look.wing === 'duck' && own.duck))) || (look.lip && own.lip) || (look.wide && own.wide));
}
