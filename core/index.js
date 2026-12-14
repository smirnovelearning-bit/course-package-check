// Вход ядра. Про страницу и скилл ядро не знает: получает список файлов, возвращает JSON.
//
// Вход:  { fileName, files: [{ path, size }], readText(path) }
//        readText возвращает текст файла (можно промисом). Ядро просит только нужные файлы.
// Выход: объект по формату из README. Даты и времени в нем нет:
//        один и тот же пакет всегда дает один и тот же результат.

import { checks, dependsOn } from './checks/index.js';
import { detectStandard, XAPI_STANDARD } from './detect.js';
import { entryPoints, launchActivity, mainOrganization, parseManifest, parseTincan, resolveHref } from './manifest.js';

const SCORM_MANIFEST = 'imsmanifest.xml';
const XAPI_MANIFEST = 'tincan.xml';
const CMI5_MANIFEST = 'cmi5.xml';

const depth = (path) => path.split('/').length;

/**
 * Все файлы с таким именем без учета регистра, в любой папке. Служебную папку Mac не считаем.
 * Порядок: сначала ближе к корню, затем по алфавиту.
 */
function findCandidates(files, name) {
  return files
    .map((file) => file.path)
    .filter((path) => !path.split('/').includes('__MACOSX'))
    .filter((path) => path.split('/').pop().toLowerCase() === name)
    .sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Какой манифест главный: SCORM или xAPI.
 * xAPI — если tincan.xml есть и лежит не глубже imsmanifest.xml (решение задачи 2.3, 08.12.2026):
 * лишний SCORM-манифест в xAPI-пакете называет проверка 9.
 */
function chooseKind(scormCandidates, xapiCandidates) {
  if (xapiCandidates.length === 0) return 'scorm';
  if (scormCandidates.length === 0) return 'xapi';
  return depth(xapiCandidates[0]) <= depth(scormCandidates[0]) ? 'xapi' : 'scorm';
}

const VERDICTS = {
  fail: 'Отправлять рано',
  warn: 'Можно отправлять, но посмотрите замечания',
  ok: 'Можно отправлять',
};

function normalizeFiles(files) {
  return files
    .map((file) => ({ path: String(file.path).replace(/\\/g, '/'), size: Number(file.size) || 0 }))
    .filter((file) => file.path !== '' && !file.path.endsWith('/'));
}

async function buildContext(input) {
  const files = normalizeFiles(input.files);
  const scormCandidates = findCandidates(files, SCORM_MANIFEST);
  const xapiCandidates = findCandidates(files, XAPI_MANIFEST);
  const kind = chooseKind(scormCandidates, xapiCandidates);
  const manifestName = kind === 'xapi' ? XAPI_MANIFEST : SCORM_MANIFEST;
  const manifestCandidates = kind === 'xapi' ? xapiCandidates : scormCandidates;
  // Манифест в корне — как положено. Если его там нет, берем самый близкий к корню:
  // во вложенной папке или с другим регистром букв в имени. Проверка 1 все равно сообщит об ошибке,
  // а остальные проверки пройдут так, как если бы пакет упаковали правильно (задача 2.0).
  const manifestPath = files.some((file) => file.path === manifestName) ? manifestName : manifestCandidates[0] ?? null;
  // Папка манифеста: от нее LMS считает все пути из манифеста. В правильном пакете это корень.
  const packageRoot = manifestPath ? manifestPath.slice(0, manifestPath.lastIndexOf('/') + 1) : '';

  const context = {
    fileName: input.fileName,
    files,
    paths: new Set(files.map((file) => file.path)),
    pathsByLowerCase: new Map(files.map((file) => [file.path.toLowerCase(), file.path])),
    /** 'scorm' или 'xapi': какой манифест ищем и по каким правилам проверяем. Без манифестов — 'scorm'. */
    kind,
    isXapi: kind === 'xapi',
    manifestName,
    manifestCandidates,
    manifestPath,
    packageRoot,
    /** Для xAPI-пакета: SCORM-манифесты, которые в нем остались (о них говорит проверка 9). */
    leftoverScormManifests: kind === 'xapi' ? scormCandidates : [],
    /** Манифест пакета cmi5, если он есть: такие пакеты сервис пока не проверяет (проверка 1 скажет об этом). */
    cmi5Path: findCandidates(files, CMI5_MANIFEST)[0] ?? null,
    manifestReadError: false,
    xmlError: null,
    manifest: null,
    // Тип xAPI известен по имени файла, еще до разбора: так проверка 6 получит «не применяется» в любом случае.
    standard: kind === 'xapi' ? XAPI_STANDARD : detectStandard(null),
    /** Текст файла из архива. Проверки просят только то, что им нужно (проверка 13 — код курса). */
    readText: (path) => input.readText(path),
    /** Путь файла в архиве по href из манифеста, с учетом папки манифеста. Для ссылок в интернет — null. */
    resolveHref(href, base) {
      const target = resolveHref(href, base);
      return target === null ? null : packageRoot + target;
    },
  };

  if (manifestPath) {
    let text = null;
    try {
      text = await input.readText(manifestPath);
    } catch {
      context.manifestReadError = true;
    }
    if (typeof text === 'string') {
      const parsed = context.isXapi ? parseTincan(text) : parseManifest(text);
      if (parsed.ok) {
        context.manifest = parsed.manifest;
        if (!context.isXapi) context.standard = detectStandard(parsed.manifest);
      } else {
        context.xmlError = parsed.error;
      }
    } else {
      context.manifestReadError = true;
    }
  }
  return context;
}

function describePackage(context, manifestUsable) {
  const totalBytes = context.files.reduce((sum, file) => sum + file.size, 0);
  const result = {
    fileName: context.fileName,
    type: 'unknown',
    version: null,
    edition: null,
    title: null,
    launchFile: null,
    manifestPath: context.manifestPath,
    fileCount: context.files.length,
    totalBytes,
  };
  // xAPI узнается по имени файла: тип известен, даже если tincan.xml не читается.
  if (context.isXapi) result.type = 'xapi';
  if (!manifestUsable) return result;

  const { manifest, standard } = context;
  if (context.isXapi) {
    const launch = launchActivity(manifest);
    result.title = launch?.name ?? manifest.activities.find((activity) => activity.name)?.name ?? null;
    if (launch) result.launchFile = resolveHref(launch.launch) ?? launch.launch;
    return result;
  }
  result.type = standard.type;
  result.version = standard.version;
  result.edition = standard.edition;

  const main = mainOrganization(manifest);
  const launch = entryPoints(manifest).find((entry) => entry.resource?.href);
  result.title = main?.title ?? launch?.item.title ?? null;
  // Стартовый файл — от папки манифеста: так его увидит LMS, когда пакет упакуют правильно.
  if (launch) {
    result.launchFile = resolveHref(launch.resource.href, launch.resource.base) ?? launch.resource.href;
  }
  return result;
}

/** Проверяет пакет и возвращает результат. */
export async function checkPackage(input) {
  const context = await buildContext(input);
  const statusByCode = new Map();
  const blockedByCode = new Map();
  const blockingCodes = new Set();
  const results = [];

  for (const check of checks) {
    // У xAPI у части проверок свои название и тексты, а одна (6) не применяется: см. поле xapi в файле проверки.
    const variant = context.isXapi && check.xapi ? { ...check, ...check.xapi } : check;
    const result = {
      code: check.code,
      number: check.number,
      level: check.level,
      title: variant.title,
    };

    // Не применяется к этому стандарту: решается до зависимостей, стандарт известен по имени манифеста.
    if (variant.notApplicable) {
      result.status = 'na';
      // Почему не применяется — одной фразой: ее показывают страница и отчет.
      result.reason = variant.reason;
      result.findings = [];
      statusByCode.set(check.code, result.status);
      results.push(result);
      continue;
    }

    // Ищем первопричину: если нужная проверка сама пропущена, берем ту, из-за которой пропущена она.
    // Несданная проверка блокирует зависимые, если не сказала обратного в blocksDependents().
    const needed = (context.isXapi && check.xapi?.dependsOn) || dependsOn[check.code];
    let blockedBy = null;
    if (needed && blockingCodes.has(needed)) blockedBy = needed;
    if (needed && statusByCode.get(needed) === 'skipped') blockedBy = blockedByCode.get(needed);

    if (blockedBy) {
      result.status = 'skipped';
      result.blockedBy = blockedBy;
      result.findings = [];
      blockedByCode.set(check.code, blockedBy);
    } else {
      // Проверка может быть асинхронной: проверке 13 нужно прочитать код курса.
      const findings = await variant.run.call(variant, context);
      result.status = findings.length === 0 ? 'passed' : 'failed';
      if (result.status === 'failed') {
        // Совет может зависеть от найденного: проверка уточняет его в advice().
        const advice = variant.advice ? variant.advice.call(variant, findings, context) : {};
        if (!variant.blocksDependents || variant.blocksDependents(context)) blockingCodes.add(check.code);
        result.meaning = advice.meaning ?? variant.meaning;
        result.action = advice.action ?? variant.action;
        result.fix = advice.fix ?? variant.fix;
      }
      result.findings = findings;
    }

    statusByCode.set(check.code, result.status);
    results.push(result);
  }

  const failed = results.filter((result) => result.status === 'failed');
  const counts = {
    errors: failed.filter((result) => result.level === 'error').length,
    warnings: failed.filter((result) => result.level === 'warning').length,
    passed: results.filter((result) => result.status === 'passed').length,
    skipped: results.filter((result) => result.status === 'skipped').length,
    notApplicable: results.filter((result) => result.status === 'na').length,
  };
  const verdictCode = counts.errors > 0 ? 'fail' : counts.warnings > 0 ? 'warn' : 'ok';
  const manifestUsable = statusByCode.get('manifest-xml-valid') === 'passed';

  return {
    formatVersion: 1,
    package: describePackage(context, manifestUsable),
    verdict: { code: verdictCode, text: VERDICTS[verdictCode] },
    counts,
    checks: results,
  };
}
