// Block definitions (shared by client + server)
export const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, COBBLE: 4, PLANKS: 5, LOG: 6, LEAVES: 7, SAND: 8,
  OBSIDIAN: 9, BEDROCK: 10, STONEBRICK: 11, WOOL_W: 12, WOOL_R: 13, WOOL_B: 14, GLASS: 15,
  ENDSTONE: 16, NETHERRACK: 17, QUARTZ: 18, GOLD: 19, SANDSTONE: 20, WOOL_K: 21, WOOL_Y: 22, WOOL_G: 23, WATER: 24, SNOW: 25,
};
// tex: [top, bottom, side] or a single name. hard = hardness (-1 unbreakable)
export const BLOCKS = [
  null,
  { name: 'Grasblock', tex: ['grass_top', 'dirt', 'grass_side'], hard: 0.6 },
  { name: 'Erde', tex: 'dirt', hard: 0.5 },
  { name: 'Stein', tex: 'stone', hard: 1.5 },
  { name: 'Bruchstein', tex: 'cobble', hard: 2 },
  { name: 'Holzbretter', tex: 'planks', hard: 2 },
  { name: 'Eichenstamm', tex: ['log_top', 'log_top', 'log_side'], hard: 2 },
  { name: 'Eichenlaub', tex: 'leaves', hard: 0.2, transparent: true },
  { name: 'Sand', tex: 'sand', hard: 0.5 },
  { name: 'Obsidian', tex: 'obsidian', hard: 50 },
  { name: 'Grundgestein', tex: 'bedrock', hard: -1 },
  { name: 'Steinziegel', tex: 'stonebrick', hard: 1.5 },
  { name: 'Weisse Wolle', tex: 'wool_w', hard: 0.8 },
  { name: 'Rote Wolle', tex: 'wool_r', hard: 0.8 },
  { name: 'Blaue Wolle', tex: 'wool_b', hard: 0.8 },
  { name: 'Glas', tex: 'glass', hard: 0.3, transparent: true },
  { name: 'Endstein', tex: 'endstone', hard: 3 },
  { name: 'Netherrack', tex: 'netherrack', hard: 0.4 },
  { name: 'Quarzblock', tex: ['quartz_top', 'quartz_top', 'quartz_side'], hard: 0.8 },
  { name: 'Goldblock', tex: 'gold', hard: 3 },
  { name: 'Sandstein', tex: ['sandstone_top', 'sandstone_top', 'sandstone'], hard: 0.8 },
  { name: 'Schwarze Wolle', tex: 'wool_k', hard: 0.8 },
  { name: 'Gelbe Wolle', tex: 'wool_y', hard: 0.8 },
  { name: 'Gruene Wolle', tex: 'wool_g', hard: 0.8 },
  { name: 'Wasser', tex: 'water', hard: -1, transparent: true, fluid: true },
  { name: 'Schnee', tex: 'snow', hard: 0.3 },
];
export const isSolid = (id) => id !== 0 && id !== B.WATER;
export const isTransparent = (id) => id === 0 || !!(BLOCKS[id] && BLOCKS[id].transparent);
// seconds to break (hold LMB), roughly "fast enchanted pickaxe" feel
export function breakTime(id) {
  const b = BLOCKS[id];
  if (!b || b.hard < 0) return Infinity;
  return Math.min(2.5, Math.max(0.18, b.hard * 0.3));
}
