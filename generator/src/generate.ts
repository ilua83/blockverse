import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Terrain, SEA_LEVEL } from './terrain.ts';
import { generateChunk } from './chunk.ts';
import { RegionWriter } from './region.ts';
import { buildLevelDat } from './level.ts';
import { encodeNbt } from './nbt.ts';
import { columnColor, encodePng, downscale } from './preview.ts';
import { seedTo32 } from './random.ts';
import { BIOME } from './biomes.ts';

// Главная функция: создаёт папку с готовым миром Minecraft 1.12.2.

export type GenerateOptions = {
  seed: bigint;
  size: number;          // сторона мира в блоках, кратна 32
  name: string;          // название мира в меню Minecraft
  worldDir: string;      // папка, куда записать мир
  gameMode: 'creative' | 'survival';
  timestamp?: number;    // время в мс (для тестов — чтобы файлы совпадали байт в байт)
  onProgress?: (done: number, total: number) => void;
};

export type GenerateResult = {
  worldDir: string;
  chunkCount: number;
  spawn: { x: number; y: number; z: number };
  biomeColumns: Map<number, number>; // сколько колонок занимает каждый биом
};

const WATER_BIOMES = new Set<number>([
  BIOME.OCEAN, BIOME.DEEP_OCEAN, BIOME.FROZEN_OCEAN, BIOME.RIVER, BIOME.FROZEN_RIVER,
]);

/** Ищет точку появления игрока: ближайшую к центру сушу (не в воде и не на вершине горы). */
function findSpawn(terrain: Terrain, size: number): { x: number; y: number; z: number } {
  const limit = size / 2 - 16;
  for (let radius = 0; radius <= limit; radius += 4) {
    for (let x = -radius; x <= radius; x += 4) {
      for (let z = -radius; z <= radius; z += 4) {
        if (Math.max(Math.abs(x), Math.abs(z)) !== radius) continue; // только «кольцо» текущего радиуса
        const column = terrain.column(x, z);
        if (column.height >= SEA_LEVEL && column.height < 100 && !WATER_BIOMES.has(column.biome)) {
          return { x, y: column.height + 1, z };
        }
      }
    }
  }
  const center = terrain.column(0, 0);
  return { x: 0, y: Math.max(center.height, SEA_LEVEL) + 1, z: 0 };
}

export function generateWorld(options: GenerateOptions): GenerateResult {
  const { size, worldDir } = options;
  if (size % 32 !== 0 || size < 32) throw new Error('Размер мира должен быть кратен 32 и не меньше 32');

  const timestampMs = options.timestamp ?? Date.now();
  const seed = seedTo32(options.seed);
  const terrain = new Terrain(seed);

  // Мир квадратный, центр — в точке (0, 0)
  const chunksPerSide = size / 16;
  const minChunk = -chunksPerSide / 2;
  const maxChunk = chunksPerSide / 2 - 1;
  const totalChunks = chunksPerSide * chunksPerSide;

  mkdirSync(path.join(worldDir, 'region'), { recursive: true });

  // Данные для превью
  const colors = new Uint8Array(size * size * 3);
  const heights = new Int16Array(size * size);
  const biomeColumns = new Map<number, number>();

  let done = 0;
  for (let regionZ = minChunk >> 5; regionZ <= maxChunk >> 5; regionZ++) {
    for (let regionX = minChunk >> 5; regionX <= maxChunk >> 5; regionX++) {
      const region = new RegionWriter();
      const fromX = Math.max(minChunk, regionX * 32);
      const toX = Math.min(maxChunk, regionX * 32 + 31);
      const fromZ = Math.max(minChunk, regionZ * 32);
      const toZ = Math.min(maxChunk, regionZ * 32 + 31);

      for (let chunkZ = fromZ; chunkZ <= toZ; chunkZ++) {
        for (let chunkX = fromX; chunkX <= toX; chunkX++) {
          const { tag, preview } = generateChunk(terrain, seed, chunkX, chunkZ);
          region.addChunk(chunkX, chunkZ, encodeNbt('', tag));

          // Переносим колонки чанка в общую картинку
          for (let lz = 0; lz < 16; lz++) {
            for (let lx = 0; lx < 16; lx++) {
              const c = (lz << 4) | lx;
              const px = (chunkX - minChunk) * 16 + lx;
              const pz = (chunkZ - minChunk) * 16 + lz;
              const p = pz * size + px;
              const [r, g, b] = columnColor(preview.topBlock[c], preview.topMeta[c], preview.biome[c], preview.waterDepth[c]);
              colors[p * 3] = r;
              colors[p * 3 + 1] = g;
              colors[p * 3 + 2] = b;
              heights[p] = preview.topY[c];
              biomeColumns.set(preview.biome[c], (biomeColumns.get(preview.biome[c]) ?? 0) + 1);
            }
          }

          done++;
          options.onProgress?.(done, totalChunks);
        }
      }

      region.write(path.join(worldDir, 'region', `r.${regionX}.${regionZ}.mca`), Math.floor(timestampMs / 1000));
    }
  }

  // level.dat
  const spawn = findSpawn(terrain, size);
  writeFileSync(path.join(worldDir, 'level.dat'), buildLevelDat({
    name: options.name,
    seed: options.seed,
    spawn,
    gameMode: options.gameMode,
    borderSize: size,
    lastPlayed: BigInt(timestampMs),
  }));

  // Тени от рельефа на превью: склоны, обращённые на северо-запад, светлее
  const shaded = new Uint8Array(colors.length);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const p = z * size + x;
      const neighbor = heights[Math.max(0, z - 1) * size + Math.max(0, x - 1)];
      const shade = Math.min(1.25, Math.max(0.7, 1 + (heights[p] - neighbor) * 0.08));
      for (let k = 0; k < 3; k++) shaded[p * 3 + k] = Math.min(255, Math.round(colors[p * 3 + k] * shade));
    }
  }
  writeFileSync(path.join(worldDir, 'preview.png'), encodePng(size, size, shaded));
  // icon.png — иконка мира в списке миров Minecraft
  writeFileSync(path.join(worldDir, 'icon.png'), encodePng(64, 64, downscale(size, size, shaded, 64)));

  return { worldDir, chunkCount: totalChunks, spawn, biomeColumns };
}
