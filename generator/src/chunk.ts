import { BLOCK, WOOD, LEAVES_NO_DECAY, LIGHT_OPACITY, isReplaceable } from './blocks.ts';
import { BIOME, SNOWY_BIOMES } from './biomes.ts';
import { SEA_LEVEL, WATER_TOP, type Terrain, type Column } from './terrain.ts';
import { createRandom, hash2, hash3 } from './random.ts';
import { nbt, TAG, type Tag } from './nbt.ts';

// Создание одного чанка (16 x 256 x 16 блоков) в формате Minecraft 1.12.2.

/** DataVersion для Minecraft 1.12.2. */
export const DATA_VERSION = 1343;

/** Запас по краям: кроны деревьев из соседних чанков могут заходить в этот чанк. */
const MARGIN = 3;
const AREA = 16 + MARGIN * 2;

/** Данные для картинки-превью: что видно сверху в каждой из 256 колонок чанка. */
export type ChunkPreview = {
  topBlock: Uint8Array;   // ID верхнего видимого блока
  topMeta: Uint8Array;    // его метаданные
  topY: Int16Array;       // высота верхнего видимого блока
  waterDepth: Uint8Array; // глубина воды (0 — суша)
  biome: Uint8Array;      // биом
};

export type ChunkResult = {
  tag: Tag;
  preview: ChunkPreview;
};

type Surface = {
  top: number;
  filler: number;
  fillerDepth: number;
  sandstoneDepth: number;
};

/** Какие блоки лежат на поверхности колонки. Чистая функция — нужна и для деревьев соседних чанков. */
function surfaceOf(column: Column, x: number, z: number, seed: number): Surface {
  const { height, biome } = column;
  const underwater = height < WATER_TOP;
  const r = hash2(seed, x, z, 12);
  let top: number = BLOCK.GRASS;
  let filler: number = BLOCK.DIRT;
  let sandstoneDepth = 0;
  const fillerDepth = 3 + Math.floor(hash2(seed, x, z, 11) * 2);

  switch (biome) {
    case BIOME.DESERT:
      top = BLOCK.SAND; filler = BLOCK.SAND; sandstoneDepth = 3;
      break;
    case BIOME.BEACH:
    case BIOME.COLD_BEACH:
      top = BLOCK.SAND; filler = BLOCK.SAND; sandstoneDepth = 2;
      break;
    case BIOME.OCEAN:
    case BIOME.FROZEN_OCEAN:
      if (height > SEA_LEVEL - 14) { top = r < 0.04 ? BLOCK.CLAY : BLOCK.SAND; filler = BLOCK.SAND; }
      else { top = r < 0.5 ? BLOCK.GRAVEL : BLOCK.SAND; filler = top; }
      break;
    case BIOME.DEEP_OCEAN:
      top = BLOCK.GRAVEL; filler = BLOCK.GRAVEL;
      break;
    case BIOME.RIVER:
    case BIOME.FROZEN_RIVER:
      top = r < 0.15 ? BLOCK.CLAY : r < 0.45 ? BLOCK.GRAVEL : BLOCK.SAND;
      filler = BLOCK.SAND;
      break;
    case BIOME.EXTREME_HILLS:
    case BIOME.EXTREME_HILLS_WITH_TREES:
    case BIOME.ICE_MOUNTAINS:
      // Высоко в горах — голый камень
      if (height > 96 + r * 12) { top = BLOCK.STONE; filler = BLOCK.STONE; }
      break;
  }

  // Трава под водой не растёт
  if (underwater && top === BLOCK.GRASS) top = BLOCK.DIRT;
  // Снежные вершины
  if (!underwater && height >= 118 + Math.floor(r * 8)) top = BLOCK.SNOW_BLOCK;

  return { top, filler, fillerDepth, sandstoneDepth };
}

