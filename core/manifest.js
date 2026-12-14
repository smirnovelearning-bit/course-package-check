// Разбор imsmanifest.xml (SCORM) и tincan.xml (xAPI): из текста — в простую модель, с которой работают проверки.
// Здесь нет суждений «хорошо или плохо»: только чтение. Оценивают проверки из checks/.

import { parseXml } from '../vendor/parse-xml.js';

// Частые сообщения парсера по-русски. Остальные показываем как есть.
const ERROR_TEXTS = [
  [/^Missing end tag for element (.+)$/, 'не закрыт тег <$1>'],
  [/^Unclosed end tag for element (.+)$/, 'не дописан закрывающий тег </$1>'],
  [/^Unclosed start tag for element (.+)$/, 'не дописан открывающий тег <$1>'],
  [/^Duplicate attribute: (.+)$/, 'атрибут $1 указан дважды'],
  [/^Named entity isn't defined: (.+)$/, 'неизвестная сущность $1'],
  [/^Attribute value expected$/, 'значение атрибута должно быть в кавычках'],
  [/^Root element is missing or invalid$/, 'нет корневого элемента или он поврежден'],
  [/^Extra content at the end of the document$/, 'лишний текст после закрывающего тега корневого элемента'],
];

function translateError(message) {
  for (const [pattern, text] of ERROR_TEXTS) {
    if (pattern.test(message)) return message.replace(pattern, text);
  }
  return message;
}

// Имя без префикса пространства имен: adlcp:scormtype → scormtype.
function localName(name) {
  const colon = name.indexOf(':');
  return colon === -1 ? name : name.slice(colon + 1);
}

function childElements(element, name) {
  return element.children.filter(
    (node) => node.type === 'element' && (name === undefined || localName(node.name) === name),
  );
}

function firstChild(element, name) {
  return childElements(element, name)[0] ?? null;
}

// Значение атрибута по имени без префикса и без учета регистра:
// в SCORM 1.2 пишут adlcp:scormtype, в SCORM 2004 — adlcp:scormType.
function attribute(element, name) {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(element.attributes)) {
    if (localName(key).toLowerCase() === wanted) return value;
  }
  return null;
}

function textOf(element) {
  if (!element) return null;
  const text = element.text.replace(/\s+/g, ' ').trim();
  return text === '' ? null : text;
}

function readItems(parent, lineOf) {
  return childElements(parent, 'item').map((item) => ({
    identifier: attribute(item, 'identifier'),
    identifierref: attribute(item, 'identifierref'),
    title: textOf(firstChild(item, 'title')),
    line: lineOf(item),
    items: readItems(item, lineOf),
  }));
}

/**
 * Общая часть разбора: XML → корневой элемент и функция «номер строки элемента».
 * Возвращает { ok: true, root, lineOf } или { ok: false, error: { message, line, column } }.
 */
function parseDocument(text) {
  let document;
  try {
    document = parseXml(text, { includeOffsets: true });
  } catch (error) {
    if (typeof error?.line !== 'number') throw error;
    const message = String(error.message).split(' (line ')[0];
    return {
      ok: false,
      error: { message: translateError(message), line: error.line, column: error.column },
    };
  }

  // Парсер убирает метку порядка байтов в начале текста — учитываем это в номерах строк.
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lineOf = (node) => {
    if (typeof node.start !== 'number') return null;
    let line = 1;
    for (let i = 0; i < node.start && i < source.length; i += 1) {
      if (source[i] === '\n') line += 1;
    }
    return line;
  };
  return { ok: true, root: document.root, lineOf };
}

/** Пространства имен, объявленные у элемента: префикс → адрес; основное — под ключом «». */
function namespacesOf(element) {
  const namespaces = {};
  for (const [key, value] of Object.entries(element.attributes)) {
    if (key === 'xmlns') namespaces[''] = value;
    else if (key.startsWith('xmlns:')) namespaces[key.slice(6)] = value;
  }
  return namespaces;
}

/**
 * Разбирает текст манифеста SCORM (imsmanifest.xml).
 * Возвращает { ok: true, manifest } или { ok: false, error: { message, line, column } }.
 */
