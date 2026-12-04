/* Контент вкладки «Фразы»: 59 фраз из лекции 5 «Объяснение кода».
   Источник: course-source/code-explanation-content.json (вне git).
   Модуль — единственный рантайм-источник: исходный JSON не читается сетевым
   fetch, чтобы офлайн-первый вход работал из SW-кэша.

   Тексты источника перенесены дословно, включая «…» и тире; рендер идёт
   через escapeHtml. 59 фраз сгруппированы в 11 групп источника. Семь
   фиксированных сессий нарезаны по (sourceIndex − 1) mod 7: 9/9/9/8/8/8/8,
   каждая фраза ровно в одной сессии, а сессия смешивает 8–10 групп. */

export const EXPLANATION_PHRASE_SOURCE = {
  source: "лекции/5 лекция-объяснение кода.txt",
  extractedAt: "2026-12-04",
  note: "Черновой структурированный контент. Вне git до макетов. HTML Tilda очищен; термины/фразы/код нужно проверить перед интеграцией.",
};

export const EXPLANATION_PHRASE_GROUPS = [
  {
    id: "phrase-group-01",
    title: "Начало программы",
    order: 1,
    phraseIds: ["phrase-001", "phrase-002", "phrase-003", "phrase-004", "phrase-005"],
  },
  {
    id: "phrase-group-02",
    title: "Переменные и поля",
    order: 2,
    phraseIds: ["phrase-006", "phrase-007", "phrase-008", "phrase-009", "phrase-010", "phrase-011"],
  },
  {
    id: "phrase-group-03",
    title: "Методы",
    order: 3,
    phraseIds: ["phrase-012", "phrase-013", "phrase-014", "phrase-015", "phrase-016", "phrase-017", "phrase-018", "phrase-019", "phrase-020", "phrase-021"],
  },
  {
    id: "phrase-group-04",
    title: "Параметры и аргументы",
    order: 4,
    phraseIds: ["phrase-022", "phrase-023", "phrase-024", "phrase-025", "phrase-026"],
  },
  {
    id: "phrase-group-05",
    title: "Вызов методов",
    order: 5,
    phraseIds: ["phrase-027", "phrase-028", "phrase-029", "phrase-030", "phrase-031"],
  },
  {
    id: "phrase-group-06",
    title: "Объекты и конструкторы",
    order: 6,
    phraseIds: ["phrase-032", "phrase-033", "phrase-034", "phrase-035"],
  },
  {
    id: "phrase-group-07",
    title: "Управление потоком",
    order: 7,
    phraseIds: ["phrase-036", "phrase-037", "phrase-038", "phrase-039", "phrase-040", "phrase-041"],
  },
  {
    id: "phrase-group-08",
    title: "Работа с данными",
    order: 8,
    phraseIds: ["phrase-042", "phrase-043", "phrase-044", "phrase-045"],
  },
  {
    id: "phrase-group-09",
    title: "Ошибки и исключения",
    order: 9,
    phraseIds: ["phrase-046", "phrase-047", "phrase-048", "phrase-049"],
  },
  {
    id: "phrase-group-10",
    title: "Модификаторы и ключевые слова",
    order: 10,
    phraseIds: ["phrase-050", "phrase-051", "phrase-052", "phrase-053", "phrase-054", "phrase-055", "phrase-056"],
  },
  {
    id: "phrase-group-11",
    title: "Завершение программы",
    order: 11,
    phraseIds: ["phrase-057", "phrase-058", "phrase-059"],
  },
];

