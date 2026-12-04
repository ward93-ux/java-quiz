# Канонический источник контента

`phrase-situations.json` — единственный исходник 59 ситуаций для режима «Ситуации».

- runtime-копия: `js/explanation-phrase-content.js` (`EXPLANATION_PHRASE_SITUATIONS`);
- тест `tests/content-source.test.mjs` проверяет точное совпадение;
- правим сначала JSON, затем переносим в runtime-модуль;
- если копии расходятся, тест падает.

JSON сгенерирован из `course-source/code-explanation-content.json` и больше не должен
теряться вне репозитория.