export function parseManifest(text) {
  const parsed = parseDocument(text);
  if (!parsed.ok) return parsed;
  const { root, lineOf } = parsed;

  const metadata = firstChild(root, 'metadata');
  const organizationsNode = firstChild(root, 'organizations');
  const resourcesNode = firstChild(root, 'resources');

  const namespaces = namespacesOf(root);

  const organizations = organizationsNode
    ? childElements(organizationsNode, 'organization').map((organization) => ({
        identifier: attribute(organization, 'identifier'),
        title: textOf(firstChild(organization, 'title')),
        line: lineOf(organization),
        items: readItems(organization, lineOf),
      }))
    : [];

  // Все идентификаторы манифеста по порядку документа: у манифеста, организаций, пунктов и ресурсов.
  // Нужны проверке 7: повторы и недопустимые символы.
  const identifiers = [];
  const collectIdentifiers = (element) => {
    const value = attribute(element, 'identifier');
    if (value !== null) identifiers.push({ value, element: localName(element.name), line: lineOf(element) });
    for (const child of childElements(element)) collectIdentifiers(child);
  };
  collectIdentifiers(root);

  // Файлы метаданных (IEEE LOM), на которые манифест ссылается через <adlcp:location>:
  // у корня и у организаций. В <file href> их не перечисляют, но они описаны в манифесте.
  const metadataLocations = [];
  const collectMetadataLocations = (element) => {
    for (const child of childElements(element)) {
      if (localName(child.name) === 'metadata') {
        const location = firstChild(child, 'location');
        const href = textOf(location);
        if (href) metadataLocations.push({ href, line: location ? lineOf(location) : null });
      }
      collectMetadataLocations(child);
    }
  };
  collectMetadataLocations(root);

  const resourcesBase = resourcesNode ? attribute(resourcesNode, 'base') ?? '' : '';
  const resources = resourcesNode
    ? childElements(resourcesNode, 'resource').map((resource) => ({
        identifier: attribute(resource, 'identifier'),
        type: attribute(resource, 'type'),
        scormType: attribute(resource, 'scormtype'),
        href: attribute(resource, 'href'),
        base: resourcesBase + (attribute(resource, 'base') ?? ''),
        line: lineOf(resource),
        files: childElements(resource, 'file').map((file) => ({
          href: attribute(file, 'href'),
          line: lineOf(file),
        })),
      }))
    : [];

  return {
    ok: true,
    manifest: {
      rootName: localName(root.name),
      identifier: attribute(root, 'identifier'),
      schema: metadata ? textOf(firstChild(metadata, 'schema')) : null,
      schemaVersion: metadata ? textOf(firstChild(metadata, 'schemaversion')) : null,
      namespaces,
      schemaLocation: attribute(root, 'schemaLocation'),
      defaultOrganization: organizationsNode ? attribute(organizationsNode, 'default') : null,
      organizations,
      resources,
      identifiers,
      metadataLocations,
    },
  };
}

/** Все пункты организации одним списком, в порядке документа. */
export function flattenItems(items) {
  return items.flatMap((item) => [item, ...flattenItems(item.items)]);
}

/** Организация, с которой LMS начнет: указанная в default, иначе первая. */
export function mainOrganization(manifest) {
  const { organizations, defaultOrganization } = manifest;
  return (
    organizations.find((organization) => organization.identifier === defaultOrganization) ??
    organizations[0] ??
    null
  );
}

/**
 * Путь файла в архиве по href из манифеста.
 * Убирает параметры после ? и #, раскодирует %20, учитывает xml:base, понимает ./ и ../.
 * Для ссылок в интернет возвращает null: такого файла в архиве быть не должно.
 */
export function resolveHref(href, base = '') {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) return null;
  let path = (base + href).split('#')[0].split('?')[0].replace(/\\/g, '/');
  try {
    path = decodeURIComponent(path);
  } catch {
    // Оставляем как есть: «%» в имени файла без кодирования.
  }
  const parts = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

/**
 * Что LMS будет запускать: пункты с identifierref и ресурсы, на которые они ссылаются.
 * Сначала идут пункты главной организации, затем остальных. resource равен null, если ссылка ведет в никуда.
 */
export function entryPoints(manifest) {
  const main = mainOrganization(manifest);
  const ordered = main
    ? [main, ...manifest.organizations.filter((organization) => organization !== main)]
    : [];
  return ordered
    .flatMap((organization) => flattenItems(organization.items))
    .filter((item) => item.identifierref)
    .map((item) => ({
      item,
      resource:
        manifest.resources.find((resource) => resource.identifier === item.identifierref) ?? null,
    }));
}

/**
 * Разбирает текст tincan.xml (xAPI). Модель проще, чем у SCORM: активности курса и стартовый файл.
 * Возвращает { ok: true, manifest } или { ok: false, error: { message, line, column } }.
 * У каждой активности: id, type, name, launch (текст <launch> или null) и строка в файле.
 */
export function parseTincan(text) {
  const parsed = parseDocument(text);
  if (!parsed.ok) return parsed;
  const { root, lineOf } = parsed;

  const activitiesNode = firstChild(root, 'activities');
  const activities = activitiesNode
    ? childElements(activitiesNode, 'activity').map((activity) => {
        const launchNode = firstChild(activity, 'launch');
        return {
          id: attribute(activity, 'id'),
          type: attribute(activity, 'type'),
          name: textOf(firstChild(activity, 'name')),
          launch: textOf(launchNode),
          line: lineOf(activity),
          launchLine: launchNode ? lineOf(launchNode) : null,
        };
      })
    : [];

  return {
    ok: true,
    manifest: {
      rootName: localName(root.name),
      namespaces: namespacesOf(root),
      hasActivities: activitiesNode !== null,
      activities,
    },
  };
}

/** xAPI: активность, которую LMS будет запускать, — первая с непустым <launch>; null, если такой нет. */
export function launchActivity(manifest) {
  return manifest.activities.find((activity) => activity.launch) ?? null;
}
