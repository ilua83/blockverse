import { existsSync } from 'node:fs';
import path from 'node:path';
import { generateWorld } from './generate.ts';
import { parseSeed, randomSeed } from './random.ts';
import { BIOME_NAMES } from './biomes.ts';

// Запуск генератора из командной строки.
// Пример: npm run generate -- --seed 12345 --size 512 --minecraft

const HELP = `
BLOCKVERSE — генератор миров Minecraft Java Edition 1.12.2

Как запустить:
  npm run generate -- [параметры]

Параметры:
  --seed <число или текст>   seed мира. Одинаковый seed — одинаковый мир. По умолчанию случайный.
  --size <блоки>             сторона квадратного мира в блоках (от 32 до 4096). По умолчанию 512.
  --name <название>          название мира в меню Minecraft.
  --survival                 режим выживания (по умолчанию — творческий).
  --minecraft                сразу сохранить мир в папку saves игры (%APPDATA%\\.minecraft\\saves).
  --out <папка>              куда сохранить мир (по умолчанию — папка output).
  --help                     показать эту справку.

Примеры:
  npm run generate
  npm run generate -- --seed 12345 --minecraft
  npm run generate -- --seed "снежные горы" --size 1024 --name "Мой мир" --minecraft
`;

type Args = Record<string, string | true>;

function parseArgs(argv: string[]): Args {
  const args: Args = {};
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (!item.startsWith('--')) continue;
    const eq = item.indexOf('=');
    if (eq !== -1) {
      args[item.slice(2, eq)] = item.slice(eq + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      args[item.slice(2)] = argv[++i];
    } else {
      args[item.slice(2)] = true;
    }
  }
  return args;
}

/** Убирает из названия папки символы, которые запрещены в Windows. */
function safeFolderName(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').trim();
  return cleaned || 'BLOCKVERSE world';
}

function fail(message: string): never {
  console.error(`\nОшибка: ${message}\nСправка: npm run generate -- --help\n`);
  process.exit(1);
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return;
  }

  const seed = typeof args.seed === 'string' ? parseSeed(args.seed) : randomSeed();

  let size = 512;
  if (args.size !== undefined) {
    size = Number(args.size);
    if (!Number.isFinite(size) || size < 32 || size > 4096) fail('--size должен быть числом от 32 до 4096');
    size = Math.ceil(size / 32) * 32; // округляем до кратного 32
  }

  const name = typeof args.name === 'string' ? args.name : `BLOCKVERSE ${seed}`;
  const gameMode = args.survival ? 'survival' : 'creative';

  let outputRoot: string;
  if (args.minecraft) {
    const appData = process.env.APPDATA;
    if (!appData) fail('не найдена папка APPDATA. Флаг --minecraft работает только в Windows.');
    outputRoot = path.join(appData, '.minecraft', 'saves');
    if (!existsSync(outputRoot)) fail(`не найдена папка Minecraft: ${outputRoot}\nЗапусти игру хотя бы один раз или используй --out.`);
  } else {
    outputRoot = path.resolve(typeof args.out === 'string' ? args.out : 'output');
  }

  // Если мир с таким названием уже есть — добавляем номер, чтобы ничего не перезаписать
  const baseFolder = safeFolderName(name);
  let worldDir = path.join(outputRoot, baseFolder);
  for (let n = 2; existsSync(worldDir); n++) worldDir = path.join(outputRoot, `${baseFolder} (${n})`);

  console.log('\nBLOCKVERSE — генерация мира для Minecraft 1.12.2');
  console.log(`  Seed:   ${seed}`);
  console.log(`  Размер: ${size} x ${size} блоков`);
  console.log(`  Режим:  ${gameMode === 'creative' ? 'творческий' : 'выживание'}\n`);

  const started = Date.now();
  let lastPercent = -1;
  const result = generateWorld({
    seed,
    size,
    name,
    worldDir,
    gameMode,
    onProgress: (done, total) => {
      const percent = Math.floor((done / total) * 100);
      if (percent !== lastPercent) {
        lastPercent = percent;
        process.stdout.write(`\r  Генерация: ${String(percent).padStart(3)}%  (${done} из ${total} чанков)`);
      }
    },
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);

  const total = [...result.biomeColumns.values()].reduce((a, b) => a + b, 0);
  const biomes = [...result.biomeColumns.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => `    ${(BIOME_NAMES[id] ?? `биом ${id}`).padEnd(18)} ${((count / total) * 100).toFixed(1)}%`)
    .join('\n');

  console.log(`\n\nГотово за ${seconds} сек.`);
  console.log(`  Папка мира:      ${result.worldDir}`);
  console.log(`  Точка появления: x=${result.spawn.x}, y=${result.spawn.y}, z=${result.spawn.z}`);
  console.log(`  Карта мира:      ${path.join(result.worldDir, 'preview.png')}`);
  console.log(`  Биомы:\n${biomes}\n`);
  if (!args.minecraft) {
    console.log('Чтобы сыграть: скопируй папку мира в %APPDATA%\\.minecraft\\saves');
    console.log('или запусти генератор с флагом --minecraft.\n');
  }
}

main();
