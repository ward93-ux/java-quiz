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
      "Замени `...` на `Hello, World!` — кавычки и `;` уже стоят.",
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
      "Скопируй строку с `println` и поменяй текст.",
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
      "Число пишется без кавычек: `System.out.println(42);`",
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
    hints: [
      "Внутри `println` можно считать: `2 + 2`, без кавычек.",
    ],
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
      "Передай переменную в `println` без кавычек: `println(age);`",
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
    hints: [
      "Сложи переменные внутри `println`: `println(a + b);`",
    ],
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
      "Выведи переменную так же, как обычное значение: `println(letter);`",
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
      "`double` печатается как есть: `println(price);`",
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
    difficulty: 2,
    minutes: 8,
    title: "Обмен значениями",
    description:
      "Лекция 3. В переменных `a = 5` и `b = 7`. Поменяй значения местами, чтобы программа вывела `7 5`.\n\nОдной строкой здесь не обойтись — понадобится третья переменная.",
    hints: [
      "Сохрани одно значение в третью переменную, пока не перезаписал его.",
      "Порядок: `temp = a; a = b; b = temp;`",
    ],
    starter: frame(`        int a = 5;
        int b = 7;

        // поменяй значения местами
        System.out.println(a + " " + b);`),
    solution: frame(`        int a = 5;
        int b = 7;

        int temp = a;
        a = b;
        b = temp;

        System.out.println(a + " " + b);`),
    check: { type: "exact", value: "7 5" },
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
      "Склей строку и число через `+`: `\"Возраст: \" + 25`",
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
      "Объяви `double result = a / b;`.",
      "Затем выведи: `println(result);`",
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
      "Условие должно включать 10: `i <= 10`.",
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
      "Условие должно пропускать 1: `i >= 1`.",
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
      "Сначала прибавь цифру, потом сократи `n`.",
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
      "К полю обращаются через точку: `s.name`.",
      "Присвой строку в кавычках и выведи поле.",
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
      "Лекция 4. Метод `sum` объявлен, но тела нет. Собери его: верни сумму аргументов.\n\n`main` уже вызывает `Operations.sum(5, 3)`.",
    hints: [
      "Метод `int` обязан вернуть значение: без `return` он не скомпилируется.",
      "Вернуть нужно `a + b`.",
    ],
    starter: `class Operations {
    static int sum(int a, int b) {
        ... // ← собери метод: верни сумму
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
    minutes: 8,
    title: "Среднее двух чисел",
    description:
      "Лекция 4. Метод `average` должен вернуть среднее двух чисел. Код компилируется, но для `4` и `8` печатает `8` вместо `6`.\n\nНайди ошибку в выражении и исправь одну строку.",
    hints: [
      "Вспомни приоритет: деление выполняется раньше сложения.",
      "Сложить нужно первым — скобками: `(a + b) / 2`.",
    ],
    starter: `class Operations {
    static int average(int a, int b) {
        return a + b / 2; // ← что-то не то
    }
}

class Main {
    public static void main(String[] args) {
        int result = Operations.average(4, 8);
        System.out.println(result);
    }
}`,
    solution: `class Operations {
    static int average(int a, int b) {
        return (a + b) / 2;
    }
}

class Main {
    public static void main(String[] args) {
        int result = Operations.average(4, 8);
        System.out.println(result);
    }
}`,
    check: { type: "exact", value: "6" },
  },
  {
    id: "cls-t5",
    level: 1,
    lecture: 4,
    difficulty: 2,
    minutes: 8,
    title: "Метод возвращает строку",
    description:
      "Лекция 4. Метод `greet` объявлен, но тела нет. Собери его: верни приветствие из двух частей — «Привет, » и имя.\n\n`main` ожидает вывод `Привет, Alex`.",
    hints: [
      "Строки склеиваются через `+`.",
      'Нужно `return "Привет, " + name;`',
    ],
    starter: `class Greeter {
    static String greet(String name) {
        ... // ← собери метод: верни приветствие
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Greeter.greet("Alex"));
    }
}`,
    solution: `class Greeter {
    static String greet(String name) {
        return "Привет, " + name;
    }
}

