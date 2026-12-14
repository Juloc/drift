// The pass's garage: one row per car, in garage order. Plain data, read by every module that
// needs a figure of a car (fleet, dynamics, contact, exhaust, assembly, race).
//
// name      what the garage shows
// file      under game/: a packed json (packed: true, built by motors.js) or a glb (fleet.js)
// paint     colour of the paint shader (packed cars carry their own)
// mass      kg;  front: share of the weight on the front axle
// base, track, radius   metres. For a glb the loaded model's wheel nodes win (fit below);
//           these figures are what the model gives, for the tests and until it is loaded.
// power     kW;  peak: Nm;  final: final drive;  cylinders: for the sound
// gearbox   which of the two gear sets of dynamics.js;  fly: flywheel (default by mass)
// label     engine type in the telemetry;  engine: what the cutaway draws (inline, six, rotary, flat)
// voice, pitch   recorded engine of exhaust.js and its pitch
// size      [axle midpoint to front bumper, to rear bumper, half width at door height]
// exhaust   distance of the tail pipes behind the axle midpoint
// tuned     hand-set chassis figures of the two packed cars (the others derive theirs)
//
// licence   'by-nc' marks a model under CC BY-NC 4.0 (see nonCommercial below)
//
// The glb cars are drift conversions: mass, weight split, power and torque are game tuning,
// set from the real car by the factors of the R34 row (mass x0.974, power x1.544, torque x1.12).
// The one switch for the six models that may only be used non-commercially (licence: 'by-nc',
// docs/ASSETS.md): false takes them out of the garage and off the grid, and the game runs on the rest.
export const nonCommercial = true;

