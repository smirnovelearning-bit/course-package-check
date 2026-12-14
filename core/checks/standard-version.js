// Проверка 3. Версия стандарта определена.

export default {
  code: 'standard-version',
  number: 3,
  level: 'error',
  title: 'Версия стандарта определена',
  meaning: 'LMS не поймет, по каким правилам запускать курс.',
  action: 'укажите в манифесте версию SCORM',
  fix: 'В манифесте нет или испорчен блок <metadata> с schemaversion. Восстановите его по образцу исправного пакета той же версии.',

  // У xAPI версии в tincan.xml нет. Проверяем другое: описан ли в нем курс (задача 2.3).
  xapi: {
    title: 'Курс описан в tincan.xml',
    meaning: 'LMS не найдет в пакете курс: в tincan.xml нет ни одной активности.',
    action: 'добавьте в tincan.xml активность курса',
    fix: 'Внутри <tincan> должен быть блок <activities>, а в нем — <activity> курса с атрибутами id и type, названием <name> и стартовым файлом <launch>. Возьмите образец из исправного xAPI-пакета или опубликуйте курс заново.',
    run(context) {
      const path = context.manifestPath;
      if (!context.manifest.hasActivities) {
        return [{ message: 'В tincan.xml нет блока <activities>', path }];
      }
      if (context.manifest.activities.length === 0) {
        return [{ message: 'В блоке <activities> нет ни одной активности (<activity>)', path }];
      }
      return [];
    },
  },

  run(context) {
    if (context.standard.version !== null) return [];

    const path = context.manifestPath;
    const value = context.manifest.schemaVersion;
    if (value !== null) {
      return [
        {
          message: `Непонятное значение <schemaversion>: «${value}». Обычно там «1.2», «CAM 1.3», «2004 3rd Edition» или «2004 4th Edition»`,
          path,
        },
      ];
    }
    return [
      {
        message: 'В блоке <metadata> нет <schemaversion>, и по пространствам имен версию определить не удалось',
        path,
      },
    ];
  },
};
