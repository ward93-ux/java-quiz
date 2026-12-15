/* Семантические ожидания Java-фактов для кодовых карточек теории.
   Это не состав курса и не меняется при добавлении лекции: id карточек
   стабильны по контракту #126. Хардкод сохранён до появления исполняемого
   верификатора (P1 #134, см. design/specs/134-content-scaling-arch.md §4.4):
   без него удаление проверок ослабило бы защиту от ошибки автора. */

export const OUTPUT_ANSWERS = {
  "strong-typing": "55",
  methods: "8",
  "objects-overload": "B",
  "static-counter": "2",
  "static-method": "10",
  "static-block": "3",
  "if-else": "Несовершеннолетний",
  "else-if": "Хорошо",
  "nested-if": "Число положительное и чётное.",
  "conditions-logic": "true",
  ternary: "Совершеннолетний",
  "switch-break": "Вторник Среда",
  "do-while": "0 1 2",
  "nested-loops": "2 3 3 4",
};

export const BUG_ANSWERS = {
  syntax: 3,
  "declaration-init": 4,
  scope: 6,
  "method-calls": 4,
  "objects-default-constructor": 4,
  "objects-setters": 4,
  "static-field": 4,
  "final-variable": 4,
  "final-method": 5,
  "access-modifiers": 4,
  "break-continue": 4,
  "block-scope": 4,
};

export const BUG_SNIPPET_LINES = {
  "objects-default-constructor": 5,
  "objects-setters": 5,
  "static-field": 5,
  "final-variable": 5,
  "final-method": 5,
  "access-modifiers": 5,
};
