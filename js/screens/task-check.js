/* Проверка задачи: pending → запуск → результат/ошибка.
   Состояние running/sequence остаётся в practice.js, сюда передаётся API. */

import { blockForTask } from "../practice-blocks.js?v=0.243";
import { blockState, taskAssistFlags } from "../practice-state.js?v=0.243";
import {
  loadPractice,
  saveTaskCode,
  markTaskSolved,
  markTaskRepeatFailed,
  recordActivity,
} from "../storage.js?v=0.243";
import { runJava, checkOutput, RunnerError } from "../runner.js?v=0.243";
import { diffOutput } from "../task-diff.js?v=0.243";
import { humanizeCompileError } from "../compile-hints.js?v=0.243";
import { escapeHtml } from "../util.js?v=0.243";
import { hapticError, hapticSuccess } from "../telegram.js?v=0.243";
import {
  compileErrHtml,
  containsAllHtml,
  diffHtml,
  errHtml,
  feedbackBad,
  networkErrHtml,
} from "./task-result.js?v=0.243";
import { outputBlock } from "./task-output.js?v=0.243";

export const createTaskCheck = ({
  taskById,
  practiceSuccessPlan,
  practiceRepeatFailurePlan,
  renderCheckResult,
  updateSolvedChip,
  updateBlockPanel,
  showTaskToast,
  getEditor,
  isRunning,
  setRunning,
  nextSequence,
  isCurrentCheck,
  resultBox,
}) =>
  async ({ state, announce }) => {
    const task = taskById(state.practiceId);
    const editor = getEditor();
    if (!task || !editor || isRunning()) return;
    if (!resultBox()) return;

    const block = blockForTask(task.id);
    const preview = Boolean(block && state.previewBlock === block.id);
    if (block && !preview && !blockState(block.id).unlocked) {
      announce("Практика ещё закрыта");
      renderCheckResult(
        {
          kind: "default",
          status: { label: "Практика закрыта", note: "Сначала экзамен", tone: "bad" },
          panelLabel: "Результат",
          html: errHtml(
            "Практика закрыта",
            "Сначала сдай экзамен лекции 4 на 75 % — тогда блок откроется.",
            false
          ),
          actions: { task, block, preview, stat: block ? blockState(block.id) : null },
        },
        { focus: true }
      );
      return;
    }

    setRunning(true);
    const sequence = nextSequence();

    editor.exitCodeMode();
    editor.setErrorLine(null);
    editor.flush();
    const code = editor.getValue();
    /* Показанное решение не становится черновиком даже при «Проверить» (AC-46). */
    const solutionPreview = editor.isSolutionPreview();
    if (!preview && !solutionPreview) saveTaskCode(task.id, code);

    const registerRepeatFailure = () => {
      if (preview) return;
      const plan = practiceRepeatFailurePlan({
        record: loadPractice()[task.id] || {},
        hasBlock: Boolean(block),
        preview,
      });
      if (!plan) return;
      markTaskRepeatFailed(task.id);
      showTaskToast(plan.toast, announce);
    };

    editor.setBusy(true);
    renderCheckResult(
      {
        kind: "pending",
        status: { label: "Проверяю…", note: "Компилирую и запускаю", tone: "pending" },
        panelLabel: "Проверка",
        html: `<div class="pending" role="status" aria-busy="true"><span class="spin" aria-hidden="true"></span>Компилирую и запускаю…</div>`,
        actions: { task, block, preview, stat: block ? blockState(block.id) : null },
      },
      { focus: false }
    );
    try {
      const result = await runJava(code);
      if (!isCurrentCheck(sequence, task.id)) return;

      if (!result.ok) {
        hapticError();
        registerRepeatFailure();
        if (result.kind === "compile") {
          const compileInfo = humanizeCompileError(result.message);
          editor.setErrorLine(compileInfo.line);
        }
        const title =
          result.kind === "compile"
            ? "Ошибка компиляции"
            : result.kind === "runtime"
              ? "Ошибка выполнения"
              : "Не удалось запустить";
        renderCheckResult(
          {
            kind: "error",
            status: {
              label: title,
              note: result.kind === "compile" ? "Проверь строку" : "Проверь код",
              tone: "bad",
            },
            panelLabel: "Ошибка",
            html: result.kind === "compile" ? compileErrHtml(result.message) : errHtml(title, result.message, true),
            actions: {
              task,
              block,
              preview,
              stat: block ? blockState(block.id) : null,
              errorLine: result.kind === "compile" ? humanizeCompileError(result.message).line : null,
            },
          },
          { focus: true }
        );
        return;
      }

      const missingCode = (task.check.codeIncludes || []).filter((part) => !code.includes(part));
      const outputOk = checkOutput(result.output, task.check);

      if (outputOk && missingCode.length === 0) {
        const now = Date.now();
        const assistFlags = taskAssistFlags(state, task.id);
        const plan = practiceSuccessPlan({
          record: preview ? {} : loadPractice()[task.id] || {},
          hasBlock: Boolean(block),
          preview,
          hintsShown: assistFlags.hintsShown,
          solutionShown: assistFlags.solutionShown,
          now,
        });

        let saveFailed = false;
        if (plan.write) {
          const saved = markTaskSolved(task.id, { now, counted: plan.counted });
          if (saved) {
            recordActivity(1);
            updateSolvedChip();
            if (block) updateBlockPanel(block);
          } else {
            saveFailed = true;
          }
        }
        showTaskToast(saveFailed ? "Не сохранено — попробуй ещё" : plan.toast, announce);
        hapticSuccess();
        const statusMark =
          plan.statusText === "Верно" ? '<span aria-hidden="true">✓</span> ' : "";
        renderCheckResult(
          {
            kind: block ? "correct-block" : "correct",
            status: {
              label: plan.statusText,
              note: saveFailed
                ? "Не сохранено — проверь хранилище"
                : plan.statusText === "Верно"
                  ? "Решено"
                  : "Проверь статус",
              tone: "ok",
            },
            panelLabel: "Вывод программы",
            html: `<div class="feedback feedback--ok">
              <p class="feedback__status">${statusMark}${escapeHtml(plan.statusText)}</p>
              ${outputBlock(result.output)}
              ${plan.mainText ? `<p class="ftext">${escapeHtml(plan.mainText)}</p>` : ""}
            </div>`,
            actions: { task, block, preview, stat: block ? blockState(block.id) : null },
          },
          { focus: true }
        );
        return;
      }

      if (task.check.type === "containsAll") {
        registerRepeatFailure();
        renderCheckResult(
          {
            kind: "wrong",
            status: {
              label: outputOk ? "Почти получилось" : "Вывод не совпал",
              note: "Проверь вывод",
              tone: "bad",
            },
            panelLabel: "Расхождение",
            html: containsAllHtml(task, result.output, missingCode, outputOk),
            actions: { task, block, preview, stat: block ? blockState(block.id) : null },
          },
          { focus: true }
        );
        return;
      }

      const diff = diffOutput(String(task.check.value ?? ""), result.output);
      if (diff.changed + diff.missing + diff.extra === 0) {
        registerRepeatFailure();
        const status = missingCode.length ? "Почти получилось" : "Вывод не совпал";
        renderCheckResult(
          {
            kind: "wrong",
            status: { label: status, note: "Проверь вывод", tone: "bad" },
            panelLabel: "Расхождение",
            html: feedbackBad(status, missingCode),
            actions: { task, block, preview, stat: block ? blockState(block.id) : null },
          },
          { focus: true }
        );
        return;
      }

      const model = {
        kind: "wrong",
        diff,
        expanded: false,
        status: { label: "Не совпало", note: "Проверь вывод", tone: "bad" },
        panelLabel: "Расхождение",
        actions: { task, block, preview, stat: block ? blockState(block.id) : null },
      };
      model.html = diffHtml(diff, false);
      registerRepeatFailure();
      renderCheckResult(model, { focus: true });
    } catch (error) {
      if (!isCurrentCheck(sequence, task.id)) return;
      const message =
        error instanceof RunnerError ? error.message : "Что-то пошло не так. Попробуй ещё раз.";
      renderCheckResult(
        {
          kind: "error",
          status: { label: "Не удалось запустить", note: "Попробуй ещё", tone: "bad" },
          panelLabel: "Ошибка",
          html: networkErrHtml(message),
          actions: { task, block, preview, stat: block ? blockState(block.id) : null, errorLine: null },
        },
        { focus: true }
      );
    } finally {
      setRunning(false);
      const current = getEditor();
      if (current) current.setBusy(false);
    }
  };
