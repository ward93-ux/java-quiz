/* Логика квиза: запуск, таймер, ответы, завершение, выход. */

import { TOPICS } from "../data.js?v=0.311";
import { topicsByLecture } from "../course-graph.js?v=0.311";
import { shuffle, formatTime } from "../util.js?v=0.311";
import {
  loadProgress,
  saveProgress,
  recordSrs,
  recordAttempt,
  recordActivity,
  saveExamBest,
  saveDraft,
  clearDraft,
  markPlanDone as markDailyPlanDone,
} from "../storage.js?v=0.311";
import { lectureState } from "../lecture-state.js?v=0.311";
import { toast, showModal, closeModal, isModalOpen } from "../ui.js?v=0.311";
import { hapticSuccess, hapticError } from "../telegram.js?v=0.311";

/* Лекция для контекста шапки: единственный источник — TOPICS.lesson (F07). */
const lectureOfTopic = (topicId) => {
  const topic = TOPICS.find((item) => item.id === topicId);
  return topic && topic.lesson !== null && topic.lesson !== undefined ? topic.lesson : null;
};

/* Фокус после перерисовки: «Проверить» → primary панели, «Дальше» → заголовок
   нового вопроса (AC-63). В тестах querySelector отдаёт null — no-op. */
const focusAfterRender = (selector) => {
  const target = document.querySelector(selector);
  if (!target || typeof target.focus !== "function") return;
  try {
    target.focus({ preventScroll: true });
  } catch (error) {
    target.focus();
  }
};

