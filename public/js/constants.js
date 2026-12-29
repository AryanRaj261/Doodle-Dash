export const BASE_WIDTH = 800;

// Skribbl-style 24-color 2-row palette (12 bright/light top row, 12 dark bottom row)
export const COLORS = [
  '#ffffff', '#c1c1c1', '#ef130b', '#ff7100', '#ffe400', '#00cc00',
  '#00b2ff', '#231fd3', '#a300ba', '#df69a7', '#ffac8e', '#a0522d',
  '#000000', '#4c4c4c', '#740b07', '#c23800', '#e8a200', '#005510',
  '#00569e', '#0e0865', '#550069', '#a75574', '#e58e6e', '#63300d'
];

export const SIZES = [3, 7, 14, 24, 38];

export const AVATAR_COLORS = [
  '#ff5d8f', '#3a86ff', '#ff9f1c', '#2ecc71',
  '#6c5ce7', '#14b8a6', '#ef4444', '#8b5a2b'
];

export const REACTIONS = ['👍', '😂', '😮', '🔥', '❤️', '👏', '🤔', '🎨'];

export const AVATARS = [
  { id: 'cat',    name: 'Drama Cat',      bio: 'Shocked by every single doodle' },
  { id: 'pug',    name: 'Astro Pug',      bio: 'Zero gravity, 100% derp' },
  { id: 'frog',   name: 'DJ Frog',        bio: 'Dropping beats & wild guesses' },
  { id: 'dino',   name: 'Party Dino',     bio: 'Tiny arms, huge imagination' },
  { id: 'panda',  name: 'Sleepy Panda',   bio: 'Half asleep, still winning' },
  { id: 'duck',   name: 'Wizard Duck',    bio: 'Reads minds (sometimes)' },
  { id: 'octo',   name: 'Chef Octo',      bio: 'Eight arms, still draws stickmen' },
  { id: 'alien',  name: 'Disco Alien',    bio: 'Came to Earth for doodle night' },
  { id: 'bot',    name: 'Glitch Bot',     bio: 'Beep boop, is that a potato?' },
  { id: 'banana', name: 'Captain Banana', bio: 'Here to peel away the mystery' },
  { id: 'avo',    name: 'Cool Avocado',   bio: 'Extra guac, extra points' },
  { id: 'fox',    name: 'Painter Fox',    bio: 'Certified beret professional' }
];

export const AVATAR_IDS = AVATARS.map(a => a.id);

export const CATEGORY_LABELS = {
  all: 'All words (280)',
  animals: '🐾 Animals',
  food: '🍕 Food & Drinks',
  nature: '🌿 Nature & Weather',
  places: '🏰 Places',
  objects: '🎸 Everyday Objects',
  fantasy: '🐉 Fantasy & Sci-Fi',
  actions: '🏄 Actions & Sports'
};
