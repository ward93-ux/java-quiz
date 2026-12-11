/* Контент «Теории как мини-игры» (#126, v1).
   Карточка — один блок LECTURES[lectureId].summary по стабильному id.
   Текст, heading и code блока здесь не дублируются: источник — lectures.js.
   Наличие THEORY[lecture] — флаг выкатки: лекция без записи живёт старым
   конспектом. В v1 контент есть у лекций 0–3 (человеческие 1–4). */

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
