// JSON ядра → отчет одним HTML-файлом. Открывается в любом браузере без интернета: стили внутри, скриптов нет.
//
// Текст из пакета недоверенный: весь текст идет через escapeHtml, без исключений.
// Вторая страховка — Content-Security-Policy в самом файле: даже если что-то проскочит, скрипт не выполнится.

import { buildReport, REPORT_FOOTER } from './report.js';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

// Цвета — те же, что на странице (styles.css), чтобы отчет узнавался. Меняете палитру там — поменяйте и здесь.
// Фон белый, а не теплый, как у страницы: отчет часто печатают.
const STYLES = `
  :root { --text: #172d40; --muted: #506474; --line: #d9e2df; --bg-soft: #f1f7f5; --accent: #086c63;
    --ok: #216346; --ok-bg: #e4f2e7; --warn: #78500b; --warn-bg: #fff1d2;
    --fail: #a63538; --fail-bg: #fae9e7; --skip: #536674; --skip-bg: #edf2f4; }
  * { box-sizing: border-box; }
  body { margin: 0; color: var(--text); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 32px 20px 48px; }
  h1 { margin: 0 0 16px; font-size: 24px; line-height: 1.25; letter-spacing: -0.02em; }
  .accent { color: var(--accent); }
  h2 { margin: 32px 0 12px; font-size: 18px; }
  code { font: 13px/1.4 ui-monospace, Consolas, "Courier New", monospace; overflow-wrap: anywhere; }
  .name { display: inline-block; max-width: 100%; margin: 0; padding: 6px 14px; border: 1px solid var(--line);
    border-radius: 8px; background: var(--bg-soft); font-size: 18px; font-weight: 700; overflow-wrap: anywhere; }
  .muted { color: var(--muted); }
  .label { margin: 0 0 6px; color: var(--muted); font-size: 14px; }
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 4px 20px; margin: 12px 0 0; font-size: 15px; }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  .verdict { margin-top: 16px; padding: 20px; border-left: 6px solid var(--skip); border-radius: 12px; background: var(--skip-bg); }
  .verdict--ok { border-color: var(--ok); background: var(--ok-bg); }
  .verdict--warn { border-color: var(--warn); background: var(--warn-bg); }
  .verdict--fail { border-color: var(--fail); background: var(--fail-bg); }
  .verdict p { margin: 0; }
  .verdict__text { font-size: 22px; font-weight: 700; line-height: 1.25; }
  .verdict__counts { margin-top: 6px !important; }
  .issue { margin-top: 10px; padding: 14px 16px; border: 1px solid var(--line); border-left: 4px solid var(--fail); border-radius: 12px; break-inside: avoid; }
  .issue--warn { border-left-color: var(--warn); }
  .issue__head { display: flex; align-items: baseline; gap: 8px; font-weight: 600; }
  .issue__head span:nth-child(2) { flex: 1; }
  .issue p { margin: 10px 0 0; }
  .badge { flex: none; padding: 2px 10px; border-radius: 999px; font-size: 13px; font-weight: 600; white-space: nowrap; }
  .badge--fail { background: var(--fail-bg); color: var(--fail); }
  .badge--warn { background: var(--warn-bg); color: var(--warn); }
  .findings { margin: 10px 0 0; padding-left: 20px; }
  .findings li + li { margin-top: 6px; }
  .findings code { display: block; margin-top: 2px; color: var(--muted); }
  .short { margin: 0; padding: 0; list-style: none; }
  .short li + li { margin-top: 4px; }
  footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid var(--line); color: var(--muted); font-size: 14px; }
  @media (max-width: 520px) { .facts { grid-template-columns: 1fr; gap: 0; } .facts dd { margin-bottom: 6px; } .issue__head { flex-wrap: wrap; } }
  @media print { main { padding: 0; } .verdict, .badge { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
`;

function shortList(items) {
  const rows = items.map((item) => {
    const note = item.note ? `. <span class="muted">${escapeHtml(item.note)}</span>` : '';
    return `<li><span class="muted">${item.number}.</span> ${escapeHtml(item.title)}${note}</li>`;
  });
  return `<ul class="short">${rows.join('')}</ul>`;
}

/**
 * Отчет одним HTML-файлом.
 * @param result  JSON ядра
 * @param checkedAt  Date: когда проверили (в JSON ядра даты нет)
 */
export function reportToHtml(result, checkedAt) {
  const report = buildReport(result, checkedAt);
  const parts = [];

  parts.push('<h1>SCORM<span class="accent">Zilla</span>: отчет о проверке пакета</h1>');
  parts.push('<p class="label">Проверен пакет</p>');
  parts.push(`<p class="name">${escapeHtml(report.fileName)}</p>`);

  const facts = report.facts.map(
    ([name, value, isPath]) => `<dt>${escapeHtml(name)}</dt><dd>${isPath ? `<code>${escapeHtml(value)}</code>` : escapeHtml(value)}</dd>`,
  );
  facts.push(`<dt>Проверено</dt><dd>${escapeHtml(report.checkedAt)}</dd>`);
  parts.push(`<dl class="facts">${facts.join('')}</dl>`);

  const verdictClass = ['ok', 'warn', 'fail'].includes(report.verdict.code) ? ` verdict--${report.verdict.code}` : '';
  parts.push(
    `<div class="verdict${verdictClass}"><p class="verdict__text">${escapeHtml(report.verdict.text)}</p>` +
      `<p class="verdict__counts">${escapeHtml(report.verdict.counts)}</p></div>`,
  );

  if (report.issues.length > 0) {
    parts.push('<h2>Замечания</h2>');
    for (const issue of report.issues) {
      const [kind, label] = issue.label;
      const findings = issue.findings.map(
        (finding) => `<li>${escapeHtml(finding.message)}${finding.place ? `<code>${escapeHtml(finding.place)}</code>` : ''}</li>`,
      );
      parts.push(
        `<section class="issue${kind === 'warn' ? ' issue--warn' : ''}">` +
          `<div class="issue__head"><span class="muted">${issue.number}.</span><span>${escapeHtml(issue.title)}</span>` +
          `<span class="badge badge--${kind === 'warn' ? 'warn' : 'fail'}">${escapeHtml(label)}</span></div>` +
          `<ul class="findings">${findings.join('')}</ul>` +
          `<p><strong>Что это значит.</strong> ${escapeHtml(issue.meaning)}</p>` +
          (issue.action ? `<p><strong>Что сделать:</strong> ${escapeHtml(issue.action)}.</p>` : '') +
          `<p><strong>Как исправить.</strong> ${escapeHtml(issue.fix)}</p>` +
          '</section>',
      );
    }
  }

  if (report.skipped.length > 0) parts.push('<h2>Не проверяли</h2>', shortList(report.skipped));
  if (report.notApplicable.length > 0) parts.push('<h2>Не применяется</h2>', shortList(report.notApplicable));
  if (report.passed.length > 0) parts.push('<h2>Пройдены</h2>', shortList(report.passed));

  parts.push(`<footer>${escapeHtml(REPORT_FOOTER)}</footer>`);

  return [
    '<!DOCTYPE html>',
    '<html lang="ru">',
    '<head>',
    '<meta charset="utf-8">',
    // Скрипты, картинки и запросы наружу запрещены: в отчете только текст и встроенные стили.
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>SCORMZilla: ${escapeHtml(report.fileName)}</title>`,
    `<style>${STYLES}</style>`,
    '</head>',
    '<body>',
    `<main>${parts.join('\n')}</main>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
