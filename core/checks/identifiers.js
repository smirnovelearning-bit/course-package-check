// Проверка 7. Идентификаторы в порядке.
//
// По схемам SCORM идентификатор — это xs:ID: начинается с буквы или «_», дальше буквы, цифры,
// «.», «-», «_»; без пробелов; все идентификаторы в манифесте разные. Большинство LMS это прощают,
// строгие — отклоняют пакет целиком (случай из практики: у пункта и ресурса был один идентификатор).

const ELEMENT_NAMES = {
  manifest: 'у манифеста (<manifest>)',
  organization: 'у организации (<organization>)',
  item: 'у пункта (<item>)',
  resource: 'у ресурса (<resource>)',
};

const describe = (element) => ELEMENT_NAMES[element] ?? `у элемента <${element}>`;

/** Что не так с одним идентификатором; null, если все в порядке. */
function problemOf(value) {
  if (value.trim() === '') return 'пустой';
  if (/\s/.test(value)) return 'в нем есть пробел';
  if (/^[0-9]/.test(value)) return 'начинается с цифры';
  if (!/^[\p{L}_]/u.test(value)) return `начинается с символа «${value[0]}»`;
  const bad = [...new Set(value.match(/[^\p{L}\p{N}._-]/gu) ?? [])];
  if (bad.length > 0) return `недопустимые символы: ${bad.map((char) => `«${char}»`).join(', ')}`;
  return null;
}

const withLine = (finding, line) => (line == null ? finding : { ...finding, line });

export default {
  code: 'identifiers',
  number: 7,
  // Предупреждение, а не ошибка (решение 14.12.2026): настоящие пакеты Rise со совпадающими
  // identifier у пункта и ресурса работают у клиентов; строгая LMS может отклонить — это «не везде».
  level: 'warning',
  title: 'Идентификаторы в порядке',
  meaning: 'Строгие LMS отклонят пакет целиком (например, с сообщением, что курс не подходит ни под один стандарт), хотя в других системах он мог работать годами.',
  action: 'приведите идентификаторы в манифесте в порядок',
  fix: 'Дайте пункту курса и ресурсу разные идентификаторы (например, с окончаниями _SCO и _RES), уберите пробелы, начните идентификатор с буквы. Не забудьте поправить identifierref у пункта.',


  // xAPI: у активностей не идентификаторы xs:ID, а адреса (IRI). По ним LMS и LRS узнают курс в сообщениях о прохождении.
  xapi: {
    dependsOn: 'standard-version',
    title: 'Адреса активностей в порядке',
    meaning: 'По адресу активности LMS и LRS узнают курс в сообщениях о прохождении. Без полного адреса или с пробелом строгие системы отклонят пакет или сообщения курса, и статус с баллом не сохранятся.',
    action: 'укажите у активностей в tincan.xml полные адреса без пробелов',
    fix: 'В атрибуте id у <activity> должен стоять полный адрес, например https://example.com/courses/tea-course: со схемой в начале, без пробелов, у каждой активности свой. Если курс сам отправляет этот адрес в сообщениях, поправьте его и в коде курса.',
    run(context) {
      const path = context.manifestPath;
      const findings = [];
      const byId = new Map();
      context.manifest.activities.forEach((activity, index) => {
        const label = activity.name ? `«${activity.name}»` : `№ ${index + 1}`;
        const at = (finding) => (activity.line == null ? finding : { ...finding, line: activity.line });
        const id = activity.id;
        if (id === null || id.trim() === '') {
          findings.push(at({ message: `У активности ${label} нет адреса (атрибут id пустой или его нет)`, path }));
          return;
        }
        if (/\s/.test(id)) {
          findings.push(at({ message: `Адрес активности «${id}»: в нем есть пробел`, path }));
        } else if (!/^[a-z][a-z0-9+.-]*:\S+$/i.test(id)) {
          findings.push(at({ message: `Адрес активности «${id}» не полный: нужна схема в начале, например https://`, path }));
        }
        if (!byId.has(id)) byId.set(id, []);
        byId.get(id).push(activity);
      });
      for (const [id, activities] of byId) {
        if (activities.length < 2) continue;
        const finding = { message: `Адрес «${id}» стоит у ${activities.length} активностей`, path };
        findings.push(activities[1].line == null ? finding : { ...finding, line: activities[1].line });
      }
      return findings;
    },
  },

  run(context) {
    const path = context.manifestPath;
    const findings = [];

    for (const { value, element, line } of context.manifest.identifiers) {
      const problem = problemOf(value);
      if (problem) {
        findings.push(withLine({ message: `Идентификатор «${value}» ${describe(element)}: ${problem}`, path }, line));
      }
    }

    // Повторы: одно замечание на значение, с перечнем, у кого оно стоит.
    const byValue = new Map();
    for (const entry of context.manifest.identifiers) {
      if (!byValue.has(entry.value)) byValue.set(entry.value, []);
      byValue.get(entry.value).push(entry);
    }
    for (const [value, entries] of byValue) {
      if (entries.length < 2) continue;
      const owners = entries.map((entry) => describe(entry.element)).join(' и ');
      findings.push(withLine({ message: `Идентификатор «${value}» повторяется: ${owners}`, path }, entries[1].line));
    }
    return findings;
  },
};
