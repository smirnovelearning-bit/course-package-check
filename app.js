// Страница SCORMZilla. Читает zip через JSZip, вызывает ядро и показывает результат человеку.
// Проверок здесь нет: все они в core/. Страница только готовит вход ядра и рисует его JSON.
//
// Содержимое архива считается недоверенным: имена файлов и текст из пакета
// попадают на страницу только через textContent. innerHTML здесь не используется.

import { checkPackage } from './core/index.js';
import { countsLine, formatCheckedAt, packageFacts, plural, reportFileName, skippedNote, statusLabel, findingPlace } from './core/report.js';
import { reportToMarkdown } from './core/report-md.js';
import { reportToHtml } from './core/report-html.js';

// Сколько проверок будет в готовом продукте. Пока ядро отдает меньше,
// страница честно пишет «проверено N пунктов из 13». Список — в README.
const TOTAL_CHECKS = 13;

// Сколько замечаний одной проверки показывать сразу. В JSON ядра лежат все.
const MAX_FINDINGS = 20;

// Интервал между началами анимаций карточек в видимой области.
const CHECK_REVEAL_INTERVAL = 70;

const JSZip = globalThis.JSZip;

const el = {
  dropzone: document.getElementById('dropzone'),
  input: document.getElementById('file-input'),
  status: document.getElementById('status'),
  result: document.getElementById('result'),
  resultTitle: document.getElementById('result-title'),
  resultIllustration: document.querySelector('.result__illustration'),
  verdict: document.getElementById('verdict'),
  verdictText: document.getElementById('verdict-text'),
  verdictCounts: document.getElementById('verdict-counts'),
  coverage: document.getElementById('coverage'),
  packageName: document.getElementById('package-name'),
  packageFacts: document.getElementById('package-facts'),
  checks: document.getElementById('checks'),
  checkedAt: document.getElementById('checked-at'),
  downloadButtons: [...document.querySelectorAll('[data-download]')],
};

// Последний показанный результат и время проверки: из них собирается файл отчета.
// Дата в файле та же, что на странице.
let lastReport = null;

// ---------- Мелкие помощники ----------

/** Создает элемент с классом и текстом. Текст всегда идет через textContent. */
function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function showStatus(text, kind) {
  el.status.textContent = text;
  el.status.className = kind === 'error' ? 'notice notice--error' : 'notice';
  el.status.hidden = false;
}

function hideStatus() {
  el.status.hidden = true;
  el.status.textContent = '';
}

// ---------- Вход ядра из zip ----------

/** Превращает прочитанный архив во вход ядра: { fileName, files, readText }. */
async function inputFromZip(zip, fileName) {
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);

  const files = [];
  for (const entry of entries) {
    // Размер без сжатия: у JSZip он лежит во внутреннем поле, для надежности считаем по содержимому.
    const size = entry._data?.uncompressedSize ?? (await entry.async('uint8array')).length;
    files.push({ path: entry.name, size });
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  return {
    fileName,
    files,
    async readText(path) {
      const entry = zip.file(path);
      if (!entry) throw new Error(`Нет файла в архиве: ${path}`);
      return new TextDecoder('utf-8').decode(await entry.async('uint8array'));
    },
  };
}

// ---------- Отрисовка результата ----------

const VERDICT_CLASS = { ok: 'verdict--ok', warn: 'verdict--warn', fail: 'verdict--fail' };

let stopCheckReveal = null;

function revealChecksOnScroll(checks) {
  const listeners = new AbortController();
  let nextCheck = 0;
  let frame = null;
  let lastRevealAt = -Infinity;

  function scheduleReveal() {
    if (frame === null) frame = requestAnimationFrame(reveal);
  }

  function reveal(now) {
    frame = null;
    const viewportBottom = document.documentElement.clientHeight;

    // Идем по списку сверху вниз, даже если прокрутка перескочила несколько карточек за кадр.
    while (nextCheck < checks.length) {
      const check = checks[nextCheck];
      const { top, bottom } = check.getBoundingClientRect();
      if (top >= viewportBottom) return;

      if (bottom <= 0) {
        // Карточка уже выше экрана. Показываем ее сразу, чтобы не задерживать видимые.
        check.classList.remove('check--waiting');
      } else {
        if (now - lastRevealAt < CHECK_REVEAL_INTERVAL) {
          scheduleReveal();
          return;
        }
        check.classList.replace('check--waiting', 'check--revealing');
        lastRevealAt = now;
      }
      nextCheck++;
    }
    listeners.abort();
  }

  for (const check of checks) check.classList.add('check--waiting');
  window.addEventListener('scroll', scheduleReveal, { passive: true, signal: listeners.signal });
  window.addEventListener('resize', scheduleReveal, { signal: listeners.signal });
  scheduleReveal();

  return () => {
    listeners.abort();
    if (frame !== null) cancelAnimationFrame(frame);
  };
}

