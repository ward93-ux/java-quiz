/* Единственный источник адресов нашего Worker (#98).
   Смена домена или воркера — правка этого файла, а не поиск по коду.

   Прямые адреса Judge0 остаются в `js/runner.js`: они нужны, чтобы обходить
   очередь нашего прокси. Здесь только то, что принадлежит нам. */

export const API_ORIGIN = "https://java-quiz-sync.u-vouba.workers.dev";

export const API = Object.freeze({
  run: `${API_ORIGIN}/api/run`,
  progress: `${API_ORIGIN}/api/progress`,
  remind: `${API_ORIGIN}/api/remind`,
  perf: `${API_ORIGIN}/api/perf`,
});
