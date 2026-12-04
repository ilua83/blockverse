import { Perlin } from './noise.ts';
import { BIOME } from './biomes.ts';
import { mix32 } from './random.ts';

// Рельеф и климат мира.
// Для любой точки (x, z) возвращает высоту поверхности и биом.
// Функция «чистая»: результат зависит только от seed и координат, поэтому
// соседние чанки всегда стыкуются без швов.

/** Уровень моря как в Minecraft: вода заполняет блоки до y = 62 включительно. */
export const SEA_LEVEL = 63;
export const WATER_TOP = SEA_LEVEL - 1;

export type Column = {
  height: number;      // y самого верхнего твёрдого блока
  biome: number;       // ID биома
  temperature: number; // от -1 (холодно) до 1 (жарко)
  humidity: number;    // от -1 (сухо) до 1 (влажно)
};

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export class Terrain {
  warpX: Perlin;
  warpZ: Perlin;
  continent: Perlin;
  hills: Perlin;
  mountainMask: Perlin;
  mountains: Perlin;
  detail: Perlin;
  river: Perlin;
  temperature: Perlin;
  humidity: Perlin;

  constructor(seed: number) {
    // У каждого слоя свой шум, но все они получены из одного seed
    const make = (salt: number) => new Perlin(mix32(seed ^ Math.imul(salt, 0x9e3779b9)));
    this.warpX = make(1);
    this.warpZ = make(2);
    this.continent = make(3);
    this.hills = make(4);
    this.mountainMask = make(5);
    this.mountains = make(6);
    this.detail = make(7);
    this.river = make(8);
    this.temperature = make(9);
    this.humidity = make(10);
  }

  column(x: number, z: number): Column {
    // 1. Слегка искажаем координаты — так берега и горы выглядят естественнее
    const wx = x + this.warpX.fbm(x / 300, z / 300, 3) * 60;
    const wz = z + this.warpZ.fbm(x / 300, z / 300, 3) * 60;

    // 2. Континенты: где суша, а где океан
    const continent = clamp(this.continent.fbm(wx / 900, wz / 900, 5) * 2.2 + 0.15, -1, 1);
    const land = smoothstep(-0.02, 0.3, continent);
    let height = continent < 0
      ? SEA_LEVEL - 3 + continent * 36   // океанское дно
      : SEA_LEVEL - 3 + continent * 22;  // суша плавно поднимается от берега

    // 3. Холмы
    height += this.hills.fbm(wx / 220, wz / 220, 4) * 18 * land;

    // 4. Горы: появляются только там, где «маска гор» высокая
    const mask = smoothstep(0.05, 0.35, this.mountainMask.fbm(wx / 700, wz / 700, 3) * 1.6);
    const ridge = clamp(1 - Math.abs(this.mountains.fbm(wx / 260, wz / 260, 5) * 1.8), 0, 1);
    height += Math.pow(ridge, 2.2) * 75 * mask * land;

    // 5. Мелкие неровности
    height += this.detail.fbm(x / 32, z / 32, 3) * 3;

    // 6. Реки: узкие полосы, где шум близок к нулю. В горах реки слабеют.
    const riverValue = Math.abs(this.river.fbm(wx / 650, wz / 650, 4) * 1.8);
    const RIVER_WIDTH = 0.045;
    let isRiver = false;
    if (riverValue < RIVER_WIDTH && land > 0) {
      const t = 1 - riverValue / RIVER_WIDTH;
      const k = Math.min(1, smoothstep(0, 1, t) * 1.5) * land * (1 - mask * 0.85);
      height += (SEA_LEVEL - 5 - height) * k;
      isRiver = k > 0.45 && height < WATER_TOP;
    }

    const finalHeight = Math.round(clamp(height, 6, 245));

    // 7. Климат. Чем выше в горах, тем холоднее.
    const temperature = clamp(this.temperature.fbm(x / 1100, z / 1100, 3) * 2.0, -1, 1)
      - Math.max(0, finalHeight - 95) / 70;
    const humidity = clamp(this.humidity.fbm(x / 900, z / 900, 3) * 2.0, -1, 1);

    const biome = pickBiome(finalHeight, continent, isRiver, temperature, humidity, mask);
    return { height: finalHeight, biome, temperature, humidity };
  }
}

/** Выбор биома по высоте и климату. */
function pickBiome(
  height: number,
  continent: number,
  isRiver: boolean,
  temperature: number,
  humidity: number,
  mountainMask: number,
): number {
  const frozen = temperature < -0.45;

  if (isRiver) return frozen ? BIOME.FROZEN_RIVER : BIOME.RIVER;

  // Под водой вдали от суши — океан. Низины внутри материка остаются сухопутным биомом (это озёра).
  if (height < WATER_TOP && continent < 0.05) {
    if (height < SEA_LEVEL - 20) return BIOME.DEEP_OCEAN;
    return frozen ? BIOME.FROZEN_OCEAN : BIOME.OCEAN;
  }

  if (continent < 0.1 && height <= SEA_LEVEL + 1) {
    return frozen ? BIOME.COLD_BEACH : BIOME.BEACH;
  }

  if (height > 100 || (mountainMask > 0.5 && height > 85)) {
    if (temperature < -0.15) return BIOME.ICE_MOUNTAINS;
    return humidity > 0.2 ? BIOME.EXTREME_HILLS_WITH_TREES : BIOME.EXTREME_HILLS;
  }

  if (frozen) return humidity > -0.1 ? BIOME.COLD_TAIGA : BIOME.ICE_PLAINS;
  if (temperature < -0.15) return BIOME.TAIGA;
  if (temperature > 0.4) return humidity < 0.05 ? BIOME.DESERT : BIOME.SAVANNA;
  if (humidity > 0.45 && height < SEA_LEVEL + 4) return BIOME.SWAMPLAND;
  if (humidity > 0.1) return temperature > 0.1 ? BIOME.FOREST : BIOME.BIRCH_FOREST;
  return BIOME.PLAINS;
}
