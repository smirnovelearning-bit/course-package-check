// JSON ядра → отчет в MD. Нужен странице (кнопка «Скачать») и скиллу (запуск из Node).
//
// Текст из пакета недоверенный: имена файлов и сообщения могут содержать разметку.
// Пути идут в код (`...`), в остальном тексте экранируются символы разметки MD.
// Теги из сообщений ядра (<item>, <organizations>) тоже оформляются как код: так они видны
// и в просмотрщике, и в блокноте.

import { buildReport, REPORT_FOOTER } from './report.js';

/** Код в одну строку. Если в тексте есть обратные кавычки, ограда берется длиннее. */
function code(text) {
  const value = String(text).replace(/\s*\n\s*/g, ' ');
  const longest = Math.max(0, ...(value.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const pad = value.startsWith('`') || value.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${value}${pad}${fence}`;
}

/** Обычный текст: экранируем то, что MD понял бы как разметку или HTML. */
function escapePlain(text) {
  return text
    .replace(/\s*\n\s*/g, ' ')
    .replace(/[\\`*[\]<>|]/g, (char) => `\\${char}`)
    // Подчеркивания в начале слова (__MACOSX, _SCO) могли бы открыть курсив; внутри слова (DEMO_TEA_ORG) они безопасны.
    .replace(/(^|[^\p{L}\p{N}_\\])(_+)/gu, (match, before, run) => before + run.replace(/_/g, '\\_'))
    // Решетка в начале строки стала бы заголовком, цифра с точкой — нумерованным списком.
    .replace(/^#/, '\\#')
    .replace(/^(\d+)\./, '$1\\.');
}

const TAG = /(<\/?[A-Za-z][\w:.-]*>)/;

/** Текст сообщения: теги — кодом, остальное экранируем. */
export function mdText(text) {
  return String(text ?? '')
    .split(TAG)
    .map((part, index) => (index % 2 === 1 ? code(part) : escapePlain(part)))
    .join('');
}

/**
 * Отчет в MD.
 * @param result  JSON ядра
 * @param checkedAt  Date: когда проверили (в JSON ядра даты нет)
 */
export function reportToMarkdown(result, checkedAt) {
  const report = buildReport(result, checkedAt);
  const lines = [];
  const push = (...items) => lines.push(...items);

  push('# SCORMZilla: отчет о проверке пакета', '');
  push(`**Пакет:** ${code(report.fileName)}  `, `**Проверено:** ${report.checkedAt}`, '');

  for (const [name, value, isPath] of report.facts) {
    push(`- ${name}: ${isPath ? code(value) : mdText(value)}`);
  }
  push('');

  push(`## Вердикт: ${mdText(report.verdict.text)}`, '', mdText(report.verdict.counts), '');

  if (report.issues.length > 0) {
    push('## Замечания', '');
    for (const issue of report.issues) {
      push(`### ${issue.number}. ${mdText(issue.title)} — ${issue.label[1].toLowerCase()}`, '');
      for (const finding of issue.findings) {
        push(`- ${mdText(finding.message)}${finding.place ? ` — ${code(finding.place)}` : ''}`);
      }
      push('');
      push(`**Что это значит.** ${mdText(issue.meaning)}`, '');
      if (issue.action) push(`**Что сделать:** ${mdText(issue.action)}.`, '');
      push(`**Как исправить.** ${mdText(issue.fix)}`, '');
    }
  }

  if (report.skipped.length > 0) {
    push('## Не проверяли', '');
    for (const item of report.skipped) push(`- **${item.number}.** ${mdText(item.title)}. ${mdText(item.note)}`);
    push('');
  }

  if (report.notApplicable.length > 0) {
    push('## Не применяется', '');
    for (const item of report.notApplicable) push(`- **${item.number}.** ${mdText(item.title)}. ${mdText(item.note)}`);
    push('');
  }

  if (report.passed.length > 0) {
    push('## Пройдены', '');
    for (const item of report.passed) push(`- **${item.number}.** ${mdText(item.title)}`);
    push('');
  }

  push('---', '', mdText(REPORT_FOOTER), '');
  return lines.join('\n');
}
