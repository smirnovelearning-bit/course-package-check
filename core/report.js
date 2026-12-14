// Отчет о проверке: общая часть для страницы, MD и HTML.
// Здесь только тексты и порядок разделов. Как их нарисовать, решают app.js, report-md.js и report-html.js.
//
// Чистый JavaScript без браузера: этот же модуль вызывает скилл из Node.
// Дату проверки передает тот, кто строит отчет. В JSON ядра ее нет.

/** Выбирает форму слова по числу: plural(5, 'файл', 'файла', 'файлов'). */
export function plural(count, one, few, many) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} Б`;
  const units = ['КБ', 'МБ', 'ГБ'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0).replace('.', ',')} ${units[unit]}`;
}

const pad = (number) => String(number).padStart(2, '0');

/** «08.12.2026, 17:43» — по местному времени. Свой формат, а не toLocaleString: одинаково в любом браузере и в Node. */
export function formatCheckedAt(date) {
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** «2026-12-08» — для имени файла: так файлы отчетов сортируются по дате. */
function isoDay(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Имя файла отчета: «<имя архива>_scormzilla_2026-12-08.md». Лежит рядом с пакетом и сортируется вместе с ним.
 * Символы, которые Windows не разрешает в именах, заменяются на «_».
 */
export function reportFileName(result, date, extension) {
  const base = String(result.package.fileName ?? '')
    .replace(/\.zip$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  return `${base || 'пакет'}_scormzilla_${isoDay(date)}.${extension}`;
}

export function standardLabel(pack) {
  if (pack.type === 'scorm') {
    const edition = pack.edition ? `, редакция ${pack.edition}` : '';
    return pack.version ? `SCORM ${pack.version}${edition}` : 'SCORM, версия не определена';
  }
  if (pack.type === 'xapi') return 'xAPI';
  return 'не определен';
}

/**
 * Сведения о пакете строками [название, значение, это путь в архиве].
 * Имя архива сюда не входит: его показывают отдельно и заметнее.
 */
export function packageFacts(pack) {
  const defaultManifest = pack.type === 'xapi' ? 'tincan.xml' : 'imsmanifest.xml';
  return [
    ['Стандарт', standardLabel(pack), false],
    ['Название курса', pack.title ?? 'не прочитано', false],
    pack.launchFile ? ['Стартовый файл', pack.launchFile, true] : ['Стартовый файл', 'не определен', false],
    // Где лежит манифест, пишем, только если он не на своем месте: остальное проверено по нему.
    ...(pack.manifestPath && pack.manifestPath !== defaultManifest
      ? [['Манифест', `${pack.manifestPath} — проверили по нему`, false]]
      : []),
    ['Состав', `${pack.fileCount} ${plural(pack.fileCount, 'файл', 'файла', 'файлов')}, ${formatBytes(pack.totalBytes)} без сжатия`, false],
  ];
}

/** «3 ошибки · 6 предупреждений · 3 проверки пройдены · 1 не проверяли». */
export function countsLine(counts) {
  const { errors, warnings, passed, skipped, notApplicable } = counts;
  const parts = [
    `${errors} ${plural(errors, 'ошибка', 'ошибки', 'ошибок')}`,
    `${warnings} ${plural(warnings, 'предупреждение', 'предупреждения', 'предупреждений')}`,
    `${passed} ${plural(passed, 'проверка пройдена', 'проверки пройдены', 'проверок пройдено')}`,
  ];
  if (skipped > 0) parts.push(`${skipped} не проверяли`);
  if (notApplicable > 0) parts.push(`${notApplicable} не ${plural(notApplicable, 'применяется', 'применяются', 'применяются')}`);
  return parts.join(' · ');
}

/** Плашка проверки: [вид, текст]. Вид: ok, warn, fail, skip. */
export function statusLabel(check) {
  if (check.status === 'passed') return ['ok', 'Пройдена'];
  if (check.status === 'skipped') return ['skip', 'Не проверяли'];
  if (check.status === 'na') return ['skip', 'Не применяется'];
  return check.level === 'warning' ? ['warn', 'Предупреждение'] : ['fail', 'Ошибка'];
}

/** Текст для пропущенной проверки: какую ошибку исправить сначала и что для этого сделать. */
export function skippedNote(check, checks) {
  const blocker = checks.find((other) => other.code === check.blockedBy);
  if (!blocker) return 'Не проверяли: сначала исправьте ошибки выше.';
  const action = blocker.action ? ` — ${blocker.action}` : '';
  return `Не проверяли: сначала исправьте ошибку ${blocker.number}${action}.`;
}

/** Место замечания: «imsmanifest.xml, строка 33». Без пути — null. */
export function findingPlace(finding) {
  if (!finding.path) return null;
  return finding.line == null ? finding.path : `${finding.path}, строка ${finding.line}`;
}

/**
 * Отчет одной структурой: что в каком разделе. Из нее MD и HTML рисуются одинаково.
 * В файл попадает все: замечания со всеми находками (страница показывает первые 20), затем
 * пропущенные, неприменимые и пройденные проверки — чтобы получатель видел, что именно проверяли.
 */
export function buildReport(result, checkedAt) {
  const { checks } = result;
  return {
    fileName: result.package.fileName,
    checkedAt: formatCheckedAt(checkedAt),
    facts: packageFacts(result.package),
    verdict: { code: result.verdict.code, text: result.verdict.text, counts: countsLine(result.counts) },
    issues: checks
      .filter((check) => check.status === 'failed')
      .map((check) => ({
        number: check.number,
        title: check.title,
        label: statusLabel(check),
        findings: check.findings.map((finding) => ({ message: finding.message, place: findingPlace(finding) })),
        meaning: check.meaning,
        action: check.action,
        fix: check.fix,
      })),
    skipped: checks
      .filter((check) => check.status === 'skipped')
      .map((check) => ({ number: check.number, title: check.title, note: skippedNote(check, checks) })),
    notApplicable: checks
      .filter((check) => check.status === 'na')
      .map((check) => ({ number: check.number, title: check.title, note: check.reason })),
    passed: checks
      .filter((check) => check.status === 'passed')
      .map((check) => ({ number: check.number, title: check.title })),
  };
}

/** Текст под отчетом: откуда он и почему ему можно верить. */
export const REPORT_FOOTER =
  'Отчет сделан сервисом SCORMZilla — техосмотр электронного курса. Проверка идет по файлам пакета, курс не запускается. ' +
  'Один и тот же пакет всегда дает один и тот же отчет.';
