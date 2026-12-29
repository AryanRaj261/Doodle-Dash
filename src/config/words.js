'use strict';

const WORD_PACKS = {
  animals: [
    'cat', 'dog', 'fish', 'elephant', 'giraffe', 'penguin', 'snake', 'spider', 'butterfly', 'octopus',
    'lion', 'monkey', 'rabbit', 'turtle', 'shark', 'whale', 'owl', 'frog', 'horse', 'dinosaur',
    'kangaroo', 'flamingo', 'crocodile', 'dolphin', 'hedgehog', 'jellyfish', 'koala', 'peacock', 'raccoon', 'squirrel',
    'panda', 'crab', 'snail', 'bee', 'parrot', 'camel', 'zebra', 'bat', 'lobster', 'seahorse'
  ],
  food: [
    'apple', 'banana', 'pizza', 'burger', 'ice cream', 'cupcake', 'donut', 'carrot', 'cheese', 'cookie',
    'grapes', 'cherry', 'pineapple', 'pumpkin', 'sandwich', 'hot dog', 'pancake', 'taco', 'sushi', 'popcorn',
    'watermelon', 'avocado', 'croissant', 'pretzel', 'spaghetti', 'waffle', 'lollipop', 'milkshake', 'strawberry', 'chocolate',
    'broccoli', 'french fries', 'birthday cake', 'fried egg', 'ramen', 'burrito', 'muffin'
  ],
  nature: [
    'sun', 'moon', 'star', 'cloud', 'rainbow', 'lightning', 'snowman', 'volcano', 'mountain', 'island',
    'tree', 'flower', 'cactus', 'mushroom', 'leaf', 'palm tree', 'waterfall', 'tornado', 'campfire', 'snowflake',
    'ocean', 'desert', 'forest', 'comet', 'eclipse', 'sunrise', 'coral reef', 'acorn', 'bamboo', 'sunflower',
    'glacier', 'geyser', 'meteor', 'cave', 'pond'
  ],
  places: [
    'house', 'castle', 'bridge', 'tower', 'tent', 'lighthouse', 'igloo', 'pyramid', 'windmill', 'church',
    'swimming pool', 'beach', 'sandcastle', 'amusement park', 'treehouse', 'space station', 'library', 'stadium',
    'bakery', 'museum', 'hospital', 'airport', 'train station', 'farm', 'zoo', 'aquarium', 'cinema', 'skyscraper',
    'pirate ship', 'haunted house', 'greenhouse', 'circus'
  ],
  objects: [
    'car', 'bicycle', 'airplane', 'rocket', 'train', 'boat', 'helicopter', 'bus', 'tractor', 'submarine',
    'guitar', 'piano', 'drum', 'trumpet', 'violin', 'microphone', 'headphones', 'camera', 'television', 'computer',
    'phone', 'clock', 'lamp', 'chair', 'table', 'bed', 'door', 'window', 'key', 'umbrella',
    'glasses', 'hat', 'shoe', 'sock', 'shirt', 'crown', 'ring', 'backpack', 'scissors', 'pencil',
    'book', 'ladder', 'hammer', 'candle', 'balloon', 'kite', 'gift', 'trophy', 'medal', 'skateboard',
    'toothbrush', 'bathtub', 'toilet', 'fridge', 'oven', 'teapot', 'spoon', 'fork', 'map', 'compass',
    'anchor', 'bell', 'magnet', 'battery', 'light bulb', 'paint brush', 'envelope', 'calendar', 'telescope', 'hourglass',
    'parachute', 'boomerang', 'roller skates', 'magnifying glass', 'binoculars', 'treasure chest'
  ],
  fantasy: [
    'robot', 'ghost', 'dragon', 'pirate', 'wizard', 'mermaid', 'alien', 'astronaut', 'superhero', 'vampire',
    'unicorn', 'zombie', 'ninja', 'fairy', 'genie', 'werewolf', 'centaur', 'phoenix', 'mummy', 'goblin',
    'magic wand', 'crystal ball', 'flying saucer', 'time machine', 'potion', 'knight', 'king', 'witch', 'cyborg', 'kraken'
  ],
  actions: [
    'swimming', 'surfing', 'dancing', 'juggling', 'fishing', 'camping', 'skiing', 'bowling', 'climbing', 'cooking',
    'painting', 'singing', 'sleeping', 'sneezing', 'skateboarding', 'cycling', 'gardening', 'boxing', 'karate', 'yoga',
    'diving', 'sailing', 'hiking', 'reading', 'photography', 'skydiving', 'ice skating', 'archery', 'rowing', 'baking'
  ]
};

for (const key of Object.keys(WORD_PACKS)) {
  WORD_PACKS[key] = Array.from(new Set(WORD_PACKS[key]));
}

const CATEGORIES = ['all', ...Object.keys(WORD_PACKS)];
const WORDS = Array.from(new Set(Object.values(WORD_PACKS).flat()));

module.exports = { WORD_PACKS, CATEGORIES, WORDS };
