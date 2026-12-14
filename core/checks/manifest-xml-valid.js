// Проверка 2. Манифест читается как XML.

export default {
  code: 'manifest-xml-valid',
  number: 2,
  level: 'error',
  title: 'Манифест читается как XML',
  meaning: 'LMS не сможет прочитать описание курса и отклонит пакет.',
  action: 'восстановите поврежденный манифест',
  fix: 'Манифест повредили при ручной правке: незакрытый тег, лишний символ, неверная кодировка. Откройте файл в редакторе с подсветкой XML и исправьте место, указанное в замечании, или опубликуйте пакет заново.',

  xapi: {
    title: 'Файл tincan.xml читается как XML',
    action: 'восстановите поврежденный tincan.xml',
    fix: 'Файл tincan.xml повредили при ручной правке: незакрытый тег, лишний символ, неверная кодировка. Откройте его в редакторе с подсветкой XML и исправьте место, указанное в замечании, или опубликуйте пакет заново.',
  },

  run(context) {
    const path = context.manifestPath;

    if (context.manifestReadError) {
      return [{ message: 'Не удалось прочитать файл манифеста', path }];
    }
    if (context.xmlError) {
      const { message, line, column } = context.xmlError;
      return [{ message: `Строка ${line}, столбец ${column}: ${message}`, path, line }];
    }
    const expected = context.isXapi ? 'tincan' : 'manifest';
    if (context.manifest.rootName !== expected) {
      return [
        {
          message: `Корневой элемент — <${context.manifest.rootName}>, а должен быть <${expected}>`,
          path,
        },
      ];
    }
    return [];
  },
};