export const createQuizFlow = ({
  state,
  render,
  renderQuiz,
  announce,
  goHome,
  buildQueue,
  buildReviewQueue,
  EXAM_SIZE,
  EXAM_MINUTES,
  returnToPlan,
}) => {
let timerId = null;
/* Пауза под модалкой «Прервать экзамен?» (F03): момент первого тика с
   открытой модалкой; null — таймер идёт. */
let examPausedAt = null;

const stopTimer = () => {
  if (timerId) {
    window.clearInterval(timerId);
    timerId = null;
  }
  examPausedAt = null;
};

/* Тик таймера экзамена вынесен из setInterval: тест вызывает его напрямую
   (ТЗ 8.3 п.4). Под открытой модалкой время стоит, автозавершения нет
   (Заморозка v1.0, M1); после закрытия дедлайн сдвигается на длительность
   паузы, остаток R0 сохраняется. */
const examTick = () => {
  if (state.screen !== "quiz" || state.mode !== "exam") {
    stopTimer();
    return;
  }
  if (isModalOpen()) {
    if (examPausedAt === null) examPausedAt = Date.now();
    return;
  }
  if (examPausedAt !== null) {
    state.examDeadline += Date.now() - examPausedAt;
    examPausedAt = null;
  }
  const left = Math.max(0, state.examDeadline - Date.now());
  const label = document.querySelector("[data-timer]");
  if (label) label.textContent = formatTime(left);
  if (left <= 0) finishQuiz(true);
};

const startTimer = () => {
  stopTimer();
  timerId = window.setInterval(examTick, 1000);
};

const startQuiz = (
  topicId,
  questions,
  title,
  mode = "practice",
  examMinutes = EXAM_MINUTES,
  returnTo = null
) => {
  const topic = TOPICS.find((item) => item.id === topicId);
  stopTimer();

  state.screen = "quiz";
  state.mode = mode;
  state.topicId = topicId;
  state.title = title || (topic ? topic.title : topicId === "exam" ? "Экзамен" : "Все темы подряд");
  state.queue = questions || buildQueue(topicId, mode === "exam" ? EXAM_SIZE : undefined);
  state.index = 0;
  state.answers = new Array(state.queue.length).fill(null);
  state.selected = null;
  state.checked = false;
  state.examElapsed = null;
  /* #128: plan-режим приходит только явно из startReview; обычный запуск
     квиза не наследует returnTo прошлой сессии. */
  state.returnTo = returnTo || null;

  if (mode === "exam") {
    state.examStartedAt = Date.now();
    state.examDeadline = state.examStartedAt + examMinutes * 60 * 1000;
    startTimer();
  } else {
    state.examStartedAt = null;
    state.examDeadline = null;
  }

  /* своя запись в истории: системная кнопка «назад» вернёт к темам */
  if (!history.state || history.state.screen !== "quiz") {
    history.pushState({ screen: "quiz" }, "");
  }

  render();
};

const examScope = (lectureId = state.examLecture) => {
  const id = lectureId === null || lectureId === undefined ? null : Number(lectureId);
  const topics = id === null ? TOPICS : topicsByLecture(id);
  const poolSize = topics.reduce((sum, topic) => sum + topic.questions.length, 0);
  const size = Math.min(EXAM_SIZE, poolSize);

  return {
    lectureId: id,
    size,
    minutes: Math.max(5, Math.min(EXAM_MINUTES, size)),
    title: id === null ? "Экзамен" : `Экзамен · Лекция ${id + 1}`,
  };
};

const startExam = (lectureId = state.examLecture) => {
  const id = lectureId === null || lectureId === undefined ? null : Number(lectureId);
  if (id !== null) {
    const lecture = lectureState(id);
    if (!lecture.unlocked || !lecture.read || !lecture.allTopics) {
      toast("Экзамен откроется после конспекта и всех тем");
      return;
    }
    state.examLecture = id;
  }
  clearDraft();
  const scope = examScope(id);
  startQuiz("exam", buildQueue("exam", scope.size, scope.lectureId), scope.title, "exam", scope.minutes);
};

/* #47: из плана и из строки «Повторить ещё» можно прийти со своей очередью
   (один вопрос или остатки) и с возвратом на план/home. */
const startReview = ({ queue: presetQueue = null, returnTo = null } = {}) => {
  clearDraft();
  const queue = Array.isArray(presetQueue) && presetQueue.length ? presetQueue.slice() : buildReviewQueue();
  if (!queue.length) {
    toast("На сегодня повторений нет");
    return;
  }
  startQuiz("review", queue, "Повторение", "practice", EXAM_MINUTES, returnTo || null);
};

const resumeDraft = (draft) => {
  stopTimer();
  state.screen = "quiz";
  state.mode = "practice";
  state.topicId = draft.topicId;
  state.title = draft.title;
  state.queue = draft.queue;
  state.index = draft.index;
  state.answers = draft.answers;
  state.checked = false;
  state.selected = null;
  state.returnTo = null;
  /* Формат draft.v1 не меняется: лекция выводится из topicId, а не хранится
     в черновике (F07, D16). Для all/review/exam — null. */
  state.quizLecture = lectureOfTopic(draft.topicId);

  const answered = draft.answers[draft.index];
  if (answered) {
    state.checked = true;
    state.selected = answered.selected;
  } else if (Number.isInteger(draft.selected)) {
    state.selected = draft.selected;
  }

  if (!history.state || history.state.screen !== "quiz") {
    history.pushState({ screen: "quiz" }, "");
  }

  render();
};

const exitToHome = () => {
  saveDraft(state);
  stopTimer();
  state.mode = "practice";

  /* #128: выход из пункта плана — только через шит подтверждения; сессия
     и несохранённый ответ остаются, pending не теряется. */
  if (state.returnTo === "plan" && typeof returnToPlan === "function") {
    returnToPlan({ exit: true });
    return;
  }

  if (history.state && history.state.screen === "quiz") {
    history.back();
    return;
  }

  state.screen = "home";
  state.topicId = null;
  state.queue = [];
  render();
};

const handleTelegramBack = () => {
  if (isModalOpen()) {
    closeModal();
    return;
  }
  if (state.screen === "quiz") {
    requestExit();
    return;
  }
  /* F06: на результате BackButton = «←», а не goHome() (D15). */
  if (state.screen === "result") {
    requestExit();
    return;
  }
  if (state.screen === "task") {
    if (history.state && history.state.screen === "task") history.back();
    else if (state.returnBlock) {
      state.screen = "block";
      state.practiceBlock = state.returnBlock;
      state.returnBlock = null;
      state.practiceId = null;
      render();
    } else {
      state.screen = "practice";
      render();
    }
    return;
  }
  if (state.screen === "block") {
    goHome();
    return;
  }
  goHome();
};

const requestExit = () => {
  if (state.mode === "exam" && state.screen === "quiz") {
    showModal({
      title: "Прервать экзамен?",
      body: `<p class="modal__p">Результат не сохранится, таймер сбросится.</p>`,
      actions: [
        { label: "Продолжить", variant: "primary" },
        { label: "Выйти", onClick: () => exitToHome() },
      ],
    });
    return;
  }
  exitToHome();
};

const selectOption = (index) => {
  if (state.mode !== "exam" && state.checked) return;
  state.selected = index;
  renderQuiz();
};

const checkAnswer = () => {
  if (state.mode === "exam" || state.checked || state.selected === null) return;
  const question = state.queue[state.index];
  const correct = question.options.findIndex((option) => option.ok);
  const ok = state.selected === correct;

  state.answers[state.index] = { ok, selected: state.selected, correct };
  state.checked = true;

  const progress = loadProgress();
  progress.attempts += 1;
  if (ok) progress.correct += 1;
  saveProgress(progress);
  recordSrs(question.src, ok);
  /* #47: любой ответ (верный/неверный) закрывает пункт плана; skip сюда
     не доходит. День сессии важнее текущего МСК-дня (AC-37/AC-41). */
  markDailyPlanDone(
    "question",
    `${question.src.topicId}:${question.src.index}`,
    Date.now(),
    state.planSessionDay || null,
    ok ? "ok" : "bad"
  );
  recordActivity(1, ok ? 1 : 0);
  saveDraft(state);
  announce(ok ? "Верно" : "Неверно");
  if (ok) hapticSuccess();
  else hapticError();

  renderQuiz();
  /* AC-63: «Проверить» → фокус на primary панели. */
  focusAfterRender(".quiz-bar .btn");
};

const nextQuestion = () => {
  /* F02: запоздалый «Далее» после автозавершения ничего не делает. */
  if (state.screen !== "quiz") return;

  /* #128: «Дальше» в плане не открывает result — сразу следующий пункт
     или итог дня. До проверки шаг заблокирован. */
  if (state.returnTo === "plan" && typeof returnToPlan === "function") {
    if (!state.checked) return;
    returnToPlan({ advance: true });
    return;
  }

  if (state.mode === "exam") {
    if (state.selected === null) return;
    state.answers[state.index] = { selected: state.selected };

    if (state.index + 1 < state.queue.length) {
      state.index += 1;
      state.selected = null;
      window.scrollTo(0, 0);
      renderQuiz();
      focusAfterRender("[data-question-focus]");
      return;
    }
    finishQuiz();
    return;
  }

  if (state.index + 1 < state.queue.length) {
    state.index += 1;
    state.selected = null;
    state.checked = false;
    saveDraft(state);
    window.scrollTo(0, 0);
    renderQuiz();
    focusAfterRender("[data-question-focus]");
    return;
  }

  finishQuiz();
};

const finishQuiz = (auto = false) => {
  /* F02: таймер + «Завершить экзамен» не дают вторых записей и не
     возвращают квиз поверх результата. */
  if (state.screen !== "quiz") return;
  stopTimer();

  /* B-1 (O1): при истечении времени выбранный, но не подтверждённый ответ
     учитывается. Для «Завершить экзамен» запись уже сделана в nextQuestion. */
  if (state.mode === "exam" && state.selected !== null) {
    state.answers[state.index] = { selected: state.selected };
  }

  const total = state.queue.length;
  state.answers = state.answers.map((answer, index) => {
    const correct = state.queue[index].options.findIndex((option) => option.ok);
    if (!answer) return { ok: false, selected: null, correct };
    const picked = answer.selected;
    return { ok: picked === correct, selected: picked, correct };
  });

  const correct = state.answers.filter((answer) => answer.ok).length;
  const percent = Math.round((correct / total) * 100);

  if (state.mode === "exam") {
    state.examElapsed = state.examStartedAt ? Date.now() - state.examStartedAt : 0;
    const progress = loadProgress();
    progress.attempts += total;
    progress.correct += correct;
    saveProgress(progress);

    state.queue.forEach((question, index) => {
      recordSrs(question.src, state.answers[index].ok);
    });
    recordActivity(total, correct);
  }

  if (state.mode === "exam" && state.examLecture !== null && state.examLecture !== undefined) {
    saveExamBest(state.examLecture, percent);
  }
  if (state.topicId !== "review" && state.mode !== "exam") recordAttempt(state.topicId, percent);
  clearDraft();
  state.screen = "result";
  render();

  if (auto) toast("Время вышло — экзамен завершён");
};

const retryMistakes = () => {
  const questions = state.queue.filter((question, index) => !state.answers[index].ok);
  const baseTitle = state.title.replace(" · работа над ошибками", "");
  const topicId = state.topicId === "exam" ? "all" : state.topicId;
  /* Повтор ошибок экзамена — практика по всем темам: чужую лекцию не держим
     (3.7, R14). */
  if (topicId === "all") state.quizLecture = null;
  startQuiz(topicId, shuffle(questions), `${baseTitle} · работа над ошибками`, "practice");
};

  return {
    stopTimer, startTimer, examTick, startQuiz, examScope, startExam, startReview, resumeDraft, exitToHome, handleTelegramBack, requestExit, selectOption, checkAnswer, nextQuestion, finishQuiz, retryMistakes,
  };
};
