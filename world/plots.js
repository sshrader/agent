'use strict';
// What a realm can grow into. Each entry unlocks at a number of holders; workers then have to build it.
// work = worker-seconds to finish.
const KINDS = {
  house: { name: 'House', w: 3, d: 3, work: 200 },
  tower: { name: 'Watchtower', w: 2, d: 2, work: 320 },
  windmill: { name: 'Windmill', w: 3, d: 3, work: 500 },
  barracks: { name: 'Barracks', w: 5, d: 4, work: 700 },
  hall: { name: 'Great Hall', w: 5, d: 5, work: 900 },
  castle: { name: 'Castle', w: 7, d: 7, work: 2400 },
  statue: { name: 'Meme Monument', w: 4, d: 4, work: 3000 },
  road: { name: 'Road', work: 120 }
};
const AGES = [[0, 'Camp'], [15, 'Village'], [50, 'Town'], [150, 'Kingdom'], [350, 'Empire']];

// Sized for real coins: a few hundred holders is a hit, and 500 gets everything.
const houses = [1, 3, 5, 8, 12, 16, 20, 25, 30, 35, 40, 50, 60, 70, 80, 90, 100, 115, 130, 145, 160, 180, 200, 220, 250, 280, 320, 360, 420, 500];
const WANTED = [
  ['castle', 125], ['statue', 400], ['hall', 50], ['barracks', 30], ['windmill', 20], ['windmill', 75],
  ...[10, 25, 40, 60, 90, 140, 200, 300].map((n) => ['tower', n]),
  ...houses.map((n) => ['house', n])
];
const ROAD_RINGS = [[20, [2, 6, 10, 15, 22, 28]], [40, [35, 45, 65, 100, 150, 220]]];
// Saved building progress belongs to one layout. Change this number whenever the lists above or the island change.
const LAYOUT = 2;

module.exports = { KINDS, AGES, WANTED, ROAD_RINGS, LAYOUT };
