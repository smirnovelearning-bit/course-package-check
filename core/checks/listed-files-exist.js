// Проверка 6. Все файлы из манифеста есть в архиве.
//
// Стартовый файл здесь не повторяем: если его нет, об этом уже сказала проверка 5.

import { entryPoints } from '../manifest.js';

export default {
  code: 'listed-files-exist',
  number: 6,
  level: 'error',
  title: 'Все файлы из манифеста есть в архиве',
  meaning: 'Часть курса не загрузится: картинки, видео или целые страницы.',
  action: 'верните в архив файлы, перечисленные в манифесте',
  fix: 'Файлы удалили или переименовали после публикации. Верните их в архив или уберите лишние строки из манифеста.',

  // В tincan.xml файлы не перечисляют: сверять нечего. Страница показывает проверку как «Не применяется»
  // с этой причиной (решение пользователя 08.12.2026; сначала ее скрывали, но тогда в нумерации был пропуск 5 → 7).
  xapi: {
    notApplicable: true,
    reason: 'У xAPI-пакета в tincan.xml файлы не перечисляют, сверять нечего.',
  },

  run(context) {
    const { manifest } = context;

    // Стартовые файлы — забота проверки 5.
    const launchTargets = new Set();
    for (const { resource } of entryPoints(manifest)) {
      if (!resource?.href) continue;
      const target = context.resolveHref(resource.href, resource.base);
      if (target !== null) launchTargets.add(target);
    }

    const findings = [];
    const seen = new Set();
    for (const resource of manifest.resources) {
      for (const file of resource.files) {
        if (!file.href) continue;
        const target = context.resolveHref(file.href, resource.base);
        // Ссылка в интернет: в архиве такого файла быть не должно.
        if (target === null || seen.has(target) || launchTargets.has(target)) continue;
        seen.add(target);
        if (context.paths.has(target)) continue;

        const place = { path: context.manifestPath, ...(file.line == null ? {} : { line: file.line }) };
        const sameButCase = context.pathsByLowerCase.get(target.toLowerCase());
        findings.push(
          sameButCase
            ? {
                message: `В манифесте файл назван «${target}», а в архиве он называется «${sameButCase}»: не совпадает регистр букв`,
                ...place,
              }
            : { message: `Файла «${target}» нет в архиве`, ...place },
        );
      }
    }
    return findings;
  },
};
