/* Практика: задачи по уровням. Проверка — по выводу программы.
   Уровень 0 — первые шаги: синтаксис, вывод, переменные.
   Заготовка уже содержит почти весь код: на телефоне нужно править минимум. */

export const PRACTICE_LEVELS = [
  {
    id: 0,
    title: "Первые шаги",
    requires: "синтаксис, System.out.println, переменные, примитивы",
  },
];

const frame = (body, imports = "") => `${imports}class Main {
    public static void main(String[] args) {
${body}
    }
}`;

export const PRACTICE_TASKS = [
  {
    id: "l0-t1",
    level: 0,
    title: "Hello, World!",
    description:
      "Самая первая программа. Замени `...` на текст `Hello, World!` и запусти.\n\nСтрока пишется в двойных кавычках, в конце — точка с запятой.",
    hints: [
      "Текст в Java — в двойных кавычках: \"Hello, World!\".",
      "Каждая инструкция заканчивается символом ;",
      "println выводит текст и переходит на новую строку.",
    ],
    starter: frame('        System.out.println("...");'),
    solution: frame('        System.out.println("Hello, World!");'),
    check: { type: "exact", value: "Hello, World!" },
  },
  {
    id: "l0-t2",
    level: 0,
    title: "Две строки",
    description:
      "Сейчас программа печатает `Java`. Добавь ещё один `println`, чтобы второй строкой вывести `Quiz`.",
    hints: [
      "Скопируй строку с println и замени текст.",
      "Два println подряд дают две строки вывода.",
    ],
    starter: frame(`        System.out.println("Java");
        // добавь второй println`),
    solution: frame(`        System.out.println("Java");
        System.out.println("Quiz");`),
    check: { type: "exact", value: "Java\nQuiz" },
  },
  {
    id: "l0-t3",
    level: 0,
    title: "Число без кавычек",
    description:
      "Программа печатает `0`. Замени его на `42` — но без кавычек.\n\nТак ты увидишь разницу между числом и строкой.",
    hints: [
      "Число пишется без кавычек: 42.",
      "println может принимать не только строку, но и число.",
    ],
    starter: frame("        System.out.println(0);"),
    solution: frame("        System.out.println(42);"),
    check: { type: "exact", value: "42" },
  },
  {
    id: "l0-t4",
    level: 0,
    title: "Выражение",
    description: "Выведи результат `2 + 2`, не вычисляя его вручную — пусть Java посчитает сама.",
    hints: ["Внутри println можно писать выражение: println(2 + 2).", "Кавычки не нужны — иначе выведется текст «2 + 2»."],
    starter: frame("        System.out.println(0);"),
    solution: frame("        System.out.println(2 + 2);"),
    check: { type: "exact", value: "4" },
  },
  {
    id: "l0-t5",
    level: 0,
    title: "Переменная int",
    description:
      "Переменная `age` уже объявлена. Выведи её значение — допиши `println`.",
    hints: [
      "Переменная передаётся в println без кавычек: println(age).",
      "В кавычках было бы слово «age», а не число.",
    ],
    starter: frame(`        int age = 25;
        // выведи age`),
    solution: frame(`        int age = 25;
        System.out.println(age);`),
    check: { type: "exact", value: "25" },
  },
  {
    id: "l0-t6",
    level: 0,
    title: "Строка и число",
    description:
      "Есть `name` и `age`. Выведи одной строкой: `Alex 25` — через конкатенацию с `+`.",
    hints: [
      "Склеивание строк — это +: name + \" \" + age.",
      "Пробел — тоже строка: \" \".",
    ],
    starter: frame(`        String name = "Alex";
        int age = 25;
        // выведи: Alex 25`),
    solution: frame(`        String name = "Alex";
        int age = 25;
        System.out.println(name + " " + age);`),
    check: { type: "exact", value: "Alex 25" },
  },
  {
    id: "l0-t7",
    level: 0,
    title: "Сумма переменных",
    description: "Даны `a = 5` и `b = 7`. Выведи их сумму.",
    hints: ["Сумма: a + b.", "println(a + b) посчитает и выведет 12."],
    starter: frame(`        int a = 5;
        int b = 7;
        // выведи сумму`),
    solution: frame(`        int a = 5;
        int b = 7;
        System.out.println(a + b);`),
    check: { type: "exact", value: "12" },
  },
  {
    id: "l0-t8",
    level: 0,
    title: "Символ char",
    description: "Есть `char letter = 'A'`. Выведи его.",
    hints: [
      "char пишется в одинарных кавычках: 'A'.",
      "Выводится так же, как переменная: println(letter).",
    ],
    starter: frame(`        char letter = 'A';
        // выведи letter`),
    solution: frame(`        char letter = 'A';
        System.out.println(letter);`),
    check: { type: "exact", value: "A" },
  },
  {
    id: "l0-t9",
    level: 0,
    title: "Дробное число",
    description: "Есть `double price = 19.99`. Выведи его значение.",
    hints: [
      "double хранит число с точкой: 19.99.",
      "println(price) выведет 19.99.",
    ],
    starter: frame(`        double price = 19.99;
        // выведи price`),
    solution: frame(`        double price = 19.99;
        System.out.println(price);`),
    check: { type: "exact", value: "19.99" },
  },
  {
    id: "l0-t10",
    level: 0,
    title: "Комментарий",
    description:
      "Программа уже выводит `Done`. Добавь над строкой комментарий: `// моя первая программа`.\n\nКомментарии не влияют на вывод — Java их игнорирует.",
    hints: [
      "Комментарий начинается с // и действует до конца строки.",
      "Комментарий не выводится и не мешает программе.",
    ],
    starter: frame('        System.out.println("Done");'),
    solution: frame(`        // моя первая программа
        System.out.println("Done");`),
    check: { type: "exact", value: "Done", codeIncludes: ["//"] },
  },
];

export const tasksByLevel = (level) => PRACTICE_TASKS.filter((task) => task.level === level);