function hideResult() {
  stopCheckReveal?.();
  stopCheckReveal = null;
  el.result.hidden = true;
}

function renderVerdict(result) {
  el.verdict.className = `verdict ${VERDICT_CLASS[result.verdict.code] ?? ''}`;
  el.verdictText.textContent = result.verdict.text;
  el.verdictCounts.textContent = countsLine(result.counts);

  // Пока готовы не все проверки, говорим об этом рядом с вердиктом.
  const done = result.checks.length;
  if (done < TOTAL_CHECKS) {
    const rest = TOTAL_CHECKS - done;
    el.coverage.textContent =
      `Проверено ${done} ${plural(done, 'пункт', 'пункта', 'пунктов')} из ${TOTAL_CHECKS}. ` +
      `Еще ${rest} ${plural(rest, 'проверка', 'проверки', 'проверок')} в разработке, поэтому вердикт предварительный.`;
    el.coverage.hidden = false;
  } else {
    el.coverage.hidden = true;
  }
}

function renderPackage(pack) {
  el.packageName.textContent = pack.fileName;
  // Тексты сведений общие со скачиваемым отчетом: core/report.js.
  el.packageFacts.replaceChildren();
  for (const [name, value] of packageFacts(pack)) {
    el.packageFacts.append(make('dt', '', name), make('dd', '', value));
  }
}

function badgeFor(check) {
  const [kind, text] = statusLabel(check);
  return [`badge badge--${kind}`, text];
}

function renderFindings(findings) {
  const list = make('ul', 'findings');
  for (const finding of findings.slice(0, MAX_FINDINGS)) {
    const item = make('li', 'findings__item');
    item.append(make('span', 'findings__message', finding.message));
    const place = findingPlace(finding);
    if (place) item.append(make('code', 'findings__path', place));
    list.append(item);
  }
  if (findings.length > MAX_FINDINGS) {
    const rest = findings.length - MAX_FINDINGS;
    list.append(make('li', 'findings__more', `И еще ${rest} ${plural(rest, 'замечание', 'замечания', 'замечаний')}: все они есть в скачанном отчете.`));
  }
  return list;
}

function renderCheck(check, checks) {
  const item = make('li', `check check--${check.status}${check.status === 'failed' ? ` check--${check.level}` : ''}`);

  const head = make('div', 'check__head');
  head.append(make('span', 'check__number', `${check.number}.`), make('span', 'check__title', check.title));
  const [badgeClass, badgeText] = badgeFor(check);
  head.append(make('span', badgeClass, badgeText));
  item.append(head);

  if (check.status === 'skipped') {
    item.append(make('p', 'check__note', skippedNote(check, checks)));
  }

  // Проверка не применяется к этому стандарту (у xAPI — проверка 6): пишем почему.
  if (check.status === 'na' && check.reason) {
    item.append(make('p', 'check__note', check.reason));
  }

  if (check.status === 'failed') {
    item.append(renderFindings(check.findings));

    const meaning = make('p', 'check__text');
    meaning.append(make('strong', '', 'Что это значит. '), document.createTextNode(check.meaning));
    const fix = make('p', 'check__text');
    fix.append(make('strong', '', 'Как исправить. '), document.createTextNode(check.fix));
    item.append(meaning, fix);
  }
  return item;
}

function renderResult(result) {
  renderVerdict(result);
  renderPackage(result.package);

  const checks = result.checks.map((check) => renderCheck(check, result.checks));
  el.checks.replaceChildren(...checks);

  const animateResult = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;

  // Дату добавляет страница: в JSON ядра ее нет, чтобы один пакет всегда давал один результат.
  const checkedAt = new Date();
  el.checkedAt.textContent = `Проверено ${formatCheckedAt(checkedAt)}.`;
  lastReport = { result, checkedAt };
  el.result.hidden = false;
  for (const animation of el.resultIllustration.getAnimations()) {
    animation.cancel();
  }
  if (animateResult) {
    el.resultIllustration.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 420,
      easing: 'ease-out',
      fill: 'backwards',
    });
  }
  el.resultTitle.focus({ preventScroll: true });
  el.result.scrollIntoView({ block: 'start' });
  if (animateResult) stopCheckReveal = revealChecksOnScroll(checks);
}

// ---------- Скачивание отчета ----------

const DOWNLOADS = {
  html: { build: reportToHtml, type: 'text/html;charset=utf-8' },
  md: { build: reportToMarkdown, type: 'text/markdown;charset=utf-8' },
};

