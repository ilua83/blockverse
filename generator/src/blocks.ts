// Числовые ID блоков Minecraft Java Edition 1.12.2.
// До версии 1.13 блоки в файлах мира хранятся именно так: номер блока + 4 бита «метаданных» (вариант блока).

export const BLOCK = {
  AIR: 0,
  STONE: 1,
  GRASS: 2,
  DIRT: 3,
  BEDROCK: 7,
  WATER: 9,
  SAND: 12,
  GRAVEL: 13,
  GOLD_ORE: 14,
  IRON_ORE: 15,
  COAL_ORE: 16,
  LOG: 17,
  LEAVES: 18,
  LAPIS_ORE: 21,
  SANDSTONE: 24,
  TALL_GRASS: 31,
  DEAD_BUSH: 32,
  DANDELION: 37,
  FLOWER: 38,
  DIAMOND_ORE: 56,
  REDSTONE_ORE: 73,
  SNOW_LAYER: 78,
  ICE: 79,
  SNOW_BLOCK: 80,
  CACTUS: 81,
  CLAY: 82,
} as const;

/** Метаданные для брёвен и листвы: порода дерева. */
export const WOOD = {
  OAK: 0,
  SPRUCE: 1,
  BIRCH: 2,
} as const;

/** Бит «листва не опадает»: без него листва вдали от брёвен со временем исчезает. */
export const LEAVES_NO_DECAY = 4;

/**
 * Насколько блок ослабляет солнечный свет (0 — пропускает полностью, 15 — не пропускает).
 * Значения как в самом Minecraft 1.12.2.
 */
export const LIGHT_OPACITY: Uint8Array = (() => {
  const table = new Uint8Array(256).fill(15);
  const transparent = [
    BLOCK.AIR, BLOCK.TALL_GRASS, BLOCK.DEAD_BUSH, BLOCK.DANDELION,
    BLOCK.FLOWER, BLOCK.SNOW_LAYER, BLOCK.CACTUS,
  ];
  for (const id of transparent) table[id] = 0;
  table[BLOCK.WATER] = 3;
  table[BLOCK.ICE] = 3;
  table[BLOCK.LEAVES] = 1;
  return table;
})();

/** Мелкие растения и снег — их можно заменять листвой и стволами деревьев. */
export function isReplaceable(id: number): boolean {
  return id === BLOCK.AIR || id === BLOCK.TALL_GRASS || id === BLOCK.DEAD_BUSH ||
    id === BLOCK.DANDELION || id === BLOCK.FLOWER || id === BLOCK.SNOW_LAYER;
}
