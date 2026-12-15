import { B } from './blocks.js';
import { blockItem } from './items.js';

const S = (id, n = 1) => ({ id, n });
function emptyInv() { return new Array(36).fill(null); }
function fill(inv, from, it) { for (let i = from; i < 36; i++) if (!inv[i]) inv[i] = { ...it }; }

// armor: pts (armor points), tough, epf (enchant protection factor), mat (visual), blastEpf
export const ARMORS = {
  none: { pts: 0, tough: 0, epf: 0, mat: null },
  leather: { pts: 7, tough: 0, epf: 0, mat: 'leather' },
  iron: { pts: 15, tough: 0, epf: 4, mat: 'iron' },
  diamond: { pts: 20, tough: 8, epf: 0, mat: 'diamond' },
  diamondP: { pts: 20, tough: 8, epf: 16, mat: 'diamond', blast: 16 },
  mixed: { pts: 17, tough: 4, epf: 8, mat: 'iron' },
};

export const MODES = {
  nodebuff: {
    id: 'nodebuff', name: 'NoDebuff', icon: 'pot_health', desc: 'Diamant-Rüstung, Heiltränke & Enderperlen. Heile dich schneller als dein Gegner schlägt.',
    rounds: 3, cooldown: false, build: false, regen: false, hitDelay: 10, armor: 'diamondP', sharp: 2, fall: true,
    maps: ['sky_isles', 'floating_ruins'],
    kit() {
      const i = emptyInv();
      i[0] = S('diamond_sword'); i[1] = S('pearl', 16); i[2] = S('pot_speed'); i[3] = S('pot_speed');
      for (let k = 4; k < 9; k++) i[k] = S('pot_health');
      fill(i, 9, S('pot_health'));
      return i;
    },
  },
  sword: {
    id: 'sword', name: 'Sword PvP', icon: 'diamond_sword', desc: 'Reines Schwert-Duell mit 1.9-Angriffsleiste (Cooldown) und goldenen Äpfeln.',
    rounds: 5, cooldown: true, build: false, regen: true, hitDelay: 10, armor: 'diamond', sharp: 0, fall: true,
    maps: ['sky_arena', 'nether_bridge'],
    kit() { const i = emptyInv(); i[0] = S('diamond_sword'); i[1] = S('gapple', 4); i[2] = S('bow'); i[3] = S('arrow', 16); return i; },
  },
  axe: {
    id: 'axe', name: 'Axe PvP', icon: 'diamond_axe', desc: 'Diamantaxt: langsam, aber brutal (9 Schaden). Timing ist alles.',
    rounds: 5, cooldown: true, build: false, regen: true, hitDelay: 10, armor: 'iron', sharp: 0, fall: true,
    maps: ['mesa_plateau', 'ruins'],
    kit() { const i = emptyInv(); i[0] = S('diamond_axe'); i[1] = S('diamond_sword'); i[2] = S('gapple', 4); return i; },
  },
  crystal: {
    id: 'crystal', name: 'Crystal PvP', icon: 'crystal', desc: 'Endkristalle auf Obsidian, Totems der Unsterblichkeit. Explosiv!',
    rounds: 3, cooldown: false, build: true, regen: false, hitDelay: 10, armor: 'diamondP', sharp: 2, fall: true,
    maps: ['end_platform', 'obsidian_pillars'],
    kit() {
      const i = emptyInv();
      i[0] = S('diamond_sword'); i[1] = S(blockItem(B.OBSIDIAN), 64); i[2] = S('crystal', 64); i[3] = S('gapple', 8);
      i[4] = S('pearl', 8); i[5] = S('totem'); i[6] = S('totem'); i[7] = S('totem');
      i[9] = S(blockItem(B.OBSIDIAN), 64); i[10] = S('crystal', 64); i[11] = S('totem');
      return i;
    },
  },
  builduhc: {
    id: 'builduhc', name: 'BuildUHC', icon: 'gapple', desc: 'Bauen, Bridgen, Bogen & goldene Äpfel. Kein natürliches Heilen!',
    rounds: 3, cooldown: false, build: true, regen: false, hitDelay: 10, armor: 'mixed', sharp: 1, fall: true,
    maps: ['uhc_meadow', 'uhc_forest'],
    kit() {
      const i = emptyInv();
      i[0] = S('diamond_sword'); i[1] = S('bow'); i[2] = S('gapple', 6); i[3] = S(blockItem(B.PLANKS), 64);
      i[4] = S(blockItem(B.COBBLE), 64); i[5] = S(blockItem(B.COBBLE), 64); i[6] = S('arrow', 32);
      i[7] = S(blockItem(B.PLANKS), 64); i[9] = S(blockItem(B.COBBLE), 64); i[10] = S('arrow', 32);
      return i;
    },
  },
  boxing: {
    id: 'boxing', name: 'Boxing', icon: 'boxing', desc: 'Nur Fäuste. Wer zuerst 100 Treffer landet, gewinnt. Kein Schaden, nur Treffer.',
    rounds: 1, cooldown: false, build: false, regen: false, hitDelay: 8, armor: 'none', sharp: 0, fall: false,
    boxing: true, noDamage: true, kbScale: 0.9, maps: ['boxing_ring', 'boxing_cage'],
    kit() { return emptyInv(); },
  },
  sumo: {
    id: 'sumo', name: 'Sumo', icon: 'sumo', desc: 'Schubse deinen Gegner von der Plattform. Best-of-5, kein Schaden.',
    rounds: 3, cooldown: false, build: false, regen: false, hitDelay: 10, armor: 'none', sharp: 0, fall: false,
    noDamage: true, kbScale: 1.0, maps: ['sumo_round', 'sumo_square'],
    kit() { return emptyInv(); },
  },
  world: {
    id: 'world', name: 'Welt', icon: 'blk_1', desc: 'Jedes Match auf einer neuen, zufällig generierten Insel mit Seen, Bergen, Höhlen und Wäldern. Schwimme, baue und kämpfe.',
    rounds: 3, cooldown: false, build: true, regen: true, hitDelay: 10, armor: 'iron', sharp: 1, fall: true, world: true,
    maps: ['world_random'],
    kit() {
      const i = emptyInv();
      i[0] = S('diamond_sword'); i[1] = S('bow'); i[2] = S('gapple', 6); i[3] = S(blockItem(B.PLANKS), 64); i[4] = S(blockItem(B.COBBLE), 64);
      i[5] = S('arrow', 32); i[6] = S('pearl', 4); i[7] = S(blockItem(B.COBBLE), 64); i[9] = S(blockItem(B.PLANKS), 64); i[10] = S('arrow', 32);
      return i;
    },
  },
  classic: {
    id: 'classic', name: 'Classic PvP', icon: 'iron_sword', desc: 'Das klassische 1.8-Erlebnis: Schwert, Bogen, Eisenrüstung und Äpfel.',
    rounds: 5, cooldown: false, build: false, regen: true, hitDelay: 10, armor: 'iron', sharp: 1, fall: true,
    maps: ['classic_arena', 'sky_fortress'],
    kit() { const i = emptyInv(); i[0] = S('diamond_sword'); i[1] = S('bow'); i[2] = S('gapple', 3); i[3] = S('arrow', 24); return i; },
  },
};
export const MODE_LIST = Object.values(MODES);
export const BOXING_HITS = 100;

// 1.8/1.9 armor mitigation
export function applyArmor(dmg, armor, kind = 'melee') {
  const a = ARMORS[armor] || ARMORS.none;
  const defense = Math.min(20, Math.max(a.pts / 5, a.pts - dmg / (2 + a.tough / 4))) / 25;
  let d = dmg * (1 - defense);
  const epf = Math.min(20, kind === 'blast' ? (a.blast || a.epf) : a.epf);
  d *= 1 - epf * 0.04;
  return d;
}
export function eloDelta(ra, rb, scoreA, k = 32) {
  const ea = 1 / (1 + Math.pow(10, (rb - ra) / 400));
  return Math.round(k * (scoreA - ea));
}
