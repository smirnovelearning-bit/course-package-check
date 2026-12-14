// Запуск ядра для одного пакета из терминала. Им пользуется скилл package-check.
//
//   node tools/check.mjs "путь\к\пакету.zip"
//
// Печатает вердикт и замечания и кладет отчет в MD в папку reports/ репозитория.
// Эта папка не входит в git: отчеты не попадут в коммит.
//   --out "папка"  куда положить отчет (по умолчанию reports/ в корне репозитория)
//   --json         напечатать JSON ядра и не писать файл
//
// Вердикт и замечания выдает ядро, а не модель: что здесь напечатано, то и есть в отчете.
// Код выхода: 0 — проверка выполнена (любой вердикт), 2 — проверить не удалось.

import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkPackage } from '../core/index.js';
import { reportToMarkdown } from '../core/report-md.js';
import { reportFileName } from '../core/report.js';
import { inputFromZip } from './zip-input.mjs';

// Отчеты лежат вне git: папка reports/ в .gitignore.
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_REPORT_DIR = path.join(REPO_ROOT, 'reports');

const HELP = `SCORMZilla: проверка одного пакета из терминала

  node tools/check.mjs "путь\\к\\пакету.zip"

Отчет в MD кладется в папку reports/ репозитория (в git она не входит),
имя — <архив>_scormzilla_<ГГГГ-ММ-ДД>.md.

Ключи:
  --out "папка"  куда положить отчет вместо reports/
  --json         напечатать JSON ядра и не писать файл
  -h, --help     эта справка`;

function fail(message) {
  console.error(message);
  process.exit(2);
}

function parseArgs(args) {
  const options = { json: false, out: null, zip: null };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '-h' || arg === '--help') {
      console.log(HELP);
      process.exit(0);
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--out') {
      index += 1;
      if (!args[index]) fail('после --out нужна папка для отчета');
      options.out = args[index];
    } else if (arg.startsWith('--')) {
      fail(`неизвестный ключ: ${arg}\n\n${HELP}`);
    } else if (options.zip === null) {
      options.zip = arg;
    } else {
      fail('за один запуск проверяется один пакет');
    }
  }
  if (!options.zip) fail(`не указан zip-файл\n\n${HELP}`);
  return options;
}

function printSummary(result) {
  const { package: pack, verdict, counts } = result;
  console.log(`SCORMZilla: ${pack.fileName}`);
  console.log(`Вердикт: ${verdict.text}`);
  console.log(
    `Ошибок: ${counts.errors}, предупреждений: ${counts.warnings}, пройдено: ${counts.passed}, ` +
      `не проверяли: ${counts.skipped}, не применяется: ${counts.notApplicable}`,
  );

  // Все замечания целиком есть в файле отчета; в терминал — первые пять мест на проверку.
  const failed = result.checks.filter((check) => check.status === 'failed');
  if (failed.length > 0) {
    console.log('\nЗамечания:');
    for (const check of failed) {
      const level = check.level === 'error' ? 'ошибка' : 'предупреждение';
      console.log(`  ${check.number}. ${check.title} (${level})`);
      console.log(`     Что сделать: ${check.action}`);
      for (const finding of check.findings.slice(0, 5)) {
        const place = finding.path ? ` — ${finding.path}` : '';
        console.log(`     - ${finding.message}${place}`);
      }
      if (check.findings.length > 5) {
        console.log(`     ... и еще ${check.findings.length - 5}`);
      }
    }
  }

  const skipped = result.checks.filter((check) => check.status === 'skipped');
  if (skipped.length > 0) {
    console.log(`\nНе проверяли: ${skipped.map((check) => check.number).join(', ')} — сначала исправьте блокирующую ошибку, подробности в отчете.`);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const zipPath = path.resolve(options.zip);

  let info = null;
  try {
    info = await stat(zipPath);
  } catch {
    fail(`файл не найден: ${zipPath}`);
  }
  if (!info.isFile()) fail(`это не файл: ${zipPath}`);

  let input;
  try {
    input = await inputFromZip(zipPath);
  } catch (error) {
    fail(`файл не читается как zip: ${error.message}`);
  }

  const result = await checkPackage(input);
  const checkedAt = new Date();

  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  printSummary(result);

  const outDir = options.out ? path.resolve(options.out) : DEFAULT_REPORT_DIR;
  const reportPath = path.join(outDir, reportFileName(result, checkedAt, 'md'));
  await mkdir(outDir, { recursive: true });
  await writeFile(reportPath, reportToMarkdown(result, checkedAt), 'utf8');
  console.log(`\nОтчет: ${reportPath}`);
}

main().catch((error) => {
  console.error(`Не получилось проверить: ${error.message}`);
  process.exit(2);
});
