// Тип пакета и версия стандарта.
// SCORM 1.2 и SCORM 2004 — по манифесту. xAPI узнается раньше, по имени файла tincan.xml (core/index.js):
// версии и редакции у xAPI-пакета нет.

const ADLCP_1_2 = 'http://www.adlnet.org/xsd/adlcp_rootv1p2';
const ADLCP_2004 = 'http://www.adlnet.org/xsd/adlcp_v1p3';

function fromSchemaVersion(value) {
  const text = value.trim();
  if (/^1\.2$/.test(text)) return { version: '1.2', edition: null };
  // «CAM 1.3» — так подписана вторая редакция SCORM 2004.
  if (/^CAM\s*1\.3$/i.test(text)) return { version: '2004', edition: 2 };
  if (/2004/.test(text)) {
    const edition = text.match(/\b([234])(?:nd|rd|th)\b/i);
    return { version: '2004', edition: edition ? Number(edition[1]) : null };
  }
  return null;
}

function fromNamespaces(namespaces) {
  const uris = Object.values(namespaces);
  if (uris.includes(ADLCP_2004)) return { version: '2004', edition: null };
  if (uris.includes(ADLCP_1_2)) return { version: '1.2', edition: null };
  return null;
}

/**
 * Определяет стандарт по разобранному манифесту (или null, если манифест не прочитан).
 * source — откуда узнали версию: 'schemaversion', 'namespaces' или null.
 * Если <schemaversion> заполнен непонятным значением, версию не угадываем.
 */
export function detectStandard(manifest) {
  if (!manifest) return { type: 'unknown', version: null, edition: null, source: null };

  if (manifest.schemaVersion !== null) {
    const found = fromSchemaVersion(manifest.schemaVersion);
    return found
      ? { type: 'scorm', ...found, source: 'schemaversion' }
      : { type: 'scorm', version: null, edition: null, source: null };
  }

  const found = fromNamespaces(manifest.namespaces);
  return found
    ? { type: 'scorm', ...found, source: 'namespaces' }
    : { type: 'scorm', version: null, edition: null, source: null };
}

/** Стандарт xAPI-пакета: версии в tincan.xml нет, поэтому version и edition всегда null. */
export const XAPI_STANDARD = Object.freeze({ type: 'xapi', version: null, edition: null, source: 'tincan' });