// Вероятность травы, цветов и деревьев в одной колонке, по биомам
const GRASS_CHANCE: Record<number, number> = {
  [BIOME.PLAINS]: 0.3, [BIOME.SAVANNA]: 0.35, [BIOME.FOREST]: 0.15, [BIOME.BIRCH_FOREST]: 0.15,
  [BIOME.TAIGA]: 0.1, [BIOME.SWAMPLAND]: 0.2, [BIOME.EXTREME_HILLS]: 0.06,
  [BIOME.EXTREME_HILLS_WITH_TREES]: 0.08, [BIOME.COLD_TAIGA]: 0.0, [BIOME.ICE_PLAINS]: 0.0,
  [BIOME.ICE_MOUNTAINS]: 0.0,
};
const FLOWER_CHANCE: Record<number, number> = {
  [BIOME.PLAINS]: 0.025, [BIOME.FOREST]: 0.02, [BIOME.BIRCH_FOREST]: 0.02, [BIOME.SWAMPLAND]: 0.01,
};
const TREE_CHANCE: Record<number, number> = {
  [BIOME.FOREST]: 0.045, [BIOME.BIRCH_FOREST]: 0.04, [BIOME.TAIGA]: 0.035, [BIOME.COLD_TAIGA]: 0.03,
  [BIOME.SWAMPLAND]: 0.012, [BIOME.PLAINS]: 0.0025, [BIOME.SAVANNA]: 0.004,
  [BIOME.EXTREME_HILLS]: 0.003, [BIOME.EXTREME_HILLS_WITH_TREES]: 0.02,
  [BIOME.ICE_PLAINS]: 0.0015, [BIOME.ICE_MOUNTAINS]: 0.001,
};

// Рудные жилы: [блок, жил на чанк, размер жилы, максимальная высота]
const ORE_VEINS: ReadonlyArray<readonly [number, number, number, number]> = [
  [BLOCK.COAL_ORE, 20, 9, 128],
  [BLOCK.IRON_ORE, 18, 6, 64],
  [BLOCK.GOLD_ORE, 2, 6, 32],
  [BLOCK.REDSTONE_ORE, 8, 6, 16],
  [BLOCK.DIAMOND_ORE, 1, 5, 16],
  [BLOCK.LAPIS_ORE, 1, 5, 30],
];

/** Хранилище блоков одного чанка. Индекс блока: y * 256 + z * 16 + x (как в Minecraft). */
class ChunkBlocks {
  ids = new Uint8Array(65536);
  meta = new Uint8Array(65536);

  get(x: number, y: number, z: number): number {
    if (x < 0 || x > 15 || z < 0 || z > 15 || y < 0 || y > 255) return -1;
    return this.ids[(y << 8) | (z << 4) | x];
  }

  set(x: number, y: number, z: number, id: number, data = 0): void {
    if (x < 0 || x > 15 || z < 0 || z > 15 || y < 0 || y > 255) return;
    const i = (y << 8) | (z << 4) | x;
    this.ids[i] = id;
    this.meta[i] = data;
  }
}

