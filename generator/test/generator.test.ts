import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inflateSync, gunzipSync } from 'node:zlib';
import { generateWorld } from '../src/generate.ts';
import { encodeNbt, nbt } from '../src/nbt.ts';
import { parseSeed } from '../src/random.ts';

// Автоматические проверки генератора. Запуск: npm test

const FIXED_TIME = 1_700_000_000_000;

function makeWorld(seed: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'blockverse-test-'));
  const worldDir = path.join(dir, 'world');
  generateWorld({ seed: parseSeed(seed), size: 64, name: 'Test', worldDir, gameMode: 'creative', timestamp: FIXED_TIME });
  return { dir, worldDir };
}

function readFiles(worldDir: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  files.set('level.dat', readFileSync(path.join(worldDir, 'level.dat')));
  for (const name of readdirSync(path.join(worldDir, 'region'))) {
    files.set(name, readFileSync(path.join(worldDir, 'region', name)));
  }
  return files;
}

test('NBT: простой compound кодируется правильно', () => {
  const bytes = encodeNbt('', nbt.compound({ a: nbt.byte(5) }));
  // 0A (compound) 0000 (пустое имя) 01 (byte) 0001 'a' 05 00 (конец)
  assert.deepEqual([...bytes], [0x0a, 0x00, 0x00, 0x01, 0x00, 0x01, 0x61, 0x05, 0x00]);
});

test('seed: число и текст разбираются как в Minecraft', () => {
  assert.equal(parseSeed('12345'), 12345n);
  assert.equal(parseSeed('-7'), -7n);
  // "hello".hashCode() в Java = 99162322
  assert.equal(parseSeed('hello'), 99162322n);
});

test('одинаковый seed даёт одинаковый мир байт в байт', () => {
  const a = makeWorld('42');
  const b = makeWorld('42');
  try {
    const filesA = readFiles(a.worldDir);
    const filesB = readFiles(b.worldDir);
    assert.deepEqual([...filesA.keys()].sort(), [...filesB.keys()].sort());
    for (const [name, data] of filesA) assert.ok(data.equals(filesB.get(name)!), `файл ${name} отличается`);
  } finally {
    rmSync(a.dir, { recursive: true, force: true });
    rmSync(b.dir, { recursive: true, force: true });
  }
});

test('разные seed дают разные миры', () => {
  const a = makeWorld('1');
  const b = makeWorld('2');
  try {
    const regionA = readFileSync(path.join(a.worldDir, 'region', 'r.0.0.mca'));
    const regionB = readFileSync(path.join(b.worldDir, 'region', 'r.0.0.mca'));
    assert.ok(!regionA.equals(regionB));
  } finally {
    rmSync(a.dir, { recursive: true, force: true });
    rmSync(b.dir, { recursive: true, force: true });
  }
});

test('файл региона: все чанки на месте и распаковываются', () => {
  const { dir, worldDir } = makeWorld('777');
  try {
    // Мир 64 x 64 = 4 x 4 чанка, по 4 чанка в каждом из 4 регионов
    const regions = readdirSync(path.join(worldDir, 'region')).sort();
    assert.deepEqual(regions, ['r.-1.-1.mca', 'r.-1.0.mca', 'r.0.-1.mca', 'r.0.0.mca']);
    let chunks = 0;
    for (const name of regions) {
      const file = readFileSync(path.join(worldDir, 'region', name));
      assert.equal(file.length % 4096, 0, 'размер файла региона должен быть кратен 4096');
      for (let i = 0; i < 1024; i++) {
        const location = file.readUInt32BE(i * 4);
        if (location === 0) continue;
        const offset = (location >>> 8) * 4096;
        const length = file.readUInt32BE(offset);
        assert.equal(file[offset + 4], 2, 'сжатие должно быть zlib');
        const data = inflateSync(file.subarray(offset + 5, offset + 4 + length));
        assert.equal(data[0], 10, 'чанк должен начинаться с compound-тега');
        chunks++;
      }
    }
    assert.equal(chunks, 16);

    const level = gunzipSync(readFileSync(path.join(worldDir, 'level.dat')));
    assert.equal(level[0], 10);
    assert.ok(level.includes(Buffer.from('LevelName')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
