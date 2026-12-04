import { deflateSync, crc32 } from 'node:zlib';
import { BLOCK, WOOD } from './blocks.ts';
import { BIOME } from './biomes.ts';

// Картинка-превью мира (вид сверху) и запись PNG без сторонних библиотек.

type RGB = [number, number, number];

const GRASS_COLORS: Record<number, RGB> = {
  [BIOME.PLAINS]: [124, 179, 66],
  [BIOME.FOREST]: [89, 150, 52],
  [BIOME.BIRCH_FOREST]: [110, 160, 70],
  [BIOME.TAIGA]: [96, 140, 90],
  [BIOME.SWAMPLAND]: [90, 110, 60],
  [BIOME.SAVANNA]: [170, 170, 80],
  [BIOME.EXTREME_HILLS]: [110, 150, 100],
  [BIOME.EXTREME_HILLS_WITH_TREES]: [100, 145, 95],
};

/** Цвет колонки на карте по верхнему блоку. */
export function columnColor(block: number, meta: number, biome: number, waterDepth: number): RGB {
  switch (block) {
    case BLOCK.WATER: {
      const k = Math.min(1, waterDepth / 30);
      return [Math.round(60 - 35 * k), Math.round(110 - 60 * k), Math.round(210 - 70 * k)];
    }
    case BLOCK.GRASS: return GRASS_COLORS[biome] ?? [124, 179, 66];
    case BLOCK.LEAVES: {
      const wood = meta & 3;
      if (wood === WOOD.SPRUCE) return [52, 92, 60];
      if (wood === WOOD.BIRCH) return [100, 150, 60];
      return biome === BIOME.SWAMPLAND ? [70, 95, 45] : [60, 120, 40];
    }
    case BLOCK.LOG: return [100, 75, 45];
    case BLOCK.SAND: return [219, 207, 142];
    case BLOCK.SANDSTONE: return [210, 195, 130];
    case BLOCK.GRAVEL: return [140, 132, 128];
    case BLOCK.CLAY: return [160, 165, 178];
    case BLOCK.DIRT: return [134, 96, 67];
    case BLOCK.STONE: return [125, 125, 125];
    case BLOCK.SNOW_LAYER:
    case BLOCK.SNOW_BLOCK: return [242, 246, 250];
    case BLOCK.ICE: return [165, 195, 245];
    case BLOCK.CACTUS: return [40, 120, 45];
    default: return [128, 128, 128];
  }
}

/** Кодирует RGB-картинку в PNG. */
export function encodePng(width: number, height: number, rgb: Uint8Array): Buffer {
  const rowLength = width * 3 + 1;
  const raw = Buffer.alloc(rowLength * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowLength] = 0; // фильтр строки: «без фильтра»
    raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * rowLength + 1);
  }

  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(typeAndData) >>> 0);
    return Buffer.concat([length, typeAndData, crc]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // 8 бит на канал
  ihdr[9] = 2;  // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Уменьшает картинку до size x size (иконка мира в меню Minecraft — 64 x 64). */
export function downscale(width: number, height: number, rgb: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Усредняем блок пикселей
      const x0 = Math.floor((x * width) / size);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / size));
      const y0 = Math.floor((y * height) / size);
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / size));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * width + xx) * 3;
          r += rgb[i]; g += rgb[i + 1]; b += rgb[i + 2]; n++;
        }
      }
      const o = (y * size + x) * 3;
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
    }
  }
  return out;
}
