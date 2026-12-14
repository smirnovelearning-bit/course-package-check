// Проверка 10. Нет служебного мусора.
// От манифеста не зависит: смотрит на все файлы архива как есть.

import { junkKind } from '../files.js';

export default {
  code: 'junk-files',
  number: 10,
  level: 'warning',
  title: 'Нет служебного мусора',
  meaning: 'Архив собирали на Mac или прямо из рабочей папки. Из-за папки __MACOSX LMS может найти «второй манифест» и запутаться.',
  action: 'удалите из архива служебные файлы',
  fix: 'Удалите служебные файлы и пересоберите архив. На Mac пользуйтесь архиватором, который не добавляет __MACOSX.',

  run(context) {
    const findings = [];
    // Папку __MACOSX показываем одним замечанием: внутри нее бывают сотни файлов.
    const macFolders = new Map();
    for (const { path } of context.files) {
      const kind = junkKind(path);
      if (!kind) continue;
      const parts = path.split('/');
      const macIndex = parts.indexOf('__MACOSX');
      if (macIndex !== -1) {
        const folder = `${parts.slice(0, macIndex + 1).join('/')}/`;
        macFolders.set(folder, (macFolders.get(folder) ?? 0) + 1);
      } else {
        findings.push({ message: `Найден ${kind}`, path });
      }
    }
    const macFindings = [...macFolders].map(([folder, count]) => ({
      message: `Найдена служебная папка Mac __MACOSX: файлов внутри — ${count}`,
      path: folder,
    }));
    return [...macFindings, ...findings];
  },
};