export const EXPLANATION_PHRASES = [
  {
    id: "phrase-001",
    text: "Я создаю новый класс с именем …",
    groupId: "phrase-group-01",
    sourceIndex: 1,
  },
  {
    id: "phrase-002",
    text: "Это точка входа программы — метод main",
    groupId: "phrase-group-01",
    sourceIndex: 2,
  },
  {
    id: "phrase-003",
    text: "Здесь начинается выполнение программы",
    groupId: "phrase-group-01",
    sourceIndex: 3,
  },
  {
    id: "phrase-004",
    text: "Я указываю модификатор доступа, чтобы класс был доступен …",
    groupId: "phrase-group-01",
    sourceIndex: 4,
  },
  {
    id: "phrase-005",
    text: "Класс назван в стиле PascalCase, как это принято в Java",
    groupId: "phrase-group-01",
    sourceIndex: 5,
  },
  {
    id: "phrase-006",
    text: "Я объявляю переменную типа … с именем …",
    groupId: "phrase-group-02",
    sourceIndex: 6,
  },
  {
    id: "phrase-007",
    text: "Я инициализирую переменную значением …",
    groupId: "phrase-group-02",
    sourceIndex: 7,
  },
  {
    id: "phrase-008",
    text: "Я присваиваю переменной новое значение …",
    groupId: "phrase-group-02",
    sourceIndex: 8,
  },
  {
    id: "phrase-009",
    text: "Это поле класса — оно хранит состояние объекта",
    groupId: "phrase-group-02",
    sourceIndex: 9,
  },
  {
    id: "phrase-010",
    text: "Я использую final, чтобы запретить изменение значения переменной",
    groupId: "phrase-group-02",
    sourceIndex: 10,
  },
  {
    id: "phrase-011",
    text: "Это константа — одно и то же значение для всех объектов класса",
    groupId: "phrase-group-02",
    sourceIndex: 11,
  },
  {
    id: "phrase-012",
    text: "Я объявляю метод с модификатором доступа …, возвращаемым типом … и именем …",
    groupId: "phrase-group-03",
    sourceIndex: 12,
  },
  {
    id: "phrase-013",
    text: "Метод назван в стиле lowerCamelCase, как принято в Java",
    groupId: "phrase-group-03",
    sourceIndex: 13,
  },
  {
    id: "phrase-014",
    text: "У метода есть параметры — переменные, которые принимают значения при вызове",
    groupId: "phrase-group-03",
    sourceIndex: 14,
  },
  {
    id: "phrase-015",
    text: "Я указываю тип каждого параметра и его имя в круглых скобках",
    groupId: "phrase-group-03",
    sourceIndex: 15,
  },
  {
    id: "phrase-016",
    text: "Если метод не принимает параметры, круглые скобки остаются пустыми",
    groupId: "phrase-group-03",
    sourceIndex: 16,
  },
  {
    id: "phrase-017",
    text: "Если метод ничего не возвращает, я указываю тип void",
    groupId: "phrase-group-03",
    sourceIndex: 17,
  },
  {
    id: "phrase-018",
    text: "Метод возвращает значение через оператор return",
    groupId: "phrase-group-03",
    sourceIndex: 18,
  },
  {
    id: "phrase-019",
    text: "Метод может быть перегружен — иметь то же имя, но разные параметры",
    groupId: "phrase-group-03",
    sourceIndex: 19,
  },
  {
    id: "phrase-020",
    text: "Я переопределяю метод родительского класса, чтобы изменить его поведение",
    groupId: "phrase-group-03",
    sourceIndex: 20,
  },
  {
    id: "phrase-021",
    text: "Метод может быть static — тогда он принадлежит классу, а не объекту",
    groupId: "phrase-group-03",
    sourceIndex: 21,
  },
  {
    id: "phrase-022",
    text: "Параметры — это переменные в объявлении метода, которые принимают данные при вызове",
    groupId: "phrase-group-04",
    sourceIndex: 22,
  },
  {
    id: "phrase-023",
    text: "Аргументы — это значения, которые я передаю при вызове метода",
    groupId: "phrase-group-04",
    sourceIndex: 23,
  },
  {
    id: "phrase-024",
    text: "Количество и тип аргументов должны соответствовать параметрам",
    groupId: "phrase-group-04",
    sourceIndex: 24,
  },
  {
    id: "phrase-025",
    text: "Параметры можно использовать внутри метода как обычные переменные",
    groupId: "phrase-group-04",
    sourceIndex: 25,
  },
  {
    id: "phrase-026",
    text: "Порядок параметров важен — он должен совпадать с порядком аргументов при вызове",
    groupId: "phrase-group-04",
    sourceIndex: 26,
  },
  {
    id: "phrase-027",
    text: "Я вызываю метод, указываю имя объекта или класса, ставлю точку, пишу имя метода и передаю аргументы в скобках",
    groupId: "phrase-group-05",
    sourceIndex: 27,
  },
  {
    id: "phrase-028",
    text: "Если метод static, я могу вызывать его через имя класса",
    groupId: "phrase-group-05",
    sourceIndex: 28,
  },
  {
    id: "phrase-029",
    text: "Если метод возвращает значение, я могу сохранить его в переменную",
    groupId: "phrase-group-05",
    sourceIndex: 29,
  },
  {
    id: "phrase-030",
    text: "Если метод ничего не возвращает, вызов является самостоятельной инструкцией",
    groupId: "phrase-group-05",
    sourceIndex: 30,
  },
  {
    id: "phrase-031",
    text: "Я могу передавать в метод переменные, литералы или результаты других методов как аргументы",
    groupId: "phrase-group-05",
    sourceIndex: 31,
  },
  {
    id: "phrase-032",
    text: "Я создаю новый объект с помощью ключевого слова new и конструктора …",
    groupId: "phrase-group-06",
    sourceIndex: 32,
  },
  {
    id: "phrase-033",
    text: "Конструктор устанавливает начальное состояние объекта",
    groupId: "phrase-group-06",
    sourceIndex: 33,
  },
  {
    id: "phrase-034",
    text: "Я использую this, чтобы обратиться к полям текущего объекта",
    groupId: "phrase-group-06",
    sourceIndex: 34,
  },
  {
    id: "phrase-035",
    text: "Я использую super, чтобы вызвать конструктор или метод родительского класса",
    groupId: "phrase-group-06",
    sourceIndex: 35,
  },
  {
    id: "phrase-036",
    text: "Если условие … истинно, выполняется этот блок кода",
    groupId: "phrase-group-07",
    sourceIndex: 36,
  },
  {
    id: "phrase-037",
    text: "Если условие ложно, выполняется блок else",
    groupId: "phrase-group-07",
    sourceIndex: 37,
  },
  {
    id: "phrase-038",
    text: "Я использую цикл for, чтобы повторить действия заданное количество раз",
    groupId: "phrase-group-07",
    sourceIndex: 38,
  },
  {
    id: "phrase-039",
    text: "Я использую цикл while, чтобы выполнять действия, пока условие истинно",
    groupId: "phrase-group-07",
    sourceIndex: 39,
  },
  {
    id: "phrase-040",
    text: "Я использую break, чтобы прервать выполнение цикла",
    groupId: "phrase-group-07",
    sourceIndex: 40,
  },
  {
    id: "phrase-041",
    text: "Я использую continue, чтобы перейти к следующей итерации цикла",
    groupId: "phrase-group-07",
    sourceIndex: 41,
  },
  {
    id: "phrase-042",
    text: "Я создаю список или массив для хранения значений типа …",
    groupId: "phrase-group-08",
    sourceIndex: 42,
  },
  {
    id: "phrase-043",
    text: "Я добавляю элемент в список или массив",
    groupId: "phrase-group-08",
    sourceIndex: 43,
  },
  {
    id: "phrase-044",
    text: "Я получаю элемент по индексу …",
    groupId: "phrase-group-08",
    sourceIndex: 44,
  },
  {
    id: "phrase-045",
    text: "Я перебираю элементы коллекции с помощью цикла for-each",
    groupId: "phrase-group-08",
    sourceIndex: 45,
  },
  {
    id: "phrase-046",
    text: "Я использую блок try, чтобы выполнить код, который может вызвать исключение",
    groupId: "phrase-group-09",
    sourceIndex: 46,
  },
  {
    id: "phrase-047",
    text: "В блоке catch я обрабатываю исключение типа …",
    groupId: "phrase-group-09",
    sourceIndex: 47,
  },
  {
    id: "phrase-048",
    text: "Блок finally выполняется в любом случае, даже если произошла ошибка",
    groupId: "phrase-group-09",
    sourceIndex: 48,
  },
  {
    id: "phrase-049",
    text: "Я выбрасываю исключение, если …",
    groupId: "phrase-group-09",
    sourceIndex: 49,
  },
  {
    id: "phrase-050",
    text: "public — доступ отовсюду",
    groupId: "phrase-group-10",
    sourceIndex: 50,
  },
  {
    id: "phrase-051",
    text: "private — доступ только внутри класса",
    groupId: "phrase-group-10",
    sourceIndex: 51,
  },
  {
    id: "phrase-052",
    text: "protected — доступ внутри пакета и у наследников",
    groupId: "phrase-group-10",
    sourceIndex: 52,
  },
  {
    id: "phrase-053",
    text: "static — принадлежит классу, а не объекту",
    groupId: "phrase-group-10",
    sourceIndex: 53,
  },
  {
    id: "phrase-054",
    text: "final — нельзя изменить или переопределить",
    groupId: "phrase-group-10",
    sourceIndex: 54,
  },
  {
    id: "phrase-055",
    text: "abstract — нельзя создать объект, нужен подкласс",
    groupId: "phrase-group-10",
    sourceIndex: 55,
  },
  {
    id: "phrase-056",
    text: "@Override — метод переопределяет метод родителя",
    groupId: "phrase-group-10",
    sourceIndex: 56,
  },
  {
    id: "phrase-057",
    text: "В этой строке программа выводит результат работы",
    groupId: "phrase-group-11",
    sourceIndex: 57,
  },
  {
    id: "phrase-058",
    text: "Выполнение программы заканчивается после …",
    groupId: "phrase-group-11",
    sourceIndex: 58,
  },
  {
    id: "phrase-059",
    text: "Это последняя инструкция метода main",
    groupId: "phrase-group-11",
    sourceIndex: 59,
  },
];

