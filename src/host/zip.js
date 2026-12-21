'use strict';
// Just enough ZIP for Word files: read a file's parts, write new ones. No encryption, no zip64 (Word files over 4 GB).
const zlib = require('zlib');

const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n >>> 0; });
const crc32 = (b) => { let c = ~0; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };

function read(buf, limit = 200e6) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This is not a Word file, or it is damaged.');
  const parts = new Map(); let at = buf.readUInt32LE(end + 16);
  try {
    for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
      if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('bad entry');
      const nameLen = buf.readUInt16LE(at + 28);
      parts.set(buf.toString('utf8', at + 46, at + 46 + nameLen), { method: buf.readUInt16LE(at + 10), size: buf.readUInt32LE(at + 20), full: buf.readUInt32LE(at + 24), at: buf.readUInt32LE(at + 42) });
      at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    }
  } catch { throw new Error('This Word file is damaged.'); }
  function get(name) {
    const p = parts.get(name); if (!p) return null;
    if (p.full > limit) throw new Error('This file is too large to bring in.');
    try {
      const from = p.at + 30 + buf.readUInt16LE(p.at + 26) + buf.readUInt16LE(p.at + 28), raw = buf.subarray(from, from + p.size);
      return p.method === 0 ? raw : zlib.inflateRawSync(raw, { maxOutputLength: limit });
    } catch (e) { throw new Error(e.code === 'ERR_BUFFER_TOO_LARGE' ? 'This file is too large to bring in.' : 'This Word file is damaged.'); }
  }
  return { names: [...parts.keys()], get };
}

// store: keep a file as it is, uncompressed (ebooks need their first file that way)
function write(files) {
  const body = [], index = []; let at = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), data = Buffer.from(f.data), packed = f.store ? data : zlib.deflateRawSync(data);
    const h = Buffer.alloc(26); // shared by both headers: version, flags (UTF-8 names), method, time, date, crc, sizes, name length
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(f.store ? 0 : 8, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE(0x21, 8);
    h.writeUInt32LE(crc32(data), 10); h.writeUInt32LE(packed.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(name.length, 22);
    body.push(Buffer.from('PK\x03\x04'), h, name, packed);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
    index.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, tail.subarray(0, 14), name);
    at += 30 + name.length + packed.length;
  }
  const dir = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, dir, end]);
}

module.exports = { read, write };
