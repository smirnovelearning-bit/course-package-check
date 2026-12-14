/* Адаптер SCORM 1.2 для демо-курса.
   Ищет объект API, который LMS кладет в одно из родительских окон,
   и дает курсу четыре простые функции: start, setResult, finish, isConnected. */
(function () {
  'use strict';

  var api = null;
  var started = false;
  var finished = false;

  function findApi(win) {
    var steps = 0;
    while (win && steps < 10) {
      try {
        if (win.API) { return win.API; }
      } catch (e) {
        return null; // чужой домен: дальше искать нельзя
      }
      if (win.parent === win) { break; }
      win = win.parent;
      steps += 1;
    }
    return null;
  }

  function getApi() {
    var found = findApi(window);
    if (!found && window.opener) { found = findApi(window.opener); }
    return found;
  }

  function start() {
    api = getApi();
    if (!api) { return false; }
    started = String(api.LMSInitialize('')) === 'true';
    if (started) {
      var status = api.LMSGetValue('cmi.core.lesson_status');
      if (status === 'not attempted' || status === '') {
        api.LMSSetValue('cmi.core.lesson_status', 'incomplete');
        api.LMSCommit('');
      }
    }
    return started;
  }

  function setResult(score, passed) {
    if (!started) { return; }
    api.LMSSetValue('cmi.core.score.min', '0');
    api.LMSSetValue('cmi.core.score.max', '100');
    api.LMSSetValue('cmi.core.score.raw', String(score));
    api.LMSSetValue('cmi.core.lesson_status', passed ? 'passed' : 'failed');
    api.LMSCommit('');
  }

  function finish() {
    if (!started || finished) { return; }
    finished = true;
    api.LMSCommit('');
    api.LMSFinish('');
  }

  window.addEventListener('beforeunload', finish);

  window.DemoScorm = {
    start: start,
    setResult: setResult,
    finish: finish,
    isConnected: function () { return started; }
  };
})();
