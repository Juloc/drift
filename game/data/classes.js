// The performance classes of the cars, slowest first: the index a class starts at (sim/performance.js works the index out).
// The steps are the ones of the career's rating (data/career.json `classes`; a test keeps both the same), so there is one scale in the game.
export const classes = [
  { id: 'D', from: 0 },
  { id: 'C', from: 400 },
  { id: 'B', from: 500 },
  { id: 'A', from: 600 },
  { id: 'S', from: 700 }
];
// Two points for every kW per tonne, at the grip of the stock road tyres (g); more or less grip counts in proportion.
export const scale = { perTonne: 2, grip: 1.16 };
