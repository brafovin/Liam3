import { B, BLOCKS } from './blocks.js';
// t = type. d18/d19 = attack damage in 1.8 / 1.9 combat. spd = 1.9 attack speed.
export const ITEMS = {
  diamond_sword: { n: 'Diamantschwert', t: 'weapon', d18: 7, d19: 7, spd: 1.6, stack: 1 },
  iron_sword: { n: 'Eisenschwert', t: 'weapon', d18: 6, d19: 6, spd: 1.6, stack: 1 },
  diamond_axe: { n: 'Diamantaxt', t: 'weapon', d18: 6, d19: 9, spd: 1.0, stack: 1 },
  bow: { n: 'Bogen', t: 'bow', stack: 1 },
  arrow: { n: 'Pfeil', t: 'ammo', stack: 64 },
  gapple: { n: 'Goldener Apfel', t: 'food', food: 4, stack: 64 },
  pot_health: { n: 'Wurftrank der Heilung II', t: 'pot', stack: 1 },
  pot_speed: { n: 'Wurftrank der Geschwindigkeit II', t: 'pot', stack: 1 },
  pearl: { n: 'Enderperle', t: 'pearl', stack: 16 },
  crystal: { n: 'Endkristall', t: 'crystal', stack: 64 },
  totem: { n: 'Totem der Unsterblichkeit', t: 'totem', stack: 1 },
};
for (const k of Object.keys(B)) {
  if (k === 'AIR' || k === 'WATER') continue;
  const id = B[k];
  ITEMS['blk_' + id] = { n: BLOCKS[id].name, t: 'block', b: id, stack: 64 };
}
export const blockItem = (id) => 'blk_' + id;
export const item = (id) => ITEMS[id];
