// Проверка 1. Манифест лежит в корне архива.
//
// Манифест SCORM — imsmanifest.xml, xAPI — tincan.xml (задача 2.3). Какой из них искать, ядро решает заранее
// (context.manifestName). Если манифест нашелся во вложенной папке или с другим регистром букв в имени,
// ядро все равно его читает (задача 2.0). Проверка 1 остается ошибкой, но остальные выполняются так,
// как если бы пакет упаковали правильно: человек видит все замечания за одну загрузку.

export default {
  code: 'manifest-in-root',
  number: 1,
  level: 'error',
  title: 'Манифест лежит в корне архива',
  meaning: 'LMS не распознает архив как курс и откажется его загружать.',
  // Совет зависит от того, что именно нашли: см. advice() ниже. Здесь — самый частый случай.
  action: 'положите манифест в корень архива',
  fix: 'Чаще всего в архив упаковали папку целиком. Откройте папку курса, выделите ее содержимое и заархивируйте именно его, чтобы imsmanifest.xml оказался на верхнем уровне.',

  xapi: {
    title: 'Файл tincan.xml лежит в корне архива',
    action: 'положите tincan.xml в корень архива',
    fix: 'Чаще всего в архив упаковали папку целиком. Откройте папку курса, выделите ее содержимое и заархивируйте именно его, чтобы tincan.xml оказался на верхнем уровне.',
  },

  /** Зависимые проверки пропускаем, только если манифест не нашелся совсем. */
  blocksDependents(context) {
    return context.manifestPath === null;
  },

  /** Уточняет совет под найденное: манифеста нет совсем, он во вложенной папке или у него неверный регистр букв. */
  advice(findings, context) {
    if (context.manifestCandidates.length === 0) {
      return {
        action: 'опубликуйте курс как SCORM- или xAPI-пакет',
        fix: 'В архиве нет описания курса для LMS. Похоже, это не SCORM- и не xAPI-пакет, а, например, обычный HTML-курс или исходники. Опубликуйте курс в формате SCORM 1.2, SCORM 2004 или xAPI (Tin Can) и проверьте новый архив.',
      };
    }

    // Манифест нашелся, и остальные пункты проверены по нему. Говорим об этом прямо.
    const what = context.isXapi ? 'tincan.xml' : 'манифест';
    const meaning =
      findings.length > 1
        ? `${this.meaning} ${context.isXapi ? 'Файлов tincan.xml' : 'Манифестов'} в архиве несколько. Остальные пункты проверены по файлу ${context.manifestPath} так, как если бы он лежал в корне.`
        : `${this.meaning} Остальные пункты проверены так, как если бы ${what} лежал в корне.`;

    if (findings.every((finding) => !finding.path.includes('/'))) {
      const file = context.isXapi ? 'файл' : 'файл манифеста';
      return {
        meaning,
        action: `переименуйте ${file} в ${context.manifestName}`,
        fix: `Переименуйте ${file}: его имя должно быть написано строчными буквами — ${context.manifestName}.`,
      };
    }
    return { meaning };
  },

  run(context) {
    const name = context.manifestName;
    if (context.paths.has(name)) return [];

    // Кандидатов (другой регистр букв или вложенная папка) ядро уже нашло и отсортировало.
    if (context.manifestCandidates.length === 0) {
      // Пакет cmi5 — тоже описание курса, но такие пакеты сервис пока не проверяет. Говорим об этом прямо.
      if (context.cmi5Path) {
        return [
          {
            message: 'Нашли cmi5.xml: это пакет cmi5. Такие пакеты SCORMZilla пока не проверяет',
            path: context.cmi5Path,
          },
        ];
      }
      return [{ message: 'В архиве нет ни imsmanifest.xml (SCORM), ни tincan.xml (xAPI)' }];
    }
    return context.manifestCandidates.map((path) =>
      path.includes('/')
        ? { message: `${context.isXapi ? 'Файл tincan.xml' : 'Манифест'} найден во вложенной папке`, path }
        : { message: `Имя файла ${context.isXapi ? '' : 'манифеста '}должно быть написано строчными буквами: ${name}`, path },
    );
  },
};
