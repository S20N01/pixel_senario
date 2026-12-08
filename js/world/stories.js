// Story data and hit testing. Coordinates are in art pixels (1672 x 941).
export const STORIES = [
  // in rail order
  {
    id: 'oak',
    n: '01',
    label: 'The Oak',
    name: 'The old oak',
    layer: 6,
    hit: [
      [0, 0, 560, 175],
      [0, 175, 200, 130],
      [0, 305, 95, 380],
    ],
    focus: { x: 235, y: 165, zoom: 1.7, r: 260 },
    evening: {
      title: 'The Old Oak',
      poem: 'Her roots keep every memory the tide forgot, and she lets the wind take her leaves, one by one, like letters she never meant to keep.',
    },
    night: {
      title: 'The Oak Keeps Watch',
      poem: 'In the dark she is only a shape against the stars, holding the whole sky in her branches as if it might fall.',
    },
  },
  {
    id: 'house',
    n: '02',
    label: 'Hearth',
    name: 'The cottage',
    layer: 5,
    hit: [[95, 290, 420, 330]],
    focus: { x: 300, y: 470, zoom: 1.9, r: 200 },
    evening: {
      title: 'Hearthlight Cottage',
      poem: 'Every window glows like a held breath. Someone is always waiting here, even when no one is.',
    },
    night: {
      title: 'The Waiting Window',
      poem: 'A candle burns upstairs until the boat comes in. Only when his footsteps reach the door does the house close its eyes.',
    },
  },
  {
    id: 'lighthouse',
    n: '03',
    label: 'Beacon',
    name: 'The lighthouse',
    layer: 4,
    hit: [[622, 118, 128, 360]],
    focus: { x: 688, y: 300, zoom: 2.0, r: 170 },
    evening: {
      title: 'The Keeper’s Lantern',
      poem: 'I have burned through a thousand nights so no stranger’s boat would have to learn the dark alone.',
    },
    night: {
      title: 'The Keeper’s Watch',
      poem: 'Now the sea forgets where it ends. I turn, and turn, and keep turning, a promise said over and over until someone believes it.',
    },
  },
  {
    id: 'boat',
    n: '04',
    label: 'Sail',
    name: 'The sailboat',
    layer: 3,
    hit: null,
    rel: { hit: [-88, -137, 150, 165], focus: [-15, -45] }, // the boat moves: both are relative to its pivot
    focus: { x: 1335, y: 570, zoom: 2.3, r: 120 },
    evening: {
      title: 'The Little Sail',
      poem: 'Between the sun and the tide, a small boat carries a quiet heart toward a horizon that keeps its own counsel.',
    },
    night: {
      title: 'The Way Home',
      poem: 'When the lamps come on he sails for the pier and carries his lantern home. The little boat waits there empty until first light calls him back to the sea.',
    },
  },
  {
    id: 'castle',
    n: '05',
    label: 'Citadel',
    name: 'The distant castle',
    layer: 2,
    hit: [[1290, 136, 300, 180]],
    focus: { x: 1440, y: 230, zoom: 2.2, r: 150 },
    evening: { title: 'The Far Citadel', poem: 'The mist wears its towers like a crown no one remembers giving.' },
    night: {
      title: 'The Sleeping Citadel',
      poem: 'Even kings must dream. When the towers put out their lamps, only the mist keeps watch at the gate.',
    },
  },
  {
    id: 'sun',
    n: '06',
    label: 'Last Light',
    name: 'The setting sun',
    nightName: 'The moon',
    layer: 0,
    hit: null,
    /* dynamic, see celestial() */ focus: { x: 1133, y: 300, zoom: 1.8, r: 160 },
    evening: {
      title: 'The Last Gold',
      poem: 'Day does not end. It folds itself into the water and promises to return.',
    },
    night: {
      title: 'The Silver Road',
      poem: 'The moon lays a road across the water that no one has ever walked, and every night it lays it again.',
    },
  },
  {
    id: 'dock',
    n: '07',
    label: 'The Pier',
    name: 'The wooden pier',
    layer: 5,
    hit: [[829, 770, 280, 130]],
    focus: { x: 965, y: 830, zoom: 2.0, r: 160 },
    evening: {
      title: 'The Waiting Pier',
      poem: 'Planks worn smooth by every goodbye, and by every voice that called someone home.',
    },
    night: {
      title: 'The Night Pier',
      poem: 'The tide talks to the posts in a voice older than names. The lantern listens. The planks remember every step.',
    },
  },
];

export const HIT_ORDER = ['oak', 'house', 'dock', 'lighthouse', 'boat', 'castle', 'sun']; // front to back

export function byId(id) {
  return STORIES.find((s) => s.id === id);
}

export function variantOf(day) {
  return day && day.night > 0.55 ? 'night' : 'evening';
}

// Subject of story 06: the moon at night, the sun by day, the horizon in between.
export function celestial(day) {
  if (day && day.moon.vis > 0.25) return { x: day.moon.x, y: day.moon.y, r: 34, kind: 'moon' };
  if (day && day.sun.vis > 0.25) return { x: day.sun.x, y: day.sun.y, r: 55, kind: 'sun' };
  return { x: 1133, y: 330, r: 60, kind: 'horizon' };
}

export function displayName(s, day) {
  return s.id === 'sun' && day && celestial(day).kind === 'moon' ? s.nightName : s.name;
}

// Story under an art-space point. shift(layer) -> {x, y} parallax shift of that layer in art px.
// boat: the boat's pivot {x, y} in art px (or null), since its hit box travels with it.
export function storyAt(x, y, day, shift, boat) {
  for (const id of HIT_ORDER) {
    const s = byId(id),
      d = shift(s.layer);
    let rects = s.hit;
    if (id === 'sun') {
      const c = celestial(day);
      rects = [[c.x - c.r, c.y - c.r, 2 * c.r, 2 * c.r]];
    } else if (id === 'boat')
      rects = boat ? [[boat.x + s.rel.hit[0], boat.y + s.rel.hit[1], s.rel.hit[2], s.rel.hit[3]]] : [];
    for (const [rx, ry, rw, rh] of rects) {
      if (x >= rx + d.x && x < rx + d.x + rw && y >= ry + d.y && y < ry + d.y + rh) return s;
    }
  }
  return null;
}
