// Запись данных в формате NBT (Named Binary Tag).
// В этом формате Minecraft хранит почти всё: level.dat, чанки, игроков.
// Все числа записываются в порядке big-endian (старший байт первым).

export const TAG = {
  END: 0,
  BYTE: 1,
  SHORT: 2,
  INT: 3,
  LONG: 4,
  FLOAT: 5,
  DOUBLE: 6,
  BYTE_ARRAY: 7,
  STRING: 8,
  LIST: 9,
  COMPOUND: 10,
  INT_ARRAY: 11,
} as const;

export type Tag =
  | { type: 1; value: number }
  | { type: 2; value: number }
  | { type: 3; value: number }
  | { type: 4; value: bigint }
  | { type: 5; value: number }
  | { type: 6; value: number }
  | { type: 7; value: Uint8Array }
  | { type: 8; value: string }
  | { type: 9; itemType: number; value: Tag[] }
  | { type: 10; value: Record<string, Tag> }
  | { type: 11; value: Int32Array };

/** Удобные функции для создания тегов. */
export const nbt = {
  byte: (value: number): Tag => ({ type: 1, value }),
  short: (value: number): Tag => ({ type: 2, value }),
  int: (value: number): Tag => ({ type: 3, value }),
  long: (value: bigint): Tag => ({ type: 4, value }),
  float: (value: number): Tag => ({ type: 5, value }),
  double: (value: number): Tag => ({ type: 6, value }),
  byteArray: (value: Uint8Array): Tag => ({ type: 7, value }),
  string: (value: string): Tag => ({ type: 8, value }),
  list: (itemType: number, value: Tag[]): Tag => ({ type: 9, itemType, value }),
  compound: (value: Record<string, Tag>): Tag => ({ type: 10, value }),
  intArray: (value: Int32Array): Tag => ({ type: 11, value }),
};

/** Растущий буфер для записи байтов. */
class ByteWriter {
  buffer: Buffer = Buffer.alloc(64 * 1024);
  position = 0;

  ensure(extra: number): void {
    if (this.position + extra <= this.buffer.length) return;
    let size = this.buffer.length * 2;
    while (size < this.position + extra) size *= 2;
    const next = Buffer.alloc(size);
    this.buffer.copy(next, 0, 0, this.position);
    this.buffer = next;
  }

  u8(value: number): void {
    this.ensure(1);
    this.buffer.writeUInt8(value & 0xff, this.position);
    this.position += 1;
  }

  i16(value: number): void {
    this.ensure(2);
    this.buffer.writeInt16BE(value, this.position);
    this.position += 2;
  }

  u16(value: number): void {
    this.ensure(2);
    this.buffer.writeUInt16BE(value, this.position);
    this.position += 2;
  }

  i32(value: number): void {
    this.ensure(4);
    this.buffer.writeInt32BE(value | 0, this.position);
    this.position += 4;
  }

  i64(value: bigint): void {
    this.ensure(8);
    this.buffer.writeBigInt64BE(BigInt.asIntN(64, value), this.position);
    this.position += 8;
  }

  f32(value: number): void {
    this.ensure(4);
    this.buffer.writeFloatBE(value, this.position);
    this.position += 4;
  }

  f64(value: number): void {
    this.ensure(8);
    this.buffer.writeDoubleBE(value, this.position);
    this.position += 8;
  }

  bytes(data: Uint8Array): void {
    this.ensure(data.length);
    this.buffer.set(data, this.position);
    this.position += data.length;
  }

  result(): Buffer {
    return this.buffer.subarray(0, this.position);
  }
}

function writeString(writer: ByteWriter, text: string): void {
  // Minecraft использует «модифицированный UTF-8». Для обычного текста (включая русский) он совпадает с UTF-8.
  const encoded = Buffer.from(text, 'utf8');
  if (encoded.length > 65535) throw new Error('Строка слишком длинная для NBT');
  writer.u16(encoded.length);
  writer.bytes(encoded);
}

function writePayload(writer: ByteWriter, tag: Tag): void {
  switch (tag.type) {
    case 1: writer.u8(tag.value); break;
    case 2: writer.i16(tag.value); break;
    case 3: writer.i32(tag.value); break;
    case 4: writer.i64(tag.value); break;
    case 5: writer.f32(tag.value); break;
    case 6: writer.f64(tag.value); break;
    case 7:
      writer.i32(tag.value.length);
      writer.bytes(tag.value);
      break;
    case 8: writeString(writer, tag.value); break;
    case 9:
      writer.u8(tag.itemType);
      writer.i32(tag.value.length);
      for (const item of tag.value) {
        if (item.type !== tag.itemType) throw new Error('В NBT-списке все элементы должны быть одного типа');
        writePayload(writer, item);
      }
      break;
    case 10:
      for (const [name, child] of Object.entries(tag.value)) {
        writer.u8(child.type);
        writeString(writer, name);
        writePayload(writer, child);
      }
      writer.u8(TAG.END);
      break;
    case 11:
      writer.i32(tag.value.length);
      for (const value of tag.value) writer.i32(value);
      break;
  }
}

/** Кодирует корневой тег (обычно compound) в байты NBT. */
export function encodeNbt(rootName: string, root: Tag): Buffer {
  const writer = new ByteWriter();
  writer.u8(root.type);
  writeString(writer, rootName);
  writePayload(writer, root);
  return writer.result();
}
