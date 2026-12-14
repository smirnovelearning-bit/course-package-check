/* Адаптер xAPI для демо-курса.
   LMS открывает курс по ссылке с параметрами запуска: endpoint (адрес LRS), auth (доступ),
   actor (ученик) и registration (попытка). Адаптер читает их и сам отправляет стейтменты в LRS.
   Курсу он дает те же четыре функции, что и адаптер SCORM: start, setResult, finish, isConnected.
   Имя DemoScorm оставлено от SCORM-версии, чтобы не менять course.js. */
(function () {
  'use strict';

  var ACTIVITY = {
    id: 'https://example.com/courses/tea-course',
    definition: {
      type: 'http://adlnet.gov/expapi/activities/course',
      name: { 'ru-RU': 'Как заваривать чай: три правила' }
    }
  };
  var VERB = 'http://adlnet.gov/expapi/verbs/';

  var lrs = null;
  var started = false;
  var finished = false;
  var startedAt = null;

  function readLaunch() {
    var params = new URLSearchParams(window.location.search);
    var endpoint = params.get('endpoint');
    var auth = params.get('auth');
    var actor = params.get('actor');
    if (!endpoint || !auth || !actor) { return null; }
    try {
      return {
        endpoint: endpoint.replace(/\/?$/, '/'),
        auth: auth,
        actor: JSON.parse(actor),
        registration: params.get('registration')
      };
    } catch (e) {
      return null; // actor не JSON: непонятно, от чьего имени отправлять
    }
  }

  // Длительность в формате ISO 8601: PT1M5S.
  function duration() {
    var seconds = Math.round((Date.now() - startedAt) / 1000);
    return 'PT' + Math.floor(seconds / 60) + 'M' + (seconds % 60) + 'S';
  }

  function send(verb, result) {
    if (!lrs) { return; }
    var statement = {
      actor: lrs.actor,
      verb: { id: VERB + verb, display: { 'ru-RU': verb } },
      object: ACTIVITY,
      timestamp: new Date().toISOString()
    };
    if (result) { statement.result = result; }
    if (lrs.registration) { statement.context = { registration: lrs.registration }; }
    fetch(lrs.endpoint + 'statements', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': lrs.auth,
        'X-Experience-API-Version': '1.0.3'
      },
      body: JSON.stringify(statement),
      keepalive: true
    }).catch(function () { /* LRS недоступен: курс продолжает работать */ });
  }

  function start() {
    lrs = readLaunch();
    if (!lrs) { return false; }
    started = true;
    startedAt = Date.now();
    send('initialized');
    return true;
  }

  function setResult(score, passed) {
    if (!started) { return; }
    send(passed ? 'passed' : 'failed', {
      score: { raw: score, min: 0, max: 100, scaled: score / 100 },
      success: passed,
      completion: true,
      duration: duration()
    });
  }

  function finish() {
    if (!started || finished) { return; }
    finished = true;
    send('terminated', { duration: duration() });
  }

  window.addEventListener('beforeunload', finish);

  window.DemoScorm = {
    start: start,
    setResult: setResult,
    finish: finish,
    isConnected: function () { return started; }
  };
})();
