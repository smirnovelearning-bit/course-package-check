// Порядок проверок и зависимости между ними. Все 13 проверок SCORM (задача 2.1).

import manifestInRoot from './manifest-in-root.js';
import manifestXmlValid from './manifest-xml-valid.js';
import standardVersion from './standard-version.js';
import entryPoint from './entry-point.js';
import launchFileExists from './launch-file-exists.js';
import listedFilesExist from './listed-files-exist.js';
import identifiers from './identifiers.js';
import schemasNamespaces from './schemas-namespaces.js';
import unlistedFiles from './unlisted-files.js';
import junkFiles from './junk-files.js';
import fileNames from './file-names.js';
import sizeLimits from './size-limits.js';
import lmsApiCalls from './lms-api-calls.js';

/** Проверки в порядке номеров. */
export const checks = [
  manifestInRoot,
  manifestXmlValid,
  standardVersion,
  entryPoint,
  launchFileExists,
  listedFilesExist,
  identifiers,
  schemasNamespaces,
  unlistedFiles,
  junkFiles,
  fileNames,
  sizeLimits,
  lmsApiCalls,
];

/**
 * Код проверки → код проверки, без которой эту выполнять бессмысленно.
 * Если та не пройдена или сама пропущена, эта получает статус skipped.
 * Проверки 10–12 (мусор, имена, вес) от манифеста не зависят и выполняются всегда.
 */
export const dependsOn = {
  'manifest-xml-valid': 'manifest-in-root',
  'standard-version': 'manifest-xml-valid',
  'entry-point': 'manifest-xml-valid',
  'launch-file-exists': 'entry-point',
  'listed-files-exist': 'manifest-xml-valid',
  identifiers: 'manifest-xml-valid',
  'schemas-namespaces': 'manifest-xml-valid',
  'unlisted-files': 'manifest-xml-valid',
  'lms-api-calls': 'manifest-xml-valid',
};
