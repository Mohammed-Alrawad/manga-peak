/*
 * zip.js: writes ZIP files in the browser, with no library to download.
 *
 * Images are already compressed, so entries are stored as they are ("store"
 * method). Names are UTF-8, so Arabic file names survive.
 */
(function (MP) {
  'use strict';

  const CRC = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /** Little-endian record from [byteSize, value] pairs. */
  function record(fields) {
    const view = new DataView(new ArrayBuffer(fields.reduce((n, [size]) => n + size, 0)));
    let at = 0;
    fields.forEach(([size, value]) => {
      if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true);
      at += size;
    });
    return new Uint8Array(view.buffer);
  }

  /** files = [{ name, blob }] → Promise<Blob> */
  MP.zip = async function (files) {
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const body = [];
    const index = [];
    let offset = 0;
    for (const { name, blob } of files) {
      const label = new TextEncoder().encode(name);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const shared = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, date], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, label.length], [2, 0]];
      const head = record([[4, 0x04034b50], ...shared]);
      body.push(head, label, bytes);
      index.push(record([[4, 0x02014b50], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), label);
      offset += head.length + label.length + bytes.length;
    }
    const size = index.reduce((n, part) => n + part.length, 0);
    const end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]]);
    return new Blob([...body, ...index, end], { type: 'application/zip' });
  };

  /** Hands a blob to the browser as a download. */
  MP.download = function (blob, name) {
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  /** Keeps letters of any script and turns the rest into dashes. */
  MP.fileName = (s) => (String(s).normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'chapter');
})((window.MP = window.MP || {}));
