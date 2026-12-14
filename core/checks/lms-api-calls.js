// Проверка 13. Курс обращается к LMS.
//
// Граница проверки: это поиск по коду курса (.js и .html в папке манифеста), а не запуск.
// У xAPI-пакета своя версия (поле xapi ниже): ищем отправку стейтментов, адрес LRS из ссылки запуска и результат.
// Что курс отправляет на самом деле, отсюда не видно, поэтому замечания звучат как «не нашли в коде».
//
// Расхождение версий считаем только так: обращений заявленной версии в коде нет, а другой — есть.
// Адаптеры конструкторов (например, scormdriver.js у Storyline) содержат вызовы обеих версий сразу,
// и это не ошибка (решение 08.12.2026).

import { extension, insideRoot, junkKind } from '../files.js';
import { MAX_SCRIPT_BYTES } from '../settings.js';

// Четыре вида обращений: запуск, статус, балл, завершение. Для каждой версии — свои признаки.
// Балл ищем, чтобы распознать версию, но его отсутствие замечанием не считаем: у курса без теста балла нет.
const MARKERS = {
  '1.2': {
    start: { label: 'запуск (LMSInitialize)', patterns: [/\bLMSInitialize\b/] },
    status: { label: 'статус (cmi.core.lesson_status)', patterns: [/cmi\.core\.lesson_status/] },
    score: { label: 'балл (cmi.core.score.raw)', patterns: [/cmi\.core\.score\.raw/] },
    finish: { label: 'завершение (LMSFinish)', patterns: [/\bLMSFinish\b/] },
  },
  2004: {
    start: { label: 'запуск (Initialize)', patterns: [/\bInitialize\s*\(/] },
    status: {
      label: 'статус (cmi.completion_status или cmi.success_status)',
      patterns: [/cmi\.completion_status/, /cmi\.success_status/],
    },
    score: { label: 'балл (cmi.score.raw или cmi.score.scaled)', patterns: [/cmi\.score\.raw/, /cmi\.score\.scaled/] },
    finish: { label: 'завершение (Terminate)', patterns: [/\bTerminate\s*\(/] },
  },
};
const KINDS = ['start', 'status', 'score', 'finish'];

// xAPI (задача 2.3): курс сам отправляет стейтменты в LRS по адресу из ссылки запуска.
// Ищем три вещи; все три обязательны. Глагола completed может не быть: адаптер ELC v3 шлет один стейтмент
// passed или failed с completion внутри, поэтому годится любой из трех глаголов результата.
const XAPI_MARKERS = {
  send: {
    label: 'отправку стейтментов (statements)',
    test: (text) => /['"\/]statements\b/.test(text),
  },
  launch: {
    label: 'чтение адреса LRS из ссылки запуска (endpoint)',
    // Свой адаптер читает location.search или URLSearchParams, TinCanJS — _initFromQueryString.
    test: (text) => /\bendpoint\b/.test(text) && /location\.search|URLSearchParams|_initFromQueryString/.test(text),
  },
  result: {
    label: 'результат (глагол completed, passed или failed)',
    // Адрес глагола пишут целиком или собирают из основы и слова: 'http://adlnet.gov/expapi/verbs/' + 'passed'.
    test: (text) =>
      /adlnet\.gov\/expapi\/verbs\/(?:completed|passed|failed)\b/.test(text) ||
      (/adlnet\.gov\/expapi\/verbs\//.test(text) && /['"](?:completed|passed|failed)['"]/.test(text)),
  },
};
const XAPI_KINDS = Object.keys(XAPI_MARKERS);

/** Какие виды обращений версии нашлись хоть в одном файле. */
function foundKinds(texts, version) {
  const found = new Set();
  for (const kind of KINDS) {
    if (MARKERS[version][kind].patterns.some((pattern) => texts.some((text) => pattern.test(text)))) found.add(kind);
  }
  return found;
}

/** Названия найденных видов обращений SCORM одной строкой: «запуск (LMSInitialize), статус (…)». */
function scormLabels(found, version) {
  return KINDS.filter((kind) => found.has(kind))
    .map((kind) => MARKERS[version][kind].label)
    .join(', ');
}

async function readCourseCode(context) {
  const files = context.files.filter(
    (file) =>
      insideRoot(file.path, context.packageRoot) &&
      ['js', 'html', 'htm'].includes(extension(file.path)) &&
      !junkKind(file.path) &&
      file.size <= MAX_SCRIPT_BYTES,
  );
  const texts = [];
  for (const file of files) {
    try {
      texts.push(await context.readText(file.path));
    } catch {
      // Файл не прочитался — ищем в остальных.
    }
  }
  return texts;
}

export default {
  code: 'lms-api-calls',
  number: 13,
  level: 'warning',
  title: 'Курс обращается к LMS',
  meaning:
    'LMS не узнает, что курс пройден, или не получит балл. Отдельный случай: манифест объявляет одну версию SCORM, а курс говорит на языке другой. Это поиск по коду курса, а не его запуск: что курс отправляет на самом деле, проверка не видит.',
  action: 'подключите к курсу адаптер нужной версии SCORM',
  fix: 'Проверьте, что в курс подключен адаптер нужной версии SCORM и что версия в манифесте совпадает с версией адаптера.',


  xapi: {
    meaning:
      'LMS не узнает, что курс пройден, или не получит балл. Отдельный случай: пакет оформлен как xAPI, а курс говорит на языке SCORM. Это поиск по коду курса, а не его запуск: что курс отправляет на самом деле, проверка не видит.',
    action: 'подключите к курсу xAPI-адаптер',
    fix: 'Проверьте, что в курс подключен xAPI-адаптер: он берет адрес LRS, доступ и ученика из ссылки запуска (параметры endpoint, auth, actor) и отправляет стейтменты с результатом. Если курс публиковали как SCORM, опубликуйте его заново в формате xAPI.',

    async run(context) {
      const texts = await readCourseCode(context);
      const found = XAPI_KINDS.filter((kind) => texts.some((text) => XAPI_MARKERS[kind].test(text)));
      if (found.length === 0) {
        // Обращений xAPI нет. Если есть обращения SCORM — курс не переделан под xAPI; это и называем.
        for (const version of ['2004', '1.2']) {
          const scorm = foundKinds(texts, version);
          // Без запуска или завершения SCORM это не адаптер SCORM, а случайное совпадение (например, строки cmi. внутри xAPI-адаптера).
          if (scorm.has('start') || scorm.has('finish')) {
            return [
              {
                message: `Пакет оформлен как xAPI (tincan.xml), а в коде курса нашли только обращения SCORM ${version}: ${scormLabels(scorm, version)}`,
              },
            ];
          }
        }
        return [{ message: 'В коде курса не нашли обращений к LRS: ни отправки стейтментов, ни адреса LRS из ссылки запуска, ни результата' }];
      }
      return XAPI_KINDS.filter((kind) => !found.includes(kind)).map((kind) => ({
        message: `Не нашли в коде курса ${XAPI_MARKERS[kind].label}`,
      }));
    },
  },

  async run(context) {
    const texts = await readCourseCode(context);
    const declared = context.standard.version;
    const found = { '1.2': foundKinds(texts, '1.2'), 2004: foundKinds(texts, '2004') };

    if (found['1.2'].size === 0 && found[2004].size === 0) {
      return [{ message: 'В коде курса не нашли обращений к LMS: ни запуска, ни статуса, ни балла, ни завершения' }];
    }
    // Версия не определена (об этом говорит проверка 3): сверять не с чем, обращения есть — замечаний нет.
    if (!MARKERS[declared]) return [];

    const other = declared === '1.2' ? '2004' : '1.2';
    if (found[declared].size === 0) {
      return [
        {
          message: `Манифест объявляет SCORM ${declared}, а в коде курса нашли обращения только SCORM ${other}: ${scormLabels(found[other], other)}`,
        },
      ];
    }

    // Балл не обязателен: у курса без теста его нет, и это нормально. Без балла замечания нет.
    return ['start', 'status', 'finish']
      .filter((kind) => !found[declared].has(kind))
      .map((kind) => ({ message: `Не нашли в коде курса ${MARKERS[declared][kind].label}` }));
  },
};
