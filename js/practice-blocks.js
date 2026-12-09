/* Домашние практические блоки: отдельная сущность после лекции, не лекция.
   Блок «Первая практика» открывается после экзамена лекции 4 (id 3) и содержит
   6 обязательных и 4 необязательных задачи. Задачи блока не входят в
   PRACTICE_TASKS, поэтому практика лекций 3–4 и их завершение не меняются.

   Поля задачи блока:
   - id — стабильный id (fp-t1…): по нему хранится решение;
   - level — уровень из PRACTICE_LEVELS;
   - required — признак обязательности (false — необязательная);
   - difficulty, minutes — как у лекционных задач;
   - check — exact/containsAll, как у PRACTICE_TASKS.

   afterLectureId и unlock.lectureId — id лекции из data.js (3 = лекция 4 в UI). */

import { PRACTICE_TASKS } from "./practice.js?v=0.240";

export const PRACTICE_BLOCKS = [
  {
    id: "first-practice",
    title: "Первая практика",
    subtitle: "Домашнее задание «Первая Java программа»",
    afterLectureId: 3,
    unlock: { kind: "exam", lectureId: 3, percent: 75 },
    refresh: [
      {
        heading: "Метод и `return`",
        text: "Метод — именованный блок кода. `static`-метод вызывается через класс, `return` отдаёт результат и сразу завершает метод. Тип возврата должен совпадать со значением.",
      },
      {
        heading: "Вызов и вывод",
        text: "Результат метода можно сразу передать в `System.out.println(...)`. Сначала выполняется вызов, затем печатается значение — отдельная переменная не обязательна.",
      },
      {
        heading: "`int` и `double`",
        text: "`int` хранит целые числа: `7 / 2` даёт `3`. `double` хранит дробные: `7.0 / 2` даёт `3.5`. Для проверки вывода точка важна: `2.0` и `2` — разные строки.",
      },
      {
        heading: "`Math`",
        text: "`Math.sqrt(x)` — квадратный корень, `Math.PI` — число π, `Math.max(a, b)` — большее из двух. Класс `Math` доступен без импорта.",
      },
      {
        heading: "Единицы и проценты",
        text: "Секунды в полные минуты: `seconds / 60`, дробная часть отбрасывается. Процент от целого: `part / whole * 100`. Делитель не должен быть нулём.",
      },
      {
        heading: "Геометрия",
        text: "Площадь квадрата — `side * side`, периметр — `4 * side`. Гипотенуза — `Math.sqrt(a * a + b * b)`, длина окружности — `2 * Math.PI * radius`.",
      },
      {
        heading: "Проверка вывода",
        text: "Проверка сравнивает весь вывод целиком. Порядок строк, формат и точка у `double` важны; лишний `println` тоже меняет результат.",
      },
    ],
    tasks: [
      {
        id: "fp-t1",
        level: 1,
        required: true,
        difficulty: 1,
        minutes: 10,
        title: "Арифметика: четыре операции",
        description:
          "Первая практика. В классе `MathOperations` четыре статических метода. Верни в каждом результат: сумму, разность, произведение и целое частное.\n\n`main` уже вызывает методы с числами 6 и 3 и печатает четыре строки — менять его не нужно.",
        hints: [
          "Метод возвращает значение через `return`.",
          "Сумма — `a + b`, разность — `a - b`, произведение — `a * b`, частное — `a / b`.",
        ],
        starter: `class MathOperations {
    static int add(int a, int b) {
        return 0; // ← верни сумму
    }

    static int subtract(int a, int b) {
        return 0; // ← верни разность
    }

    static int multiply(int a, int b) {
        return 0; // ← верни произведение
    }

    static int divide(int a, int b) {
        return 0; // ← верни частное
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(MathOperations.add(6, 3));
        System.out.println(MathOperations.subtract(6, 3));
        System.out.println(MathOperations.multiply(6, 3));
        System.out.println(MathOperations.divide(6, 3));
    }
}`,
        solution: `class MathOperations {
    static int add(int a, int b) {
        return a + b;
    }

    static int subtract(int a, int b) {
        return a - b;
    }

    static int multiply(int a, int b) {
        return a * b;
    }

    static int divide(int a, int b) {
        return a / b;
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(MathOperations.add(6, 3));
        System.out.println(MathOperations.subtract(6, 3));
        System.out.println(MathOperations.multiply(6, 3));
        System.out.println(MathOperations.divide(6, 3));
    }
}`,
        check: {
          type: "exact",
          value: "9\n3\n18\n2",
          codeIncludes: [
            "static int add",
            "static int subtract",
            "static int multiply",
            "static int divide",
          ],
        },
      },
      {
        id: "fp-t2",
        level: 1,
        required: true,
        difficulty: 2,
        minutes: 10,
        title: "Максимум из трёх чисел",
        description:
          "Первая практика. Метод `findMax` принимает три числа и должен вернуть наибольшее. Для `findMax(4, 9, 7)` ответ — `9`.\n\nСравни числа между собой или возьми максимум дважды.",
        hints: [
          "Сравни первое число со вторым, затем результат — с третьим.",
          "Или используй `Math.max(a, Math.max(b, c))`.",
        ],
        starter: `class Operations {
    static int findMax(int a, int b, int c) {
        return 0; // ← верни максимум
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Operations.findMax(4, 9, 7));
    }
}`,
        solution: `class Operations {
    static int findMax(int a, int b, int c) {
        return Math.max(a, Math.max(b, c));
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Operations.findMax(4, 9, 7));
    }
}`,
        check: { type: "exact", value: "9" },
      },
      {
        id: "fp-t3",
        level: 1,
        required: true,
        difficulty: 1,
        minutes: 8,
        title: "Площадь и периметр квадрата",
        description:
          "Первая практика. В классе `Square` два метода: `squareArea` и `squarePerimeter`. Для стороны 5 площадь — 25, а периметр — 20.\n\n`main` печатает сначала площадь, потом периметр.",
        hints: [
          "Площадь квадрата — `side * side`.",
          "Периметр — сумма четырёх сторон, то есть `4 * side`.",
        ],
        starter: `class Square {
    static int squareArea(int side) {
        return 0; // ← площадь
    }

    static int squarePerimeter(int side) {
        return 0; // ← периметр
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Square.squareArea(5));
        System.out.println(Square.squarePerimeter(5));
    }
}`,
        solution: `class Square {
    static int squareArea(int side) {
        return side * side;
    }

    static int squarePerimeter(int side) {
        return 4 * side;
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Square.squareArea(5));
        System.out.println(Square.squarePerimeter(5));
    }
}`,
        check: { type: "exact", value: "25\n20" },
      },
      {
        id: "fp-t4",
        level: 1,
        required: true,
        difficulty: 1,
        minutes: 8,
        title: "Секунды в минуты: найди баг",
        description:
          "Первая практика. Метод `convertSecondsToMinutes` должен вернуть полные минуты: 150 секунд → 2 мин. Код компилируется, но печатает 30. Найди ошибку в выражении и исправь её одним действием.",
        hints: [
          "Делить нужно на 60: `seconds / 60` даёт полные минуты.",
          "`%` возвращает остаток, а не частное."
        ],
        starter: `class TimeUnits {
    static int convertSecondsToMinutes(int seconds) {
        return seconds % 60; // ← что-то не то
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(TimeUnits.convertSecondsToMinutes(150));
    }
}`,
        solution: `class TimeUnits {
    static int convertSecondsToMinutes(int seconds) {
        return seconds / 60;
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(TimeUnits.convertSecondsToMinutes(150));
    }
}`,
        check: { type: "exact", value: "2" },
      },
      {
        id: "fp-t5",
        level: 1,
        required: true,
        difficulty: 2,
        minutes: 10,
        title: "Гипотенуза прямоугольного треугольника",
        description:
          "Первая практика. Метод `findHypotenuse` получает катеты и возвращает гипотенузу. Для катетов 3 и 4 ответ — `5.0`.\n\nНужен квадратный корень: `Math.sqrt(...)`.",
        hints: [
          "Теорема Пифагора: сумма квадратов катетов равна квадрату гипотенузы.",
          "`Math.sqrt(a * a + b * b)` вернёт `double`.",
        ],
        starter: `class Geometry {
    static double findHypotenuse(double a, double b) {
        return 0; // ← используй Math.sqrt
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Geometry.findHypotenuse(3, 4));
    }
}`,
        solution: `class Geometry {
    static double findHypotenuse(double a, double b) {
        return Math.sqrt(a * a + b * b);
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Geometry.findHypotenuse(3, 4));
    }
}`,
        check: { type: "exact", value: "5.0", codeIncludes: ["Math.sqrt"] },
      },
      {
        id: "fp-t6",
        level: 1,
        required: true,
        difficulty: 2,
        minutes: 12,
        title: "Цельсий и Фаренгейт",
        description:
          "Первая практика. Два метода переводят температуру: `celsiusToFahrenheit` и `fahrenheitToCelsius`. `main` печатает 77.0 и 25.0.\n\nФормулы: `F = C * 9 / 5 + 32`, `C = (F - 32) * 5 / 9`. Чтобы результат остался дробным, дели на `9.0` и `5.0`.",
        hints: [
          "Методы принимают и возвращают `double`.",
          "Сначала умножай, потом дель: `celsius * 9.0 / 5.0 + 32`.",
          "Для обратного перевода вычти 32 и умножь на `5.0 / 9.0`.",
        ],
        starter: `class Temperature {
    static double celsiusToFahrenheit(double celsius) {
        return 0; // ← переведи в фаренгейты
    }

    static double fahrenheitToCelsius(double fahrenheit) {
        return 0; // ← переведи в цельсии
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Temperature.celsiusToFahrenheit(25));
        System.out.println(Temperature.fahrenheitToCelsius(77));
    }
}`,
        solution: `class Temperature {
    static double celsiusToFahrenheit(double celsius) {
        return celsius * 9.0 / 5.0 + 32;
    }

    static double fahrenheitToCelsius(double fahrenheit) {
        return (fahrenheit - 32) * 5.0 / 9.0;
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Temperature.celsiusToFahrenheit(25));
        System.out.println(Temperature.fahrenheitToCelsius(77));
    }
}`,
        check: {
          type: "exact",
          value: "77.0\n25.0",
          codeIncludes: ["static double celsiusToFahrenheit", "static double fahrenheitToCelsius"],
        },
      },
      {
        id: "fp-t7",
        level: 1,
        required: false,
        difficulty: 1,
        minutes: 6,
        title: "Разность двух чисел: найди баг",
        description:
          "Первая практика. Метод `difference` должен вернуть разность: из первого числа вычитают второе, 9 − 4 = 5. Код компилируется, но печатает −5. Найди ошибку и исправь одну строку.",
        hints: [
          "Разность неотрицательна не всегда: `a - b` — это «из a вычесть b».",
          "Сейчас операнды стоят наоборот: `b - a`."
        ],
        starter: `class Numbers {
    static int difference(int a, int b) {
        return b - a; // ← что-то не то
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Numbers.difference(9, 4));
    }
}`,
        solution: `class Numbers {
    static int difference(int a, int b) {
        return a - b;
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Numbers.difference(9, 4));
    }
}`,
        check: { type: "exact", value: "5" },
      },
      {
        id: "fp-t8",
        level: 1,
        required: false,
        difficulty: 1,
        minutes: 6,
        title: "Средняя скорость",
        description:
          "Первая практика. Метод `averageSpeed` получает расстояние и время и возвращает скорость. Для 120 км и 2 часов ответ — `60.0`.\n\nСкорость — это расстояние, делённое на время.",
        hints: [
          "Метод принимает и возвращает `double`.",
          "Формула: `distance / hours`.",
        ],
        starter: `class Motion {
    static double averageSpeed(double distance, double hours) {
        return 0; // ← верни скорость
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Motion.averageSpeed(120, 2));
    }
}`,
        solution: `class Motion {
    static double averageSpeed(double distance, double hours) {
        return distance / hours;
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Motion.averageSpeed(120, 2));
    }
}`,
        check: { type: "exact", value: "60.0" },
      },
      {
        id: "fp-t9",
        level: 1,
        required: false,
        difficulty: 2,
        minutes: 8,
        title: "Длина окружности",
        description:
          "Первая практика. Метод `circleCircumference` получает радиус и возвращает длину окружности. Для радиуса 1 вывод начнётся с `6.28`: точный хвост зависит от JDK, поэтому проверяется начало числа.\n\nИспользуй `Math.PI`, а не готовое число.",
        hints: [
          "`Math.PI` — встроенное число π, его не нужно объявлять.",
          "Формула: `2 * Math.PI * radius`.",
        ],
        starter: `class Circle {
    static double circleCircumference(double radius) {
        return 0; // ← 2 * Math.PI * radius
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Circle.circleCircumference(1));
    }
}`,
        solution: `class Circle {
    static double circleCircumference(double radius) {
        return 2 * Math.PI * radius;
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Circle.circleCircumference(1));
    }
}`,
        check: { type: "containsAll", value: ["6.28"], codeIncludes: ["Math.PI"] },
      },
      {
        id: "fp-t10",
        level: 1,
        required: false,
        difficulty: 2,
        minutes: 8,
        title: "Процент от числа: найди баг",
        description:
          "Первая практика. Метод `calculatePercentage(part, whole)` возвращает, сколько процентов `part` составляет от `whole`: 25 из 200 → 12.5. Код компилируется, но печатает 0.125. Найди ошибку и исправь одну строку.",
        hints: [
          "Процент — это `part / whole * 100`.",
          "Сейчас умножения на 100 нет вовсе."
        ],
        starter: `class Percent {
    static double calculatePercentage(double part, double whole) {
        return part / whole; // ← что-то не то
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Percent.calculatePercentage(25, 200));
    }
}`,
        solution: `class Percent {
    static double calculatePercentage(double part, double whole) {
        return part / whole * 100;
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Percent.calculatePercentage(25, 200));
    }
}`,
        check: { type: "exact", value: "12.5" },
      },
    ],
  },
];

/* Задачи блоков — отдельный реестр: лекционная практика (PRACTICE_TASKS) его
   не видит. ALL_PRACTICE_TASKS нужен только для сквозного поиска задачи по id
   (экран задачи, share, события). */
export const BLOCK_TASKS = PRACTICE_BLOCKS.flatMap((block) => block.tasks);

export const ALL_PRACTICE_TASKS = [...PRACTICE_TASKS, ...BLOCK_TASKS];

export const blockById = (id) => PRACTICE_BLOCKS.find((block) => block.id === id) || null;

export const blockForLecture = (lectureId) =>
  PRACTICE_BLOCKS.find((block) => block.afterLectureId === Number(lectureId)) || null;

export const blockForTask = (taskId) => {
  const block = PRACTICE_BLOCKS.find((item) => item.tasks.some((task) => task.id === taskId));
  return block || null;
};

export const taskInBlock = (block, taskId) =>
  Boolean(block && block.tasks.some((task) => task.id === taskId));
