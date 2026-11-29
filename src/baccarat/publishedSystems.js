// Count tags by point value, index 0 = tens and faces, 1 = ace, 2-9 = pips.
// A positive tag means the bet gets better when that card leaves the shoe.
//                                     T   A   2   3   4   5   6   7   8   9
export const PUBLISHED_SYSTEMS = [
  { bet: 'fortune7', id: 'fortune7-jacobson', name: 'Jacobson level 2', tags: [0, 0, 0, 0, -1, -1, -1, -1, 2, 2] },
  { bet: 'fortune7', id: 'fortune7-level3', name: 'Level 3 (8 heavy)', tags: [0, 0, 0, 0, -1, -1, -1, -2, 3, 2] },
  { bet: 'golden8', id: 'golden8-jacobson', name: 'Jacobson level 4', tags: [1, 1, 1, -2, -2, -2, -1, -1, -2, 4] },
  { bet: 'heavenly9', id: 'heavenly9-jacobson', name: 'Jacobson level 2', tags: [1, 1, 1, 0, -1, -1, -1, -1, 0, -2] },
  { bet: 'blazing7', id: 'blazing7-jacobson', name: 'Jacobson level 6', tags: [1, 1, 0, -1, -1, -1, 0, -6, 2, 2] },
  { bet: 'coverAll', id: 'coverAll-standard', name: 'Standard level 2', tags: [1, 1, 0, 0, -1, -1, -1, -2, 0, 0] },
];