class Main {
    public static void main(String[] args) {
        System.out.println(Greeter.greet("Alex"));
    }
}`,
    check: { type: "exact", value: "Привет, Alex" },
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
      "Увеличить поле на 1 можно так: `value++`.",
      "Поле живёт в объекте — второй вызов видит результат первого.",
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
{
  "id": "obj-t1",
  "level": 1,
  "lecture": 5,
  "difficulty": 1,
  "minutes": 8,
  "title": "Car: год выпуска",
  "description": "Лекция 5. У класса `Car` уже есть поля, конструктор, геттеры и метод `print`. В сеттере `setYear` допиши присваивание, чтобы год обновился.\n\nВ `main` уже создан `Toyota` 2020 года; после сеттера должен получиться 2021.",
  "hints": [
    "Сеттер получает новое значение в параметре `newYear`.",
    "Присвой его полю: `this.year = newYear;`."
  ],
  "starter": "class Car {\n    String brand;\n    int year;\n\n    Car(String brand, int year) {\n        this.brand = brand;\n        this.year = year;\n    }\n\n    String getBrand() { return this.brand; }\n\n    int getYear() { return this.year; }\n\n    void setYear(int newYear) {\n        this.year = ...; // ← присвой newYear\n    }\n\n    void print() {\n        System.out.println(\"Марка: \" + this.brand + \", год: \" + this.year);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Car car = new Car(\"Toyota\", 2020);\n        car.setYear(2021);\n        car.print();\n    }\n}",
  "solution": "class Car {\n    String brand;\n    int year;\n\n    Car(String brand, int year) {\n        this.brand = brand;\n        this.year = year;\n    }\n\n    String getBrand() { return this.brand; }\n\n    int getYear() { return this.year; }\n\n    void setYear(int newYear) {\n        this.year = newYear;\n    }\n\n    void print() {\n        System.out.println(\"Марка: \" + this.brand + \", год: \" + this.year);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Car car = new Car(\"Toyota\", 2020);\n        car.setYear(2021);\n        car.print();\n    }\n}",
  "check": {
    "type": "exact",
    "value": "Марка: Toyota, год: 2021"
  }
},
{
  "id": "obj-t2",
  "level": 1,
  "lecture": 5,
  "difficulty": 1,
  "minutes": 8,
  "title": "Rectangle: собери метод площади",
  "description": "Лекция 5. У класса `Rectangle` есть поля `width` и `height`, конструктор, геттеры и сеттер ширины.\n\nМетод `calculateArea` объявлен, но тела нет. Собери его так, чтобы возвращалась площадь, а не ноль. В `main` ширина меняется с 4 на 6 — площадь должна пересчитаться.",
  "hints": [
    "Площадь прямоугольника — `width * height`.",
    "Оба поля `int`, значит и результат `int`: `return width * height;`"
  ],
  "starter": "class Rectangle {\n    int width;\n    int height;\n\n    Rectangle(int width, int height) {\n        this.width = width;\n        this.height = height;\n    }\n\n    int getWidth() { return this.width; }\n\n    int getHeight() { return this.height; }\n\n    void setWidth(int newWidth) {\n        this.width = newWidth;\n    }\n\n    int calculateArea() {\n        ... // ← собери метод: площадь\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Rectangle r = new Rectangle(4, 5);\n        r.setWidth(6);\n        System.out.println(r.calculateArea());\n    }\n}",
  "solution": "class Rectangle {\n    int width;\n    int height;\n\n    Rectangle(int width, int height) {\n        this.width = width;\n        this.height = height;\n    }\n\n    int getWidth() { return this.width; }\n\n    int getHeight() { return this.height; }\n\n    void setWidth(int newWidth) {\n        this.width = newWidth;\n    }\n\n    int calculateArea() {\n        return this.width * this.height;\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Rectangle r = new Rectangle(4, 5);\n        r.setWidth(6);\n        System.out.println(r.calculateArea());\n    }\n}",
  "check": {
    "type": "exact",
    "value": "30"
  }
},
{
  "id": "obj-t3",
  "level": 1,
  "lecture": 5,
  "difficulty": 1,
  "minutes": 8,
  "title": "Book: сеттер пишет не в то поле",
  "description": "Лекция 5. У класса `Book` есть название и автор. Сеттер `setAuthor` должен менять автора.\n\nКод компилируется, но после `book.setAuthor(\"Petrov\")` печатается «автор: Java». Найди ошибку в присваивании и исправь одну строку.",
  "hints": [
    "Сравни, что стоит справа и что слева: `this.author` должен получить **нового** автора.",
    "Сейчас в поле автора записывается название книги."
  ],
  "starter": "class Book {\n    String title;\n    String author;\n\n    Book(String title, String author) {\n        this.title = title;\n        this.author = author;\n    }\n\n    String getTitle() { return this.title; }\n\n    String getAuthor() { return this.author; }\n\n    void setAuthor(String newAuthor) {\n        this.author = this.title; // ← что-то не то\n    }\n\n    void printInfo() {\n        System.out.println(\"Книга: \" + this.title + \", автор: \" + this.author);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Book book = new Book(\"Java\", \"Ivanov\");\n        book.setAuthor(\"Petrov\");\n        book.printInfo();\n    }\n}",
  "solution": "class Book {\n    String title;\n    String author;\n\n    Book(String title, String author) {\n        this.title = title;\n        this.author = author;\n    }\n\n    String getTitle() { return this.title; }\n\n    String getAuthor() { return this.author; }\n\n    void setAuthor(String newAuthor) {\n        this.author = newAuthor;\n    }\n\n    void printInfo() {\n        System.out.println(\"Книга: \" + this.title + \", автор: \" + this.author);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Book book = new Book(\"Java\", \"Ivanov\");\n        book.setAuthor(\"Petrov\");\n        book.printInfo();\n    }\n}",
  "check": {
    "type": "exact",
    "value": "Книга: Java, автор: Petrov"
  }
},
{
  "id": "obj-t4",
  "level": 1,
  "lecture": 5,
  "difficulty": 2,
  "minutes": 10,
  "title": "BankAccount: пополнение и списание перепутаны",
  "description": "Лекция 5. У класса `BankAccount` есть владелец и баланс. Методы `deposit` и `withdraw` меняют баланс.\n\nКод компилируется, но вывод неверный: на счету 100, потом +500 и −200 — ожидается 400, а печатается −200. Найди ошибку и исправь две строки.",
  "hints": [
    "Прочитай, что делает каждый метод: пополнение **увеличивает** баланс, списание — уменьшает.",
    "Сейчас операции перепутаны местами: `deposit` вычитает, а `withdraw` прибавляет."
  ],
  "starter": "class BankAccount {\n    String owner;\n    int balance;\n\n    BankAccount(String owner, int balance) {\n        this.owner = owner;\n        this.balance = balance;\n    }\n\n    String getOwner() { return this.owner; }\n\n    int getBalance() { return this.balance; }\n\n    void setOwner(String newOwner) {\n        this.owner = newOwner;\n    }\n\n    void deposit(int amount) {\n        balance = balance - amount; // ← что-то не то\n    }\n\n    void withdraw(int amount) {\n        balance = balance + amount; // ← что-то не то\n    }\n\n    void printBalance() {\n        System.out.println(\"Владелец: \" + this.owner + \", баланс: \" + this.balance);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        BankAccount account = new BankAccount(\"Petya\", 100);\n        account.deposit(500);\n        account.withdraw(200);\n        account.printBalance();\n    }\n}",
  "solution": "class BankAccount {\n    String owner;\n    int balance;\n\n    BankAccount(String owner, int balance) {\n        this.owner = owner;\n        this.balance = balance;\n    }\n\n    String getOwner() { return this.owner; }\n\n    int getBalance() { return this.balance; }\n\n    void setOwner(String newOwner) {\n        this.owner = newOwner;\n    }\n\n    void deposit(int amount) {\n        this.balance += amount;\n    }\n\n    void withdraw(int amount) {\n        this.balance -= amount;\n    }\n\n    void printBalance() {\n        System.out.println(\"Владелец: \" + this.owner + \", баланс: \" + this.balance);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        BankAccount account = new BankAccount(\"Petya\", 100);\n        account.deposit(500);\n        account.withdraw(200);\n        account.printBalance();\n    }\n}",
  "check": {
    "type": "exact",
    "value": "Владелец: Petya, баланс: 400"
  }
},
{
  "id": "obj-t5",
  "level": 1,
  "lecture": 5,
  "difficulty": 1,
  "minutes": 8,
  "title": "Point: сеттер меняет не ту координату",
  "description": "Лекция 5. У класса `Point` две координаты. Сеттер `setX` должен менять `x`.\n\nКод компилируется, но после `p.setX(7)` печатается `x=2, y=2`. Найди ошибку в присваивании и исправь одну строку.",
  "hints": [
    "`setX` обязан поменять именно `x`, а не соседнее поле.",
    "Сейчас присваивание затирает `x` значением `y`."
  ],
  "starter": "class Point {\n    int x;\n    int y;\n\n    Point(int x, int y) {\n        this.x = x;\n        this.y = y;\n    }\n\n    int getX() { return this.x; }\n\n    int getY() { return this.y; }\n\n    void setX(int newX) {\n        this.x = this.y; // ← что-то не то\n    }\n\n    void print() {\n        System.out.println(\"x=\" + this.x + \", y=\" + this.y);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Point p = new Point(1, 2);\n        p.setX(7);\n        p.print();\n    }\n}",
  "solution": "class Point {\n    int x;\n    int y;\n\n    Point(int x, int y) {\n        this.x = x;\n        this.y = y;\n    }\n\n    int getX() { return this.x; }\n\n    int getY() { return this.y; }\n\n    void setX(int newX) {\n        this.x = newX;\n    }\n\n    void print() {\n        System.out.println(\"x=\" + this.x + \", y=\" + this.y);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Point p = new Point(1, 2);\n        p.setX(7);\n        p.print();\n    }\n}",
  "check": {
    "type": "exact",
    "value": "x=7, y=2"
  }
},
{
  "id": "obj-t6",
  "level": 1,
  "lecture": 5,
  "difficulty": 2,
  "minutes": 12,
  "title": "Circle: площадь и длина",
  "description": "Лекция 5. У класса `Circle` есть радиус. Допиши `calculateArea` и `calculateCircumference`.\n\nВ `main` радиус меняется на 3, а результат округляется через `Math.round`.",
  "hints": [
    "Площадь круга: `Math.PI * radius * radius`.",
    "Длина окружности: `2 * Math.PI * radius`."
  ],
  "starter": "class Circle {\n    double radius;\n\n    Circle(double radius) {\n        this.radius = radius;\n    }\n\n    double getRadius() { return this.radius; }\n\n    void setRadius(double newRadius) {\n        this.radius = newRadius;\n    }\n\n    double calculateArea() {\n        return 0; // ← площадь\n    }\n\n    double calculateCircumference() {\n        return 0; // ← длина окружности\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Circle c = new Circle(5);\n        c.setRadius(3);\n        System.out.println(\"Площадь: \" + Math.round(c.calculateArea()));\n        System.out.println(\"Длина: \" + Math.round(c.calculateCircumference()));\n    }\n}",
  "solution": "class Circle {\n    double radius;\n\n    Circle(double radius) {\n        this.radius = radius;\n    }\n\n    double getRadius() { return this.radius; }\n\n    void setRadius(double newRadius) {\n        this.radius = newRadius;\n    }\n\n    double calculateArea() {\n        return Math.PI * this.radius * this.radius;\n    }\n\n    double calculateCircumference() {\n        return 2 * Math.PI * this.radius;\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Circle c = new Circle(5);\n        c.setRadius(3);\n        System.out.println(\"Площадь: \" + Math.round(c.calculateArea()));\n        System.out.println(\"Длина: \" + Math.round(c.calculateCircumference()));\n    }\n}",
  "check": {
    "type": "exact",
    "value": "Площадь: 28\nДлина: 19"
  }
}
,
{
  "id": "st-t1",
  "level": 1,
  "lecture": 6,
  "difficulty": 1,
  "minutes": 8,
  "title": "Company: общее название",
  "description": "Лекция 6. В классе `Company` есть статическое поле `companyName` — одно на всех сотрудников, и `final int employeeID` — идентификатор, который менять нельзя.\n\nВ `main` допиши присваивание общего названия. Проверь, что оно изменилось сразу для обоих сотрудников.",
  "hints": [
    "Статическое поле принадлежит классу, поэтому пишем `Company.companyName = ...`",
    "Обращение через объект (`anna.companyName`) тоже скомпилируется, но правильнее через класс."
  ],
  "starter": "class Company {\n    static String companyName = \"JavaCorp\";\n    final int employeeID;\n    String employeeName;\n\n    Company(int employeeID, String employeeName) {\n        this.employeeID = employeeID;\n        this.employeeName = employeeName;\n    }\n\n    static void printCompanyName() {\n        System.out.println(\"Компания: \" + companyName);\n    }\n\n    String getEmployeeName() { return employeeName; }\n\n    void setEmployeeName(String employeeName) { this.employeeName = employeeName; }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Company anna = new Company(1, \"Анна\");\n        Company petr = new Company(2, \"Пётр\");\n\n        Company.companyName = ...; // ← новое общее название\n        Company.printCompanyName();\n\n        System.out.println(anna.getEmployeeName() + \" #\" + anna.employeeID);\n        System.out.println(petr.getEmployeeName() + \" #\" + petr.employeeID);\n    }\n}",
  "solution": "class Company {\n    static String companyName = \"JavaCorp\";\n    final int employeeID;\n    String employeeName;\n\n    Company(int employeeID, String employeeName) {\n        this.employeeID = employeeID;\n        this.employeeName = employeeName;\n    }\n\n    static void printCompanyName() {\n        System.out.println(\"Компания: \" + companyName);\n    }\n\n    String getEmployeeName() { return employeeName; }\n\n    void setEmployeeName(String employeeName) { this.employeeName = employeeName; }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Company anna = new Company(1, \"Анна\");\n        Company petr = new Company(2, \"Пётр\");\n\n        Company.companyName = \"JavaQuiz\";\n        Company.printCompanyName();\n\n        System.out.println(anna.getEmployeeName() + \" #\" + anna.employeeID);\n        System.out.println(petr.getEmployeeName() + \" #\" + petr.employeeID);\n    }\n}",
  "check": {
    "type": "exact",
    "value": "Компания: JavaQuiz\nАнна #1\nПётр #2"
  }
},
{
  "id": "st-t2",
  "level": 1,
  "lecture": 6,
  "difficulty": 1,
  "minutes": 10,
  "title": "MathConstants: константы и статические методы",
  "description": "Лекция 6. `PI` и `E` объявлены как `static final` — это константы класса: они общие и не меняются.\n\nМетоды `calculateCircleArea` и `calculateCircumference` статические, поэтому видят константы без объекта. Допиши формулу площади круга.",
  "hints": [
    "Площадь круга: `PI * r * r`",
    "Обрати внимание: `static` + `final` вместе — обычный способ объявить константу."
  ],
  "starter": "class MathConstants {\n    static final double PI = 3.14159;\n    static final double E = 2.71828;\n\n    static double calculateCircleArea(double r) {\n        return PI * r * ...; // ← допиши формулу\n    }\n\n    static double calculateCircumference(double r) {\n        return 2 * PI * r;\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        System.out.println(\"Площадь r=1: \" + MathConstants.calculateCircleArea(1));\n        System.out.println(\"Длина r=1: \" + MathConstants.calculateCircumference(1));\n        System.out.println(\"E: \" + MathConstants.E);\n    }\n}",
  "solution": "class MathConstants {\n    static final double PI = 3.14159;\n    static final double E = 2.71828;\n\n    static double calculateCircleArea(double r) {\n        return PI * r * r;\n    }\n\n    static double calculateCircumference(double r) {\n        return 2 * PI * r;\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        System.out.println(\"Площадь r=1: \" + MathConstants.calculateCircleArea(1));\n        System.out.println(\"Длина r=1: \" + MathConstants.calculateCircumference(1));\n        System.out.println(\"E: \" + MathConstants.E);\n    }\n}",
  "check": {
    "type": "exact",
    "value": "Площадь r=1: 3.14159\nДлина r=1: 6.28318\nE: 2.71828"
  }
},
{
  "id": "st-t3",
  "level": 2,
  "lecture": 6,
  "difficulty": 2,
  "minutes": 12,
  "title": "Library: найди ошибку доступа",
  "description": "Лекция 6. В классе `Library` четыре поля с разными модификаторами: `private`, `protected`, `default` и `public`. `LibraryTest` лежит в том же пакете.\n\nКод не компилируется. Найди строку с ошибкой доступа и исправь её так, чтобы вывелось название книги.",
  "hints": [
    "Посмотри, какое поле объявлено `private`, и почему к нему нельзя обратиться через объект.",
    "Для `private` нужен геттер: `lib.getBookTitle()`."
  ],
  "starter": "class Library {\n    private String bookTitle = \"Java. Эффективное программирование\";\n    protected String author = \"Джошуа Блох\";\n    int year = 2018;\n    public String category = \"Программирование\";\n\n    public String getBookTitle() { return bookTitle; }\n\n    public void setBookTitle(String bookTitle) { this.bookTitle = bookTitle; }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Library lib = new Library();\n\n        System.out.println(\"Название: \" + lib.bookTitle); // ← так не скомпилируется\n        System.out.println(\"Автор: \" + lib.author);\n        System.out.println(\"Год: \" + lib.year);\n        System.out.println(\"Категория: \" + lib.category);\n    }\n}",
  "solution": "class Library {\n    private String bookTitle = \"Java. Эффективное программирование\";\n    protected String author = \"Джошуа Блох\";\n    int year = 2018;\n    public String category = \"Программирование\";\n\n    public String getBookTitle() { return bookTitle; }\n\n    public void setBookTitle(String bookTitle) { this.bookTitle = bookTitle; }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Library lib = new Library();\n\n        System.out.println(\"Название: \" + lib.getBookTitle());\n        System.out.println(\"Автор: \" + lib.author);\n        System.out.println(\"Год: \" + lib.year);\n        System.out.println(\"Категория: \" + lib.category);\n    }\n}",
  "check": {
    "type": "exact",
    "value": "Название: Java. Эффективное программирование\nАвтор: Джошуа Блох\nГод: 2018\nКатегория: Программирование"
  }
},
{
  "id": "st-t4",
  "level": 1,
  "lecture": 6,
  "difficulty": 2,
  "minutes": 12,
  "title": "University: собери статический метод",
  "description": "Лекция 6. `universityName` — статическое поле: одно название на всех студентов. `studentID` — `final`, его задаёт только конструктор.\n\nДопиши тело статического метода `changeUniversityName`: он меняет общее название университета. В `main` уже вызван для трёх студентов.",
  "hints": [
    "Метод статический, значит `this` в нём нет: пиши прямо `universityName = newName;`",
    "Вызов идёт через класс: `University.changeUniversityName(\"МФТИ\")`."
  ],
  "starter": "class University {\n    static String universityName = \"МГУ\";\n    final int studentID;\n    String studentName;\n\n    University(int studentID, String studentName) {\n        this.studentID = studentID;\n        this.studentName = studentName;\n    }\n\n    static void changeUniversityName(String newName) {\n        ... // ← допиши тело метода\n    }\n\n    String getStudentName() { return studentName; }\n\n    void printStudentInfo() {\n        System.out.println(studentName + \" (#\" + studentID + \"), \" + universityName);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        University anna = new University(101, \"Анна\");\n        University petr = new University(102, \"Пётр\");\n        University olga = new University(103, \"Ольга\");\n\n        University.changeUniversityName(...); // ← новое название\n\n        anna.printStudentInfo();\n        petr.printStudentInfo();\n        olga.printStudentInfo();\n    }\n}",
  "solution": "class University {\n    static String universityName = \"МГУ\";\n    final int studentID;\n    String studentName;\n\n    University(int studentID, String studentName) {\n        this.studentID = studentID;\n        this.studentName = studentName;\n    }\n\n    static void changeUniversityName(String newName) {\n        universityName = newName;\n    }\n\n    String getStudentName() { return studentName; }\n\n    void printStudentInfo() {\n        System.out.println(studentName + \" (#\" + studentID + \"), \" + universityName);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        University anna = new University(101, \"Анна\");\n        University petr = new University(102, \"Пётр\");\n        University olga = new University(103, \"Ольга\");\n\n        University.changeUniversityName(\"МФТИ\");\n\n        anna.printStudentInfo();\n        petr.printStudentInfo();\n        olga.printStudentInfo();\n    }\n}",
  "check": {
    "type": "exact",
    "value": "Анна (#101), МФТИ\nПётр (#102), МФТИ\nОльга (#103), МФТИ"
  }
},
{
  "id": "st-t5",
  "level": 2,
  "lecture": 6,
  "difficulty": 3,
  "minutes": 14,
  "title": "GameSettings: найди баг в статическом методе",
  "description": "Лекция 6. `maxPlayers` — статическое ограничение, общее для всех игр. `gameName` — `final`, `currentPlayers` — своё у каждой игры.\n\nКод компилируется, но вывод неверный: лимит остался 10 вместо 4. Найди причину и исправь одну строку.",
  "hints": [
    "Сравни, что меняет `setMaxPlayers` и что потом читает `printGameStatus`.",
    "`int maxPlayers = value;` внутри метода создаёт новую локальную переменную и перекрывает поле — это тень."
  ],
  "starter": "class GameSettings {\n    static int maxPlayers = 10;\n    final String gameName;\n    int currentPlayers = 0;\n\n    GameSettings(String gameName) {\n        this.gameName = gameName;\n    }\n\n    static void setMaxPlayers(int value) {\n        int maxPlayers = value; // ← подозрительная строка\n    }\n\n    void addPlayer() {\n        currentPlayers++;\n    }\n\n    void printGameStatus() {\n        System.out.println(gameName + \": \" + currentPlayers + \" / \" + maxPlayers);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        GameSettings chess = new GameSettings(\"Шахматы\");\n        GameSettings checkers = new GameSettings(\"Шашки\");\n\n        GameSettings.setMaxPlayers(4);\n\n        chess.addPlayer();\n        chess.addPlayer();\n        checkers.addPlayer();\n\n        chess.printGameStatus();\n        checkers.printGameStatus();\n    }\n}",
  "solution": "class GameSettings {\n    static int maxPlayers = 10;\n    final String gameName;\n    int currentPlayers = 0;\n\n    GameSettings(String gameName) {\n        this.gameName = gameName;\n    }\n\n    static void setMaxPlayers(int value) {\n        maxPlayers = value;\n    }\n\n    void addPlayer() {\n        currentPlayers++;\n    }\n\n    void printGameStatus() {\n        System.out.println(gameName + \": \" + currentPlayers + \" / \" + maxPlayers);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        GameSettings chess = new GameSettings(\"Шахматы\");\n        GameSettings checkers = new GameSettings(\"Шашки\");\n\n        GameSettings.setMaxPlayers(4);\n\n        chess.addPlayer();\n        chess.addPlayer();\n        checkers.addPlayer();\n\n        chess.printGameStatus();\n        checkers.printGameStatus();\n    }\n}",
  "check": {
    "type": "exact",
    "value": "Шахматы: 2 / 4\nШашки: 1 / 4"
  }
},
{
  "id": "st-t6",
  "level": 2,
  "lecture": 6,
  "difficulty": 2,
  "minutes": 15,
  "title": "Person: собери вывод",
  "description": "Лекция 6. `ssn` объявлен `final`: задаётся в конструкторе и больше не меняется. Сеттеры есть только для имени и фамилии.\n\nВ `main` имя первого человека уже поменяли. Допиши `printPersonInfo`, чтобы формат вывода совпал с ожидаемым.",
  "hints": [
    "Склей строку через `+`: `\"Имя: \" + firstName + \", Фамилия: \" + lastName + \", SSN: \" + ssn`.",
    "`ssn` читается напрямую — это поле своего же класса."
  ],
  "starter": "class Person {\n    private String firstName;\n    private String lastName;\n    private final String ssn;\n\n    Person(String firstName, String lastName, String ssn) {\n        this.firstName = firstName;\n        this.lastName = lastName;\n        this.ssn = ssn;\n    }\n\n    String getFirstName() { return firstName; }\n    String getLastName() { return lastName; }\n    String getSsn() { return ssn; }\n\n    void setFirstName(String firstName) { this.firstName = firstName; }\n    void setLastName(String lastName) { this.lastName = lastName; }\n\n    void printPersonInfo() {\n        ... // ← собери строку: Имя: X, Фамилия: Y, SSN: Z\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Person ivan = new Person(\"Иван\", \"Иванов\", \"123-45-6789\");\n        Person maria = new Person(\"Мария\", \"Петрова\", \"987-65-4321\");\n\n        ivan.setFirstName(...); // ← новое имя\n\n        ivan.printPersonInfo();\n        maria.printPersonInfo();\n    }\n}",
  "solution": "class Person {\n    private String firstName;\n    private String lastName;\n    private final String ssn;\n\n    Person(String firstName, String lastName, String ssn) {\n        this.firstName = firstName;\n        this.lastName = lastName;\n        this.ssn = ssn;\n    }\n\n    String getFirstName() { return firstName; }\n    String getLastName() { return lastName; }\n    String getSsn() { return ssn; }\n\n    void setFirstName(String firstName) { this.firstName = firstName; }\n    void setLastName(String lastName) { this.lastName = lastName; }\n\n    void printPersonInfo() {\n        System.out.println(\"Имя: \" + firstName + \", Фамилия: \" + lastName + \", SSN: \" + ssn);\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Person ivan = new Person(\"Иван\", \"Иванов\", \"123-45-6789\");\n        Person maria = new Person(\"Мария\", \"Петрова\", \"987-65-4321\");\n\n        ivan.setFirstName(\"Пётр\");\n\n        ivan.printPersonInfo();\n        maria.printPersonInfo();\n    }\n}",
  "check": {
    "type": "exact",
    "value": "Имя: Пётр, Фамилия: Иванов, SSN: 123-45-6789\nИмя: Мария, Фамилия: Петрова, SSN: 987-65-4321"
  }
}
];
