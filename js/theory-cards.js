/* Контент «Теории как мини-игры» (#126, v1).
   Карточка — один блок LECTURES[lectureId].summary по стабильному id.
   Текст, heading и code блока здесь не дублируются: источник — lectures.js.
   Наличие THEORY[lecture] — флаг выкатки: лекция без записи живёт старым
   конспектом. В v1 контент есть у лекций 0–6 (человеческие 1–7). */

export const THEORY_VERSION = 1;

export const THEORY = {
  0: {
    v: 1,
    cards: [
      {
        id: "process-program",
        block: "process-program",
        check: {
          type: "choice",
          prompt: "Что такое процесс?",
          options: [
            "Выполнение инструкций программы процессором",
            "Программа, сохранённая на диске",
            "Область памяти для временных данных",
            "Одна инструкция, которую выполняет процессор"
          ],
          answer: 0,
          explain:
            "Процесс — это выполнение инструкций программы процессором. Программа — набор инструкций, а данные для них берутся из памяти.",
          hints: [
            "Процесс существует только во время выполнения.",
            "Сравни с файлом программы, который лежит на диске."
          ],
          narrow: 1
        }
      },
      {
        id: "computer-memory",
        block: "computer-memory",
        check: {
          type: "choice",
          prompt: "Какая память сохраняет данные между запусками программы?",
          options: [
            "Постоянная — жёсткий диск или SSD",
            "Оперативная (RAM)",
            "Оперативная память, пока компьютер включён",
            "Постоянная память только для временных файлов"
          ],
          answer: 0,
          explain:
            "RAM хранит временные данные выполняемых задач, а постоянная память — жёсткий диск или SSD — сохраняет их между запусками.",
          hints: [
            "RAM нужна для временных данных во время работы.",
            "Ищи устройство, которое хранит файлы после выключения."
          ],
          narrow: 1
        }
      },
      {
        id: "machine-code",
        block: "machine-code",
        check: {
          type: "choice",
          prompt: "Что такое машинный код?",
          options: [
            "Набор двоичных команд, которые понимает процессор",
            "Текст программы на языке Java",
            "Байт-код, который исполняет JVM",
            "Исходный код на ассемблере"
          ],
          answer: 0,
          explain:
            "Машинный код — двоичные команды процессора; каждая команда выполняет простую операцию. Исходный код на ассемблере — уже текстовая запись команд, её переводит ассемблер.",
          hints: [
            "Это не текст на Java и не байт-код JVM.",
            "Процессор выполняет его без переводчика."
          ],
          narrow: 3
        }
      },
      {
        id: "compile-interpret",
        block: "compile-interpret",
        check: {
          type: "choice",
          prompt: "Чем компилятор отличается от интерпретатора?",
          options: [
            "Компилятор переводит весь код сразу, интерпретатор — построчно во время выполнения",
            "Компилятор переводит построчно, интерпретатор — весь код сразу",
            "Компилятор только проверяет ошибки, но не переводит код",
            "Интерпретатор переводит весь код сразу, но не выполняет его"
          ],
          answer: 0,
          explain:
            "Компилятор переводит весь исходный код сразу, а интерпретатор — построчно во время выполнения; от этого зависят скорость запуска и характер ошибок.",
          hints: [
            "Один инструмент готовит код заранее, другой читает его на ходу.",
            "Речь о моменте перевода: до запуска или во время него — кто из двух работает раньше?"
          ],
          narrow: 1
        }
      },
      {
        id: "language-levels",
        block: "language-levels",
        check: {
          type: "choice",
          prompt: "Какой язык стоит ближе всего к машинному коду?",
          options: ["Ассемблер", "Python", "JavaScript", "Java"],
          answer: 0,
          explain:
            "Ассемблер и машинный код — низкоуровневые; Python, JavaScript и Java — высокоуровневые и скрывают технические детали. Java при этом ближе к железу, чем Python и JavaScript.",
          hints: [
            "Низкоуровневые языки дают прямой контроль над ресурсами.",
            "Среди вариантов есть язык, команды которого близки к командам процессора и не требуют высокоуровневых абстракций."
          ],
          narrow: 3
        }
      },
      {
        id: "java-place",
        block: "java-place",
        check: null,
        role: "reference",
        reason:
          "Справочная классификация места Java; проверка не добавляет понимания"
      },
      {
        id: "syntax",
        block: "syntax",
        check: {
          type: "bug",
          prompt: "В какой строке синтаксическая ошибка, из-за которой код не соберётся?",
          code:
            "class Main {\n    public static void main(String[] args) {\n        System.out.println(\"Hello, Java!\")\n    }\n}",
          answer: 3,
          explain:
            "В строке 3 после println нет точки с запятой. Синтаксис требует завершать выражение символом ;, поэтому компилятор не соберёт класс.",
          hints: [
            "Ошибка там, где выражение занимает целую строку.",
            "Одно выражение не завершено — компилятор ждёт символ конца инструкции."
          ],
          narrow: [2, 3, 4]
        }
      },
      {
        id: "language-choice",
        block: "language-choice",
        check: null,
        role: "reference",
        reason:
          "Мотивационный блок о выборе языка: решение зависит от задачи, однозначной проверки нет"
      }
    ]
  },
  1: {
    v: 1,
    cards: [
      {
        id: "java-origin",
        block: "java-origin",
        check: {
          type: "choice",
          prompt: "Где и когда появилась Java?",
          options: [
            "В 1995 году в Sun Microsystems, автор — Джеймс Гослинг",
            "В 2001 году в Oracle, автор — Джеймс Гослинг",
            "В 1991 году в Microsoft, автор — Бьёрн Страуструп"
          ],
          answer: 0,
          explain:
            "Java появилась в 1995 году в Sun Microsystems; её создал Джеймс Гослинг. Сейчас права на язык принадлежат Oracle.",
          hints: [
            "Язык создавали для бытовой электроники, а не для бизнес-софта.",
            "Компания — Sun Microsystems; сейчас язык принадлежит Oracle."
          ],
          narrow: 2
        }
      },
      {
        id: "java-wora",
        block: "java-wora",
        check: {
          type: "choice",
          prompt: "Что означает принцип Write Once, Run Anywhere?",
          options: [
            "Один байт-код запускается на любой платформе, где есть JVM",
            "Исходник компилируется заново под каждую операционную систему",
            "Программа работает в браузере и не требует виртуальной машины",
            "Одна и та же JVM работает на всех ОС без изменений"
          ],
          answer: 0,
          explain:
            "Исходник компилируется в байт-код один раз, а JVM на каждой платформе переводит его в машинный код.",
          hints: [
            "Речь про артефакт после компиляции, а не про исходный текст.",
            "Ключевое слово девиза — JVM."
          ],
          narrow: 3
        }
      },
      {
        id: "bytecode-path",
        block: "bytecode-path",
        check: {
          type: "gap",
          prompt: "Какое слово пропущено, чтобы JVM запустила программу с метода main?",
          code:
            "class Hello {\n    public static {{}} main(String[] args) {\n        System.out.println(\"Hi\");\n    }\n}",
          options: ["void", "int", "String"],
          answer: 0,
          explain:
            "JVM ищет точку входа main с возвращаемым типом void. С int или String сигнатура не подходит, и компилятор потребует return.",
          hints: [
            "Метод main печатает текст и ничего не возвращает.",
            "Тип, который означает «ничего не возвращает»."
          ],
          narrow: 1
        }
      },
      {
        id: "jit",
        block: "jit",
        check: null,
        role: "reference",
        reason:
          "Блок про скорость JIT: без прогрева и замеров однозначной проверки нет"
      },
      {
        id: "jvm-jre-jdk",
        block: "jvm-jre-jdk",
        check: {
          type: "choice",
          prompt: "Чем JDK отличается от JRE?",
          options: [
            "JDK включает JRE, компилятор и инструменты разработки",
            "JRE включает JDK и компилятор",
            "Это одно и то же, просто разные названия"
          ],
          answer: 0,
          explain:
            "JRE — среда выполнения для готовых программ, а JDK — комплект разработчика: JRE плюс компилятор и инструменты.",
          hints: [
            "Для запуска готовой программы достаточно JRE.",
            "Компилятор javac входит в комплект разработчика."
          ],
          narrow: 1
        }
      },
      {
        id: "static-typing",
        block: "static-typing",
        check: {
          type: "choice",
          prompt: "Какая строка не скомпилируется из-за статической типизации?",
          options: [
            "int age = 25; age = 30;",
            "int age = 25; age = \"тридцать\";",
            "String name = \"Ann\"; name = \"Bob\";"
          ],
          answer: 1,
          explain:
            "Тип переменной age — int, он известен на этапе компиляции. Присвоить строку нельзя, компилятор это поймает.",
          hints: [
            "Смотри на тип в объявлении переменной.",
            "Строка не станет числом сама по себе."
          ],
          narrow: 0
        }
      },
      {
        id: "strong-typing",
        block: "strong-typing",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code:
            "class Main {\n    public static void main(String[] args) {\n        System.out.println(\"5\" + 5);\n    }\n}",
          options: ["55", "10", "Ошибка компиляции"],
          answer: 0,
          explain:
            "Когда один операнд — строка, Java выполняет конкатенацию: число 5 превращается в текст. Строгая типизация не запрещает строковое сложение.",
          hints: [
            "Один из операндов — строка.",
            "Оператор + со строкой склеивает, а не складывает."
          ],
          narrow: 1
        }
      },
      {
        id: "memory-safety",
        block: "memory-safety",
        check: {
          type: "choice",
          prompt: "Кто освобождает память объектов в Java?",
          options: [
            "Сборщик мусора JVM — по достижимости ссылок",
            "Программист вызовом free()",
            "Операционная система при завершении программы"
          ],
          answer: 0,
          explain:
            "JVM сама отслеживает ссылки и освобождает память недостижимых объектов. Вручную, как в C, память не освобождают.",
          hints: [
            "В Java нет функции free().",
            "JVM проверяет, есть ли ещё ссылки на объект."
          ],
          narrow: 1
        }
      },
      {
        id: "java-styles",
        block: "java-styles",
        check: null,
        role: "reference",
        reason:
          "Обзорный блок про стили: код в конспекте корректен, отдельная проверка дублировала бы его"
      }
    ]
  },
  2: {
    v: 1,
    cards: [
      {
        id: "variable-cell",
        block: "variable-cell",
        check: {
          type: "choice",
          prompt: "Что такое переменная?",
          options: [
            "Именованная область памяти для хранения данных",
            "Тип, который задаёт размер и диапазон значения",
            "Место на диске, где хранится программа",
            "Значение, которое хранится только в регистре процессора"
          ],
          answer: 0,
          explain:
            "Переменная — именованная область памяти; при объявлении под неё выделяют место, а при присваивании записывают значение.",
          hints: [
            "Она нужна, чтобы сохранить значение и позже к нему обратиться.",
            "У неё есть имя и место в памяти; это не тип и не команда."
          ],
          narrow: 1
        }
      },
      {
        id: "binary-data",
        block: "binary-data",
        check: {
          type: "choice",
          prompt: "Как данные хранятся в памяти компьютера?",
          options: [
            "В виде чисел в двоичной системе",
            "Только в виде текста",
            "В виде изображений и звука без преобразования",
            "В виде десятичных дробей"
          ],
          answer: 0,
          explain:
            "Любые данные — числа, текст, изображения, звук — в памяти представлены числами в двоичной системе из нулей и единиц.",
          hints: [
            "Память работает с числами, а не с готовыми картинками.",
            "Даже изображение и звук в памяти сначала становятся числами."
          ],
          narrow: 1
        }
      },
      {
        id: "declaration-init",
        block: "declaration-init",
        check: {
          type: "bug",
          prompt: "В какой строке ошибка компиляции?",
          code:
            "class Main {\n    public static void main(String[] args) {\n        int count;\n        System.out.println(count);\n    }\n}",
          answer: 4,
          explain:
            "Строка 4: count объявлен, но не инициализирован. Локальную переменную нужно задать до первого чтения.",
          hints: [
            "Ошибка там, где переменную читают.",
            "Объявление выделило память, но значение в неё не записали."
          ],
          narrow: [3, 4, 5]
        }
      },
      {
        id: "integer-types",
        block: "integer-types",
        check: {
          type: "gap",
          prompt: "Какой суффикс нужен, чтобы литерал поместился в long?",
          code:
            "class Main {\n    public static void main(String[] args) {\n        long views = 9_000_000_000{{}};\n    }\n}",
          options: ["L", "f", "d"],
          answer: 0,
          explain:
            "Литерал 9_000_000_000 не помещается в int; суффикс L делает его long. С f или d тип будет float/double, и присваивание long не скомпилируется.",
          hints: [
            "По умолчанию целый литерал имеет тип int.",
            "Какой суффикс помечает целый литерал, который не влезает в int?"
          ],
          narrow: 2
        }
      },
      {
        id: "float-types",
        block: "float-types",
        check: {
          type: "choice",
          prompt: "Какой тип обычно предпочитают для дробных чисел в Java?",
          options: [
            "double — шире диапазон и выше точность",
            "float — он точнее double",
            "float — 8 байт, поэтому точнее",
            "int — 4 байта, хранит дробную часть"
          ],
          answer: 0,
          explain:
            "float занимает 4 байта, double — 8. double обычно предпочтительнее из-за более широкого диапазона и точности; литералы помечают f и d.",
          hints: [
            "Сравни 4 и 8 байт по точности.",
            "Для дробных чисел важнее диапазон и точность, а не экономия памяти."
          ],
          narrow: 1
        }
      },
      {
        id: "char-boolean",
        block: "char-boolean",
        check: {
          type: "choice",
          prompt: "Что хранит char и сколько он занимает?",
          options: [
            "Один символ, 2 байта",
            "Строку любой длины, 4 байта",
            "Только true или false, 1 байт",
            "Одно число, 8 байт"
          ],
          answer: 0,
          explain:
            "char занимает 2 байта и хранит один символ в диапазоне 0…65535. boolean принимает только true или false, а его размер зависит от JVM.",
          hints: [
            "Строка — это не char; char — отдельный примитив.",
            "Размер char меньше, чем у int, и фиксирован."
          ],
          narrow: 1
        }
      },
      {
        id: "type-behavior",
        block: "type-behavior",
        check: null,
        role: "reference",
        reason:
          "Итоговая связка о роли типа: проверка дублировала бы предыдущие карточки"
      }
    ]
  },
  3: {
    v: 1,
    cards: [
      {
        id: "class-template",
        block: "class-template",
        check: {
          type: "choice",
          prompt: "Что такое объект в Java?",
          options: [
            "Экземпляр класса, созданный по его шаблону",
            "Файл, в котором объявлен класс",
            "Файл с методом main",
            "Копия файла класса на диске"
          ],
          answer: 0,
          explain:
            "Класс описывает данные и действия, а объект — его экземпляр, созданный по этому шаблону.",
          hints: [
            "Класс — это шаблон, а вопрос про то, что по нему создают.",
            "Объект — не файл и не метод; он существует в памяти."
          ],
          narrow: 1
        }
      },
      {
        id: "files-names",
        block: "files-names",
        check: {
          type: "choice",
          prompt: "Как должен называться файл с классом BankAccount?",
          options: ["BankAccount.java", "bank_account.java", "BankAccount.txt", "BankAccount.class"],
          answer: 0,
          explain:
            "Класс хранят в файле .java, и имя файла должно совпадать с именем класса; классы пишут в PascalCase.",
          hints: [
            "Имя класса и файла совпадают",
            "Расширение исходника — не .class"
          ],
          narrow: 1
        }
      },
      {
        id: "scope",
        block: "scope",
        check: {
          type: "bug",
          prompt: "В какой строке ошибка компиляции?",
          code:
            "class Main {\n    public static void main(String[] args) {\n        {\n            int next = 1;\n        }\n        System.out.println(next);\n    }\n}",
          answer: 6,
          explain:
            "Строка 6: next объявлен внутри блока строк 3–5 и вне его не виден; компилятор не находит переменную.",
          hints: [
            "Ошибка там, где переменную читают вне блока.",
            "Переменная живёт только внутри фигурных скобок, где объявлена."
          ],
          narrow: [4, 5, 6]
        }
      },
      {
        id: "class-fields",
        block: "class-fields",
        check: {
          type: "gap",
          prompt: "Какое значение можно присвоить полю age типа int?",
          code:
            "class Main {\n    String name;\n    int age = {{}};\n    public static void main(String[] args) {\n        System.out.println(new Main().age);\n    }\n}",
          options: ["20", "\"20\"", "20.0"],
          answer: 0,
          explain:
            "Поле age имеет тип int, поэтому подходит целое 20. Строка \"20\" и дробь 20.0 не преобразуются в int без явного приведения.",
          hints: [
            "Поле объявлено как int.",
            "Проверь, какой литерал даёт int без приведения типа"
          ],
          narrow: 2
        }
      },
      {
        id: "methods",
        block: "methods",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code:
            "class Main {\n    static int sum(int a, int b) { return a + b; }\n    public static void main(String[] args) {\n        System.out.println(Main.sum(5, 3));\n    }\n}",
          options: ["8", "53", "Ошибка компиляции"],
          answer: 0,
          explain:
            "Метод sum возвращает a + b; 5 + 3 = 8, println выводит результат.",
          hints: [
            "sum возвращает сумму аргументов; println печатает результат",
            "return отдаёт сумму; вывод — число, а не текст."
          ],
          narrow: 1
        }
      },
      {
        id: "main-method",
        block: "main-method",
        check: {
          type: "choice",
          prompt: "Какая сигнатура main позволит JVM запустить программу?",
          options: [
            "public static void main(String[] args)",
            "public void main(String[] args)",
            "static void main(String args)",
            "public static int main(String[] args)"
          ],
          answer: 0,
          explain:
            "JVM ищет public static void main(String[] args): public — доступ, static — без объекта, void — без возврата.",
          hints: [
            "JVM вызывает без объекта и не ждёт возврата.",
            "Сверь сигнатуру с тем, как JVM ищет точку входа."
          ],
          narrow: 1
        }
      },
      {
        id: "method-calls",
        block: "method-calls",
        check: {
          type: "bug",
          prompt: "В какой строке ошибка компиляции?",
          code:
            "class Main {\n    int sum(int a, int b) { return a + b; }\n    public static void main(String[] args) {\n        System.out.println(sum(5, 3));\n    }\n}",
          answer: 4,
          explain:
            "Строка 4: sum — обычный метод, его нельзя вызвать из static без объекта. Нужно new Main().sum(5, 3) или сделать sum static.",
          hints: [
            "Ошибка там, где вызывают обычный метод.",
            "В static-методе нет this; обычный метод требует объект."
          ],
          narrow: [2, 3, 4]
        }
      },
      {
        id: "variable-lifetime",
        block: "variable-lifetime",
        check: null,
        role: "reference",
        reason:
          "Итоговый блок о времени жизни и сборке мусора: справочная связка, проверка дублировала бы область видимости"
      }
    ]
  },
  4: {
    v: 1,
    cards: [
      {
        id: "objects-class",
        block: "objects-class",
        check: {
          type: "choice",
          prompt: "Что такое объект?",
          options: [
            "Экземпляр класса, созданный в памяти",
            "Шаблон, который описывает поля и методы",
            "Файл с исходным кодом класса",
            "Набор конструкторов класса"
          ],
          answer: 0,
          explain:
            "Класс — шаблон, а объект — конкретный экземпляр, созданный по нему; он хранит собственные значения полей.",
          hints: [
            "Класс — шаблон, объект — то, что создано по шаблону.",
            "Объект хранит свои значения полей, а не является файлом."
          ],
          narrow: 1
        }
      },
      {
        id: "objects-new",
        block: "objects-new",
        check: {
          type: "gap",
          prompt: "Чем создать объект вместо пропуска?",
          code:
            "class Main {\n    Main(int age) { }\n    public static void main(String[] args) {\n        Main petya = {{}} Main(18);\n    }\n}",
          options: ["new", "this", "static"],
          answer: 0,
          explain:
            "new выделяет память под поля и вызывает конструктор; без new объект не появится.",
          hints: [
            "Без этого слова объект не появится.",
            "Без этого слова объект не создаётся, хотя класс объявлен."
          ],
          narrow: 1
        }
      },
      {
        id: "object-reference",
        block: "object-reference",
        check: {
          type: "choice",
          prompt: "Что хранит переменная класса (ссылочного типа)?",
          options: [
            "Ссылку на объект в памяти",
            "Сам объект целиком в переменной",
            "Копию полей объекта",
            "Только имя класса"
          ],
          answer: 0,
          explain:
            "Переменная класса хранит ссылку на область памяти, где лежит объект; две переменные могут указывать на один объект.",
          hints: [
            "Сравни с примитивом: там значение лежит прямо в переменной.",
            "Для объекта переменная хранит адрес, а не его поля."
          ],
          narrow: 1
        }
      },
      {
        id: "objects-defaults",
        block: "objects-defaults",
        check: null,
        role: "reference",
        reason:
          "Справочная таблица значений по умолчанию: проверка дублировала бы конструктор"
      },
      {
        id: "objects-default-constructor",
        block: "objects-default-constructor",
        check: {
          type: "bug",
          prompt: "В какой строке ошибка компиляции?",
          code:
            "class Main {\n    Main(int x) { }\n    public static void main(String[] args) {\n        new Main();\n    } }",
          answer: 4,
          explain:
            "Строка 4: собственный конструктор Main(int) отменил автоматический, а new Main() ищет конструктор без аргументов.",
          hints: [
            "Собственный конструктор отменяет автоматический.",
            "Проверь, есть ли конструктор без аргументов."
          ],
          narrow: [2, 3, 4]
        }
      },
      {
        id: "objects-constructor",
        block: "objects-constructor",
        check: {
          type: "gap",
          prompt: "Чем заполнить поле age в конструкторе?",
          code:
            "class Main {\n    int age;\n    Main(int someAge) { {{}} = someAge; }\n    public static void main(String[] args) {\n        System.out.println(new Main(7).age);\n    }\n}",
          options: ["this.age", "someAge", "this"],
          answer: 0,
          explain:
            "В конструкторе параметр someAge и поле age — разные имена; поле текущего объекта задают через this.age. someAge = someAge компилируется, но это самоприсваивание параметра — поле остаётся 0.",
          hints: [
            "Поле принадлежит объекту, а параметр — только аргумент.",
            "Обратись к полю текущего объекта; имя параметра не подходит."
          ],
          narrow: 1
        }
      },
      {
        id: "objects-this",
        block: "objects-this",
        check: {
          type: "gap",
          prompt: "Какое слово обращается к полю текущего объекта?",
          code:
            "class Main {\n    int age;\n    Main(int age) { {{}}.age = age; }\n    public static void main(String[] args) {\n        System.out.println(new Main(7).age);\n    }\n}",
          options: ["this", "super", "new"],
          answer: 0,
          explain:
            "Параметр age перекрывает поле; this.age означает поле текущего объекта, а age — параметр.",
          hints: [
            "Параметр и поле называются одинаково.",
            "Нужно явно указать текущий объект, а не родителя."
          ],
          narrow: 1
        }
      },
      {
        id: "objects-overload",
        block: "objects-overload",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code:
            "class Main {\n    Main() { System.out.println(\"A\"); }\n    Main(int x) { System.out.println(\"B\"); }\n    public static void main(String[] args) {\n        new Main(5);\n    }\n}",
          options: ["B", "A", "AB"],
          answer: 0,
          explain:
            "Java выбирает конструктор по типам аргументов; new Main(5) вызывает Main(int) и печатает B.",
          hints: [
            "Java выбирает конструктор по количеству и типам аргументов.",
            "Выбор идёт по типам аргументов, а не по порядку объявления."
          ],
          narrow: 1
        }
      },
      {
        id: "objects-getters",
        block: "objects-getters",
        check: {
          type: "gap",
          prompt: "Что вернуть из геттера, чтобы он отдал возраст?",
          code:
            "class Main {\n    int age = 7;\n    int getAge() { return {{}}; }\n    public static void main(String[] args) {\n        System.out.println(new Main().getAge());\n    }\n}",
          options: ["age", "this", "new"],
          answer: 0,
          explain:
            "Геттер возвращает значение поля age; this — объект, его нельзя вернуть из int-метода.",
          hints: [
            "Метод возвращает int, а не объект.",
            "Метод возвращает int; подумай, что именно хранит возраст."
          ],
          narrow: 1
        }
      },
      {
        id: "objects-setters",
        block: "objects-setters",
        check: {
          type: "bug",
          prompt: "В какой строке ошибка компиляции?",
          code:
            "class Person { private int age; }\nclass Main {\n    public static void main(String[] args) {\n        new Person().age = 5;\n    } }",
          answer: 4,
          explain:
            "Строка 4: age объявлен private в Person; снаружи класса поле меняют через сеттер.",
          hints: [
            "Поле закрыто модификатором доступа.",
            "Снаружи класса private-поле недоступно."
          ],
          narrow: [2, 3, 4]
        }
      },
      {
        id: "objects-check",
        block: "objects-check",
        check: {
          type: "gap",
          prompt: "Какое условие пропустит ноль и положительные значения?",
          code:
            "class Main {\n    int age = 3;\n    void setAge(int age) { if ({{}}) this.age = age; }\n    public static void main(String[] args) {\n        Main m = new Main(); m.setAge(0); System.out.println(m.age);\n    }\n}",
          options: ["age >= 0", "age > 0", "age != 0"],
          answer: 0,
          explain:
            "Условие age >= 0 пропускает ноль и положительные значения; age > 0 отклоняет ноль, age != 0 пропускает отрицательные.",
          hints: [
            "Ноль — допустимый возраст.",
            "Сравни поведение при 0 и при −1."
          ],
          narrow: 1
        }
      },
      {
        id: "objects-work",
        block: "objects-work",
        check: null,
        role: "reference",
        reason:
          "Итоговый пример работы с объектом: справочная связка, проверка дублировала бы геттеры и сеттеры"
      }
    ]
  },
  5: {
    v: 1,
    cards: [
      {
        id: "static-intro",
        block: "static-intro",
        check: {
          type: "choice",
          prompt: "На какой вопрос отвечает static?",
          options: [
            "Кому принадлежит элемент: классу или объекту",
            "Кто видит элемент: другие классы или нет",
            "Можно ли менять значение после инициализации",
            "В каком файле хранится класс"
          ],
          answer: 0,
          explain:
            "static отвечает за принадлежность классу; final — за неизменяемость, модификатор доступа — за видимость.",
          hints: [
            "Речь о принадлежности, а не о видимости и не об изменяемости.",
            "static-элемент существует один на класс."
          ],
          narrow: 1
        }
      },
      {
        id: "static-field",
        block: "static-field",
        check: {
          type: "bug",
          prompt: "В какой строке ошибка компиляции?",
          code:
            "class Main {\n    int count = 0;\n    public static void main(String[] args) {\n        new Main().count++; System.out.println(count);\n    } }",
          answer: 4,
          explain:
            "Строка 4: count — обычное поле объекта; из static-метода к нему нельзя обратиться без объекта.",
          hints: [
            "Обычное поле принадлежит объекту, а main — static.",
            "В static-контексте нет this и объекта."
          ],
          narrow: [2, 3, 4]
        }
      },
      {
        id: "static-counter",
        block: "static-counter",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code:
            "class Main {\n    static int count;\n    Main() { count++; }\n    public static void main(String[] args) {\n        new Main(); new Main(); System.out.println(count);\n    }\n}",
          options: ["2", "1", "0"],
          answer: 0,
          explain:
            "static-поле одно на класс; каждый конструктор увеличивает count, после двух new — 2.",
          hints: [
            "static-поле общее для всех объектов.",
            "static-поле одно на класс; посчитай вызовы конструктора."
          ],
          narrow: 1
        }
      },
      {
        id: "static-method",
        block: "static-method",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code:
            "class Main {\n    static int sum(int a, int b) { return a + b; }\n    public static void main(String[] args) {\n        System.out.println(Main.sum(4, 6));\n    }\n}",
          options: ["10", "46", "Ошибка компиляции"],
          answer: 0,
          explain:
            "Статический метод вызывают по имени класса; sum(4, 6) возвращает 10.",
          hints: [
            "sum возвращает результат; вызов идёт через класс.",
            "Вызов идёт через имя класса, объект не нужен."
          ],
          narrow: 1
        }
      },
      {
        id: "static-block",
        block: "static-block",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code:
            "class Main {\n    static int count;\n    static { count = 3; }\n    public static void main(String[] args) {\n        System.out.println(count);\n    }\n}",
          options: ["3", "0", "Ошибка компиляции"],
          answer: 0,
          explain:
            "static-блок выполняется при загрузке класса и задаёт count = 3 до main.",
          hints: [
            "static-блок выполняется раньше main.",
            "Он выполняется один раз при загрузке класса и задаёт значение."
          ],
          narrow: 1
        }
      },
      {
        id: "static-nested",
        block: "static-nested",
        check: {
          type: "gap",
          prompt: "Как обратиться к value вложенного static-класса?",
          code:
            "class Outer {\n    static class Nested { static int value = 7; }\n}\nclass Main {\n    public static void main(String[] args) {\n        System.out.println({{}});\n    }\n}",
          options: ["Outer.Nested.value", "new Outer().Nested.value", "Outer.Nested().value"],
          answer: 0,
          explain:
            "К static-полю вложенного static-класса обращаются через имена классов: Outer.Nested.value.",
          hints: [
            "Вложенный класс объявлен static, объект Outer не нужен.",
            "Вложенный static-класс не требует объекта Outer; к value ведёт путь из имён классов."
          ],
          narrow: 1
        }
      },
      {
        id: "static-limits",
        block: "static-limits",
        check: null,
        role: "reference",
        reason:
          "Сводка ограничений static: справочная связка, проверка дублировала бы static-метод"
      },
      {
        id: "final-variable",
        block: "final-variable",
        check: {
          type: "bug",
          prompt: "В какой строке ошибка компиляции?",
          code:
            "class Main {\n    final int x = 10;\n    public static void main(String[] args) {\n        new Main().x = 20;\n    } }",
          answer: 4,
          explain:
            "Строка 4: поле x объявлено final, повторное присваивание после инициализации запрещено.",
          hints: [
            "final запрещает менять значение после инициализации.",
            "Ошибку поймает компилятор при присваивании."
          ],
          narrow: [2, 3, 4]
        }
      },
      {
        id: "final-method",
        block: "final-method",
        check: {
          type: "bug",
          prompt: "В какой строке ошибка компиляции?",
          code:
            "class Parent {\n    final void show() { }\n}\nclass Child extends Parent {\n    void show() { } }",
          answer: 5,
          explain:
            "Строка 5: show() в Parent объявлен final, поэтому Child не может его переопределить.",
          hints: [
            "final-метод нельзя переопределять в наследнике.",
            "Ошибка там, где наследник объявляет свой show."
          ],
          narrow: [3, 4, 5]
        }
      },
      {
        id: "access-modifiers",
        block: "access-modifiers",
        check: {
          type: "bug",
          prompt: "В какой строке ошибка компиляции?",
          code:
            "class Secret { private int x = 1; }\nclass Main {\n    public static void main(String[] args) {\n        new Secret().x = 2;\n    } }",
          answer: 4,
          explain:
            "Строка 4: x объявлен private в Secret; снаружи класса поле доступно только через метод.",
          hints: [
            "private закрывает поле от других классов.",
            "Обращаться к x напрямую из Main нельзя."
          ],
          narrow: [2, 3, 4]
        }
      },
      {
        id: "modifiers-choice",
        block: "modifiers-choice",
        check: null,
        role: "reference",
        reason:
          "Итоговая памятка по выбору модификатора: справочная, проверка дублировала бы предыдущие карточки"
      }
    ]
  },
  6: {
    v: 1,
    cards: [
      {
        id: "conditions-intro",
        block: "conditions-intro",
        check: {
          type: "choice",
          prompt: "Что даёт условие в if и while?",
          options: [
            "Значение true или false",
            "Текст сообщения, которое выведет программа",
            "Количество повторений тела цикла",
            "Номер строки, где начинается блок"
          ],
          answer: 0,
          explain: "Условие — выражение, которое проверяется на истинность и даёт true или false. От него зависит, выполнится ли блок кода.",
          hints: [
            "Условие — это выражение, а не готовый вывод программы.",
            "Вспомни, какое значение получает if после сравнения чисел."
          ],
          narrow: 1,
        }
      },
      {
        id: "if-else",
        block: "if-else",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code: "class Main {\n    public static void main(String[] args) {\n        int age = 16;\n        if (age >= 18) System.out.println(\"Совершеннолетний\");\n        else System.out.println(\"Несовершеннолетний\");\n    }\n}",
          options: [
            "Несовершеннолетний",
            "Совершеннолетний",
            "Ошибка компиляции"
          ],
          answer: 0,
          explain: "age = 16, условие age >= 18 ложно, поэтому выполняется ветка else и печатается «Несовершеннолетний».",
          hints: [
            "Сравни значение age с порогом 18.",
            "Если условие ложно, выполняется блок else."
          ],
          narrow: 1,
        }
      },
      {
        id: "else-if",
        block: "else-if",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code: "class Main {\n    public static void main(String[] args) {\n        int score = 82;\n        if (score >= 90) System.out.println(\"Отлично\");\n        else if (score >= 75) System.out.println(\"Хорошо\");\n    }\n}",
          options: [
            "Хорошо",
            "Отлично",
            "Нужно повторить",
            "Ошибка компиляции"
          ],
          answer: 0,
          explain: "82 меньше 90, поэтому ветка «Отлично» не выполняется. Условие else if (82 >= 75) истинно, печатается «Хорошо».",
          hints: [
            "Сначала проверь первое условие score >= 90.",
            "82 не проходит порог 90, но проходит порог 75."
          ],
          narrow: 1,
        }
      },
      {
        id: "nested-if",
        block: "nested-if",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code: "class Main {\n    public static void main(String[] args) {\n        int number = 10;\n        if (number > 0)\n            if (number % 2 == 0) System.out.println(\"Число положительное и чётное.\");\n    }\n}",
          options: [
            "Число положительное и чётное.",
            "Число положительное, но нечётное.",
            "Ничего не выводится",
            "Ошибка компиляции"
          ],
          answer: 0,
          explain: "Внешний if проверяет 10 > 0, внутренний — 10 % 2 == 0. Оба условия истинны, поэтому печатается строка про положительное чётное.",
          hints: [
            "Сначала проверь внешнее условие, потом внутреннее.",
            "Для числа 10 оба условия истинны."
          ],
          narrow: 1,
        }
      },
      {
        id: "conditions-logic",
        block: "conditions-logic",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code: "class Main {\n    public static void main(String[] args) {\n        int age = 20;\n        boolean adult = age >= 18 && age < 65;\n        System.out.println(adult);\n    }\n}",
          options: [
            "true",
            "false",
            "0",
            "Ошибка компиляции"
          ],
          answer: 0,
          explain: "age = 20: age >= 18 истинно и age < 65 истинно, поэтому оператор && даёт true.",
          hints: [
            "Проверь оба условия через &&.",
            "20 больше 18 и меньше 65."
          ],
          narrow: 1,
        }
      },
      {
        id: "ternary",
        block: "ternary",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code: "class Main {\n    public static void main(String[] args) {\n        int age = 20;\n        String result = (age >= 18) ? \"Совершеннолетний\" : \"Несовершеннолетний\";\n        System.out.println(result);\n    }\n}",
          options: [
            "Совершеннолетний",
            "Несовершеннолетний",
            "20",
            "Ошибка компиляции"
          ],
          answer: 0,
          explain: "age = 20, условие age >= 18 истинно, поэтому тернарный оператор выбирает первое значение — «Совершеннолетний».",
          hints: [
            "Проверь, истинно ли age >= 18.",
            "Тернарный оператор возвращает одно из двух значений, а не число."
          ],
          narrow: 1,
        }
      },
      {
        id: "switch",
        block: "switch",
        check: {
          type: "choice",
          prompt: "Какая ветка switch выполнится, если ни один case не совпал?",
          options: [
            "default",
            "Первый case",
            "Последний case",
            "Ошибка компиляции"
          ],
          answer: 0,
          explain: "Ветка default выполняется, когда значение выражения не совпало ни с одним case; она необязательна, но закрывает такой случай.",
          hints: [
            "Ищи ветку, которая не привязана к конкретному значению.",
            "Она страхует switch от несовпавших вариантов."
          ],
          narrow: 1,
        }
      },
      {
        id: "switch-break",
        block: "switch-break",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code: "class Main {\n    public static void main(String[] args) {\n        int day = 2;\n        switch (day) { case 1: System.out.println(\"Понедельник\"); case 2: System.out.println(\"Вторник\");\n            case 3: System.out.println(\"Среда\"); }\n    }\n}",
          options: [
            "Вторник Среда",
            "Только Вторник",
            "Понедельник Вторник Среда",
            "Ничего не выводится"
          ],
          answer: 0,
          explain: "Совпал case 2, но break нет: выполнение проваливается в case 3 и печатает ещё «Среда». Вывод — «Вторник» и «Среда».",
          hints: [
            "Подумай, что будет после печати «Вторник».",
            "Без break switch продолжает выполнять следующие case."
          ],
          narrow: 1,
        }
      },
      {
        id: "for-loop",
        block: "for-loop",
        check: {
          type: "gap",
          prompt: "Что вписать вместо {{}}, чтобы вывелись числа 0, 1, 2, 3, 4?",
          code: "class Main {\n    public static void main(String[] args) {\n        for (int i = 0; i < 5; {{}}) System.out.println(i);\n    }\n}",
          options: [
            "i++",
            "i--",
            "i += 2"
          ],
          answer: 0,
          explain: "i++ увеличивает счётчик на 1 после каждой итерации; при условии i < 5 печатаются 0, 1, 2, 3, 4.",
          hints: [
            "Нужно увеличивать i на единицу.",
            "Условие i < 5 требует движения от 0 к 5."
          ],
          narrow: 1,
        }
      },
      {
        id: "while-loop",
        block: "while-loop",
        check: {
          type: "gap",
          prompt: "Что вписать вместо {{}}, чтобы цикл вывел 0, 1, 2, 3, 4?",
          code: "class Main {\n    public static void main(String[] args) {\n        int i = 0;\n        while ({{}}) System.out.println(i++);\n    }\n}",
          options: [
            "i < 5",
            "i <= 5",
            "i > 5"
          ],
          answer: 0,
          explain: "При i < 5 тело выполняется для 0, 1, 2, 3, 4; i++ печатает значение и увеличивает счётчик.",
          hints: [
            "Счётчик начинается с 0 и должен дойти до 4.",
            "При i <= 5 напечаталось бы и 5."
          ],
          narrow: 1,
        }
      },
      {
        id: "do-while",
        block: "do-while",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code: "class Main {\n    public static void main(String[] args) {\n        int i = 0;\n        do { System.out.println(i); i++; } while (i < 3);\n    }\n}",
          options: [
            "0 1 2",
            "0 1 2 3",
            "1 2 3"
          ],
          answer: 0,
          explain: "do-while сначала печатает i и увеличивает его, затем проверяет i < 3. Печатаются 0, 1, 2.",
          hints: [
            "Тело выполняется до проверки условия.",
            "После i = 2 счётчик станет 3, и цикл остановится."
          ],
          narrow: 1,
        }
      },
      {
        id: "break-continue",
        block: "break-continue",
        check: {
          type: "bug",
          prompt: "В какой строке ошибка компиляции?",
          code: "class Main {\n    public static void main(String[] args) {\n        int i = 0;\n        continue;\n    }\n}",
          answer: 4,
          explain: "Строка 4: continue вне цикла. Эта команда работает только внутри цикла и переводит к следующей итерации.",
          hints: [
            "continue можно использовать только внутри цикла.",
            "Проверь, есть ли вокруг строки 4 цикл."
          ],
          narrow: [2, 3, 4],
        }
      },
      {
        id: "nested-loops",
        block: "nested-loops",
        check: {
          type: "output",
          prompt: "Что выведет код?",
          code: "class Main {\n    public static void main(String[] args) {\n        for (int i = 1; i <= 2; i++)\n            for (int j = 1; j <= 2; j++) System.out.println(i + j);\n    }\n}",
          options: [
            "2 3 3 4",
            "1 2 2 4",
            "2 3 4 5"
          ],
          answer: 0,
          explain: "Для i = 1 внутренний цикл печатает 1+1=2 и 1+2=3, для i = 2 — 3 и 4. Итого 2, 3, 3, 4.",
          hints: [
            "Для каждого i внутренний цикл заново проходит j = 1 и 2.",
            "Сложи i и j для пар (1,1), (1,2), (2,1), (2,2)."
          ],
          narrow: 1,
        }
      },
      {
        id: "iteration",
        block: "iteration",
        check: {
          type: "choice",
          prompt: "Что такое итерация цикла?",
          options: [
            "Однократное выполнение тела цикла",
            "Проверка условия перед началом цикла",
            "Обновление счётчика в заголовке for",
            "Выход из цикла по команде break"
          ],
          answer: 0,
          explain: "Итерация — один проход цикла с выполнением тела. Цикл for с пятью повторениями проходит пять итераций.",
          hints: [
            "Это один проход по телу цикла.",
            "Пять повторений — пять итераций."
          ],
          narrow: 1,
        }
      },
      {
        id: "block-scope",
        block: "block-scope",
        check: {
          type: "bug",
          prompt: "В какой строке код не скомпилируется?",
          code: "class Main {\n    public static void main(String[] args) {\n        for (int i = 0; i < 3; i++) { }\n        System.out.println(i);\n    }\n}",
          answer: 4,
          explain: "Строка 4: переменная i объявлена в заголовке for и видна только внутри цикла, поэтому после цикла она недоступна.",
          hints: [
            "Вспомни, где объявлена переменная i.",
            "Переменная из заголовка for существует только внутри цикла."
          ],
          narrow: [2, 3, 4],
        }
      }
    ]
  }
};

/* Плоский список id для санитайза прогресса: неизвестные id выбрасываются. */
export const allTheoryCardIds = () =>
  Object.values(THEORY).flatMap((deck) =>
    Array.isArray(deck && deck.cards) ? deck.cards.map((card) => card.id) : []
  );

export const theoryDeck = (lectureId) => {
  const deck = THEORY[Number(lectureId)];
  return deck && Array.isArray(deck.cards) ? deck : null;
};
