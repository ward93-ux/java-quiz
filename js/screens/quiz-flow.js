/* Логика квиза: запуск, таймер, ответы, завершение, выход. */

import { TOPICS } from "../data.js?v=0.159";
import { shuffle, formatTime } from "../util.js?v=0.159";
import {
  loadProgress,
  saveProgress,
  recordSrs,
  recordAttempt,
  recordActivity,
  saveExamBest,
  saveDraft,
  clearDraft,
} from "../storage.js?v=0.159";
import { lectureState } from "../lecture-state.js?v=0.159";
import { toast, showModal, closeModal, isModalOpen } from "../ui.js?v=0.159";
import { hapticSuccess, hapticError } from "../telegram.js?v=0.159";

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
}) => {
let timerId = null;

const stopTimer = () => {
  if (timerId) {
    window.clearInterval(timerId);
    timerId = null;
  }
};

const startTimer = () => {
  stopTimer();
  timerId = window.setInterval(() => {
    if (state.screen !== "quiz" || state.mode !== "exam") {
      stopTimer();
      return;
    }
    const left = Math.max(0, state.examDeadline - Date.now());
    const label = document.querySelector("[data-timer]");
    if (label) label.textContent = formatTime(left);
    if (left <= 0) finishQuiz(true);
  }, 1000);
};

const startQuiz = (topicId, questions, title, mode = "practice", examMinutes = EXAM_MINUTES) => {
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
  const topics = id === null ? TOPICS : TOPICS.filter((topic) => topic.lesson === id);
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

const startReview = () => {
  clearDraft();
  const queue = buildReviewQueue();
  if (!queue.length) {
    toast("На сегодня повторений нет");
    return;
  }
  startQuiz("review", queue, "Повторение", "practice");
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
  recordActivity(1, ok ? 1 : 0);
  saveDraft(state);
  announce(ok ? "Верно" : "Неверно");
  if (ok) hapticSuccess();
  else hapticError();

  renderQuiz();
};

const nextQuestion = () => {
  if (state.mode === "exam") {
    if (state.selected === null) return;
    state.answers[state.index] = { selected: state.selected };

    if (state.index + 1 < state.queue.length) {
      state.index += 1;
      state.selected = null;
      window.scrollTo(0, 0);
      renderQuiz();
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
    return;
  }

  finishQuiz();
};

const finishQuiz = (auto = false) => {
  stopTimer();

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
  startQuiz(topicId, shuffle(questions), `${baseTitle} · работа над ошибками`, "practice");
};

  return {
    stopTimer, startTimer, startQuiz, examScope, startExam, startReview, resumeDraft, exitToHome, handleTelegramBack, requestExit, selectOption, checkAnswer, nextQuestion, finishQuiz, retryMistakes,
  };
};
