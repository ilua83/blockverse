// Детерминированные «случайные» числа.
// Главное правило генератора: одинаковый seed всегда даёт одинаковый мир.
// Поэтому здесь нет Math.random() — только функции, которые зависят от seed и координат.

/**
 * Превращает введённый пользователем seed в 64-битное число так же, как это делает Minecraft:
 * если введено целое число — берём его как есть, иначе считаем Java String.hashCode().
 */
export function parseSeed(input: string): bigint {
  const text = input.trim();
  if (/^-?\d+$/.test(text)) {
    return BigInt.asIntN(64, BigInt(text));
  }
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
  }
  return BigInt(hash);
}

/** Случайный 64-битный seed — используется, когда пользователь его не указал. */
export function randomSeed(): bigint {
  const hi = BigInt(Math.floor(Math.random() * 2 ** 32));
  const lo = BigInt(Math.floor(Math.random() * 2 ** 32));
  return BigInt.asIntN(64, (hi << 32n) | lo);
}

/** Перемешивание битов (финализатор из MurmurHash3). Возвращает беззнаковое 32-битное число. */
export function mix32(value: number): number {
  let h = value | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Сжимает 64-битный seed в 32 бита для внутренних генераторов шума. */
export function seedTo32(seed: bigint): number {
  const lo = Number(BigInt.asUintN(32, seed));
  const hi = Number(BigInt.asUintN(32, seed >> 32n));
  return mix32(lo ^ mix32(hi ^ 0x5bd1e995));
}

/** Генератор случайных чисел mulberry32: возвращает функцию, которая выдаёт числа от 0 до 1. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Детерминированное число от 0 до 1 для точки (x, z). salt разделяет разные задачи (трава, деревья и т.д.). */
export function hash2(seed: number, x: number, z: number, salt: number): number {
  let h = mix32(seed ^ Math.imul(salt, 0x9e3779b9));
  h = mix32(h ^ Math.imul(x, 0x27d4eb2d));
  h = mix32(h ^ Math.imul(z, 0x165667b1));
  return h / 4294967296;
}

/** То же самое для трёхмерной точки (x, y, z). */
export function hash3(seed: number, x: number, y: number, z: number, salt: number): number {
  let h = mix32(seed ^ Math.imul(salt, 0x9e3779b9));
  h = mix32(h ^ Math.imul(x, 0x27d4eb2d));
  h = mix32(h ^ Math.imul(y, 0x5bd1e995));
  h = mix32(h ^ Math.imul(z, 0x165667b1));
  return h / 4294967296;
}
