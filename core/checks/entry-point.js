// Проверка 4. У курса есть точка входа.

import { entryPoints, flattenItems, launchActivity, mainOrganization } from '../manifest.js';

export default {
  code: 'entry-point',
  number: 4,
  level: 'error',
  title: 'У курса есть точка входа',
  meaning: 'LMS загрузит пакет, но не будет знать, какой файл открывать.',
  action: 'свяжите в манифесте пункт курса со стартовым файлом',
  fix: 'Проверьте три места в манифесте. Атрибут default у <organizations> совпадает с identifier у <organization>. У <item> заполнен identifierref, и он совпадает с identifier одного из <resource>. У этого ресурса указан href. Такие расхождения появляются, когда идентификатор поправили в одном месте, а в парном забыли.',


  // xAPI: стартовый файл указан в <launch> активности. Без активностей проверять нечего — пропускаем из-за проверки 3.
  xapi: {
    dependsOn: 'standard-version',
    action: 'укажите в tincan.xml стартовый файл в <launch>',
    fix: 'У активности курса в tincan.xml должен быть элемент <launch> с путем к стартовому файлу, например <launch lang="ru-RU">index.html</launch>. Путь считается от папки, где лежит tincan.xml.',
    run(context) {
      if (launchActivity(context.manifest)) return [];
      const [first] = context.manifest.activities;
      const finding = {
        message: 'Ни у одной активности в tincan.xml нет <launch> со стартовым файлом: LMS нечего запускать',
        path: context.manifestPath,
      };
      return [first.line == null ? finding : { ...finding, line: first.line }];
    },
  },

  run(context) {
    const { manifest, manifestPath: path } = context;
    const findings = [];

    if (manifest.organizations.length === 0) {
      return [{ message: 'В манифесте нет ни одной организации (<organization>)', path }];
    }

    const wanted = manifest.defaultOrganization;
    if (wanted && !manifest.organizations.some((organization) => organization.identifier === wanted)) {
      findings.push({
        message: `Атрибут default у <organizations> указывает на «${wanted}», но организации с таким идентификатором нет`,
        path,
      });
    }

    const main = mainOrganization(manifest);
    const mainItems = flattenItems(main.items);
    if (mainItems.length === 0) {
      findings.push({
        message: 'В организации нет ни одного пункта (<item>)',
        path,
        line: main.line,
      });
    } else if (!mainItems.some((item) => item.identifierref)) {
      findings.push({
        message: 'Ни у одного пункта (<item>) не заполнен identifierref: LMS нечего запускать',
        path,
        line: mainItems[0].line,
      });
    }

    for (const { item, resource } of entryPoints(manifest)) {
      if (!resource) {
        findings.push({
          message: `Пункт «${item.identifier ?? item.title ?? 'без имени'}» ссылается на ресурс «${item.identifierref}», но такого <resource> в манифесте нет`,
          path,
          line: item.line,
        });
      } else if (!resource.href) {
        findings.push({
          message: `У ресурса «${resource.identifier}» не указан href, а на него ссылается пункт «${item.identifier ?? item.title ?? 'без имени'}»`,
          path,
          line: resource.line,
        });
      }
    }

    return findings.map(({ line, ...rest }) => (line == null ? rest : { ...rest, line }));
  },
};
