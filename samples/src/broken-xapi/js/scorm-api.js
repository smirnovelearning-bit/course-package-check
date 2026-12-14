/* Адаптер SCORM 2004 для демо-курса.
   Ищет объект API_1484_11, который LMS кладет в одно из родительских окон,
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
        if (win.API_1484_11) { return win.API_1484_11; }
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
    started = String(api.Initialize('')) === 'true';
    if (started) {
      var status = api.GetValue('cmi.completion_status');
      if (status === 'not attempted' || status === 'unknown' || status === '') {
        api.SetValue('cmi.completion_status', 'incomplete');
        api.Commit('');
      }
    }
    return started;
  }

  function setResult(score, passed) {
    if (!started) { return; }
    api.SetValue('cmi.score.min', '0');
    api.SetValue('cmi.score.max', '100');
    api.SetValue('cmi.score.raw', String(score));
    api.SetValue('cmi.score.scaled', String(score / 100));
    api.SetValue('cmi.success_status', passed ? 'passed' : 'failed');
    api.SetValue('cmi.completion_status', 'completed');
    api.Commit('');
  }

  function finish() {
    if (!started || finished) { return; }
    finished = true;
    api.SetValue('cmi.exit', 'normal');
    api.Commit('');
    api.Terminate('');
  }

  window.addEventListener('beforeunload', finish);

  window.DemoScorm = {
    start: start,
    setResult: setResult,
    finish: finish,
    isConnected: function () { return started; }
  };
})();
