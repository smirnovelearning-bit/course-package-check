// Проверка самой SCORMZilla. Запуск из папки продукта: node tests/run.mjs
//
// Часть 1: демо-пакеты из samples/. Исправный чист, в каждом сломанном найдена именно заложенная ошибка.
// Часть 2: случаи без своего демо-пакета. Берем манифест исправного пакета и портим его прямо в тесте.
// Часть 3: то же для xAPI — портим tincan.xml и код курса из good-xapi.zip (задача 2.3).
// Часть 4: отчет в MD и HTML (задача 2.5) — полнота, повторяемость, имя файла, недоверенный текст.

import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { checkPackage } from '../core/index.js';
import { inputFromZip } from '../tools/zip-input.mjs';
import { reportFileName } from '../core/report.js';
import { reportToMarkdown } from '../core/report-md.js';
import { reportToHtml } from '../core/report-html.js';

const samplesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'samples');
const sample = (name) => inputFromZip(path.join(samplesDir, `${name}.zip`));

let failedCount = 0;
async function test(name, body) {
  try {
    await body();
    console.log(`  ок      ${name}`);
  } catch (error) {
    failedCount += 1;
    console.log(`  ОШИБКА  ${name}`);
    console.log(`          ${String(error.message).split('\n').join('\n          ')}`);
  }
}

const failedCodes = (result) => result.checks.filter((check) => check.status === 'failed').map((check) => check.code);
const skippedCodes = (result) => result.checks.filter((check) => check.status === 'skipped').map((check) => check.code);
// Проверки, которым нужен прочитанный манифест: пропускаются, если его нет или он не читается.
const NEED_MANIFEST = ['standard-version', 'entry-point', 'launch-file-exists', 'listed-files-exist', 'identifiers', 'schemas-namespaces', 'unlisted-files', 'lms-api-calls'];
const byCode = (result, code) => result.checks.find((check) => check.code === code);

// Общие правила формата: выполняются для любого пакета.
const ALL_CODES = [
  'manifest-in-root', 'manifest-xml-valid', 'standard-version', 'entry-point', 'launch-file-exists',
  'listed-files-exist', 'identifiers', 'schemas-namespaces', 'unlisted-files', 'junk-files',
  'file-names', 'size-limits', 'lms-api-calls',
];

function assertFormat(result) {
  assert.equal(result.formatVersion, 1);
  assert.deepEqual(result.checks.map((check) => check.code), ALL_CODES, 'всегда все 13 проверок в порядке номеров');
  assert.deepEqual(result.checks.map((check) => check.number), result.checks.map((_, index) => index + 1));
  const { errors, warnings, passed, skipped, notApplicable } = result.counts;
  assert.equal(errors + warnings + passed + skipped + notApplicable, 13, 'сумма счетчиков должна быть 13');
  assert.equal(notApplicable, result.checks.filter((check) => check.status === 'na').length);
  // «Не применяется» бывает только у xAPI и только у проверки 6 (решение задачи 2.3).
  const na = result.checks.filter((check) => check.status === 'na').map((check) => check.code);
  assert.deepEqual(na, result.package.type === 'xapi' ? ['listed-files-exist'] : [], 'статус na — только проверка 6 у xAPI');
  // В замечаниях только message, path и line: служебные поля в JSON не попадают.
  for (const check of result.checks) {
    for (const finding of check.findings) {
      assert.ok(Object.keys(finding).every((key) => ['message', 'path', 'line'].includes(key)), `${check.code}: лишнее поле в замечании`);
    }
  }
  for (const check of result.checks) {
    assert.equal('blockedBy' in check, check.status === 'skipped', `${check.code}: blockedBy только у пропущенных`);
    assert.equal('reason' in check, check.status === 'na', `${check.code}: reason только у неприменимых`);
    if (check.status === 'na') assert.ok(typeof check.reason === 'string' && check.reason !== '', `${check.code}: пустая причина`);
    for (const field of ['meaning', 'action', 'fix']) {
      assert.equal(field in check, check.status === 'failed', `${check.code}: поле ${field} только у несданных`);
      if (field in check) assert.ok(typeof check[field] === 'string' && check[field] !== '', `${check.code}: пустое поле ${field}`);
    }
    assert.equal(check.findings.length > 0, check.status === 'failed', `${check.code}: замечания только у несданных`);
  }
  assert.ok(!/\d{4}-\d{2}-\d{2}T/.test(JSON.stringify(result)), 'в результате не должно быть даты и времени');
}

console.log('Демо-пакеты');

await test('good.zip: ни одной ошибки и ни одного предупреждения', async () => {
  const result = await checkPackage(await sample('good'));
  assertFormat(result);
  assert.equal(result.verdict.code, 'ok');
  assert.equal(result.verdict.text, 'Можно отправлять');
  assert.ok(result.checks.every((check) => check.status === 'passed'));
  assert.deepEqual(
    { type: result.package.type, version: result.package.version, launchFile: result.package.launchFile },
    { type: 'scorm', version: '1.2', launchFile: 'index.html' },
  );
  assert.equal(result.package.title, 'Как заваривать чай: три правила');
  assert.equal(result.package.manifestPath, 'imsmanifest.xml');
  assert.equal(result.package.fileCount, 10);
});

await test('broken-folder-inside.zip: проверка 1, остальные выполнены по манифесту из папки', async () => {
  const result = await checkPackage(await sample('broken-folder-inside'));
  assertFormat(result);
  assert.equal(result.verdict.text, 'Отправлять рано');
  assert.deepEqual(failedCodes(result), ['manifest-in-root']);
  assert.deepEqual(result.counts, { errors: 1, warnings: 0, passed: 12, skipped: 0, notApplicable: 0 });
  const first = byCode(result, 'manifest-in-root');
  assert.deepEqual(first.findings, [
    { message: 'Манифест найден во вложенной папке', path: 'tea-course/imsmanifest.xml' },
  ]);
  assert.equal(first.action, 'положите манифест в корень архива');
  assert.match(first.meaning, /^LMS не распознает архив как курс.*Остальные пункты проверены так, как если бы манифест лежал в корне\.$/);
  // Сведения о пакете прочитаны из манифеста в папке; стартовый файл — от папки манифеста.
  assert.deepEqual(
    { type: result.package.type, version: result.package.version, launchFile: result.package.launchFile, manifestPath: result.package.manifestPath },
    { type: 'scorm', version: '1.2', launchFile: 'index.html', manifestPath: 'tea-course/imsmanifest.xml' },
  );
  assert.equal(result.package.title, 'Как заваривать чай: три правила');
});

await test('broken-manifest-xml.zip: проверка 2 с номером строки, зависящие от манифеста пропущены, 10–12 выполнены', async () => {
  const result = await checkPackage(await sample('broken-manifest-xml'));
  assertFormat(result);
  assert.equal(result.verdict.text, 'Отправлять рано');
  assert.deepEqual(failedCodes(result), ['manifest-xml-valid']);
  assert.deepEqual(skippedCodes(result), NEED_MANIFEST);
  const [finding] = byCode(result, 'manifest-xml-valid').findings;
  assert.equal(finding.path, 'imsmanifest.xml');
  assert.equal(finding.line, 18);
  assert.match(finding.message, /не закрыт тег <item>/);
  assert.ok(result.checks.filter((check) => check.status === 'skipped').every((check) => check.blockedBy === 'manifest-xml-valid'));
  // Мусор, имена и вес от манифеста не зависят и проверены.
  assert.deepEqual(['junk-files', 'file-names', 'size-limits'].map((code) => byCode(result, code).status), ['passed', 'passed', 'passed']);
});

