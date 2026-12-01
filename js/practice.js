/* Практика: задачи по уровням. Проверка — по выводу программы.
   Уровень 0 доступен сразу; следующие открываются после лекций. */

export const PRACTICE_LEVELS = [
  {
    id: 0,
    title: "Переменные и примитивы",
    requires: "переменные, 8 примитивов, вывод, арифметика, приведение типов",
  },
];

const starter = (comment) => `class Main {
    public static void main(String[] args) {
        // ${comment}
    }
}`;

export const PRACTICE_TASKS = [
  {
    id: "l0-t1",
    level: 0,
    title: "Визитка типов",
    description:
      "Объяви по одной переменной каждого из 8 примитивных типов и выведи их значения.\n\nФормат вывода: тип, имя, значение — например `int age = 25`.",
    hints: [
      "Восемь типов: byte, short, int, long, float, double, char, boolean.",
      "char — один символ в одинарных кавычках: 'A'. Строка в двойных — это уже String.",
      "У float и long есть суффиксы: 3.14f и 100L. Без них компилятор поругается.",
    ],
    starter: starter("Задача 1: объяви 8 переменных разных типов и выведи их"),
    check: {
      type: "containsAll",
      value: ["byte", "short", "int", "long", "float", "double", "char", "boolean"],
    },
  },
  {
    id: "l0-t2",
    level: 0,
    title: "Возраст в днях",
    description: "Дано `int age = 25`. Посчитай, сколько это примерно дней (365 в году), и выведи результат.",
    hints: [
      "Умножение: `age * 365`.",
      "Результат — int, он помещается в диапазон.",
    ],
    starter: starter("Задача 2: age = 25, выведи количество дней"),
    check: { type: "exact", value: "9125" },
  },
  {
    id: "l0-t3",
    level: 0,
    title: "Байты в мегабайты",
    description:
      "Дано `long bytes = 1_500_000`. Переведи в мегабайты (1 МБ = 1024 × 1024 байт) и выведи.\n\nДробную часть не округляй.",
    hints: [
      "Если делить на целое 1024, получится целое — дробь потеряется.",
      "Нужно `1024.0`, тогда результат будет double.",
    ],
    starter: starter("Задача 3: 1_500_000 байт переведи в мегабайты"),
    check: { type: "containsAll", value: ["1.43"] },
  },
  {
    id: "l0-t4",
    level: 0,
    title: "Переполнение byte",
    description:
      "Заведи `byte b = 127`, прибавь 1 и выведи результат.\n\nРядом комментарием объясни, почему получилось такое число.",
    hints: [
      "Диапазон byte: от −128 до 127.",
      "При выходе за границу значение перескакивает на другой конец диапазона.",
      "Прибавление придётся привести: `(byte) (b + 1)`.",
    ],
    starter: starter("Задача 4: byte b = 127; b + 1 → ?"),
    check: { type: "containsAll", value: ["-128"] },
  },
  {
    id: "l0-t5",
    level: 0,
    title: "Отбрасывание дроби",
    description:
      "Дано `double price = 199.99`. Получи целую часть через приведение и выведи.\n\nВ комментарии напиши: это отбрасывание или округление?",
    hints: ["Приведение к int: `(int) price`.", "Java при этом просто отбрасывает дробную часть."],
    starter: starter("Задача 5: 199.99 → целая часть через приведение"),
    check: { type: "containsAll", value: ["199"], notContains: ["199.99"] },
  },
  {
    id: "l0-t6",
    level: 0,
    title: "Символ и его код",
    description:
      "Дано `char letter = 'A'`. Выведи сам символ, его числовой код и следующий символ.\n\nОжидаемо: A, 65, B.",
    hints: [
      "char можно привести к int: `(int) letter`.",
      "И обратно: `(char) (code + 1)`.",
    ],
    starter: starter("Задача 6: 'A' → символ, код и следующий символ"),
    check: { type: "containsAll", value: ["A", "65", "B"] },
  },
  {
    id: "l0-t7",
    level: 0,
    title: "Обмен значений",
    description:
      "Дано `int a = 5; int b = 7;`. Поменяй значения местами и выведи в формате `a = 7` и `b = 5`.",
    hints: ["Понадобится третья переменная: `int temp = a;`.", "Сначала a = b, потом b = temp."],
    starter: starter("Задача 7: поменяй a и b местами"),
    check: { type: "containsAll", value: ["a = 7", "b = 5"] },
  },
  {
    id: "l0-t8",
    level: 0,
    title: "Среднее без потери дроби",
    description:
      "Дано `int a = 5, b = 8, c = 2;`. Найди среднее арифметическое и выведи.\n\nВ комментарии объясни, почему `(a + b + c) / 3` дало бы целое число.",
    hints: [
      "Деление двух int даёт int: 15 / 3 = 5.",
      "Чтобы получить double, дели на `3.0`.",
    ],
    starter: starter("Задача 8: среднее трёх чисел, результат — double"),
    check: { type: "containsAll", value: ["5.0"] },
  },
  {
    id: "l0-t9",
    level: 0,
    title: "Двоичный вид",
    description:
      "Выведи число 42 в двоичной системе.\n\nЭто API, которого ещё не было в лекции, — можно подсмотреть в подсказке.",
    hints: ["В Java есть `Integer.toBinaryString(число)`."],
    starter: starter("Задача 9: 42 → двоичное представление"),
    check: { type: "exact", value: "101010" },
  },
];

export const tasksByLevel = (level) => PRACTICE_TASKS.filter((task) => task.level === level);
