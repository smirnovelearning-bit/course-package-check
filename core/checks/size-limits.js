// Проверка 12. Вес пакета.
// От манифеста не зависит. Пороги — в core/settings.js. Вес считаем без сжатия: так файлы лягут на сервер LMS.

import { MAX_FILE_BYTES, MAX_PACKAGE_BYTES } from '../settings.js';

function megabytes(bytes) {
  const value = bytes / (1024 * 1024);
  return `${Number.isInteger(value) ? value : value.toFixed(1).replace('.', ',')} МБ`;
}

export default {
  code: 'size-limits',
  number: 12,
  level: 'warning',
  title: 'Вес пакета',
  meaning: 'С тяжелыми файлами бывают проблемы при загрузке в LMS, а курс медленно открывается у учеников.',
  action: 'уменьшите вес тяжелых файлов',
  fix: 'Сожмите видео и изображения; очень тяжелое видео вынесите на видеохостинг и встройте ссылкой.',

  run(context) {
    const findings = [];
    const total = context.files.reduce((sum, file) => sum + file.size, 0);
    if (total > MAX_PACKAGE_BYTES) {
      findings.push({
        message: `Пакет без сжатия весит ${megabytes(total)} — больше ${megabytes(MAX_PACKAGE_BYTES)}`,
      });
    }
    const heavy = context.files
      .filter((file) => file.size > MAX_FILE_BYTES)
      .sort((a, b) => b.size - a.size || (a.path < b.path ? -1 : 1));
    for (const file of heavy) {
      findings.push({
        message: `Файл весит ${megabytes(file.size)} — больше ${megabytes(MAX_FILE_BYTES)}`,
        path: file.path,
      });
    }
    return findings;
  },
};
