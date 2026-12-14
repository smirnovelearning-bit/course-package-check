// Проверка 11. Имена файлов без кириллицы и пробелов.
// От манифеста не зависит: смотрит на все файлы архива как есть. Служебный мусор — забота проверки 10.
// Если плохое имя у папки, говорим про папку один раз, а не про каждый файл в ней.

import { junkKind } from '../files.js';

const ALLOWED = /^[A-Za-z0-9._-]+$/;
// Пробелы и скобки — штатный вывод Rise и Storyline: в настоящем пакете их бывает больше двухсот.
// Одинаковых проблем больше этого числа — одно замечание с числом файлов и примером (решение 14.12.2026).
const GROUP_THRESHOLD = 5;

/** Что не так с именем: «кириллица, пробел» и т. п. */
function describeProblem(name) {
  const problems = [];
  if (/[Ѐ-ӿ]/.test(name)) problems.push('кириллица');
  if (/\s/.test(name)) problems.push('пробел');
  const other = [...new Set(name.match(/[^A-Za-z0-9._\-\sЀ-ӿ]/g) ?? [])];
  if (other.length > 0) problems.push(`символы ${other.map((char) => `«${char}»`).join(', ')}`);
  return problems.join(', ');
}

export default {
  code: 'file-names',
  number: 11,
  level: 'warning',
  title: 'Имена файлов без кириллицы и пробелов',
  meaning: 'На части серверов файлы с кириллицей или пробелами в имени не открываются.',
  action: 'переименуйте файлы латиницей без пробелов',
  fix: 'Переименуйте файлы латиницей без пробелов и поправьте ссылки на них в курсе и в манифесте.',

  run(context) {
    const folders = new Map(); // папка с плохим именем → сколько файлов внутри
    const fileProblems = new Map(); // описание проблемы → пути файлов, в порядке архива
    for (const { path } of context.files) {
      if (junkKind(path)) continue;
      const parts = path.split('/');
      const badIndex = parts.findIndex((part) => !ALLOWED.test(part));
      if (badIndex === -1) continue;
      if (badIndex === parts.length - 1) {
        const description = describeProblem(parts[badIndex]);
        if (!fileProblems.has(description)) fileProblems.set(description, []);
        fileProblems.get(description).push(path);
      } else {
        const folder = `${parts.slice(0, badIndex + 1).join('/')}/`;
        if (!folders.has(folder)) folders.set(folder, { count: 0, name: parts[badIndex] });
        folders.get(folder).count += 1;
      }
    }
    const folderFindings = [...folders].map(([folder, { count, name }]) => ({
      message: `В имени папки: ${describeProblem(name)}. Файлов внутри — ${count}`,
      path: folder,
    }));
    const fileFindings = [];
    for (const [description, paths] of fileProblems) {
      if (paths.length > GROUP_THRESHOLD) {
        fileFindings.push({
          message: `В именах файлов: ${description}. Таких файлов — ${paths.length}, например «${paths[0]}»`,
        });
      } else {
        for (const path of paths) fileFindings.push({ message: `В имени файла: ${description}`, path });
      }
    }
    return [...folderFindings, ...fileFindings];
  },
};
