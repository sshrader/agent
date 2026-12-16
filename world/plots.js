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
const AGES = [[0, 'Camp'], [25, 'Village'], [100, 'Town'], [250, 'Kingdom'], [500, 'Empire']];

const houses = [1, 3, 5, 8, 12, 16, 20, 25, 30, 36, 42, 50, 58, 66, 75, 85, 95, 110, 130, 150, 175, 200, 230, 270, 320, 380, 450, 550, 700, 900];
const WANTED = [
  ['castle', 250], ['statue', 500], ['hall', 100], ['barracks', 60], ['windmill', 40], ['windmill', 160],
  ...[20, 45, 80, 120, 190, 280, 400, 600].map((n) => ['tower', n]),
  ...houses.map((n) => ['house', n])
];
const ROAD_RINGS = [[14, [10, 15, 22, 28, 34, 40]], [27, [55, 70, 90, 105, 140, 180]]];

module.exports = { KINDS, AGES, WANTED, ROAD_RINGS };
