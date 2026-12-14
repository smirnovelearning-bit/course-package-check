// Проверка 8. Схемы и пространства имен.
//
// Две части. Схемы: файлы из xsi:schemaLocation лежат в пакете, а не в интернете.
// Пространства имен: у манифеста те, что положены заявленной версии SCORM.
// Граница: полной проверки манифеста по XSD здесь нет. Ловим известные случаи, а не любое нарушение схемы.
// Если манифест вообще не ссылается на схемы, проверять в первой части нечего: это не замечание
// (строгая LMS проверяет манифест своими схемами, ссылка ей не нужна; решение 08.12.2026).

// Пространства имен по семействам: последний сегмент адреса → какое семейство и какой версии.
// Сравниваем по последнему сегменту, а не по адресу целиком: в настоящих пакетах встречается
// и imsproject.org, и imsglobal.org, а разница в версии (adlnav_v1p1 вместо adlnav_v1p3) видна в сегменте.
const EXPECTED = {
  '1.2': {
    imscp: 'http://www.imsproject.org/xsd/imscp_rootv1p1p2',
    adlcp: 'http://www.adlnet.org/xsd/adlcp_rootv1p2',
  },
  2004: {
    imscp: 'http://www.imsglobal.org/xsd/imscp_v1p1',
    adlcp: 'http://www.adlnet.org/xsd/adlcp_v1p3',
    adlseq: 'http://www.adlnet.org/xsd/adlseq_v1p3',
    adlnav: 'http://www.adlnet.org/xsd/adlnav_v1p3',
    imsss: 'http://www.imsglobal.org/xsd/imsss',
  },
};

/** Пространство имен tincan.xml (xAPI-пакет). */
const TINCAN_NAMESPACE = 'http://projecttincan.com/tincan.xsd';

const lastSegment = (uri) => uri.replace(/\/+$/, '').split('/').pop();

/** Семейство пространства имен (imscp, adlcp, adlseq, adlnav, imsss) или null для прочих. */
function familyOf(uri) {
  const segment = lastSegment(uri).toLowerCase();
  for (const family of ['imscp', 'adlcp', 'adlseq', 'adlnav']) {
    if (segment.startsWith(family)) return family;
  }
  return segment === 'imsss' ? 'imsss' : null;
}

const isUrl = (value) => /^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//');

function checkSchemaFiles(context) {
  const path = context.manifestPath;
  const value = context.manifest.schemaLocation;
  if (!value || value.trim() === '') return [];

  const parts = value.trim().split(/\s+/);
  const findings = [];
  if (parts.length % 2 !== 0) {
    findings.push({
      message: 'Атрибут xsi:schemaLocation поврежден: в нем должны идти пары «пространство имен — файл схемы»',
      path,
    });
  }
  for (let index = 1; index < parts.length; index += 2) {
    const location = parts[index];
    if (isUrl(location)) {
      findings.push({ message: `Схема «${location}» указана адресом в интернете, а не файлом в пакете`, path });
      continue;
    }
    const target = context.resolveHref(location);
    if (target === null || context.paths.has(target)) continue;
    const sameButCase = context.pathsByLowerCase.get(target.toLowerCase());
    findings.push(
      sameButCase
        ? { message: `В манифесте схема названа «${target}», а в архиве файл называется «${sameButCase}»: не совпадает регистр букв`, path }
        : { message: `Файла схемы «${target}» нет в пакете`, path },
    );
  }
  return findings;
}

function checkNamespaces(context) {
  const { version } = context.standard;
  const expected = EXPECTED[version];
  if (!expected) return []; // версия не определена — об этом говорит проверка 3, сверять не с чем

  const path = context.manifestPath;
  const { namespaces } = context.manifest;
  const findings = [];

  if (!namespaces['']) {
    findings.push({
      message: `У манифеста не указано основное пространство имен (атрибут xmlns). Для SCORM ${version} нужно «${expected.imscp}»`,
      path,
    });
  }

  const seen = new Set();
  for (const uri of Object.values(namespaces)) {
    if (seen.has(uri)) continue;
    seen.add(uri);
    const family = familyOf(uri);
    if (!family) continue;
    const wanted = expected[family];
    if (!wanted) {
      findings.push({
        message: `Пространство имен «${uri}» относится к SCORM 2004, а манифест объявляет SCORM ${version}`,
        path,
      });
    } else if (lastSegment(uri).toLowerCase() !== lastSegment(wanted).toLowerCase()) {
      findings.push({
        message: `Пространство имен «${uri}» не подходит для SCORM ${version}: нужно «${wanted}»`,
        path,
      });
    }
  }
  return findings;
}

export default {
  code: 'schemas-namespaces',
  number: 8,
  level: 'warning',
  title: 'Схемы и пространства имен',
  meaning:
    'LMS, которые проверяют манифест по схемам, могут отклонить пакет. Остальные этого не заметят. Эта проверка ловит частые случаи, но не заменяет полную проверку манифеста по схемам.',
  action: 'положите файлы схем в пакет и поправьте пространства имен',
  fix: 'Положите файлы схем (.xsd) в корень пакета и сошлитесь на них в манифесте, а не на адреса в интернете. Пространства имен возьмите из исправного пакета той же версии.',

  advice(findings, context) {
    // Совет под то, что нашли: только схемы, только пространства имен или и то и другое.
    const aboutSchemas = checkSchemaFiles(context).length > 0;
    const aboutNamespaces = checkNamespaces(context).length > 0;
    if (aboutSchemas && !aboutNamespaces) return { action: 'положите файлы схем в пакет' };
    if (aboutNamespaces && !aboutSchemas) return { action: 'поправьте пространства имен в манифесте' };
    return {};
  },


  // xAPI: схемы пакету не нужны, сверяем только пространство имен корня <tincan>.
  xapi: {
    title: 'Пространство имен tincan.xml',
    meaning: 'LMS, которые читают tincan.xml строго, могут не распознать пакет как xAPI. Остальные этого не заметят.',
    action: 'поправьте пространство имен в tincan.xml',
    fix: `Укажите у корневого элемента атрибут xmlns="${TINCAN_NAMESPACE}", как в исправном xAPI-пакете.`,
    run(context) {
      const path = context.manifestPath;
      const uri = context.manifest.namespaces[''];
      if (!uri) {
        return [{ message: `У tincan.xml не указано пространство имен (атрибут xmlns). Нужно «${TINCAN_NAMESPACE}»`, path }];
      }
      // http и https, слеш в конце и регистр букв не считаем ошибкой.
      const plain = (value) => value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
      if (plain(uri) === plain(TINCAN_NAMESPACE)) return [];
      return [{ message: `Пространство имен «${uri}» не подходит для tincan.xml: нужно «${TINCAN_NAMESPACE}»`, path }];
    },
  },

  run(context) {
    return [...checkSchemaFiles(context), ...checkNamespaces(context)];
  },
};
