import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

// Файл региона .mca (формат Anvil): хранит до 32 x 32 чанков.
// Устройство файла:
//   байты 0..4095     — таблица, где лежит каждый чанк (смещение и размер в секторах по 4096 байт)
//   байты 4096..8191  — время последнего сохранения каждого чанка
//   дальше            — сами чанки: длина (4 байта), тип сжатия (1 байт, 2 = zlib), сжатые данные

const SECTOR = 4096;

export class RegionWriter {
  chunks = new Map<number, Buffer>();

  /** Добавляет чанк. chunkX и chunkZ — мировые координаты чанка. */
  addChunk(chunkX: number, chunkZ: number, nbtData: Buffer): void {
    const index = (chunkX & 31) + (chunkZ & 31) * 32;
    this.chunks.set(index, deflateSync(nbtData));
  }

  /** Записывает файл региона на диск. timestamp — время в секундах. */
  write(filePath: string, timestamp: number): void {
    const header = Buffer.alloc(SECTOR * 2);
    const parts: Buffer[] = [header];
    let sector = 2; // первые два сектора заняты таблицами

    const indexes = [...this.chunks.keys()].sort((a, b) => a - b);
    for (const index of indexes) {
      const compressed = this.chunks.get(index)!;
      const total = 5 + compressed.length;
      const sectors = Math.ceil(total / SECTOR);
      if (sectors > 255) throw new Error('Чанк слишком большой для формата Anvil');

      const body = Buffer.alloc(sectors * SECTOR);
      body.writeUInt32BE(compressed.length + 1, 0);
      body.writeUInt8(2, 4); // 2 = сжатие zlib
      compressed.copy(body, 5);

      header.writeUInt32BE(sector * 256 + sectors, index * 4);
      header.writeUInt32BE(timestamp >>> 0, SECTOR + index * 4);
      parts.push(body);
      sector += sectors;
    }

    writeFileSync(filePath, Buffer.concat(parts));
  }
}
