// Общие правила про файлы архива. Нужны нескольким проверкам сразу (9, 10, 11, 13),
// поэтому лежат здесь, а не внутри одной из них: одна проблема — одно замечание.

/** Имя файла без папок. */
export function baseName(path) {
  return path.split('/').pop();
}

/** Расширение в нижнем регистре, без точки: «js», «html». Для файла без расширения — пустая строка. */
export function extension(path) {
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/**
 * Служебный файл системы или редактора (проверка 10).
 * Возвращает понятное название или null, если файл обычный.
 */
export function junkKind(path) {
  if (path.split('/').includes('__MACOSX')) return 'служебная папка Mac __MACOSX';
  const name = baseName(path);
  const lower = name.toLowerCase();
  if (lower === '.ds_store') return 'служебный файл Mac .DS_Store';
  if (lower === 'thumbs.db') return 'служебный файл Windows Thumbs.db';
  if (lower === 'desktop.ini') return 'служебный файл Windows desktop.ini';
  if (name.startsWith('~$')) return 'временный файл Office';
  return null;
}

/** Файл схемы: такие лежат в пакете для LMS, в манифесте их не перечисляют. */
export function isSchemaFile(path) {
  const ext = extension(path);
  return ext === 'xsd' || ext === 'dtd';
}

/** Файл лежит внутри папки манифеста (packageRoot — «» или «course/»). */
export function insideRoot(path, packageRoot) {
  return path.startsWith(packageRoot);
}
