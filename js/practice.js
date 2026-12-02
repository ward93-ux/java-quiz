/* Практика: задачи по уровням. Проверка — по выводу программы.
   Поля задачи:
   - level — уровень из PRACTICE_LEVELS;
   - lecture — номер лекции курса (3 — переменные, 4 — классы и методы, 9 — условия и циклы);
   - difficulty — сложность 1–3;
   - minutes — примерное время решения.
   Заготовка уже содержит почти весь код: на телефоне нужно править 1–2 строки. */

export const PRACTICE_LEVELS = [
  {
    id: 0,
    title: "Синтаксис и переменные",
    requires: "println, переменные, типы",
  },
  {
    id: 1,
    title: "Классы и методы",
    requires: "класс, поля, методы, return",
  },
  {
    id: 2,
    title: "Условия и циклы",
    requires: "if/else, for, while",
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
    lecture: 3,
    difficulty: 1,
    minutes: 5,
    title: "Hello, World!",
    description:
      "Лекция 3. Первая программа: замени `...` на текст `Hello, World!` и запусти.\n\nСтрока пишется в двойных кавычках, в конце — точка с запятой.",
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
    lecture: 3,
    difficulty: 1,
    minutes: 5,
    title: "Две строки",
    description:
      "Лекция 3. Сейчас программа печатает `Java`. Добавь ещё один `println`, чтобы второй строкой вывести `Quiz`.",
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
    lecture: 3,
    difficulty: 1,
    minutes: 5,
    title: "Число без кавычек",
    description:
      "Лекция 3. Программа печатает `0`. Замени его на `42` — но без кавычек.\n\nТак ты увидишь разницу между числом и строкой.",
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
    lecture: 3,
    difficulty: 1,
    minutes: 5,
    title: "Выражение",
    description: "Лекция 3. Выведи результат `2 + 2`, не вычисляя его вручную — пусть Java посчитает сама.",
    hints: ["Внутри println можно писать выражение: println(2 + 2).", "Кавычки не нужны — иначе выведется текст «2 + 2»."],
    starter: frame("        System.out.println(0);"),
    solution: frame("        System.out.println(2 + 2);"),
    check: { type: "exact", value: "4" },
  },
  {
    id: "l0-t5",
    level: 0,
    lecture: 3,
    difficulty: 1,
    minutes: 5,
    title: "Переменная int",
    description: "Лекция 3. Переменная `age` уже объявлена. Выведи её значение — допиши `println`.",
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
    lecture: 3,
    difficulty: 2,
    minutes: 7,
    title: "Строка и число",
    description: "Лекция 3. Есть `name` и `age`. Выведи одной строкой `Alex 25` — через конкатенацию с `+`.",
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
    lecture: 3,
    difficulty: 1,
    minutes: 5,
    title: "Сумма переменных",
    description: "Лекция 3. Даны `a = 5` и `b = 7`. Выведи их сумму.",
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
    lecture: 3,
    difficulty: 1,
    minutes: 5,
    title: "Символ char",
    description: "Лекция 3. Есть `char letter = 'A'`. Выведи его.",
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
    lecture: 3,
    difficulty: 1,
    minutes: 5,
    title: "Дробное число",
    description: "Лекция 3. Есть `double price = 19.99`. Выведи его значение.",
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
    lecture: 3,
    difficulty: 1,
    minutes: 5,
    title: "Комментарий",
    description:
      "Лекция 3. Программа уже выводит `Done`. Добавь над строкой комментарий `// моя первая программа`.\n\nКомментарии не влияют на вывод — Java их игнорирует.",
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
    id: "l0-t11",
    level: 0,
    lecture: 3,
    difficulty: 1,
    minutes: 5,
    title: "Текст и число",
    description:
      "Лекция 3. Выведи строку `Возраст: 25`, склеив текст и число через `+`.\n\nСейчас в конкатенации стоит `0` — замени его на `25`.",
    hints: [
      "Текст в кавычках, число — без: `\"Возраст: \" + 25`.",
      "Плюс склеивает строку с числом в одну строку.",
      "Пробел после двоеточия уже есть в кавычках.",
    ],
    starter: frame('        System.out.println("Возраст: " + 0); // ← замени 0 на 25'),
    solution: frame('        System.out.println("Возраст: " + 25);'),
    check: { type: "exact", value: "Возраст: 25" },
  },
  {
    id: "l0-t12",
    level: 0,
    lecture: 3,
    difficulty: 2,
    minutes: 7,
    title: "Деление double",
    description:
      "Лекция 3. Объяви переменную `double result` и посчитай в ней `10.0 / 4`.\n\nСейчас программа выводит `0.0` — замени `println` на объявление переменной с делением и вывод результата.",
    hints: [
      "double хранит число с точкой: `10.0`, а не `10`.",
      "Объявление с вычислением: `double result = a / b;`.",
      "Выведи результат: `System.out.println(result);`.",
    ],
    starter: frame(`        double a = 10.0;
        double b = 4.0;
        // объяви double result и выведи a / b
        System.out.println(0.0);`),
    solution: frame(`        double a = 10.0;
        double b = 4.0;
        double result = a / b;
        System.out.println(result);`),
    check: { type: "exact", value: "2.5" },
  },

  {
    id: "l1-t1",
    level: 2, // id сохранён ради прогресса и старых ссылок
    lecture: 9,
    difficulty: 1,
    minutes: 7,
    title: "Чётное или нечётное",
    description:
      "Лекция 9. Программа проверяет число `n`. Сейчас ветки перепутаны: для чётного числа печатается «нечётное».\n\nПоменяй тексты местами, чтобы вывод был верным.",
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
    lecture: 9,
    difficulty: 1,
    minutes: 7,
    title: "Максимум из двух",
    description:
      "Лекция 9. Есть два числа, `a = 7` и `b = 12`. Программа печатает `a` в обеих ветках.\n\nИсправь ветку `else`, чтобы печаталось большее число.",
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
    lecture: 9,
    difficulty: 2,
    minutes: 10,
    title: "Знак числа",
    description:
      "Лекция 9. Число `n = -5`. Программа должна печатать `положительное`, `отрицательное` или `ноль`.\n\nСейчас она всегда печатает одно и то же — добавь проверки через `else if`.",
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
    lecture: 9,
    difficulty: 1,
    minutes: 7,
    title: "Сумма от 1 до 10",
    description:
      "Лекция 9. Цикл считает сумму, но останавливается на `9` — поэтому получается `45` вместо `55`.\n\nИсправь условие цикла, чтобы число `10` тоже попало в сумму.",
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
    lecture: 9,
    difficulty: 2,
    minutes: 10,
    title: "Таблица умножения на 3",
    description:
      "Лекция 9. Цикл выводит числа от `1` до `5`. Нужно печатать строки вида `3 x 1 = 3`.\n\nСобери строку из текста, `i` и произведения `3 * i`.",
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
    lecture: 9,
    difficulty: 2,
    minutes: 10,
    title: "Факториал 5",
    description:
      "Лекция 9. Факториал — произведение чисел от `1` до `5`. Сейчас программа складывает их и получает `15`.\n\nИсправь накопление, чтобы получилось `120`.",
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
    lecture: 9,
    difficulty: 1,
    minutes: 7,
    title: "Обратный отсчёт",
    description:
      "Лекция 9. `while` печатает числа от `5` до `2` и останавливается. Нужно, чтобы выводилось и `1`.\n\nИсправь условие цикла.",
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
    lecture: 9,
    difficulty: 3,
    minutes: 12,
    title: "Сумма цифр числа",
    description:
      "Лекция 9. Программа должна сложить цифры числа `1234` и получить `10`.\n\nСейчас она прибавляет само число. Последняя цифра — это остаток от деления на `10`: `n % 10`.",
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
    lecture: 4,
    difficulty: 1,
    minutes: 8,
    title: "Класс и объект",
    description:
      "Лекция 4. `Student` — класс с двумя полями, объект `s` уже создан.\n\nПрисвой полю `name` значение `Alex` и выведи его.",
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
    lecture: 4,
    difficulty: 2,
    minutes: 8,
    title: "Метод объекта",
    description:
      "Лекция 4. У класса `Person` есть метод `introduce`. Сейчас он печатает только `My name is` — без имени.\n\nДобавь в вывод поле `name`.",
    hints: [
      "Строки склеиваются через `+`.",
      "Нужно `\"My name is \" + name`.",
    ],
    starter: `class Person {
    String name;

    void introduce() {
        System.out.println("My name is"); // ← добавь имя
    }
}

class Main {
    public static void main(String[] args) {
        Person p = new Person();
        p.name = "Alex";
        p.introduce();
    }
}`,
    solution: `class Person {
    String name;

    void introduce() {
        System.out.println("My name is " + name);
    }
}

class Main {
    public static void main(String[] args) {
        Person p = new Person();
        p.name = "Alex";
        p.introduce();
    }
}`,
    check: { type: "exact", value: "My name is Alex" },
  },
  {
    id: "cls-t3",
    level: 1,
    lecture: 4,
    difficulty: 2,
    minutes: 10,
    title: "Статический метод",
    description:
      "Лекция 4. Метод `sum` должен возвращать сумму аргументов, но возвращает `0`.\n\nИсправь `return` и проверь: `Operations.sum(5, 3)`.",
    hints: [
      "Параметры `a` и `b` доступны внутри метода.",
      "Нужно `return a + b;`.",
    ],
    starter: `class Operations {
    static int sum(int a, int b) {
        return 0; // ← верни сумму
    }
}

class Main {
    public static void main(String[] args) {
        int result = Operations.sum(5, 3);
        System.out.println(result);
    }
}`,
    solution: `class Operations {
    static int sum(int a, int b) {
        return a + b;
    }
}

class Main {
    public static void main(String[] args) {
        int result = Operations.sum(5, 3);
        System.out.println(result);
    }
}`,
    check: { type: "exact", value: "8" },
  },
  {
    id: "cls-t4",
    level: 1,
    lecture: 4,
    difficulty: 2,
    minutes: 10,
    title: "Метод с параметрами",
    description:
      "Лекция 4. Метод `multiply` принимает два числа, но возвращает `0`.\n\nВерни произведение `a` и `b`: `Operations.multiply(5, 3)`.",
    hints: [
      "Умножение в Java — оператор `*`.",
      "Нужно `return a * b;`.",
    ],
    starter: `class Operations {
    static int multiply(int a, int b) {
        return 0; // ← верни произведение
    }
}

class Main {
    public static void main(String[] args) {
        int result = Operations.multiply(5, 3);
        System.out.println(result);
    }
}`,
    solution: `class Operations {
    static int multiply(int a, int b) {
        return a * b;
    }
}

class Main {
    public static void main(String[] args) {
        int result = Operations.multiply(5, 3);
        System.out.println(result);
    }
}`,
    check: { type: "exact", value: "15" },
  },
  {
    id: "cls-t5",
    level: 1,
    lecture: 4,
    difficulty: 2,
    minutes: 10,
    title: "Максимум из двух (return)",
    description:
      "Лекция 4. `Operations.max(a, b)` должен возвращать большее из двух чисел, но всегда возвращает `0`.\n\nИсправь `return`, чтобы вывод стал `12`.",
    hints: [
      "Сравнение: `a > b`.",
      "Выбрать одно из двух можно условным оператором: `a > b ? a : b`.",
      "`return` отдаёт значение в `main`, где оно и печатается.",
    ],
    starter: `class Operations {
    static int max(int a, int b) {
        return 0; // ← верни большее число
    }
}

class Main {
    public static void main(String[] args) {
        int result = Operations.max(7, 12);
        System.out.println(result);
    }
}`,
    solution: `class Operations {
    static int max(int a, int b) {
        return a > b ? a : b;
    }
}

class Main {
    public static void main(String[] args) {
        int result = Operations.max(7, 12);
        System.out.println(result);
    }
}`,
    check: { type: "exact", value: "12" },
  },
  {
    id: "cls-t6",
    level: 1,
    lecture: 4,
    difficulty: 2,
    minutes: 10,
    title: "Поле и метод",
    description:
      "Лекция 4. У класса `Counter` есть поле `value` и метод `increment()`. Метод должен увеличивать поле на `1` и возвращать новое значение — сейчас он поле не меняет.\n\nИсправь присваивание. `main` вызывает метод дважды, поэтому ожидаемый вывод — `2`.",
    hints: [
      "Присваивание: `value = value + 1;`.",
      "Можно короче: `value++`.",
      "Поле живёт в объекте, поэтому второй вызов видит результат первого.",
    ],
    starter: `class Counter {
    int value = 0;

    int increment() {
        value = value; // ← увеличь value на 1
        return value;
    }
}

class Main {
    public static void main(String[] args) {
        Counter c = new Counter();
        c.increment();
        System.out.println(c.increment());
    }
}`,
    solution: `class Counter {
    int value = 0;

    int increment() {
        value = value + 1;
        return value;
    }
}

class Main {
    public static void main(String[] args) {
        Counter c = new Counter();
        c.increment();
        System.out.println(c.increment());
    }
}`,
    check: { type: "exact", value: "2" },
  },
];
