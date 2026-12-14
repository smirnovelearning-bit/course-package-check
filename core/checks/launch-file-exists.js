// Проверка 5. Стартовый файл существует.

import { entryPoints, launchActivity } from '../manifest.js';

export default {
  code: 'launch-file-exists',
  number: 5,
  level: 'error',
  title: 'Стартовый файл существует',
  meaning: 'Вместо курса откроется пустое окно или ошибка 404.',
  action: 'сделайте имя стартового файла одинаковым в манифесте и в архиве',
  fix: 'Имя в манифесте и имя файла в архиве расходятся. Поправьте одно из двух. Обратите внимание на регистр: Index.html и index.html для сервера — разные файлы.',

  xapi: {
    action: 'сделайте имя стартового файла одинаковым в tincan.xml и в архиве',
    fix: 'Имя в tincan.xml (элемент <launch>) и имя файла в архиве расходятся. Поправьте одно из двух. Обратите внимание на регистр: Index.html и index.html для сервера — разные файлы.',
    run(context) {
      const activity = launchActivity(context.manifest);
      const target = context.resolveHref(activity.launch);
      // Ссылка в интернет: в архиве такого файла быть не должно.
      if (target === null || context.paths.has(target)) return [];
      const line = activity.launchLine ?? activity.line;
      const place = { path: context.manifestPath, ...(line == null ? {} : { line }) };
      const sameButCase = context.pathsByLowerCase.get(target.toLowerCase());
      return [
        sameButCase
          ? { message: `В tincan.xml стартовый файл назван «${target}», а в архиве он называется «${sameButCase}»: не совпадает регистр букв`, ...place }
          : { message: `Стартового файла «${target}» нет в архиве`, ...place },
      ];
    },
  },

  run(context) {
    const findings = [];
    const seen = new Set();

    for (const { resource } of entryPoints(context.manifest)) {
      if (!resource?.href || seen.has(resource)) continue;
      seen.add(resource);

      // Путь в архиве с учетом папки манифеста: если манифест во вложенной папке, файл ищем там же.
      const target = context.resolveHref(resource.href, resource.base);
      // Ссылка в интернет: в архиве такого файла быть не должно.
      if (target === null || context.paths.has(target)) continue;

      const place = { path: context.manifestPath, ...(resource.line == null ? {} : { line: resource.line }) };
      const sameButCase = context.pathsByLowerCase.get(target.toLowerCase());
      if (sameButCase) {
        findings.push({
          message: `В манифесте стартовый файл назван «${target}», а в архиве он называется «${sameButCase}»: не совпадает регистр букв`,
          ...place,
        });
      } else {
        findings.push({ message: `Стартового файла «${target}» нет в архиве`, ...place });
      }
    }
    return findings;
  },
};
