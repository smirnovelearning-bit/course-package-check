// Сборка демо-пакетов: каждая папка из samples/src/ упаковывается в samples/<имя>.zip.
// Запуск из папки продукта: node tools/build-samples.mjs
//
// Скрипт ничего не меняет в содержимом: что лежит в папке, то и попадает в архив.
// Ошибки в сломанных пакетах заложены руками прямо в их папках.
// После сборки скрипт сверяет каждую сломанную папку с исправной той же версии SCORM
// (good/ для 1.2, good-2004/ для 2004 и для broken-xapi) и печатает, чем она отличается:
// так видно, что в сломанном пакете нет случайных расхождений.

import { createRequire } from 'node:module';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const JSZip = require('../vendor/jszip.min.js');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = path.join(root, 'samples', 'src');
const outDir = path.join(root, 'samples');

// Одна дата на все файлы, заведомо в прошлом: повторная сборка дает такой же архив,
// а архиватор не считает распакованные файлы «измененными».
const FIXED_DATE = new Date(Date.UTC(2026, 0, 1, 12, 0, 0));

async function listFiles(dir, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await listFiles(path.join(dir, entry.name), rel)));
    } else {
      files.push(rel);
    }
  }
  return files.sort();
}

// Файлы, которых нет в папке-исходнике: они хранятся только в собранном архиве.
// video/intro.mp4 весит 31 МБ и ронял синхронизацию OneDrive, поэтому на диск его не кладем.
const FROM_ZIP = {
  'broken-all': ['video/intro.mp4', '__MACOSX/video/._intro.mp4'],
};

async function readFromZip(name, rel) {
  const zipPath = path.join(outDir, `${name}.zip`);
  let zip;
  try {
    zip = await JSZip.loadAsync(await readFile(zipPath));
  } catch {
    throw new Error(`Нет архива ${path.relative(root, zipPath)}, а файла ${rel} нет в samples/src/${name}/`);
  }
  const entry = zip.file(rel);
  if (!entry) throw new Error(`В архиве ${name}.zip нет файла ${rel}`);
  console.log(`${name}: ${rel} взят из архива`);
  return entry.async('nodebuffer');
}

async function readPackage(name) {
  const dir = path.join(srcRoot, name);
  const contents = new Map();
  for (const rel of await listFiles(dir)) {
    contents.set(rel, await readFile(path.join(dir, rel)));
  }
  for (const rel of FROM_ZIP[name] ?? []) {
    if (!contents.has(rel)) contents.set(rel, await readFromZip(name, rel));
  }
  // Порядок файлов в архиве — как в папке, по алфавиту: иначе повторная сборка даст другой архив.
  return new Map([...contents].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

async function buildZip(name, contents) {
  const zip = new JSZip();
  for (const [rel, data] of contents) {
    zip.file(rel, data, { date: FIXED_DATE, createFolders: true });
  }
  // Записи папок получают ту же дату, что и файлы.
  zip.forEach((relPath, entry) => { entry.date = FIXED_DATE; });
  const data = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  await writeFile(path.join(outDir, `${name}.zip`), data);
  return data.length;
}

// Исправные образцы: имя папки начинается с good. Сломанный пакет сверяется с good/,
// если здесь не указан другой образец.
const BASE = {
  'broken-all': 'good-2004',
  // Пакет SCORM 2004, который переделали в xAPI вручную: дописали tincan.xml, остальное не тронули.
  'broken-xapi': 'good-2004',
};

// Чем папка отличается от образца. Понимает случай «все лежит в одной вложенной папке».
function compareWithGood(good, contents) {
  let wrapper = null;
  let current = contents;
  const tops = new Set([...contents.keys()].map((p) => p.split('/')[0]));
  if (tops.size === 1 && !contents.has('imsmanifest.xml')) {
    wrapper = [...tops][0];
    current = new Map([...contents].map(([p, d]) => [p.slice(wrapper.length + 1), d]));
  }
  const changed = [...current.keys()].filter((p) => good.has(p) && !good.get(p).equals(current.get(p)));
  const extra = [...current.keys()].filter((p) => !good.has(p));
  const missing = [...good.keys()].filter((p) => !current.has(p));

  const parts = [];
  if (wrapper) parts.push(`все файлы лежат в папке ${wrapper}/`);
  if (changed.length) parts.push(`изменены: ${changed.join(', ')}`);
  if (extra.length) parts.push(`лишние: ${extra.join(', ')}`);
  if (missing.length) parts.push(`не хватает: ${missing.join(', ')}`);
  return parts.length ? parts.join('; ') : 'совпадает с образцом';
}

const isGood = (name) => name.startsWith('good');
const names = (await readdir(srcRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort((a, b) => (isGood(a) !== isGood(b) ? (isGood(a) ? -1 : 1) : a.localeCompare(b)));

const samples = new Map();
for (const name of names) {
  const contents = await readPackage(name);
  samples.set(name, contents);
  const bytes = await buildZip(name, contents);
  let note = 'образец';
  if (!isGood(name)) {
    const base = BASE[name] ?? 'good';
    note = `отличия от ${base} — ${compareWithGood(samples.get(base), contents)}`;
  }
  console.log(`${name}.zip: ${contents.size} файлов, ${bytes} байт; ${note}`);
}