const all = [
  {
    key: 'ae-black',
    name: 'AE86 Black Limited',
    file: 'assets/cars/ae-black.json',
    packed: true,
    paint: 0,
    mass: 1010,
    front: 0.536,
    base: 2.389,
    track: 1.425,
    radius: 0.3115,
    power: 186,
    peak: 238,
    final: 4.32,
    cylinders: 4,
    gearbox: 0,
    fly: 0.195,
    label: 'R4',
    engine: 'inline',
    voice: 1,
    pitch: 1,
    size: [2.06, 2.15, 0.88],
    exhaust: 2.19,
    tuned: { height: 0.466, inertia: 1330, force: 7900, grip: 1.13, half: 0.867, length: 2.08 }
  },
  {
    key: 'bmw-m3',
    name: 'BMW M3 E96',
    file: 'assets/cars/bmw-m3.json',
    packed: true,
    paint: 0,
    mass: 1435,
    front: 0.513,
    base: 2.768,
    track: 1.681,
    radius: 0.319,
    power: 321,
    peak: 443,
    final: 3.76,
    cylinders: 8,
    gearbox: 1,
    fly: 0.294,
    label: 'V8',
    engine: 'inline',
    voice: 2,
    pitch: 0.88,
    size: [2.28, 2.47, 1.01],
    exhaust: 2.29,
    tuned: { height: 0.46, inertia: 2380, force: 12600, grip: 1.19, half: 1.018, length: 2.23 }
  },
  {
    key: 's13',
    name: 'Silvia S13',
    file: 'assets/cars/real/s13.glb',
    licence: 'by-nc',
    paint: 0xf6e6f4,
    mass: 1260,
    front: 0.53,
    base: 2.463,
    track: 1.461,
    radius: 0.299,
    power: 250,
    peak: 344,
    final: 4.08,
    cylinders: 4,
    gearbox: 0,
    label: 'R4',
    engine: 'inline',
    voice: 1,
    pitch: 0.88,
    size: [2.2, 2.27, 0.85],
    exhaust: 2.28
  },
  {
    key: 'r34',
    name: 'Skyline R34 GT-R',
    file: 'assets/cars/real/r34.glb',
    paint: 0x3371e3,
    mass: 1520,
    front: 0.56,
    base: 2.66,
    track: 1.419,
    radius: 0.324,
    power: 318,
    peak: 439,
    final: 3.8,
    cylinders: 6,
    gearbox: 1,
    label: 'R6',
    engine: 'six',
    voice: 2,
    pitch: 0.74,
    size: [2.25, 2.35, 0.89],
    exhaust: 2.39
  },
  {
    key: 'rx7',
    name: 'RX-7 FD',
    file: 'assets/cars/real/rx7.glb',
    paint: 0xff9634,
    mass: 1240,
    front: 0.5,
    base: 2.437,
    track: 1.457,
    radius: 0.326,
    power: 265,
    peak: 321,
    final: 4.1,
    cylinders: 4,
    gearbox: 0,
    label: '2R',
    engine: 'rotary',
    voice: 1,
    pitch: 1.06,
    size: [2.07, 2.23, 0.91],
    exhaust: 2.28
  },
  {
    key: 'mx5',
    name: 'MX-5 NA',
    file: 'assets/cars/real/mx5.glb',
    paint: 0xf33b61,
    mass: 965,
    front: 0.51,
    base: 2.315,
    track: 1.443,
    radius: 0.299,
    power: 164,
    peak: 217,
    final: 4.3,
    cylinders: 4,
    gearbox: 0,
    label: 'R4',
    engine: 'inline',
    voice: 1,
    pitch: 0.97,
    size: [1.95, 2.02, 0.87],
    exhaust: 1.97
  },
  {
    key: '180sx',
    name: '180SX',
    file: 'assets/cars/real/180sx.glb',
    licence: 'by-nc',
    paint: 0x5ac1bf,
    mass: 1260,
    front: 0.53,
    base: 2.477,
    track: 1.443,
    radius: 0.313,
    power: 250,
    peak: 344,
    final: 4.08,
    cylinders: 4,
    gearbox: 0,
    label: 'R4',
    engine: 'inline',
    voice: 1,
    pitch: 0.88,
    size: [2.21, 2.31, 0.85],
    exhaust: 2.32
  },
  {
    key: 'p930',
    name: '911 Turbo 930',
    file: 'assets/cars/real/p930.glb',
    paint: 0xcac0ff,
    mass: 1250,
    front: 0.405,
    base: 2.277,
    track: 1.442,
    radius: 0.318,
    power: 245,
    peak: 388,
    final: 3.75,
    cylinders: 6,
    gearbox: 0,
    label: 'B6',
    engine: 'flat',
    voice: 2,
    pitch: 0.69,
    size: [2.06, 2.23, 0.89],
    exhaust: 2.17
  },
  {
    key: 'sileighty',
    name: 'Sileighty',
    file: 'assets/cars/real/sileighty.glb',
    licence: 'by-nc',
    paint: 0xe3dbce,
    mass: 1260,
    front: 0.53,
    base: 2.454,
    track: 1.442,
    radius: 0.312,
    power: 250,
    peak: 344,
    final: 4.08,
    cylinders: 4,
    gearbox: 0,
    label: 'R4',
    engine: 'inline',
    voice: 1,
    pitch: 0.88,
    size: [2.19, 2.3, 0.85],
    exhaust: 2.31
  },
  {
    key: 'onevia',
    name: 'Onevia',
    file: 'assets/cars/real/onevia.glb',
    licence: 'by-nc',
    paint: 0xc0e465,
    mass: 1260,
    front: 0.53,
    base: 2.465,
    track: 1.454,
    radius: 0.299,
    power: 250,
    peak: 344,
    final: 4.08,
    cylinders: 4,
    gearbox: 0,
    label: 'R4',
    engine: 'inline',
    voice: 1,
    pitch: 0.88,
    size: [2.22, 2.27, 0.85],
    exhaust: 2.28
  },
  {
    // Real car: 2.3 l four, 1200 kg, 143 kW, 240 Nm.
    key: 'e30',
    name: 'BMW M3 E30',
    file: 'assets/cars/real/e30.glb',
    licence: 'by-nc',
    paint: 0xd9372f,
    mass: 1170,
    front: 0.52,
    base: 2.575,
    track: 1.453,
    radius: 0.304,
    power: 221,
    peak: 269,
    final: 4.15,
    cylinders: 4,
    gearbox: 0,
    label: 'R4',
    engine: 'inline',
    voice: 1,
    pitch: 0.93,
    size: [2.05, 2.3, 0.85],
    exhaust: 2.34
  },
  {
    // Real car: 3.0 l V6 behind the seats, 1370 kg, 201 kW, 284 Nm.
    key: 'nsx',
    name: 'Honda NSX',
    file: 'assets/cars/real/nsx.glb',
    paint: 0xf4cf3d,
    mass: 1335,
    front: 0.42,
    base: 2.525,
    track: 1.554,
    radius: 0.295,
    power: 310,
    peak: 318,
    final: 4.0,
    cylinders: 6,
    gearbox: 0,
    label: 'V6',
    engine: 'six',
    voice: 2,
    pitch: 0.8,
    size: [2.17, 2.23, 0.92],
    exhaust: 2.27
  },
  {
    // Real car: 3.0 l twin turbo V6, 1580 kg, 206 kW, 388 Nm.
    key: '300zx',
    name: 'Fairlady 300ZX Z32',
    file: 'assets/cars/real/300zx.glb',
    licence: 'by-nc',
    paint: 0x8e1f3c,
    mass: 1540,
    front: 0.55,
    base: 2.438,
    track: 1.535,
    radius: 0.321,
    power: 318,
    peak: 435,
    final: 3.7,
    cylinders: 6,
    gearbox: 1,
    label: 'V6',
    engine: 'six',
    voice: 2,
    pitch: 0.72,
    size: [2.15, 2.16, 0.93],
    exhaust: 2.17
  }
];

export const garage = (withNonCommercial) => all.filter((car) => withNonCommercial || car.licence !== 'by-nc');
export const cars = garage(nonCommercial);
// The bot cars on the grid: the first five of these that are in the garage. Light models only (the E30 is heavy).
export const opponents = ['s13', 'rx7', 'r34', 'mx5', 'p930', 'nsx']
  .map((key) => cars.findIndex((car) => car.key === key))
  .filter((index) => index >= 0)
  .slice(0, 5);

// Every field a row must have (the two packed cars also have fly and tuned).
export const fields = [
  'key',
  'name',
  'file',
  'paint',
  'mass',
  'front',
  'base',
  'track',
  'radius',
  'power',
  'peak',
  'final',
  'cylinders',
  'gearbox',
  'label',
  'engine',
  'voice',
  'pitch',
  'size',
  'exhaust'
];

const fitted = new Map();
// fleet.js hands over what it measured between the wheel nodes of a loaded glb.
export function fit(index, measured) {
  fitted.set(index, measured);
}
// Wheelbase, track and wheel radius of a car: the loaded model's, else the table's.
export function geometry(index) {
  const { base, track, radius } = fitted.get(index) || cars[index];
  return { base, track, radius };
}
