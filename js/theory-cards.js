/* Контент «Теории как мини-игры» (#126, v1).
   Карточка — один блок LECTURES[lectureId].summary по стабильному id.
   Текст, heading и code блока здесь не дублируются: источник — lectures.js.
   Наличие THEORY[lecture] — флаг выкатки: лекция без записи живёт старым
   конспектом. В v1 контент есть только у лекции 1. */

export const THEORY_VERSION = 1;

export const THEORY = {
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