export function generateChunk(terrain: Terrain, seed: number, chunkX: number, chunkZ: number): ChunkResult {
  const baseX = chunkX * 16;
  const baseZ = chunkZ * 16;
  const blocks = new ChunkBlocks();

  // Колонки чанка вместе с запасом по краям
  const columns: Column[] = new Array(AREA * AREA);
  for (let dz = 0; dz < AREA; dz++) {
    for (let dx = 0; dx < AREA; dx++) {
      columns[dz * AREA + dx] = terrain.column(baseX + dx - MARGIN, baseZ + dz - MARGIN);
    }
  }
  const columnAt = (lx: number, lz: number): Column => columns[(lz + MARGIN) * AREA + (lx + MARGIN)];

  // 1. Рельеф: бедрок, камень, верхние слои, вода, лёд
  for (let lz = 0; lz < 16; lz++) {
    for (let lx = 0; lx < 16; lx++) {
      const wx = baseX + lx;
      const wz = baseZ + lz;
      const column = columnAt(lx, lz);
      const { height, biome } = column;
      const surface = surfaceOf(column, wx, wz, seed);

      for (let y = 0; y <= height; y++) {
        let id: number;
        if (y === 0) id = BLOCK.BEDROCK;
        else if (y < 5 && hash3(seed, wx, y, wz, 13) < (5 - y) / 5) id = BLOCK.BEDROCK;
        else if (y === height) id = surface.top;
        else if (y > height - surface.fillerDepth) id = surface.filler;
        else if (y > height - surface.fillerDepth - surface.sandstoneDepth) id = BLOCK.SANDSTONE;
        else id = BLOCK.STONE;
        blocks.set(lx, y, lz, id);
      }
      for (let y = height + 1; y <= WATER_TOP; y++) blocks.set(lx, y, lz, BLOCK.WATER);
      if (height < WATER_TOP && SNOWY_BIOMES.has(biome)) blocks.set(lx, WATER_TOP, lz, BLOCK.ICE);
    }
  }

  // 2. Руды: короткие «жилы», случайно блуждающие внутри камня
  const random = createRandom(Math.floor(hash2(seed, chunkX, chunkZ, 21) * 4294967296));
  for (const [ore, count, size, maxY] of ORE_VEINS) {
    for (let v = 0; v < count; v++) {
      let x = Math.floor(random() * 16);
      let y = 1 + Math.floor(random() * maxY);
      let z = Math.floor(random() * 16);
      for (let s = 0; s < size; s++) {
        if (blocks.get(x, y, z) === BLOCK.STONE) blocks.set(x, y, z, ore);
        x += Math.floor(random() * 3) - 1;
        y += Math.floor(random() * 3) - 1;
        z += Math.floor(random() * 3) - 1;
      }
    }
  }

  // 3. Трава, цветы, кактусы
  for (let lz = 0; lz < 16; lz++) {
    for (let lx = 0; lx < 16; lx++) {
      const wx = baseX + lx;
      const wz = baseZ + lz;
      const { height, biome } = columnAt(lx, lz);
      if (height < WATER_TOP) continue; // под водой растений нет
      const ground = blocks.get(lx, height, lz);
      const y = height + 1;
      const r = hash2(seed, wx, wz, 31);

      if (ground === BLOCK.GRASS) {
        const grass = GRASS_CHANCE[biome] ?? 0.05;
        const flower = FLOWER_CHANCE[biome] ?? 0.003;
        if (r < grass) {
          blocks.set(lx, y, lz, BLOCK.TALL_GRASS, 1);
        } else if (r < grass + flower) {
          const kind = hash2(seed, wx, wz, 32);
          if (biome === BIOME.SWAMPLAND) blocks.set(lx, y, lz, BLOCK.FLOWER, 1); // синяя орхидея
          else if (kind < 0.45) blocks.set(lx, y, lz, BLOCK.DANDELION, 0);
          else {
            const variants = [0, 0, 0, 3, 4, 5, 6, 7, 8]; // мак, хаустония, тюльпаны, ромашка
            blocks.set(lx, y, lz, BLOCK.FLOWER, variants[Math.floor(hash2(seed, wx, wz, 33) * variants.length)]);
          }
        }
      } else if (ground === BLOCK.SAND && biome === BIOME.DESERT) {
        // Кактусы только на чётных координатах — так два кактуса никогда не окажутся рядом
        // (кактус ломается, если рядом есть блок)
        if (r < 0.016 && (wx & 1) === 0 && (wz & 1) === 0) {
          const cactusHeight = 1 + Math.floor(hash2(seed, wx, wz, 34) * 3);
          for (let i = 0; i < cactusHeight; i++) blocks.set(lx, y + i, lz, BLOCK.CACTUS);
        } else if (r > 0.99) {
          blocks.set(lx, y, lz, BLOCK.DEAD_BUSH);
        }
      }
    }
  }

  // 4. Деревья. Проверяем и колонки соседних чанков: их кроны могут заходить сюда.
  const placeLog = (x: number, y: number, z: number, wood: number) => {
    const current = blocks.get(x, y, z);
    if (current === -1 || current === BLOCK.BEDROCK) return;
    blocks.set(x, y, z, BLOCK.LOG, wood);
  };
  const placeLeaves = (x: number, y: number, z: number, wood: number) => {
    const current = blocks.get(x, y, z);
    if (current === -1 || !isReplaceable(current)) return;
    blocks.set(x, y, z, BLOCK.LEAVES, wood | LEAVES_NO_DECAY);
  };

  for (let dz = 0; dz < AREA; dz++) {
    for (let dx = 0; dx < AREA; dx++) {
      const lx = dx - MARGIN;
      const lz = dz - MARGIN;
      const wx = baseX + lx;
      const wz = baseZ + lz;
      const column = columns[dz * AREA + dx];
      const chance = TREE_CHANCE[column.biome] ?? 0;
      if (chance === 0 || column.height < SEA_LEVEL) continue;
      if (hash2(seed, wx, wz, 41) >= chance) continue;
      if (surfaceOf(column, wx, wz, seed).top !== BLOCK.GRASS) continue;

      const kind = hash2(seed, wx, wz, 42);
      let wood: number = WOOD.OAK;
      switch (column.biome) {
        case BIOME.FOREST: wood = kind < 0.2 ? WOOD.BIRCH : WOOD.OAK; break;
        case BIOME.BIRCH_FOREST: wood = WOOD.BIRCH; break;
        case BIOME.TAIGA: case BIOME.COLD_TAIGA: case BIOME.ICE_PLAINS: case BIOME.ICE_MOUNTAINS:
          wood = WOOD.SPRUCE; break;
        case BIOME.EXTREME_HILLS: case BIOME.EXTREME_HILLS_WITH_TREES:
          wood = kind < 0.6 ? WOOD.SPRUCE : WOOD.OAK; break;
      }

      const ground = column.height;
      const y0 = ground + 1;
      const sizeRoll = hash2(seed, wx, wz, 43);
      blocks.set(lx, ground, lz, BLOCK.DIRT); // под деревом — земля

      if (wood === WOOD.SPRUCE) {
        // Ель: конус из слоёв листвы
        const trunk = 6 + Math.floor(sizeRoll * 4);
        const topY = y0 + trunk - 1;
        const maxRadius = trunk >= 8 ? 3 : 2;
        placeLeaves(lx, topY + 1, lz, wood);
        for (let y = topY; y >= y0 + 2; y--) {
          const fromTop = topY - y;
          const base = Math.min(maxRadius, 1 + Math.floor(fromTop / 2));
          const radius = fromTop % 2 === 0 ? Math.max(1, base - 1) : base;
          for (let ox = -radius; ox <= radius; ox++) {
            for (let oz = -radius; oz <= radius; oz++) {
              const limit = radius === 1 ? 1 : radius + 1;
              if (Math.abs(ox) + Math.abs(oz) > limit) continue;
              placeLeaves(lx + ox, y, lz + oz, wood);
            }
          }
        }
        for (let y = y0; y <= topY; y++) placeLog(lx, y, lz, wood);
      } else {
        // Дуб и берёза: классическая «шапка» листвы
        const trunk = (wood === WOOD.BIRCH ? 5 : 4) + Math.floor(sizeRoll * 3);
        const topY = y0 + trunk - 1;
        for (let y = topY - 2; y <= topY + 1; y++) {
          const radius = y <= topY - 1 ? 2 : 1;
          for (let ox = -radius; ox <= radius; ox++) {
            for (let oz = -radius; oz <= radius; oz++) {
              const corner = Math.abs(ox) === radius && Math.abs(oz) === radius;
              if (corner && (y === topY + 1 || hash3(seed, wx + ox, y, wz + oz, 44) < 0.5)) continue;
              placeLeaves(lx + ox, y, lz + oz, wood);
            }
          }
        }
        for (let y = y0; y <= topY; y++) placeLog(lx, y, lz, wood);
      }
    }
  }

  // 5. Снег в холодных биомах и на высоких горах
  for (let lz = 0; lz < 16; lz++) {
    for (let lx = 0; lx < 16; lx++) {
      const { height, biome } = columnAt(lx, lz);
      if (height < WATER_TOP) continue;
      const snowy = SNOWY_BIOMES.has(biome) || height >= 110;
      if (!snowy) continue;
      const ground = blocks.get(lx, height, lz);
      const solidGround = ground === BLOCK.GRASS || ground === BLOCK.DIRT || ground === BLOCK.STONE ||
        ground === BLOCK.SAND || ground === BLOCK.GRAVEL;
      if (solidGround && blocks.get(lx, height + 1, lz) === BLOCK.AIR) {
        blocks.set(lx, height + 1, lz, BLOCK.SNOW_LAYER);
      }
    }
  }

  // 6. Солнечный свет, карта высот и данные для превью
  const skyLight = new Uint8Array(65536);
  const heightMap = new Int32Array(256);
  const biomes = new Uint8Array(256);
  const preview: ChunkPreview = {
    topBlock: new Uint8Array(256),
    topMeta: new Uint8Array(256),
    topY: new Int16Array(256),
    waterDepth: new Uint8Array(256),
    biome: biomes,
  };

  for (let lz = 0; lz < 16; lz++) {
    for (let lx = 0; lx < 16; lx++) {
      const c = (lz << 4) | lx;
      biomes[c] = columnAt(lx, lz).biome;
      let light = 15;
      let heightValue = 0;
      let foundTop = false;
      let water = 0;
      for (let y = 255; y >= 0; y--) {
        const i = (y << 8) | c;
        const id = blocks.ids[i];
        const opacity = LIGHT_OPACITY[id];
        if (opacity > 0 && heightValue === 0) heightValue = y + 1;
        light = opacity >= 15 ? 0 : Math.max(0, light - opacity);
        skyLight[i] = light;

        // Превью: первый заметный сверху блок (мелкие растения пропускаем)
        if (!foundTop && id !== BLOCK.AIR && id !== BLOCK.TALL_GRASS && id !== BLOCK.DEAD_BUSH &&
            id !== BLOCK.DANDELION && id !== BLOCK.FLOWER) {
          if (id === BLOCK.WATER) {
            water++;
          } else {
            foundTop = true;
            preview.topBlock[c] = water > 0 ? BLOCK.WATER : id;
            preview.topMeta[c] = blocks.meta[i];
            preview.topY[c] = water > 0 ? y + water : y;
            preview.waterDepth[c] = Math.min(255, water);
          }
        }
      }
      heightMap[c] = heightValue;
    }
  }

  // 7. Упаковка в секции 16 x 16 x 16 (пустые секции не сохраняем)
  const sections: Tag[] = [];
  for (let s = 0; s < 16; s++) {
    const start = s * 4096;
    const sectionIds = blocks.ids.subarray(start, start + 4096);
    let empty = true;
    for (let i = 0; i < 4096; i++) {
      if (sectionIds[i] !== 0) { empty = false; break; }
    }
    if (empty) continue;

    // Метаданные и свет хранятся по 4 бита на блок: два блока в одном байте
    const data = new Uint8Array(2048);
    const sky = new Uint8Array(2048);
    for (let i = 0; i < 4096; i++) {
      const shift = (i & 1) === 0 ? 0 : 4;
      data[i >> 1] |= (blocks.meta[start + i] & 15) << shift;
      sky[i >> 1] |= (skyLight[start + i] & 15) << shift;
    }

    sections.push(nbt.compound({
      Y: nbt.byte(s),
      Blocks: nbt.byteArray(sectionIds.slice()),
      Data: nbt.byteArray(data),
      BlockLight: nbt.byteArray(new Uint8Array(2048)),
      SkyLight: nbt.byteArray(sky),
    }));
  }

  const tag = nbt.compound({
    DataVersion: nbt.int(DATA_VERSION),
    Level: nbt.compound({
      xPos: nbt.int(chunkX),
      zPos: nbt.int(chunkZ),
      LastUpdate: nbt.long(0n),
      InhabitedTime: nbt.long(0n),
      // Чанк уже «заселён»: игра не будет добавлять в него свои постройки и растения
      TerrainPopulated: nbt.byte(1),
      // Свет мы посчитали приблизительно, игра уточнит его сама при загрузке
      LightPopulated: nbt.byte(0),
      V: nbt.byte(1),
      Biomes: nbt.byteArray(biomes),
      HeightMap: nbt.intArray(heightMap),
      Sections: nbt.list(TAG.COMPOUND, sections),
      Entities: nbt.list(TAG.COMPOUND, []),
      TileEntities: nbt.list(TAG.COMPOUND, []),
    }),
  });

  return { tag, preview };
}