await test('broken-launch-missing.zip: только проверка 5, названы оба имени файла', async () => {
  const result = await checkPackage(await sample('broken-launch-missing'));
  assertFormat(result);
  assert.equal(result.verdict.text, 'Отправлять рано');
  assert.deepEqual(failedCodes(result), ['launch-file-exists']);
  const [finding] = byCode(result, 'launch-file-exists').findings;
  assert.match(finding.message, /«Index\.html».*«index\.html».*регистр/);
});

await test('good-2004.zip: SCORM 2004 4th Edition, ни одной ошибки и ни одного предупреждения', async () => {
  const result = await checkPackage(await sample('good-2004'));
  assertFormat(result);
  assert.equal(result.verdict.code, 'ok');
  assert.ok(result.checks.every((check) => check.status === 'passed'));
  assert.deepEqual(
    { type: result.package.type, version: result.package.version, edition: result.package.edition, launchFile: result.package.launchFile },
    { type: 'scorm', version: '2004', edition: 4, launchFile: 'index.html' },
  );
  // Полный набор схем SCORM 2004 4th Edition: 17 файлов, плюс манифест и 5 файлов курса.
  assert.equal(result.package.fileCount, 23);
});

await test('broken-all.zip: все совместимые ошибки за одну загрузку, проверка 5 пропущена из-за 4', async () => {
  const result = await checkPackage(await sample('broken-all'));
  assertFormat(result);
  assert.equal(result.verdict.text, 'Отправлять рано');
  assert.deepEqual(result.counts, { errors: 2, warnings: 7, passed: 3, skipped: 1, notApplicable: 0 });
  assert.deepEqual(failedCodes(result), [
    'entry-point', 'listed-files-exist', 'identifiers', 'schemas-namespaces', 'unlisted-files',
    'junk-files', 'file-names', 'size-limits', 'lms-api-calls',
  ]);
  assert.deepEqual(skippedCodes(result), ['launch-file-exists']);
  assert.equal(byCode(result, 'launch-file-exists').blockedBy, 'entry-point');
  assert.equal(result.package.version, '2004');

  const messages = (code) => byCode(result, code).findings.map((finding) => finding.message);
  const paths = (code) => byCode(result, code).findings.map((finding) => finding.path);
  assert.deepEqual(messages('entry-point'), ['Атрибут default у <organizations> указывает на «DEMO_TEA_ORG», но организации с таким идентификатором нет']);
  assert.deepEqual(messages('listed-files-exist'), ['Файла «img/step-2.png» нет в архиве']);
  assert.match(messages('identifiers')[0], /«DEMO_TEA» повторяется: у пункта .* и у ресурса/);
  // Пять схем по адресам в интернете и одно неверное пространство имен.
  assert.equal(messages('schemas-namespaces').filter((message) => /адресом в интернете/.test(message)).length, 5);
  assert.ok(messages('schemas-namespaces').some((message) => /adlnav_v1p1.*adlnav_v1p3/.test(message)));
  assert.equal(messages('schemas-namespaces').length, 6);
  assert.deepEqual(paths('unlisted-files'), ['css/style_old.css']);
  assert.match(messages('junk-files')[0], /__MACOSX: файлов внутри — 6/);
  assert.equal(messages('junk-files').length, 2);
  assert.deepEqual(paths('file-names'), ['img/чайник заварочный.svg']);
  assert.deepEqual(paths('size-limits'), ['video/intro.mp4']);
  assert.match(messages('lms-api-calls')[0], /объявляет SCORM 2004.*только SCORM 1\.2/);
});

await test('good-xapi.zip: xAPI-пакет чист, проверка 6 не применяется', async () => {
  const result = await checkPackage(await sample('good-xapi'));
  assertFormat(result);
  assert.equal(result.verdict.code, 'ok');
  assert.deepEqual(result.counts, { errors: 0, warnings: 0, passed: 12, skipped: 0, notApplicable: 1 });
  assert.equal(byCode(result, 'listed-files-exist').status, 'na');
  assert.equal(byCode(result, 'listed-files-exist').reason, 'У xAPI-пакета в tincan.xml файлы не перечисляют, сверять нечего.');
  assert.deepEqual(
    { type: result.package.type, version: result.package.version, edition: result.package.edition, launchFile: result.package.launchFile, manifestPath: result.package.manifestPath },
    { type: 'xapi', version: null, edition: null, launchFile: 'index.html', manifestPath: 'tincan.xml' },
  );
  assert.equal(result.package.title, 'Как заваривать чай: три правила');
  assert.equal(result.package.fileCount, 6);
  // У части проверок для xAPI свои названия.
  assert.equal(byCode(result, 'standard-version').title, 'Курс описан в tincan.xml');
  assert.equal(byCode(result, 'unlisted-files').title, 'Нет следов SCORM и файлов вне курса');
});

await test('broken-xapi.zip: SCORM 2004, переделанный в xAPI вручную, — 5, 7, 8, 9, 13 за одну загрузку', async () => {
  const result = await checkPackage(await sample('broken-xapi'));
  assertFormat(result);
  assert.equal(result.verdict.text, 'Отправлять рано');
  assert.equal(result.package.type, 'xapi');
  assert.deepEqual(result.counts, { errors: 1, warnings: 4, passed: 7, skipped: 0, notApplicable: 1 });
  assert.deepEqual(failedCodes(result), ['launch-file-exists', 'identifiers', 'schemas-namespaces', 'unlisted-files', 'lms-api-calls']);

  const messages = (code) => byCode(result, code).findings.map((finding) => finding.message);
  assert.match(messages('launch-file-exists')[0], /В tincan\.xml стартовый файл назван «Index\.html».*«index\.html».*регистр/);
  assert.equal(byCode(result, 'launch-file-exists').findings[0].line, 7);
  assert.deepEqual(messages('identifiers'), ['Адрес активности «tea-course» не полный: нужна схема в начале, например https://']);
  assert.match(messages('schemas-namespaces')[0], /не указано пространство имен/);
  assert.deepEqual(messages('unlisted-files'), [
    'В xAPI-пакете остался манифест SCORM',
    'В корне пакета лежат схемы SCORM: 17 файлов (.xsd, .dtd). xAPI-пакету они не нужны',
  ]);
  assert.equal(byCode(result, 'unlisted-files').action, 'удалите из пакета файлы SCORM');
  assert.match(messages('lms-api-calls')[0], /оформлен как xAPI.*только обращения SCORM 2004: запуск \(Initialize\)/);
  assert.equal(byCode(result, 'lms-api-calls').action, 'подключите к курсу xAPI-адаптер');
});

await test('один и тот же пакет дает один и тот же результат', async () => {
  const first = JSON.stringify(await checkPackage(await sample('broken-launch-missing')));
  const second = JSON.stringify(await checkPackage(await sample('broken-launch-missing')));
  assert.equal(first, second);
});

console.log('Случаи без демо-пакета');

const goodInput = await sample('good');
const goodManifest = await goodInput.readText('imsmanifest.xml');

