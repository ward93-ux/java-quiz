/* Практика: задачи по уровням. Проверка — по выводу программы.
   Уровень 0 — первые шаги: синтаксис, вывод, переменные.
   Заготовка уже содержит почти весь код: на телефоне нужно править минимум. */

export const PRACTICE_LEVELS = [
  {
    id: 0,
    title: "Первые шаги",
    requires: "синтаксис, println, переменные, примитивы",
  },
  {
    id: 1,
    title: "Классы и методы",
    requires: "класс, поля, методы, new, return",
  },
  {
    id: 2,
    title: "Ветвления и циклы",
    requires: "if/else, for, while, операторы",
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

  {
    id: "l1-t1",
    level: 2, // id сохранён ради прогресса и старых ссылок
    title: "Чётное или нечётное",
    description:
      "Программа проверяет число `n`. Сейчас ветки перепутаны: для чётного числа печатается «нечётное».\n\nПоменяй тексты местами, чтобы вывод был верным.",
    hints: [
      "`n % 2 == 0` истинно, когда число чётное.",
      "В ветке `if` должен быть текст для чётного, в `else` — для нечётного.",
    ],
    starter: frame(`        int n = 42;

        if (n % 2 == 0) {
            System.out.println("нечётное"); // ← исправь
        } else {
            System.out.println("чётное");   // ← исправь
        }`),
    solution: frame(`        int n = 42;

        if (n % 2 == 0) {
            System.out.println("чётное");
        } else {
            System.out.println("нечётное");
        }`),
    check: { type: "exact", value: "чётное" },
  },
  {
    id: "l1-t2",
    level: 2, // id сохранён ради прогресса и старых ссылок
    title: "Максимум из двух",
    description:
      "Есть два числа, `a = 7` и `b = 12`. Программа печатает `a` в обеих ветках.\n\nИсправь ветку `else`, чтобы печаталось большее число.",
    hints: [
      "Если `a > b`, большее — `a`, иначе большее — `b`.",
      "Во второй ветке замени `a` на `b`.",
    ],
    starter: frame(`        int a = 7;
        int b = 12;

        if (a > b) {
            System.out.println(a);
        } else {
            System.out.println(a); // ← исправь
        }`),
    solution: frame(`        int a = 7;
        int b = 12;

        if (a > b) {
            System.out.println(a);
        } else {
            System.out.println(b);
        }`),
    check: { type: "exact", value: "12" },
  },
  {
    id: "l1-t3",
    level: 2, // id сохранён ради прогресса и старых ссылок
    title: "Знак числа",
    description:
      "Число `n = -5`. Программа должна печатать `положительное`, `отрицательное` или `ноль`.\n\nСейчас она всегда печатает одно и то же — добавь проверки через `else if`.",
    hints: [
      "Первый случай: `n > 0`.",
      "Второй: `n < 0`, третий (иначе): ноль.",
    ],
    starter: frame(`        int n = -5;

        if (n > 0) {
            System.out.println("положительное");
        } else {
            System.out.println("положительное"); // ← добавь проверки
        }`),
    solution: frame(`        int n = -5;

        if (n > 0) {
            System.out.println("положительное");
        } else if (n < 0) {
            System.out.println("отрицательное");
        } else {
            System.out.println("ноль");
        }`),
    check: { type: "exact", value: "отрицательное" },
  },
  {
    id: "l1-t4",
    level: 2, // id сохранён ради прогресса и старых ссылок
    title: "Сумма от 1 до 10",
    description:
      "Цикл считает сумму, но останавливается на 9 — поэтому получается 45 вместо 55.\n\nИсправь условие цикла, чтобы число 10 тоже попало в сумму.",
    hints: [
      "Условие `i < 10` не включает 10.",
      "Нужно `i <= 10`.",
    ],
    starter: frame(`        int sum = 0;

        for (int i = 1; i < 10; i++) { // ← исправь условие
            sum = sum + i;
        }

        System.out.println(sum);`),
    solution: frame(`        int sum = 0;

        for (int i = 1; i <= 10; i++) {
            sum = sum + i;
        }

        System.out.println(sum);`),
    check: { type: "exact", value: "55" },
  },
  {
    id: "l1-t5",
    level: 2, // id сохранён ради прогресса и старых ссылок
    title: "Таблица умножения на 3",
    description:
      "Цикл выводит числа от 1 до 5. Нужно печатать строки вида `3 x 1 = 3`.\n\nСобери строку из текста, `i` и произведения `3 * i`.",
    hints: [
      "Склеивание строк в Java — через `+`: `\"3 x \" + i`.",
      "Произведение нужно взять в скобки: `+ (3 * i)`.",
    ],
    starter: frame(`        for (int i = 1; i <= 5; i++) {
            System.out.println(i); // ← собери строку
        }`),
    solution: frame(`        for (int i = 1; i <= 5; i++) {
            System.out.println("3 x " + i + " = " + (3 * i));
        }`),
    check: { type: "exact", value: "3 x 1 = 3\n3 x 2 = 6\n3 x 3 = 9\n3 x 4 = 12\n3 x 5 = 15" },
  },
  {
    id: "l1-t6",
    level: 2, // id сохранён ради прогресса и старых ссылок
    title: "Факториал 5",
    description:
      "Факториал — произведение чисел от 1 до 5. Сейчас программа складывает их и получает 15.\n\nИсправь накопление, чтобы получилось 120.",
    hints: [
      "Начинать нужно с 1, а не с 0 — иначе произведение всегда 0.",
      "Вместо `+` используй `*`.",
    ],
    starter: frame(`        int result = 0; // ← с чего начинать произведение?

        for (int i = 1; i <= 5; i++) {
            result = result + i; // ← исправь
        }

        System.out.println(result);`),
    solution: frame(`        int result = 1;

        for (int i = 1; i <= 5; i++) {
            result = result * i;
        }

        System.out.println(result);`),
    check: { type: "exact", value: "120" },
  },
  {
    id: "l1-t7",
    level: 2, // id сохранён ради прогресса и старых ссылок
    title: "Обратный отсчёт",
    description:
      "`while` печатает числа от 5 до 2 и останавливается. Нужно, чтобы выводилось и 1.\n\nИсправь условие цикла.",
    hints: [
      "Условие `i > 1` не пропускает 1.",
      "Нужно `i >= 1` или `i > 0`.",
    ],
    starter: frame(`        int i = 5;

        while (i > 1) { // ← исправь
            System.out.println(i);
            i--;
        }`),
    solution: frame(`        int i = 5;

        while (i >= 1) {
            System.out.println(i);
            i--;
        }`),
    check: { type: "exact", value: "5\n4\n3\n2\n1" },
  },
  {
    id: "l1-t8",
    level: 2, // id сохранён ради прогресса и старых ссылок
    title: "Сумма цифр числа",
    description:
      "Программа должна сложить цифры числа 1234 и получить 10.\n\nСейчас она прибавляет само число. Последняя цифра — это остаток от деления на 10: `n % 10`.",
    hints: [
      "`n % 10` даёт последнюю цифру.",
      "`n / 10` отбрасывает последнюю цифру.",
    ],
    starter: frame(`        int n = 1234;
        int sum = 0;

        while (n > 0) {
            sum = sum + n; // ← прибавь последнюю цифру
            n = n / 10;
        }

        System.out.println(sum);`),
    solution: frame(`        int n = 1234;
        int sum = 0;

        while (n > 0) {
            sum = sum + n % 10;
            n = n / 10;
        }

        System.out.println(sum);`),
    check: { type: "exact", value: "10" },
  },

  {
    id: "cls-t1",
    level: 1,
    title: "Класс и объект",
    description:
      "`Student` — это класс с двумя полями. В `main` уже создан объект `s`.\n\nПрисвой полю `name` значение `Alex` и выведи его.",
    hints: [
      "Поле доступно через точку: `s.name`.",
      "Строка пишется в кавычках: `s.name = \"Alex\";`.",
      "Вывод: `System.out.println(s.name);`.",
    ],
    starter: `class Student {
    String name;
    int age;
}

class Main {
    public static void main(String[] args) {
        Student s = new Student();
        s.name = "..."; // ← вставь Alex
        System.out.println(s.name);
    }
}`,
    solution: `class Student {
    String name;
    int age;
}

class Main {
    public static void main(String[] args) {
        Student s = new Student();
        s.name = "Alex";
        System.out.println(s.name);
    }
}`,
    check: { type: "exact", value: "Alex" },
  },
  {
    id: "cls-t2",
    level: 1,
    title: "Конструктор",
    description:
      "Конструктор принимает имя и возраст, но сохраняет только имя — возраст остаётся 0.\n\nДобавь вторую строку в конструктор.",
    hints: [
      "`this.name = name;` сохраняет имя.",
      "По аналогии нужно `this.age = age;`.",
    ],
    starter: `class Student {
    String name;
    int age;

    Student(String name, int age) {
        this.name = name;
        // ← сохрани возраст
    }
}

class Main {
    public static void main(String[] args) {
        Student s = new Student("Alex", 25);
        System.out.println(s.name + " " + s.age);
    }
}`,
    solution: `class Student {
    String name;
    int age;

    Student(String name, int age) {
        this.name = name;
        this.age = age;
    }
}

class Main {
    public static void main(String[] args) {
        Student s = new Student("Alex", 25);
        System.out.println(s.name + " " + s.age);
    }
}`,
    check: { type: "exact", value: "Alex 25" },
  },
  {
    id: "cls-t3",
    level: 1,
    title: "Геттер",
    description:
      "Счётчик умеет увеличиваться, но геттер всегда возвращает 0.\n\nИсправь метод `get`, чтобы он отдавал текущее значение.",
    hints: [
      "`return` возвращает значение из метода.",
      "Нужно вернуть поле `value`.",
    ],
    starter: `class Counter {
    int value = 0;

    void add() {
        value = value + 1;
    }

    int get() {
        return 0; // ← верни value
    }
}

class Main {
    public static void main(String[] args) {
        Counter c = new Counter();
        c.add();
        c.add();
        System.out.println(c.get());
    }
}`,
    solution: `class Counter {
    int value = 0;

    void add() {
        value = value + 1;
    }

    int get() {
        return value;
    }
}

class Main {
    public static void main(String[] args) {
        Counter c = new Counter();
        c.add();
        c.add();
        System.out.println(c.get());
    }
}`,
    check: { type: "exact", value: "2" },
  },
  {
    id: "cls-t4",
    level: 1,
    title: "Метод с параметрами",
    description:
      "Метод `sum` принимает два числа, но всегда возвращает 0.\n\nВерни сумму параметров `a` и `b`.",
    hints: [
      "Параметры `a` и `b` доступны внутри метода.",
      "Нужно `return a + b;`.",
    ],
    starter: `class Calculator {
    int sum(int a, int b) {
        return 0; // ← верни сумму
    }
}

class Main {
    public static void main(String[] args) {
        Calculator calc = new Calculator();
        System.out.println(calc.sum(4, 6));
    }
}`,
    solution: `class Calculator {
    int sum(int a, int b) {
        return a + b;
    }
}

class Main {
    public static void main(String[] args) {
        Calculator calc = new Calculator();
        System.out.println(calc.sum(4, 6));
    }
}`,
    check: { type: "exact", value: "10" },
  },
];

export const tasksByLevel = (level) => PRACTICE_TASKS.filter((task) => task.level === level);