export const EXPLANATION_PHRASE_SETS = [
  {
    id: "phrase-set-1",
    title: "Сессия 1",
    order: 1,
    phraseIds: ["phrase-001", "phrase-008", "phrase-015", "phrase-022", "phrase-029", "phrase-036", "phrase-043", "phrase-050", "phrase-057"],
  },
  {
    id: "phrase-set-2",
    title: "Сессия 2",
    order: 2,
    phraseIds: ["phrase-002", "phrase-009", "phrase-016", "phrase-023", "phrase-030", "phrase-037", "phrase-044", "phrase-051", "phrase-058"],
  },
  {
    id: "phrase-set-3",
    title: "Сессия 3",
    order: 3,
    phraseIds: ["phrase-003", "phrase-010", "phrase-017", "phrase-024", "phrase-031", "phrase-038", "phrase-045", "phrase-052", "phrase-059"],
  },
  {
    id: "phrase-set-4",
    title: "Сессия 4",
    order: 4,
    phraseIds: ["phrase-004", "phrase-011", "phrase-018", "phrase-025", "phrase-032", "phrase-039", "phrase-046", "phrase-053"],
  },
  {
    id: "phrase-set-5",
    title: "Сессия 5",
    order: 5,
    phraseIds: ["phrase-005", "phrase-012", "phrase-019", "phrase-026", "phrase-033", "phrase-040", "phrase-047", "phrase-054"],
  },
  {
    id: "phrase-set-6",
    title: "Сессия 6",
    order: 6,
    phraseIds: ["phrase-006", "phrase-013", "phrase-020", "phrase-027", "phrase-034", "phrase-041", "phrase-048", "phrase-055"],
  },
  {
    id: "phrase-set-7",
    title: "Сессия 7",
    order: 7,
    phraseIds: ["phrase-007", "phrase-014", "phrase-021", "phrase-028", "phrase-035", "phrase-042", "phrase-049", "phrase-056"],
  },
];