// Исправный пакет с подмененным манифестом и, если надо, списком файлов.
// manifestAt — где в архиве лежит манифест; folder — папка, в которую «упаковали» весь пакет.
// texts — подмена содержимого отдельных файлов (путь без папки → текст).
function variant({ manifest = goodManifest, files = goodInput.files, manifestAt = 'imsmanifest.xml', folder = '', texts = {} } = {}) {
  const inFolder = folder === '' ? files : files.map((file) => ({ ...file, path: folder + file.path }));
  return {
    fileName: 'variant.zip',
    files: inFolder,
    readText: async (filePath) => {
      if (filePath === folder + manifestAt) return manifest;
      if (!filePath.startsWith(folder)) throw new Error(`Нет файла в архиве: ${filePath}`);
      const inner = filePath.slice(folder.length);
      if (inner in texts) return texts[inner];
      return goodInput.readText(inner);
    },
  };
}
const edit = (from, to) => {
  assert.ok(goodManifest.includes(from), `в манифесте good нет строки: ${from}`);
  return goodManifest.replace(from, to);
};

// Тот же демо-курс, но SCORM 2004 4th Edition: манифест по образцу пакетов Storyline, схемы в корне, адаптер 2004.
// Своего демо-пакета 2004 пока нет (задача 2.2), поэтому собираем его прямо в тесте.
const SCHEMAS_2004 = ['imscp_v1p1.xsd', 'adlcp_v1p3.xsd', 'adlseq_v1p3.xsd', 'adlnav_v1p3.xsd', 'imsss_v1p0.xsd'];
const MANIFEST_2004 = `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="course_demo_tea_2004" version="1"
          xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"
          xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"
          xmlns:adlseq="http://www.adlnet.org/xsd/adlseq_v1p3"
          xmlns:adlnav="http://www.adlnet.org/xsd/adlnav_v1p3"
          xmlns:imsss="http://www.imsglobal.org/xsd/imsss"
          xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
          xsi:schemaLocation="http://www.imsglobal.org/xsd/imscp_v1p1 imscp_v1p1.xsd
                              http://www.adlnet.org/xsd/adlcp_v1p3 adlcp_v1p3.xsd
                              http://www.adlnet.org/xsd/adlseq_v1p3 adlseq_v1p3.xsd
                              http://www.adlnet.org/xsd/adlnav_v1p3 adlnav_v1p3.xsd
                              http://www.imsglobal.org/xsd/imsss imsss_v1p0.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>2004 4th Edition</schemaversion>
  </metadata>
  <organizations default="demo_tea_org">
    <organization identifier="demo_tea_org">
      <title>Как заваривать чай: три правила</title>
      <item identifier="DEMO_TEA_SCO" identifierref="DEMO_TEA_RES">
        <title>Как заваривать чай: три правила</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="DEMO_TEA_RES" type="webcontent" adlcp:scormType="sco" href="index.html">
      <file href="index.html"/>
      <file href="css/style.css"/>
      <file href="js/scorm-api.js"/>
      <file href="js/course.js"/>
      <file href="img/cover.svg"/>
    </resource>
  </resources>
</manifest>
`;
const API_2004 = `var api = window.parent.API_1484_11;
api.Initialize('');
api.SetValue('cmi.completion_status', 'completed');
api.SetValue('cmi.success_status', 'passed');
api.SetValue('cmi.score.scaled', '0.9');
api.Commit('');
api.Terminate('');
`;
function scorm2004({ manifest = MANIFEST_2004, files, texts = {} } = {}) {
  const base = files ?? [
    ...goodInput.files.filter((file) => !file.path.endsWith('.xsd')),
    ...SCHEMAS_2004.map((name) => ({ path: name, size: 4000 })),
  ];
  return variant({ manifest, files: base, texts: { 'js/scorm-api.js': API_2004, ...texts } });
}
const edit2004 = (from, to) => {
  assert.ok(MANIFEST_2004.includes(from), `в манифесте 2004 нет строки: ${from}`);
  return MANIFEST_2004.replace(from, to);
};

await test('проверка 1: в архиве вообще нет манифеста', async () => {
  const result = await checkPackage(variant({ files: goodInput.files.filter((file) => file.path !== 'imsmanifest.xml') }));
  assertFormat(result);
  assert.deepEqual(byCode(result, 'manifest-in-root').findings, [{ message: 'В архиве нет ни imsmanifest.xml (SCORM), ни tincan.xml (xAPI)' }]);
  // Совет другой: переупаковка не поможет, это вообще не SCORM- и не xAPI-пакет.
  assert.equal(byCode(result, 'manifest-in-root').action, 'опубликуйте курс как SCORM- или xAPI-пакет');
  assert.match(byCode(result, 'manifest-in-root').fix, /не SCORM- и не xAPI-пакет/);
  assert.equal(result.package.type, 'unknown');
});

