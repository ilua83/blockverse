// Числовые ID биомов Minecraft Java Edition 1.12.2.
// От биома зависят цвет травы и листвы в игре, погода (снег или дождь) и то, какие мобы появляются.

export const BIOME = {
  OCEAN: 0,
  PLAINS: 1,
  DESERT: 2,
  EXTREME_HILLS: 3,
  FOREST: 4,
  TAIGA: 5,
  SWAMPLAND: 6,
  RIVER: 7,
  FROZEN_OCEAN: 10,
  FROZEN_RIVER: 11,
  ICE_PLAINS: 12,
  ICE_MOUNTAINS: 13,
  BEACH: 16,
  DEEP_OCEAN: 24,
  COLD_BEACH: 26,
  BIRCH_FOREST: 27,
  COLD_TAIGA: 30,
  EXTREME_HILLS_WITH_TREES: 34,
  SAVANNA: 35,
} as const;

/** Холодные биомы: здесь замерзает вода и лежит снег. */
export const SNOWY_BIOMES: ReadonlySet<number> = new Set<number>([
  BIOME.FROZEN_OCEAN,
  BIOME.FROZEN_RIVER,
  BIOME.ICE_PLAINS,
  BIOME.ICE_MOUNTAINS,
  BIOME.COLD_BEACH,
  BIOME.COLD_TAIGA,
]);

/** Названия биомов на русском — для отчёта после генерации. */
export const BIOME_NAMES: Record<number, string> = {
  [BIOME.OCEAN]: 'Океан',
  [BIOME.PLAINS]: 'Равнины',
  [BIOME.DESERT]: 'Пустыня',
  [BIOME.EXTREME_HILLS]: 'Горы',
  [BIOME.FOREST]: 'Лес',
  [BIOME.TAIGA]: 'Тайга',
  [BIOME.SWAMPLAND]: 'Болото',
  [BIOME.RIVER]: 'Река',
  [BIOME.FROZEN_OCEAN]: 'Замёрзший океан',
  [BIOME.FROZEN_RIVER]: 'Замёрзшая река',
  [BIOME.ICE_PLAINS]: 'Снежная равнина',
  [BIOME.ICE_MOUNTAINS]: 'Снежные горы',
  [BIOME.BEACH]: 'Пляж',
  [BIOME.DEEP_OCEAN]: 'Глубокий океан',
  [BIOME.COLD_BEACH]: 'Снежный пляж',
  [BIOME.BIRCH_FOREST]: 'Берёзовый лес',
  [BIOME.COLD_TAIGA]: 'Снежная тайга',
  [BIOME.EXTREME_HILLS_WITH_TREES]: 'Лесистые горы',
  [BIOME.SAVANNA]: 'Саванна',
};
