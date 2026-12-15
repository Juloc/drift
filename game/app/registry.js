// The game's small registry (GAME-07). A feature (practice, the meeting place, the built places, ...) joins the game from its own module: it calls
// feature() when the module is loaded, and the main file (app.js) never names it. The modes and their menu entries have their own list (sim/modes.js);
// here are the moments a feature is called at, and the steps of a frame it may add to.
//
// feature(name, { attach, join, open })   the three moments, each called with the game (the object app.js hands out):
//   attach  before the first frame: build the place, register the mode
//   join    after the first frame is asked for: the panels and the devices (lobby, menu, controller, second player)
//   open    last: what a link asks for (a place, a room)
// on(step, fn) / run(step, ...args)       a named step of the frame or of the physics: 'drive' (the controls of the player's car, once per physics
//                                         step), 'shot' (after the camera of a picture is set)
//                                         'picture' (the whole picture drawn by a feature in place of the one)
// ask(step, ...args)                      a question to the features: true when one of the functions added to the step says so
//                                         ('two': does a feature draw the picture itself? 'sees': is this car near a second player?)
// app/features.js is the list of the features' modules: a new feature is one line there and one file.
const features = [],
  steps = new Map();

export function feature(name, moments = {}) {
  if (features.some((f) => f.name === name)) throw new Error('feature twice: ' + name);
  features.push({ name, ...moments });
}
export function boot(moment, game) {
  for (const f of features) f[moment]?.(game);
}
export function on(step, fn) {
  if (!steps.has(step)) steps.set(step, []);
  steps.get(step).push(fn);
}
export function run(step, ...args) {
  const list = steps.get(step);
  if (list) for (const fn of list) fn(...args);
}
export function ask(step, ...args) {
  const list = steps.get(step);
  return !!list && list.some((fn) => fn(...args));
}
export const names = () => features.map((f) => f.name);