await test('проверка 1: имя манифеста написано не строчными буквами, остальное проверено', async () => {
  const files = goodInput.files.map((file) => (file.path === 'imsmanifest.xml' ? { ...file, path: 'IMSManifest.xml' } : file));
  const result = await checkPackage(variant({ files, manifestAt: 'IMSManifest.xml' }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['manifest-in-root']);
  assert.equal(result.counts.skipped, 0);
  const first = byCode(result, 'manifest-in-root');
  assert.equal(first.action, 'переименуйте файл манифеста в imsmanifest.xml');
  assert.match(first.meaning, /проверены так, как если бы манифест лежал в корне/);
  assert.equal(result.package.manifestPath, 'IMSManifest.xml');
  assert.equal(result.package.launchFile, 'index.html');
});

await test('проверка 1: манифест в папке и битый XML — обе ошибки за одну загрузку', async () => {
  const result = await checkPackage(variant({ folder: 'course/', manifest: edit('</organizations>', '') }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['manifest-in-root', 'manifest-xml-valid']);
  const [finding] = byCode(result, 'manifest-xml-valid').findings;
  assert.equal(finding.path, 'course/imsmanifest.xml');
  assert.equal(typeof finding.line, 'number');
  assert.deepEqual(skippedCodes(result), NEED_MANIFEST);
  assert.equal(result.package.type, 'unknown');
  assert.equal(result.package.manifestPath, 'course/imsmanifest.xml');
});

await test('проверка 1: манифест в папке и нет стартового файла — обе ошибки за одну загрузку', async () => {
  const files = goodInput.files.filter((file) => file.path !== 'index.html');
  const result = await checkPackage(variant({ folder: 'course/', files }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['manifest-in-root', 'launch-file-exists']);
  const [finding] = byCode(result, 'launch-file-exists').findings;
  // Путь в замечании — настоящий путь в архиве, чтобы было понятно, где искать.
  assert.match(finding.message, /«course\/index\.html» нет в архиве/);
  assert.equal(finding.path, 'course/imsmanifest.xml');
});

await test('проверка 1: несколько манифестов во вложенных папках — берем ближний к корню', async () => {
  const files = [
    ...goodInput.files.map((file) => ({ ...file, path: 'course/' + file.path })),
    { path: 'backup/old/imsmanifest.xml', size: 120 },
  ];
  // Пакет упакован в папку course/, и поглубже лежит лишняя копия манифеста.
  const withCopy = await checkPackage({ ...variant({ folder: 'course/' }), files });
  assert.deepEqual(failedCodes(withCopy), ['manifest-in-root']);
  assert.equal(withCopy.package.manifestPath, 'course/imsmanifest.xml');
  assert.deepEqual(byCode(withCopy, 'manifest-in-root').findings.map((finding) => finding.path), [
    'course/imsmanifest.xml',
    'backup/old/imsmanifest.xml',
  ]);
  assert.match(byCode(withCopy, 'manifest-in-root').meaning, /Манифестов в архиве несколько.*course\/imsmanifest\.xml/);
});

await test('проверка 1: манифест из служебной папки __MACOSX не считается, о папке говорит проверка 10', async () => {
  const files = [...goodInput.files, { path: '__MACOSX/imsmanifest.xml', size: 120 }];
  const result = await checkPackage(variant({ files }));
  assert.deepEqual(failedCodes(result), ['junk-files']);
});

await test('проверка 3: SCORM 2004 распознан вместе с редакцией, весь пакет 2004 чист', async () => {
  const result = await checkPackage(scorm2004());
  assertFormat(result);
  assert.deepEqual(failedCodes(result), []);
  assert.deepEqual([result.package.version, result.package.edition], ['2004', 4]);
  assert.equal(result.verdict.code, 'ok');
});

await test('проверки 8 и 13: в schemaversion 2004, а пространства имен и код курса от 1.2', async () => {
  const result = await checkPackage(variant({ manifest: edit('<schemaversion>1.2<', '<schemaversion>2004 4th Edition<') }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['schemas-namespaces', 'lms-api-calls']);
  assert.equal(result.verdict.code, 'warn');
  assert.match(byCode(result, 'lms-api-calls').findings[0].message, /объявляет SCORM 2004.*только SCORM 1\.2/);
});

await test('проверка 3: без schemaversion версия берется из пространств имен', async () => {
  const result = await checkPackage(variant({ manifest: edit('<schemaversion>1.2</schemaversion>', '') }));
  assert.deepEqual(failedCodes(result), []);
  assert.equal(result.package.version, '1.2');
});

await test('проверка 3: непонятное значение schemaversion', async () => {
  const result = await checkPackage(variant({ manifest: edit('<schemaversion>1.2<', '<schemaversion>latest<') }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['standard-version']);
  assert.match(byCode(result, 'standard-version').findings[0].message, /«latest»/);
});

await test('проверка 4: пункт ссылается на несуществующий ресурс, проверка 5 пропущена', async () => {
  const result = await checkPackage(variant({ manifest: edit('identifierref="DEMO_TEA_RES"', 'identifierref="DEMO_TEA_OTHER"') }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['entry-point']);
  assert.match(byCode(result, 'entry-point').findings[0].message, /«DEMO_TEA_OTHER»/);
  assert.equal(byCode(result, 'launch-file-exists').blockedBy, 'entry-point');
  assert.equal(result.package.launchFile, null);
});

await test('проверка 4: default у organizations не совпадает с identifier организации', async () => {
  const from = goodManifest.match(/<organizations default="[^"]+"/)?.[0];
  assert.ok(from, 'в манифесте good нет <organizations default="…">');
  const result = await checkPackage(variant({ manifest: edit(from, '<organizations default="DEMO_TEA_FORGOTTEN"') }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['entry-point']);
  assert.match(byCode(result, 'entry-point').findings[0].message, /default.*«DEMO_TEA_FORGOTTEN»/);
});

await test('проверка 4: у ресурса нет href', async () => {
  const result = await checkPackage(variant({ manifest: edit(' adlcp:scormtype="sco" href="index.html"', ' adlcp:scormtype="sco"') }));
  assert.deepEqual(failedCodes(result), ['entry-point']);
  assert.match(byCode(result, 'entry-point').findings[0].message, /не указан href/);
});

await test('проверка 4: у пункта нет identifierref', async () => {
  const result = await checkPackage(variant({ manifest: edit(' identifierref="DEMO_TEA_RES"', '') }));
  assert.deepEqual(failedCodes(result), ['entry-point']);
});

await test('проверка 5: стартового файла нет совсем', async () => {
  const result = await checkPackage(variant({ files: goodInput.files.filter((file) => file.path !== 'index.html') }));
  assert.deepEqual(failedCodes(result), ['launch-file-exists']);
  assert.match(byCode(result, 'launch-file-exists').findings[0].message, /«index\.html» нет в архиве/);
});

await test('проверка 5: параметры после ? и # в href не мешают найти файл', async () => {
  const result = await checkPackage(variant({ manifest: edit('scormtype="sco" href="index.html"', 'scormtype="sco" href="./index.html?mode=lms#start"') }));
  assert.deepEqual(failedCodes(result), []);
  assert.equal(result.package.launchFile, 'index.html');
});

await test('проверка 6: файла из манифеста нет в архиве', async () => {
  const result = await checkPackage(variant({ files: goodInput.files.filter((file) => file.path !== 'css/style.css') }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['listed-files-exist']);
  assert.match(byCode(result, 'listed-files-exist').findings[0].message, /«css\/style\.css» нет в архиве/);
  assert.equal(typeof byCode(result, 'listed-files-exist').findings[0].line, 'number');
});

await test('проверка 6: имя файла расходится регистром — 6 говорит, 9 не повторяет', async () => {
  const files = goodInput.files.map((file) => (file.path === 'img/cover.svg' ? { ...file, path: 'img/Cover.svg' } : file));
  const result = await checkPackage(variant({ files }));
  assert.deepEqual(failedCodes(result), ['listed-files-exist']);
  assert.match(byCode(result, 'listed-files-exist').findings[0].message, /регистр/);
});

await test('проверка 6: стартового файла нет — говорит только проверка 5', async () => {
  const result = await checkPackage(variant({ files: goodInput.files.filter((file) => file.path !== 'index.html') }));
  assert.deepEqual(failedCodes(result), ['launch-file-exists']);
});

await test('проверка 7: у пункта и ресурса один идентификатор', async () => {
  const manifest = edit('<item identifier="DEMO_TEA_SCO"', '<item identifier="DEMO_TEA_RES"');
  const result = await checkPackage(variant({ manifest }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['identifiers']);
  assert.match(byCode(result, 'identifiers').findings[0].message, /«DEMO_TEA_RES» повторяется: у пункта \(<item>\) и у ресурса \(<resource>\)/);
});

await test('проверка 7: пробел и цифра в начале идентификатора', async () => {
  const manifest = edit('<organizations default="DEMO_TEA_ORG">', '<organizations default="Чай курс">')
    .replace('<organization identifier="DEMO_TEA_ORG">', '<organization identifier="Чай курс">')
    .replace('identifier="DEMO_TEA_COURSE"', 'identifier="1_course"');
  const result = await checkPackage(variant({ manifest }));
  assert.deepEqual(failedCodes(result), ['identifiers']);
  const messages = byCode(result, 'identifiers').findings.map((finding) => finding.message);
  assert.ok(messages.some((message) => /«1_course».*начинается с цифры/.test(message)), messages.join('\n'));
  assert.ok(messages.some((message) => /«Чай курс».*пробел/.test(message)), messages.join('\n'));
});

await test('проверка 8: схема по адресу в интернете и схемы нет в пакете', async () => {
  const manifest = edit('imscp_rootv1p1p2.xsd', 'http://www.imsglobal.org/xsd/imscp_rootv1p1p2.xsd');
  const files = goodInput.files.filter((file) => file.path !== 'adlcp_rootv1p2.xsd');
  const result = await checkPackage(variant({ manifest, files }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['schemas-namespaces']);
  const check = byCode(result, 'schemas-namespaces');
  assert.equal(check.level, 'warning');
  assert.equal(check.action, 'положите файлы схем в пакет');
  assert.match(check.findings.map((finding) => finding.message).join('\n'), /адресом в интернете[\s\S]*«adlcp_rootv1p2\.xsd» нет в пакете/);
});

await test('проверка 8: без xsi:schemaLocation — замечаний нет', async () => {
  const manifest = goodManifest.replace(/\s+xsi:schemaLocation="[^"]*"/, '');
  assert.notEqual(manifest, goodManifest);
  const result = await checkPackage(variant({ manifest }));
  assert.deepEqual(failedCodes(result), []);
});

await test('проверка 8: в манифесте SCORM 1.2 пространство имен SCORM 2004', async () => {
  const manifest = edit('xmlns:xsi=', 'xmlns:imsss="http://www.imsglobal.org/xsd/imsss" xmlns:xsi=');
  const result = await checkPackage(variant({ manifest }));
  assert.deepEqual(failedCodes(result), ['schemas-namespaces']);
  assert.equal(byCode(result, 'schemas-namespaces').action, 'поправьте пространства имен в манифесте');
  assert.match(byCode(result, 'schemas-namespaces').findings[0].message, /относится к SCORM 2004/);
});

await test('проверки 7 и 8: случай из практики — строгая LMS отклонила пакет SCORM 2004', async () => {
  // Один идентификатор у пункта и ресурса, схемы по адресам в интернете, adlnav_v1p1 вместо adlnav_v1p3.
  const manifest = edit2004('<item identifier="DEMO_TEA_SCO"', '<item identifier="DEMO_TEA_RES"')
    .replace('adlnav_v1p3"', 'adlnav_v1p1"')
    .replace(' imscp_v1p1.xsd', ' http://www.imsglobal.org/xsd/imscp_v1p1.xsd');
  const result = await checkPackage(scorm2004({ manifest }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['identifiers', 'schemas-namespaces']);
  // Проверка 7 — предупреждение (решение 14.12.2026): пакет может работать, но строгая LMS его отклонит.
  assert.equal(result.verdict.code, 'warn');
  const messages = byCode(result, 'schemas-namespaces').findings.map((finding) => finding.message).join('\n');
  assert.match(messages, /адресом в интернете/);
  assert.match(messages, /adlnav_v1p1» не подходит для SCORM 2004: нужно «http:\/\/www\.adlnet\.org\/xsd\/adlnav_v1p3»/);
  assert.equal(byCode(result, 'schemas-namespaces').action, 'положите файлы схем в пакет и поправьте пространства имен');
});

await test('проверка 9: лишний файл в папке курса и файл вне папки манифеста', async () => {
  const files = [
    ...goodInput.files.map((file) => ({ ...file, path: 'course/' + file.path })),
    { path: 'course/img/old-cover.png', size: 2048 },
    { path: 'readme.txt', size: 100 },
  ];
  const result = await checkPackage({ ...variant({ folder: 'course/' }), files });
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['manifest-in-root', 'unlisted-files']);
  assert.deepEqual(byCode(result, 'unlisted-files').findings, [
    { message: 'Файл не описан в манифесте', path: 'course/img/old-cover.png' },
    { message: 'Файл лежит вне папки курса: LMS его не увидит', path: 'readme.txt' },
  ]);
});

await test('проверка 9: файл из <adlcp:location> считается описанным в манифесте', async () => {
  // Так настоящие пакеты ELC подключают метаданные IEEE LOM: metadata.xml есть, но в <file href> его нет.
  const manifest = edit('  </metadata>', '    <adlcp:location>metadata.xml</adlcp:location>\n  </metadata>');
  const files = [...goodInput.files, { path: 'metadata.xml', size: 100 }];
  const result = await checkPackage(variant({ manifest, files }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), []);
});

await test('проверка 10: мусор Mac и Windows, папка __MACOSX — одним замечанием', async () => {
  const files = [
    ...goodInput.files,
    { path: '__MACOSX/._index.html', size: 10 },
    { path: '__MACOSX/img/._cover.svg', size: 10 },
    { path: 'img/.DS_Store', size: 10 },
    { path: 'Thumbs.db', size: 10 },
  ];
  const result = await checkPackage(variant({ files }));
  assertFormat(result);
  // Мусор не повторяется в проверках 9 и 11.
  assert.deepEqual(failedCodes(result), ['junk-files']);
  const findings = byCode(result, 'junk-files').findings;
  assert.equal(findings.length, 3);
  assert.deepEqual(findings[0], { message: 'Найдена служебная папка Mac __MACOSX: файлов внутри — 2', path: '__MACOSX/' });
});

await test('проверка 10: выполняется, даже если манифеста нет', async () => {
  const files = [...goodInput.files.filter((file) => file.path !== 'imsmanifest.xml'), { path: '.DS_Store', size: 10 }];
  const result = await checkPackage(variant({ files }));
  assert.deepEqual(failedCodes(result), ['manifest-in-root', 'junk-files']);
});

await test('проверка 11: кириллица в имени файла, пробел в имени папки — папка одним замечанием', async () => {
  const files = [
    ...goodInput.files,
    { path: 'img/обложка.png', size: 100 },
    { path: 'media files/a.mp3', size: 100 },
    { path: 'media files/b.mp3', size: 100 },
  ];
  const manifest = edit('<file href="img/cover.svg"/>', '<file href="img/cover.svg"/><file href="img/обложка.png"/><file href="media files/a.mp3"/><file href="media files/b.mp3"/>');
  const result = await checkPackage(variant({ manifest, files }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['file-names']);
  assert.deepEqual(byCode(result, 'file-names').findings, [
    { message: 'В имени папки: пробел. Файлов внутри — 2', path: 'media files/' },
    { message: 'В имени файла: кириллица', path: 'img/обложка.png' },
  ]);
});

await test('проверка 11: много одинаковых проблем в именах — одна сводка с числом файлов', async () => {
  // В настоящем пакете Rise пробелы в именах — у сотен файлов; по замечанию на файл отчет нечитаем.
  const extra = Array.from({ length: 12 }, (_, index) => `img/frame ${index + 1}.png`);
  const manifest = edit(
    '<file href="img/cover.svg"/>',
    ['<file href="img/cover.svg"/>', ...extra.map((path) => `<file href="${path}"/>`)].join(''),
  );
  const files = [...goodInput.files, ...extra.map((path) => ({ path, size: 10 }))];
  const result = await checkPackage(variant({ manifest, files }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['file-names']);
  assert.deepEqual(byCode(result, 'file-names').findings, [
    { message: 'В именах файлов: пробел. Таких файлов — 12, например «img/frame 1.png»' },
  ]);
});

await test('проверка 12: тяжелый файл и тяжелый пакет', async () => {
  const MB = 1024 * 1024;
  const files = goodInput.files.map((file) => (file.path === 'img/cover.svg' ? { ...file, size: 31 * MB } : file));
  files.push({ path: 'video.mp4', size: 280 * MB });
  const manifest = edit('<file href="img/cover.svg"/>', '<file href="img/cover.svg"/><file href="video.mp4"/>');
  const result = await checkPackage(variant({ manifest, files }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['size-limits']);
  const messages = byCode(result, 'size-limits').findings.map((finding) => finding.message);
  assert.match(messages[0], /^Пакет без сжатия весит 311,0 МБ — больше 300 МБ$/);
  assert.equal(messages.length, 3);
  assert.equal(byCode(result, 'size-limits').findings[1].path, 'video.mp4');
});

await test('проверка 13: в коде курса нет обращений к LMS', async () => {
  const result = await checkPackage(variant({ texts: { 'js/scorm-api.js': '// адаптер удалили' } }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['lms-api-calls']);
  assert.match(byCode(result, 'lms-api-calls').findings[0].message, /не нашли обращений к LMS/);
});

await test('проверка 13: адаптер с обеими версиями (как у Storyline) — не ошибка', async () => {
  const both = `${await goodInput.readText('js/scorm-api.js')}\n${API_2004}`;
  const as12 = await checkPackage(variant({ texts: { 'js/scorm-api.js': both } }));
  const as2004 = await checkPackage(scorm2004({ texts: { 'js/scorm-api.js': both } }));
  assert.deepEqual(failedCodes(as12), []);
  assert.deepEqual(failedCodes(as2004), []);
});

await test('проверка 13: нет завершения — замечание; нет балла — не замечание', async () => {
  const api = (await goodInput.readText('js/scorm-api.js'));
  const noFinish = await checkPackage(variant({ texts: { 'js/scorm-api.js': api.replace(/LMSFinish/g, 'LMSCommit') } }));
  assert.deepEqual(failedCodes(noFinish), ['lms-api-calls']);
  assert.deepEqual(byCode(noFinish, 'lms-api-calls').findings, [{ message: 'Не нашли в коде курса завершение (LMSFinish)' }]);
  const noScore = await checkPackage(variant({ texts: { 'js/scorm-api.js': api.replace(/cmi\.core\.score\.\w+/g, 'cmi.core.lesson_location') } }));
  assert.deepEqual(failedCodes(noScore), []);
});

await test('проверка 13: манифест SCORM 1.2, а адаптер SCORM 2004', async () => {
  const result = await checkPackage(variant({ texts: { 'js/scorm-api.js': API_2004 } }));
  assert.deepEqual(failedCodes(result), ['lms-api-calls']);
  assert.match(byCode(result, 'lms-api-calls').findings[0].message, /объявляет SCORM 1\.2.*только SCORM 2004: запуск/);
});

console.log('xAPI: случаи без демо-пакета');

const xapiInput = await sample('good-xapi');
const goodTincan = await xapiInput.readText('tincan.xml');
const xapiApi = await xapiInput.readText('js/xapi-api.js');

// Исправный xAPI-пакет с подменами. tincanAt — где лежит tincan.xml (null — убрать его); folder — папка,
// в которую «упаковали» пакет; texts — подмена содержимого файлов курса; extra — добавленные файлы (полный путь → текст).
function xapiVariant({ tincan = goodTincan, tincanAt = 'tincan.xml', folder = '', texts = {}, extra = {} } = {}) {
  const files = xapiInput.files
    .filter((file) => file.path !== 'tincan.xml' || tincanAt !== null)
    .map((file) => ({ ...file, path: folder + (file.path === 'tincan.xml' ? tincanAt : file.path) }))
    .concat(Object.keys(extra).map((path) => ({ path, size: extra[path].length })));
  return {
    fileName: 'xapi-variant.zip',
    files,
    readText: async (filePath) => {
      if (tincanAt !== null && filePath === folder + tincanAt) return tincan;
      if (filePath in extra) return extra[filePath];
      if (!filePath.startsWith(folder)) throw new Error(`Нет файла в архиве: ${filePath}`);
      const inner = filePath.slice(folder.length);
      if (inner in texts) return texts[inner];
      return xapiInput.readText(inner);
    },
  };
}
const editTincan = (from, to) => {
  assert.ok(goodTincan.includes(from), `в tincan.xml нет строки: ${from}`);
  return goodTincan.replace(from, to);
};

await test('xAPI, проверка 1: tincan.xml во вложенной папке — свои тексты, остальное проверено', async () => {
  const result = await checkPackage(xapiVariant({ folder: 'tea-course/' }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['manifest-in-root']);
  const first = byCode(result, 'manifest-in-root');
  assert.equal(first.title, 'Файл tincan.xml лежит в корне архива');
  assert.deepEqual(first.findings, [{ message: 'Файл tincan.xml найден во вложенной папке', path: 'tea-course/tincan.xml' }]);
  assert.equal(first.action, 'положите tincan.xml в корень архива');
  assert.match(first.meaning, /как если бы tincan\.xml лежал в корне\.$/);
  assert.equal(result.package.launchFile, 'index.html');
});

await test('xAPI, проверка 1: имя Tincan.xml с заглавной буквы', async () => {
  const result = await checkPackage(xapiVariant({ tincanAt: 'Tincan.xml' }));
  assert.deepEqual(failedCodes(result), ['manifest-in-root']);
  const first = byCode(result, 'manifest-in-root');
  assert.deepEqual(first.findings, [{ message: 'Имя файла должно быть написано строчными буквами: tincan.xml', path: 'Tincan.xml' }]);
  assert.equal(first.action, 'переименуйте файл в tincan.xml');
  assert.equal(result.package.type, 'xapi');
});

await test('xAPI: tincan.xml глубже imsmanifest.xml — пакет проверяется как SCORM', async () => {
  const result = await checkPackage(variant({ files: [...goodInput.files, { path: 'extras/tincan.xml', size: 300 }] }));
  assertFormat(result);
  assert.equal(result.package.type, 'scorm');
  assert.equal(result.package.manifestPath, 'imsmanifest.xml');
  // Для SCORM лишний tincan.xml — просто файл, не описанный в манифесте.
  assert.deepEqual(byCode(result, 'unlisted-files').findings, [{ message: 'Файл не описан в манифесте', path: 'extras/tincan.xml' }]);
});

await test('xAPI: пакет cmi5 — проверка 1 говорит об этом прямо', async () => {
  const result = await checkPackage(xapiVariant({ tincanAt: null, extra: { 'cmi5.xml': '<courseStructure/>' } }));
  assertFormat(result);
  const first = byCode(result, 'manifest-in-root');
  assert.deepEqual(first.findings, [{ message: 'Нашли cmi5.xml: это пакет cmi5. Такие пакеты SCORMZilla пока не проверяет', path: 'cmi5.xml' }]);
  assert.equal(first.action, 'опубликуйте курс как SCORM- или xAPI-пакет');
  assert.equal(result.package.type, 'unknown');
});

await test('xAPI, проверка 2: битый tincan.xml — тип известен, проверка 6 «не применяется», а не «не проверяли»', async () => {
  const result = await checkPackage(xapiVariant({ tincan: editTincan('</activity>', '</activit>') }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['manifest-xml-valid']);
  assert.equal(result.package.type, 'xapi');
  assert.equal(byCode(result, 'listed-files-exist').status, 'na');
  assert.equal(byCode(result, 'manifest-xml-valid').action, 'восстановите поврежденный tincan.xml');
  assert.equal(byCode(result, 'manifest-xml-valid').findings[0].path, 'tincan.xml');
});

await test('xAPI, проверка 2: корневой элемент не <tincan>', async () => {
  const result = await checkPackage(xapiVariant({ tincan: editTincan('<tincan xmlns', '<tincan_package xmlns').replace('</tincan>', '</tincan_package>') }));
  assert.deepEqual(failedCodes(result), ['manifest-xml-valid']);
  assert.match(byCode(result, 'manifest-xml-valid').findings[0].message, /<tincan_package>, а должен быть <tincan>/);
});

await test('xAPI, проверка 3: нет активностей — 4, 5 и 7 пропущены из-за 3', async () => {
  const empty = goodTincan.replace(/<activity [\s\S]*<\/activity>\s*/, '');
  const result = await checkPackage(xapiVariant({ tincan: empty }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['standard-version']);
  assert.deepEqual(skippedCodes(result), ['entry-point', 'launch-file-exists', 'identifiers']);
  assert.ok(['entry-point', 'launch-file-exists', 'identifiers'].every((code) => byCode(result, code).blockedBy === 'standard-version'));
  assert.deepEqual(byCode(result, 'standard-version').findings, [{ message: 'В блоке <activities> нет ни одной активности (<activity>)', path: 'tincan.xml' }]);
  const none = await checkPackage(xapiVariant({ tincan: goodTincan.replace(/<activities>[\s\S]*<\/activities>/, '') }));
  assert.deepEqual(byCode(none, 'standard-version').findings, [{ message: 'В tincan.xml нет блока <activities>', path: 'tincan.xml' }]);
});

await test('xAPI, проверка 4: у активности нет <launch> — 5 пропущена', async () => {
  const result = await checkPackage(xapiVariant({ tincan: goodTincan.replace(/\s*<launch[^>]*>.*<\/launch>/, '') }));
  assertFormat(result);
  assert.deepEqual(failedCodes(result), ['entry-point']);
  assert.deepEqual(skippedCodes(result), ['launch-file-exists']);
  assert.equal(byCode(result, 'entry-point').action, 'укажите в tincan.xml стартовый файл в <launch>');
  assert.equal(byCode(result, 'entry-point').findings[0].line, 4);
  assert.equal(result.package.launchFile, null);
});

await test('xAPI, проверка 5: стартового файла нет', async () => {
  const result = await checkPackage(xapiVariant({ tincan: editTincan('>index.html<', '>start.html<') }));
  assert.deepEqual(failedCodes(result), ['launch-file-exists']);
  assert.deepEqual(byCode(result, 'launch-file-exists').findings, [{ message: 'Стартового файла «start.html» нет в архиве', path: 'tincan.xml', line: 7 }]);
});

await test('xAPI, проверка 7: пробел в адресе, повтор адреса, активность без адреса', async () => {
  const second = '<activity id="https://example.com/courses/tea-course" type="http://adlnet.gov/expapi/activities/module"><name>Модуль</name></activity>';
  const third = '<activity type="http://adlnet.gov/expapi/activities/module"><name>Без адреса</name></activity>';
  const tincan = editTincan('  </activities>', `    ${second}\n    ${third}\n  </activities>`);
  const result = await checkPackage(xapiVariant({ tincan }));
  assert.deepEqual(failedCodes(result), ['identifiers']);
  assert.deepEqual(byCode(result, 'identifiers').findings.map((finding) => finding.message), [
    'У активности «Без адреса» нет адреса (атрибут id пустой или его нет)',
    'Адрес «https://example.com/courses/tea-course» стоит у 2 активностей',
  ]);
  const spaced = await checkPackage(xapiVariant({ tincan: editTincan('courses/tea-course"', 'courses/tea course"') }));
  assert.deepEqual(byCode(spaced, 'identifiers').findings.map((finding) => finding.message), [
    'Адрес активности «https://example.com/courses/tea course»: в нем есть пробел',
  ]);
});

await test('xAPI, проверка 8: чужое пространство имен — замечание; https вместо http — нет', async () => {
  const wrong = await checkPackage(xapiVariant({ tincan: editTincan('http://projecttincan.com/tincan.xsd', 'http://www.imsglobal.org/xsd/imscp_v1p1') }));
  assert.deepEqual(failedCodes(wrong), ['schemas-namespaces']);
  assert.match(byCode(wrong, 'schemas-namespaces').findings[0].message, /«http:\/\/www\.imsglobal\.org\/xsd\/imscp_v1p1» не подходит для tincan\.xml/);
  const https = await checkPackage(xapiVariant({ tincan: editTincan('http://projecttincan.com/tincan.xsd', 'https://projecttincan.com/tincan.xsd/') }));
  assert.deepEqual(failedCodes(https), []);
});

await test('xAPI, проверка 9: только схемы в корне — свой текст; схемы во вложенной папке — не замечание', async () => {
  const schemas = await checkPackage(xapiVariant({ extra: { 'imscp_v1p1.xsd': '<xs:schema/>', 'lib/types.xsd': '<xs:schema/>' } }));
  assert.deepEqual(failedCodes(schemas), ['unlisted-files']);
  const check = byCode(schemas, 'unlisted-files');
  assert.deepEqual(check.findings, [{ message: 'В корне пакета лежат схемы SCORM: 1 файл (.xsd, .dtd). xAPI-пакету они не нужны' }]);
  assert.match(check.meaning, /^В корне xAPI-пакета остались схемы SCORM/);
  assert.doesNotMatch(check.meaning, /вне папки/);
});

await test('xAPI, проверка 9: файл вне папки tincan.xml — свой совет', async () => {
  const result = await checkPackage(xapiVariant({ folder: 'tea-course/', extra: { 'readme.txt': 'Как загрузить курс' } }));
  assert.deepEqual(failedCodes(result), ['manifest-in-root', 'unlisted-files']);
  const check = byCode(result, 'unlisted-files');
  assert.deepEqual(check.findings, [{ message: 'Файл лежит вне папки курса: LMS его не увидит', path: 'readme.txt' }]);
  assert.equal(check.action, 'перенесите файлы в папку курса или удалите');
});

await test('xAPI, проверка 13: адрес LRS вписан в код, а не берется из ссылки запуска (случай адаптера v1)', async () => {
  const hardcoded = xapiApi
    .replace(/var params = new URLSearchParams\(window\.location\.search\);/, "var params = { get: function (name) { return { endpoint: 'https://lrs.example.com/xapi/', auth: 'Basic XXX', actor: '{}' }[name] || null; } };");
  const result = await checkPackage(xapiVariant({ texts: { 'js/xapi-api.js': hardcoded } }));
  assert.deepEqual(failedCodes(result), ['lms-api-calls']);
  assert.deepEqual(byCode(result, 'lms-api-calls').findings, [{ message: 'Не нашли в коде курса чтение адреса LRS из ссылки запуска (endpoint)' }]);
});

await test('xAPI, проверка 13: в коде нет обращений ни к LRS, ни к LMS', async () => {
  const result = await checkPackage(xapiVariant({ texts: { 'js/xapi-api.js': 'window.DemoScorm = { start: function () { return false; } };' } }));
  assert.deepEqual(failedCodes(result), ['lms-api-calls']);
  assert.match(byCode(result, 'lms-api-calls').findings[0].message, /не нашли обращений к LRS/);
});

await test('xAPI, проверка 13: строки cmi. внутри xAPI-адаптера (как у пакетов ELC) — не замечание', async () => {
  const withCmi = `${xapiApi}\nvar SCORM = { get: function (key) { return key === 'cmi.suspend_data' ? '' : 'cmi.success_status'; } };`;
  const result = await checkPackage(xapiVariant({ texts: { 'js/xapi-api.js': withCmi } }));
  assert.deepEqual(failedCodes(result), []);
});

await test('xAPI, проверка 13: адаптер в духе TinCanJS — адрес из _initFromQueryString, глагол целиком', async () => {
  const tincanJs = [
    'TinCan.prototype._initFromQueryString = function (url) { var endpoint = qs.endpoint; };',
    'lrs.sendRequest({ url: "statements", method: "PUT" });',
    'var verb = { id: "http://adlnet.gov/expapi/verbs/completed" };',
  ].join('\n');
  const result = await checkPackage(xapiVariant({ texts: { 'js/xapi-api.js': tincanJs } }));
  assert.deepEqual(failedCodes(result), []);
});

console.log('\nОтчет в MD и HTML');

// Время проверки задаем сами: отчет должен зависеть только от JSON и этой даты.
const CHECKED_AT = new Date(2026, 11, 8, 17, 43);
const ALL_SAMPLES = ['good', 'good-2004', 'good-xapi', 'broken-all', 'broken-xapi', 'broken-folder-inside', 'broken-launch-missing', 'broken-manifest-xml'];
// Видимый текст HTML-отчета: без тегов, сущности раскрыты.
const htmlText = (html) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// MD без экранирования и оград кода: так текст читает человек.
const mdPlain = (md) => md.replace(/\\([\\`*_\[\]<>|#.])/g, '$1').replace(/`+/g, '');

await test('отчет: в MD и HTML есть каждая из 13 проверок, вердикт, дата и все находки — для всех демо-пакетов', async () => {
  for (const name of ALL_SAMPLES) {
    const result = await checkPackage(await sample(name));
    const md = mdPlain(reportToMarkdown(result, CHECKED_AT));
    const html = htmlText(reportToHtml(result, CHECKED_AT));
    for (const [format, text] of [['MD', md], ['HTML', html]]) {
      const where = `${name}, ${format}`;
      assert.ok(text.includes(result.package.fileName), `${where}: нет имени пакета`);
      assert.ok(text.includes('08.12.2026, 17:43'), `${where}: нет даты проверки`);
      assert.ok(text.includes(result.verdict.text), `${where}: нет вердикта`);
      for (const check of result.checks) {
        assert.ok(text.includes(`${check.number}.`) && text.includes(check.title), `${where}: нет проверки ${check.number}`);
        for (const finding of check.findings) {
          assert.ok(text.includes(finding.message), `${where}: нет находки «${finding.message}»`);
          if (finding.path) assert.ok(text.includes(finding.path), `${where}: нет пути ${finding.path}`);
        }
        if (check.status === 'failed') {
          for (const field of ['meaning', 'action', 'fix']) assert.ok(text.includes(check[field]), `${where}: нет текста ${field} у проверки ${check.number}`);
        }
        if (check.status === 'na') assert.ok(text.includes(check.reason), `${where}: нет причины у проверки ${check.number}`);
      }
      assert.doesNotMatch(text, /undefined|null|NaN|\[object/, `${where}: служебное значение в тексте`);
    }
  }
});

await test('отчет: разделы по статусам, пропущенная проверка называет первопричину и действие', async () => {
  const result = await checkPackage(await sample('broken-all'));
  const md = reportToMarkdown(result, CHECKED_AT);
  const order = ['## Вердикт: Отправлять рано', '## Замечания', '## Не проверяли', '## Пройдены'].map((title) => md.indexOf(title));
  assert.ok(order.every((index) => index >= 0), 'нет одного из разделов');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'разделы не по порядку');
  assert.ok(!md.includes('## Не применяется'), 'у SCORM-пакета нет неприменимых проверок');
  assert.match(md, /^### 4\. У курса есть точка входа — ошибка$/m);
  assert.match(md, /^### 12\. Вес пакета — предупреждение$/m);
  assert.match(md, /Не проверяли: сначала исправьте ошибку 4 — свяжите в манифесте пункт курса со стартовым файлом\./);
  // Теги из сообщений ядра — кодом, место находки — кодом.
  assert.match(md, /у `<organizations>` указывает/);
  assert.match(md, /— `imsmanifest\.xml, строка 33`$/m);

  const xapi = reportToMarkdown(await checkPackage(await sample('good-xapi')), CHECKED_AT);
  assert.match(xapi, /## Не применяется\n\n- \*\*6\.\*\* /);
  assert.ok(!xapi.includes('## Замечания'), 'у исправного пакета нет раздела замечаний');
});

await test('отчет: на странице 20 находок, в файле — все', async () => {
  const files = [...goodInput.files];
  for (let index = 1; index <= 25; index += 1) files.push({ path: `extra/file-${index}.txt`, size: 10 });
  const result = await checkPackage({ ...goodInput, files });
  const check = byCode(result, 'unlisted-files');
  assert.equal(check.findings.length, 25);
  const md = reportToMarkdown(result, CHECKED_AT);
  assert.ok(md.includes('extra/file-25.txt'), 'в MD нет последней находки');
  assert.ok(reportToHtml(result, CHECKED_AT).includes('extra/file-25.txt'), 'в HTML нет последней находки');
});

await test('отчет: один и тот же пакет и дата дают тот же файл', async () => {
  const first = await checkPackage(await sample('broken-xapi'));
  const second = await checkPackage(await sample('broken-xapi'));
  assert.equal(reportToMarkdown(first, CHECKED_AT), reportToMarkdown(second, CHECKED_AT));
  assert.equal(reportToHtml(first, CHECKED_AT), reportToHtml(second, CHECKED_AT));
});

await test('отчет: имя файла — имя архива, «scormzilla» и дата; запрещенные в Windows символы заменены', async () => {
  const result = await checkPackage(await sample('broken-all'));
  assert.equal(reportFileName(result, CHECKED_AT, 'md'), 'broken-all_scormzilla_2026-12-08.md');
  assert.equal(reportFileName(result, CHECKED_AT, 'html'), 'broken-all_scormzilla_2026-12-08.html');
  const odd = { ...result, package: { ...result.package, fileName: 'Курс: "ИИ"?.ZIP' } };
  assert.equal(reportFileName(odd, CHECKED_AT, 'md'), 'Курс_ _ИИ___scormzilla_2026-12-08.md');
  const empty = { ...result, package: { ...result.package, fileName: '.zip' } };
  assert.equal(reportFileName(empty, CHECKED_AT, 'md'), 'пакет_scormzilla_2026-12-08.md');
});

await test('отчет: разметка из имени архива и файлов не исполняется ни в HTML, ни в MD', async () => {
  const evil = '<img src=x onerror=alert(1)>';
  const files = [...goodInput.files, { path: `img/${evil}.png`, size: 10 }];
  const result = await checkPackage({ ...goodInput, fileName: `<script>alert(1)</script>${evil}.zip`, files });
  const html = reportToHtml(result, CHECKED_AT);
  assert.ok(!/<script|<img/i.test(html), 'в HTML проскочил тег из пакета');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'имя архива должно быть видно как текст');
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"/);
  const md = reportToMarkdown(result, CHECKED_AT);
  // Вне оград кода в MD не должно быть ни одного неэкранированного < или >.
  const outsideCode = md.replace(/(`+)[\s\S]*?\1/g, '');
  assert.ok(!/(^|[^\\])[<>]/m.test(outsideCode), 'в MD вне кода остался неэкранированный тег');
  assert.ok(md.includes(`img/${evil}.png`), 'путь с разметкой должен остаться в отчете как код');
});

console.log(failedCount === 0 ? '\nВсе тесты пройдены.' : `\nНе пройдено тестов: ${failedCount}.`);
process.exitCode = failedCount === 0 ? 0 : 1;
