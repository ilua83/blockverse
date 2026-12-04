import { gzipSync } from 'node:zlib';
import { nbt, encodeNbt } from './nbt.ts';
import { DATA_VERSION } from './chunk.ts';

// level.dat — главный файл мира: название, seed, точка появления, режим игры, граница мира.

export type LevelOptions = {
  name: string;
  seed: bigint;
  spawn: { x: number; y: number; z: number };
  gameMode: 'creative' | 'survival';
  borderSize: number;   // размер мира в блоках (граница мира)
  lastPlayed: bigint;   // время в миллисекундах
};

export function buildLevelDat(options: LevelOptions): Buffer {
  const data = nbt.compound({
    version: nbt.int(19133), // версия формата Anvil
    DataVersion: nbt.int(DATA_VERSION),
    Version: nbt.compound({
      Id: nbt.int(DATA_VERSION),
      Name: nbt.string('1.12.2'),
      Snapshot: nbt.byte(0),
    }),
    LevelName: nbt.string(options.name),

    // Всё, что за пределами нашего мира, — пустота. Граница мира не даёт туда уйти.
    generatorName: nbt.string('flat'),
    generatorVersion: nbt.int(0),
    generatorOptions: nbt.string('3;minecraft:air;127;'),
    MapFeatures: nbt.byte(0),

    RandomSeed: nbt.long(options.seed),
    LastPlayed: nbt.long(options.lastPlayed),
    SizeOnDisk: nbt.long(0n),

    GameType: nbt.int(options.gameMode === 'creative' ? 1 : 0),
    hardcore: nbt.byte(0),
    allowCommands: nbt.byte(1),
    Difficulty: nbt.byte(2),
    DifficultyLocked: nbt.byte(0),
    initialized: nbt.byte(1),

    Time: nbt.long(0n),
    DayTime: nbt.long(1000n), // утро

    SpawnX: nbt.int(options.spawn.x),
    SpawnY: nbt.int(options.spawn.y),
    SpawnZ: nbt.int(options.spawn.z),

    raining: nbt.byte(0),
    rainTime: nbt.int(180000),
    thundering: nbt.byte(0),
    thunderTime: nbt.int(180000),
    clearWeatherTime: nbt.int(0),

    BorderCenterX: nbt.double(0),
    BorderCenterZ: nbt.double(0),
    BorderSize: nbt.double(options.borderSize),
    BorderSizeLerpTarget: nbt.double(options.borderSize),
    BorderSizeLerpTime: nbt.long(0n),
    BorderSafeZone: nbt.double(5),
    BorderDamagePerBlock: nbt.double(0.2),
    BorderWarningBlocks: nbt.double(5),
    BorderWarningTime: nbt.double(15),

    GameRules: nbt.compound({
      spawnRadius: nbt.string('0'), // появляться точно в точке спавна, а не рядом (иначе можно оказаться в воде)
    }),
  });

  return gzipSync(encodeNbt('', nbt.compound({ Data: data })));
}
