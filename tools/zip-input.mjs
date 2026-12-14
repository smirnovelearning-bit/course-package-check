// Превращает zip-файл на диске во вход ядра: { fileName, files, readText }.
// Нужен тесту, а позже — скрипту check.mjs для скилла. На странице ту же работу делает app.js.

import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(import.meta.url);
const JSZip = require('../vendor/jszip.min.js');

export async function inputFromZip(zipPath) {
  const zip = await JSZip.loadAsync(await readFile(zipPath));
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);

  const files = [];
  for (const entry of entries) {
    // Размер без сжатия: у JSZip он лежит во внутреннем поле, для надежности считаем по содержимому.
    const size = entry._data?.uncompressedSize ?? (await entry.async('uint8array')).length;
    files.push({ path: entry.name, size });
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  return {
    fileName: path.basename(zipPath),
    files,
    async readText(filePath) {
      const entry = zip.file(filePath);
      if (!entry) throw new Error(`Нет файла в архиве: ${filePath}`);
      return new TextDecoder('utf-8').decode(await entry.async('uint8array'));
    },
  };
}
