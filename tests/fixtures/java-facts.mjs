/* Неисполняемая страховка формы показательных bug-сниппетов.
   Java-факты (вывод, номер строки ошибки) здесь больше не хранятся:
   их проверяет tools/verify-code-content.mjs компилятором/запуском (#138).
   Осталась только длина сниппетов, ранее зафиксированная тестом:
   смысловую часть покрывают JDK и validateCourse (2–5 значимых строк). */

export const BUG_SNIPPET_LINES = {
  "objects-default-constructor": 5,
  "objects-setters": 5,
  "static-field": 5,
  "final-variable": 5,
  "final-method": 5,
  "access-modifiers": 5,
};
