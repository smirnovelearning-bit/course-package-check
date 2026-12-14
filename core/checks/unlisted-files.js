// Проверка 9. Нет файлов, не описанных в манифесте.
//
// Не считаем: сам манифест (и его копии — о них говорит проверка 1), схемы, служебный мусор (проверка 10).
// Файлы из <adlcp:location> (метаданные IEEE LOM) тоже описаны в манифесте — решение 14.12.2026.
// Файлы вне папки манифеста тоже лишние: LMS их не увидит (решение задачи 2.0).
// Сравнение без учета регистра: если имя расходится только регистром, об этом говорит проверка 6.
// У xAPI-пакета своя версия проверки (поле xapi ниже): следы SCORM и файлы вне папки tincan.xml.

import { insideRoot, isSchemaFile, junkKind } from '../files.js';

/**
 * xAPI: что осталось от SCORM. Манифест SCORM — по замечанию на файл; схемы в корне пакета — одним замечанием
 * (их в пакете SCORM 2004 обычно больше десятка). Схемы во вложенных папках не трогаем: это может быть часть курса.
 */
function scormTraces(context) {
  const findings = context.leftoverScormManifests.map((path) => ({ message: 'В xAPI-пакете остался манифест SCORM', path }));
  const rootSchemas = context.files.filter(
    ({ path }) => isSchemaFile(path) && insideRoot(path, context.packageRoot) && !path.slice(context.packageRoot.length).includes('/'),
  );
  const n = rootSchemas.length;
  if (n > 0) {
    const files = n % 10 === 1 && n % 100 !== 11 ? 'файл' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'файла' : 'файлов';
    findings.push({ message: `В корне пакета лежат схемы SCORM: ${n} ${files} (.xsd, .dtd). xAPI-пакету они не нужны` });
  }
  return findings;
}

export default {
  code: 'unlisted-files',
  number: 9,
  level: 'warning',
  title: 'Нет файлов, не описанных в манифесте',
  meaning: 'Лишний вес пакета; часть LMS такие файлы не отдает, и если курс ими пользуется, он сломается.',
  action: 'опишите файлы в манифесте или удалите лишние',
  fix: 'Если файлы нужны курсу — добавьте их в манифест; если нет — удалите из архива.',

  // xAPI: в tincan.xml файлы не перечисляют, поэтому «не описанных» не бывает. Вместо этого ищем следы SCORM
  // (их не убрали при переделке SCORM-пакета в xAPI) и файлы вне папки tincan.xml (решение 08.12.2026).
  xapi: {
    title: 'Нет следов SCORM и файлов вне курса',
    meaning: 'В xAPI-пакете остался манифест SCORM: LMS, которая сама определяет тип пакета, может загрузить его как SCORM, и тогда курс не передаст ни статус, ни балл. Если тип пакета выбирает администратор, это просто лишние файлы.',
    action: 'удалите из пакета файлы SCORM',
    fix: 'xAPI-пакету нужен только tincan.xml. Удалите imsmanifest.xml и схемы SCORM (.xsd, .dtd) из корня пакета и пересоберите архив.',
    advice(findings, context) {
      // Тексты собираем под найденное: манифест SCORM, только схемы, файлы вне папки курса — в любом сочетании.
      const traces = scormTraces(context).length;
      const outside = findings.length > traces;
      const outsideMeaning = ' Файлы вне папки курса LMS не увидит: если курс ими пользуется, он сломается.';
      const outsideFix = ' Файлы вне папки курса перенесите в папку, где лежит tincan.xml, или удалите.';
      if (context.leftoverScormManifests.length > 0) {
        return {
          meaning: this.meaning + (outside ? outsideMeaning : ''),
          fix: this.fix + (outside ? outsideFix : ''),
        };
      }
      if (traces > 0) {
        return {
          meaning: 'В корне xAPI-пакета остались схемы SCORM. Курсу они не мешают, но это лишний вес и признак того, что пакет переделывали из SCORM вручную: стоит проверить, что в нем не осталось и другого от SCORM.' + (outside ? outsideMeaning : ''),
          fix: 'Удалите схемы SCORM (.xsd, .dtd) из корня пакета и пересоберите архив.' + (outside ? outsideFix : ''),
        };
      }
      return {
        meaning: 'Файлы вне папки курса LMS не увидит: если курс ими пользуется, он сломается.',
        action: 'перенесите файлы в папку курса или удалите',
        fix: 'Перенесите файлы в папку, где лежит tincan.xml, или удалите их из архива.',
      };
    },
    run(context) {
      const findings = scormTraces(context);
      const manifests = new Set([...context.manifestCandidates, ...context.leftoverScormManifests]);
      for (const { path } of context.files) {
        if (manifests.has(path) || junkKind(path) || insideRoot(path, context.packageRoot)) continue;
        if (isSchemaFile(path)) continue;
        findings.push({ message: 'Файл лежит вне папки курса: LMS его не увидит', path });
      }
      return findings;
    },
  },

  run(context) {
    const listed = new Set();
    for (const resource of context.manifest.resources) {
      for (const href of [resource.href, ...resource.files.map((file) => file.href)]) {
        if (!href) continue;
        const target = context.resolveHref(href, resource.base);
        if (target !== null) listed.add(target.toLowerCase());
      }
    }
    // Метаданные пакета (обычно metadata.xml) манифест описывает через <adlcp:location>, а не <file href>.
    for (const { href } of context.manifest.metadataLocations ?? []) {
      const target = context.resolveHref(href, '');
      if (target !== null) listed.add(target.toLowerCase());
    }
    const manifests = new Set(context.manifestCandidates);

    const findings = [];
    for (const { path } of context.files) {
      if (manifests.has(path) || isSchemaFile(path) || junkKind(path)) continue;
      if (listed.has(path.toLowerCase())) continue;
      findings.push(
        insideRoot(path, context.packageRoot)
          ? { message: 'Файл не описан в манифесте', path }
          : { message: 'Файл лежит вне папки курса: LMS его не увидит', path },
      );
    }
    return findings;
  },
};
