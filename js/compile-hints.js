/* Человеческий перевод ошибок javac.
   Компилятор всегда отвечает по-английски и с именем файла провайдера
   (prog.java у Wandbox, Main.java у остальных). Приводим к одному виду
   и переводим самые частые сообщения; оригинал всегда показываем целиком. */

const RULES = [
  {
    test: /reached end of file while parsing/i,
    say: () => "Программа обрывается на конце файла: не хватает закрывающей скобки `}`.",
  },
  {
    test: /class\s+(\w+)\s+is public,\s*should be declared in a file named/i,
    say: () => "Публичный класс должен называться так же, как файл: `Main`.",
  },
  {
    test: /unclosed string literal/i,
    say: () => "Не закрыта кавычка в строке.",
  },
  {
    test: /unclosed comment/i,
    say: () => "Не закрыт комментарий `/* … */`.",
  },
  {
    test: /(^|\n).*error:\s*';'\s*expected/i,
    say: () => "Не хватает точки с запятой — скорее всего в строке выше.",
  },
  {
    test: /not a statement/i,
    say: () => "Это не команда: в строке лишние символы или забыт вызов метода.",
  },
  {
    test: /cannot find symbol/i,
    say: () => "Неизвестное имя: проверь переменную, метод или его видимость.",
  },
  {
    test: /incompatible types?/i,
    say: () => "Несовместимые типы: значение одного типа нельзя положить в другой.",
  },
  {
    test: /possible lossy conversion/i,
    say: () => "Потеря точности при преобразовании типов — нужен явный приведённый тип.",
  },
  {
    test: /illegal start of expression/i,
    say: () => "Выражение начинается не там: проверь скобки и точку с запятой выше.",
  },
  {
    test: /missing return statement/i,
    say: () => "Не хватает `return` — метод должен что-то вернуть.",
  },
  {
    test: /duplicate class|is already defined/i,
    say: () => "Класс или переменная уже объявлены — смени имя.",
  },
  {
    test: /non-static (method|variable).*cannot be referenced/i,
    say: () => "Обращение к обычному методу или полю без объекта: нужен объект либо `static`.",
  },
  {
    test: /variable\s+\w+\s+might not have been initialized/i,
    say: () => "Переменная не инициализирована — задай значение до использования.",
  },
  {
    test: /cannot be applied to given types|no suitable method found/i,
    say: () => "Метод вызван с неподходящими аргументами: проверь типы и количество.",
  },
  {
    test: /invalid method declaration;\s*return type required/i,
    say: () => "У метода не указан тип возвращаемого значения.",
  },
  {
    test: /'else' without 'if'|orphaned (if|else)/i,
    say: () => "`else` без `if` — проверь парность блоков.",
  },
  {
    test: /(^|\n).*error:\s*'}' expected/i,
    say: () => "Не хватает закрывающей скобки `}`.",
  },
  {
    test: /(^|\n).*error:\s*'\(' expected|'\)' expected/i,
    say: () => "Проблема со скобками: проверь пары `(` и `)`.",
  },
  {
    test: /cannot access|has private access/i,
    say: () => "Закрытое поле или метод: обратиться к нему снаружи нельзя.",
  },
  {
    test: /unreachable statement/i,
    say: () => "Этот код никогда не выполнится: он после `return` или `break`.",
  },
  {
    test: /array (index )?out of bounds/i,
    say: () => "Индекс за пределами массива.",
  },
];

/* Wandbox компилирует код как prog.java — пользователю это ничего не говорит. */
export const normalizeCompileOutput = (raw) =>
  String(raw || "").replace(/\bprog\.java\b/g, "Main.java");

export const compileLine = (raw) => {
  const match = /Main\.java:(\d+)/.exec(normalizeCompileOutput(raw));
  return match ? Number(match[1]) : null;
};

export const humanizeCompileError = (raw) => {
  const original = normalizeCompileOutput(raw).trim();
  const line = compileLine(original);

  if (!original) {
    return { text: "Компилятор не принял код, но не объяснил причину.", line, original: "" };
  }

  for (const rule of RULES) {
    const match = rule.test.exec(original);
    if (match) return { text: rule.say(match), line, original };
  }

  return {
    text: "Компилятор не принял код. Открой оригинал ниже — там точная причина.",
    line,
    original,
  };
};
