/* Логика демо-курса: один вопрос, результат уходит в LMS через адаптер. */
(function () {
  'use strict';

  var form = document.getElementById('quiz');
  var result = document.getElementById('result');
  var note = document.getElementById('lms-note');
  var RIGHT_ANSWER = 'b';

  var connected = window.DemoScorm.start();
  if (!connected) {
    note.textContent = 'Курс открыт без LMS: результат никуда не отправляется.';
    note.hidden = false;
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var chosen = form.querySelector('input[name="answer"]:checked');
    if (!chosen) {
      result.textContent = 'Выбери один из вариантов.';
      result.hidden = false;
      return;
    }

    var passed = chosen.value === RIGHT_ANSWER;
    result.textContent = passed
      ? 'Верно. Курс пройден.'
      : 'Неверно: зеленый чай заваривают водой 70–80 градусов. Курс завершен.';
    result.hidden = false;

    form.querySelector('button').disabled = true;
    window.DemoScorm.setResult(passed ? 100 : 0, passed);
    window.DemoScorm.finish();
  });
})();