/** Собирает файл отчета из последнего результата и отдает его браузеру на скачивание. */
function downloadReport(format) {
  const kind = DOWNLOADS[format];
  if (!lastReport || !kind) return;
  const { result, checkedAt } = lastReport;
  const blob = new Blob([kind.build(result, checkedAt)], { type: kind.type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = reportFileName(result, checkedAt, format);
  document.body.append(link);
  link.click();
  link.remove();
  // Ссылку освобождаем не сразу: часть браузеров начинает скачивание уже после click().
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

for (const button of el.downloadButtons) {
  button.addEventListener('click', () => downloadReport(button.dataset.download));
}

// ---------- Загрузка файла ----------

let runId = 0;

async function handleFile(file) {
  const currentRun = ++runId;
  hideResult();
  lastReport = null;

  if (!file) return;
  if (!JSZip) {
    showStatus('Не загрузилась библиотека для чтения архивов (vendor/jszip.min.js). Обновите страницу.', 'error');
    return;
  }
  if (file.size === 0) {
    showStatus(`Файл «${file.name}» пустой. Выберите ZIP-архив курса.`, 'error');
    return;
  }

  showStatus(`Идет проверка «${file.name}»…`);

  let zip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    if (currentRun !== runId) return;
    showStatus(
      `Не получилось открыть «${file.name}» как ZIP-архив. Нужен пакет курса в формате .zip. ` +
        'Если это он, архив поврежден: опубликуйте или упакуйте курс заново.',
      'error',
    );
    return;
  }

  try {
    const input = await inputFromZip(zip, file.name);
    const result = await checkPackage(input);
    if (currentRun !== runId) return; // пока проверяли, выбрали другой файл
    hideStatus();
    renderResult(result);
  } catch (error) {
    if (currentRun !== runId) return;
    console.error(error);
    showStatus('Во время проверки произошла ошибка SCORMZilla. Попробуйте проверить пакет еще раз.', 'error');
  }
}

// Человек принес свой пакет: примеры ему больше не нужны, сворачиваем их, чтобы не стояли перед отчетом.
function collapseExamples() {
  const examples = document.querySelector('.examples');
  if (examples) examples.open = false;
}

el.input.addEventListener('change', () => {
  if (el.input.files[0]) collapseExamples();
  handleFile(el.input.files[0]);
  el.input.value = ''; // чтобы тот же файл можно было выбрать повторно после исправления
});

// Перетаскивание. Без preventDefault браузер откроет архив вместо страницы.
for (const type of ['dragenter', 'dragover']) {
  el.dropzone.addEventListener(type, (event) => {
    event.preventDefault();
    el.dropzone.classList.add('dropzone--over');
  });
}
for (const type of ['dragleave', 'drop']) {
  el.dropzone.addEventListener(type, (event) => {
    event.preventDefault();
    el.dropzone.classList.remove('dropzone--over');
  });
}
el.dropzone.addEventListener('drop', (event) => {
  const files = event.dataTransfer?.files;
  if (!files || files.length === 0) return;
  if (files.length > 1) {
    showStatus('Пока сервис проверяет по одному архиву. Перетащите один файл.', 'error');
    hideResult();
    return;
  }
  collapseExamples();
  handleFile(files[0]);
});

// ---------- Примеры ----------

// Кнопки примеров берут архив из samples/ того же сайта и отдают его в handleFile,
// как будто человек выбрал файл сам. Отдельной ветки проверки нет.
// fetch работает только по http(s): с локального сервера или с GitHub Pages.
const sampleButtons = [...document.querySelectorAll('[data-sample]')];

function setSampleButtonsDisabled(disabled) {
  for (const button of sampleButtons) button.disabled = disabled;
}

async function loadSample(name) {
  const currentRun = ++runId;
  hideResult();
  showStatus(`Загружаем пример «${name}»…`);
  setSampleButtonsDisabled(true);
  try {
    let blob;
    try {
      const response = await fetch(`samples/${name}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      blob = await response.blob();
    } catch (error) {
      if (currentRun !== runId) return;
      console.warn(`Пример samples/${name} не загрузился:`, error);
      showStatus(
        `Не получилось загрузить пример «${name}». Проверьте подключение к интернету и обновите страницу. ` +
          'Если страница открыта у вас на компьютере, запустите ее через локальный сервер: как это сделать, написано в README.md.',
        'error',
      );
      return;
    }
    if (currentRun !== runId) return; // пока грузили, выбрали свой файл
    await handleFile(new File([blob], name, { type: 'application/zip' }));
  } finally {
    setSampleButtonsDisabled(false);
  }
}

for (const button of sampleButtons) {
  button.addEventListener('click', () => loadSample(button.dataset.sample));
}

// Промах мимо зоны загрузки не уводит со страницы: это делает обычный скрипт в index.html,
// он срабатывает, даже если app.js не запустился.

// Страница запустилась: страховка в index.html не покажет сообщение «загрузилась не полностью».
window.techosmotrReady = true;
