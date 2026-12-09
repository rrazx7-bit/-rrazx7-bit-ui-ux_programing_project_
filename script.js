// 창마다 다른 업무는 콜백으로 받고, 열기·닫기·초점 규칙은 함께 사용합니다.
const dialogControllers = new Map();

function createDialogController(dialog, options = {}) {
  let opener = null;
  let restoreFocus = true;
  const controller = {
    open(trigger = document.activeElement) {
      if (dialog.open) return;
      opener = trigger;
      restoreFocus = true;
      dialog.showModal();
      const target = options.initialFocus?.() || dialog.querySelector("[autofocus]");
      target?.focus();
    },
    close({ restore = true } = {}) {
      if (!dialog.open) return;
      restoreFocus = restore;
      dialog.close();
    }
  };
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (options.onCancel?.() === false) return;
    controller.close();
  });
  dialog.addEventListener("close", () => {
    const target = options.returnFocus ? options.returnFocus() : opener;
    if (restoreFocus && target?.isConnected) target.focus();
    options.onClose?.();
    opener = null;
  });
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const controls = [...dialog.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')]
      .filter(control => !control.disabled && control.tabIndex >= 0 && control.getClientRects().length);
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (!first) { event.preventDefault(); return; }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  });
  dialogControllers.set(dialog, controller);
  return controller;
}

// 항목을 더해도 같은 그룹의 이벤트와 상태 갱신 함수를 사용합니다.
function initAccordion(root) {
  const triggers = [...root.querySelectorAll("[data-accordion-trigger]")]
    .filter(trigger => trigger.closest("[data-accordion]") === root);
  function setExpanded(trigger, expanded) {
    const panel = document.getElementById(trigger.getAttribute("aria-controls"));
    trigger.setAttribute("aria-expanded", String(expanded));
    trigger.querySelector(".accordion-state").textContent = expanded ? "접기" : "펼치기";
    panel.hidden = !expanded;
  }
  triggers.forEach(trigger => setExpanded(trigger, false));
  root.addEventListener("click", event => {
    const trigger = event.target.closest("[data-accordion-trigger]");
    if (!triggers.includes(trigger)) return;
    const opening = trigger.getAttribute("aria-expanded") !== "true";
    triggers.forEach(item => setExpanded(item, item === trigger && opening));
  });
}
document.querySelectorAll("[data-accordion]").forEach(initAccordion);

const signupForm = document.querySelector("#signup-form");
const emailInput = document.querySelector("#email");
const signupButton = document.querySelector("#signup-button");
const signupMessage = document.querySelector("#signup-message");

let isEmailConfirmed = false;

function showFeedback(message, state) {
  if (signupMessage.textContent !== message) signupMessage.textContent = message;
  signupMessage.classList.remove("is-error", "is-success");
  if (state) {
    signupMessage.classList.add(state);
  }
}

function handleEmailCheck(event) {
  // 주소가 URL에 붙거나 새로고침되지 않도록 화면 안에서 처리합니다.
  event.preventDefault();
  if (isEmailConfirmed) {
    return;
  }

  const email = emailInput.value.trim();
  emailInput.value = email;

  if (email === "") {
    showFeedback("이메일 주소를 입력해 주세요.", "is-error");
    emailInput.setAttribute("aria-invalid", "true");
    emailInput.focus();
  } else if (!emailInput.validity.valid) {
    showFeedback("이메일 형식을 확인해 주세요. 예: you@example.com", "is-error");
    emailInput.setAttribute("aria-invalid", "true");
    emailInput.focus();
  } else {
    isEmailConfirmed = true;
    emailInput.removeAttribute("aria-invalid");
    showFeedback(`${email}의 이메일 형식을 확인했습니다. 다른 주소를 확인하려면 입력 내용을 바꿔 주세요.`, "is-success");
    signupButton.textContent = "확인 완료";
    signupButton.disabled = true;
  }
}

function resetEmailCheck() {
  isEmailConfirmed = false;
  signupButton.disabled = false;
  signupButton.textContent = "이메일 확인하기";
  emailInput.removeAttribute("aria-invalid");
  showFeedback("이메일을 입력한 뒤 확인해 주세요.", "");
}

signupForm.addEventListener("submit", handleEmailCheck);
emailInput.addEventListener("input", resetEmailCheck);

// 기본 팝업 대신 같은 위치에서 입력 오류와 확인 결과를 안내합니다.
signupForm.noValidate = true;
signupButton.disabled = false;

// 과제 이름과 완료 상태를 세 미리보기 화면에 함께 반영합니다.
const taskNameInput = document.querySelector("#task-name");
const taskCount = document.querySelector("#task-count");
const taskNames = document.querySelectorAll(".task-name-text");
const taskPreview = document.querySelector("#task-preview");
const sampleTaskButton = document.querySelector("#sample-task-button");
const taskComplete = document.querySelector("#task-complete");
const completionPreview = document.querySelector("#completion-preview");
const completionMessage = document.querySelector("#completion-message");
const reopenTaskButton = document.querySelector("#reopen-task-button");
const deadlineStatus = document.querySelector("#deadline-status");
const sampleTaskName = "서비스 소개 페이지 정리";

function updateCompletion() {
  const hasName = taskNameInput.value.trim() !== "";
  if (!hasName) {
    taskComplete.checked = false;
  }
  const isComplete = taskComplete.checked;
  taskComplete.disabled = !hasName;
  completionPreview.classList.toggle("is-complete", isComplete);
  reopenTaskButton.disabled = !isComplete;

  const message = !hasName ? "먼저 과제 적기 탭에서 이름을 입력해 주세요." :
    isComplete ? "완료했어요. 다음 할 일을 살펴보세요." : "아직 진행 중이에요. 끝냈다면 완료로 표시해 주세요.";
  if (completionMessage.textContent !== message) completionMessage.textContent = message;
  deadlineStatus.textContent = !hasName ? "이름 입력 전" : isComplete ? "완료" : "진행 중";
}

function handleTaskInput() {
  const name = taskNameInput.value.trim();
  taskCount.textContent = `${taskNameInput.value.length} / 30자`;
  taskNames.forEach(function (element) {
    element.textContent = name || "과제 이름을 입력해 주세요";
  });
  taskPreview.classList.toggle("has-title", name !== "");
  const usesSample = taskNameInput.value === sampleTaskName;
  sampleTaskButton.textContent = usesSample ? "예시 적용됨" : "예시 넣기";
  sampleTaskButton.disabled = usesSample;
  updateCompletion();
}

function fillSampleTask() {
  taskNameInput.value = sampleTaskName;
  handleTaskInput();
  taskNameInput.focus();
}

function reopenTask() {
  taskComplete.checked = false;
  updateCompletion();
  taskComplete.focus();
}

taskNameInput.addEventListener("input", handleTaskInput);
sampleTaskButton.addEventListener("click", fillSampleTask);
taskComplete.addEventListener("change", updateCompletion);
reopenTaskButton.addEventListener("click", reopenTask);
handleTaskInput();

// 선택한 탭에 해당하는 패널만 표시합니다.
const featureTabs = document.querySelectorAll(".feature-tab");
const featurePanels = document.querySelectorAll(".feature-panel");
const tabList = document.querySelector(".feature-tabs");
const smallScreen = window.matchMedia("(max-width: 768px)");

function activateTab(selectedTab) {
  featureTabs.forEach(function (tab) {
    const selected = tab === selectedTab;
    tab.classList.toggle("is-active", selected);
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });
  const selectedPanel = document.querySelector(selectedTab.dataset.target);
  featurePanels.forEach(function (panel) {
    const selected = panel === selectedPanel;
    panel.classList.toggle("is-active", selected);
    panel.hidden = !selected;
  });
}

function handleTabClick(event) {
  activateTab(event.currentTarget);
}

function handleTabKeydown(event) {
  const tabs = Array.from(featureTabs);
  const current = tabs.indexOf(event.currentTarget);
  const nextKey = smallScreen.matches ? "ArrowDown" : "ArrowRight";
  const previousKey = smallScreen.matches ? "ArrowUp" : "ArrowLeft";
  let next;
  if (event.key === nextKey) next = (current + 1) % tabs.length;
  else if (event.key === previousKey) next = (current + tabs.length - 1) % tabs.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = tabs.length - 1;
  else return;

  event.preventDefault();
  activateTab(tabs[next]);
  tabs[next].focus();
}

function updateTabOrientation() {
  tabList.setAttribute("aria-orientation", smallScreen.matches ? "vertical" : "horizontal");
}

featureTabs.forEach(function (tab) {
  tab.addEventListener("click", handleTabClick);
  tab.addEventListener("keydown", handleTabKeydown);
});
smallScreen.addEventListener("change", updateTabOrientation);
updateTabOrientation();

// 하나의 폼에서 입력·조건 검사·확정·목록 저장을 이어갑니다.
const planStart = document.querySelector("#plan-start");
const planFlow = document.querySelector("#plan-flow");
const planForm = document.querySelector("#plan-form");
const planSteps = document.querySelectorAll(".plan-step");
const planProgress = document.querySelector("#plan-progress");
const planTitle = document.querySelector("#plan-title");
const planTitleField = document.querySelector("#plan-title-field");
const planTitleCount = document.querySelector("#plan-title-count");
const planTitleFeedback = document.querySelector("#plan-title-feedback");
const planCourse = document.querySelector("#plan-course");
const planMode = document.querySelector("#plan-deadline-mode");
const planDate = document.querySelector("#plan-date");
const planDateField = document.querySelector("#plan-date-field");
const planTitleError = document.querySelector("#plan-title-error");
const planCourseError = document.querySelector("#plan-course-error");
const planModeError = document.querySelector("#plan-mode-error");
const planDateError = document.querySelector("#plan-date-error");
const planDialog = document.querySelector("#plan-confirm");
const planConfirmSubmit = document.querySelector("#plan-confirm-submit");
const planFinish = document.querySelector("#plan-finish");
const planEdit = document.querySelector("#plan-edit");
const planDraftKey = "moabom.planDraft.v1";
const draftStatus = document.querySelector("#draft-status");
const draftDiscard = document.querySelector("#draft-discard");
const draftDialog = document.querySelector("#draft-confirm");
const draftKeep = document.querySelector("#draft-keep");
const draftModal = createDialogController(draftDialog, { initialFocus: () => draftKeep });
let draftOpenedFromList = false;
const draftHint = draftStatus.textContent;
const planSummaryFields = [
  ["#plan-summary-title", "#plan-done-title-text"],
  ["#plan-summary-course", "#plan-done-course"],
  ["#plan-summary-deadline", "#plan-done-deadline"]
];
let currentPlanStep = 1;
let planStarted = false;
const resultLabels = {
  loading: ["저장 중", "계획을 저장하고 있어요"],
  success: ["계획 완료", "내 과제에 저장했어요"],
  error: ["저장 실패", "저장하지 못했어요"],
  removed: ["목록에서 삭제", "현재 목록에서 지운 과제예요"]
};
let currentSavedTaskId = null;
let planSubmitState = "idle";
let lockedPlanControls = [];
let hasStoredDraft = false;
const planModal = createDialogController(planDialog, {
  initialFocus: () => document.querySelector("#plan-confirm-cancel"),
  returnFocus: () => currentPlanStep === 3 ? planFinish : null
});

function showPlanStep(step, saveDraft = true) {
  markDestination("plan-flow");
  currentPlanStep = step;
  planSteps.forEach(function (element) {
    element.hidden = Number(element.dataset.step) !== step;
  });
  const labels = ["1 / 3 · 과제 입력", "2 / 3 · 마감 선택", "3 / 3 · 내용 확인"];
  if (step === 4) paintPlanResult();
  else {
    planProgress.textContent = labels[step - 1];
    planFlow.classList.remove("is-complete");
  }
  planSaveMessage.hidden = step !== 4;
  planFlow.scrollIntoView({ block: "start" });
  const focusTargets = [planTitle, planMode, document.querySelector("#plan-review-title"), document.querySelector("#plan-done-title")];
  focusTargets[step - 1].focus({ preventScroll: true });
  if (saveDraft) savePlanDraft();
}

function showDraftNotice(text, canDiscard, state = "info") {
  draftDiscard.hidden = !canDiscard;
  draftStatus.dataset.state = state;
  if (draftStatus.textContent !== text) draftStatus.textContent = text;
}

function clearPlanDraft(message) {
  try {
    sessionStorage.removeItem(planDraftKey);
    hasStoredDraft = false;
    showDraftNotice(message, false);
  } catch {
    showDraftNotice("이 탭의 임시 내용을 지우지 못했어요. 새로고침하면 이전 내용이 다시 나타날 수 있어요.", false, "warning");
  }
}

function savePlanDraft() {
  if (!planStarted || currentSavedTaskId || planSubmitState === "loading") return;
  const draft = {
    version: 1, step: Math.min(currentPlanStep, 3), title: planTitle.value, course: planCourse.value,
    mode: planMode.value, deadline: planMode.value === "date" ? planDate.value : ""
  };
  if (!draft.title && !draft.course && !draft.mode) {
    if (hasStoredDraft || !draftDiscard.hidden) clearPlanDraft(draftHint);
    return;
  }
  try {
    sessionStorage.setItem(planDraftKey, JSON.stringify(draft));
    hasStoredDraft = true;
    showDraftNotice("이 탭에 임시 보관했어요. 새로고침해도 여기서 이어 쓸 수 있어요.", true);
  } catch {
    showDraftNotice("변경 내용을 이 탭에 임시 보관하지 못했어요. 새로고침하면 방금 입력한 내용이 사라질 수 있어요.", true, "warning");
  }
}

// 값만 먼저 불러옵니다. 다른 메뉴 주소에서 새로고침한 사람을 계획 화면으로 이동시키지 않습니다.
function restorePlanDraft() {
  let raw;
  try {
    raw = sessionStorage.getItem(planDraftKey);
  } catch {
    showDraftNotice("이 탭의 임시 내용을 읽지 못했어요. 새로고침 전에는 목록에 저장해 주세요.", false, "warning");
    return;
  }
  if (raw === null) return;
  try {
    const draft = JSON.parse(raw);
    if (!draft || draft.version !== 1 ||
        !["title", "course", "mode", "deadline"].every(key => typeof draft[key] === "string")) {
      throw new Error("Invalid draft");
    }
    planTitle.value = draft.title.slice(0, 60);
    planCourse.value = draft.course.slice(0, 30);
    planMode.value = ["date", "none"].includes(draft.mode) ? draft.mode : "";
    syncPlanDateField();
    planDate.value = planMode.value === "date" ? draft.deadline : "";
    updatePlanTitleFeedback();
    if (!planTitle.value && !planCourse.value && !planMode.value) {
      clearPlanDraft(draftHint);
      return;
    }
    let step = Number.isInteger(draft.step) && draft.step >= 1 && draft.step <= 4 ? draft.step : 1;
    // 이전 버전의 확정 후 미저장 초안도 검토 화면으로 복구합니다. 읽기만으로 저장하지 않습니다.
    if (step === 4) step = 3;
    if (titleProblem() || courseProblem()) step = 1;
    else if (step >= 3 && (modeProblem() || dateProblem())) step = 2;
    if (step >= 3) renderPlanSummary();
    currentPlanStep = step;
    planStarted = true;
    planStart.textContent = "계획 이어서 보기";
    hasStoredDraft = true;
    const next = ["1단계에서 과제 이름과 과목을 이어 작성하세요.", "2단계에서 마감 방식을 확인하세요.",
      "3단계에서 계획 내용을 확인하세요."];
    showDraftNotice("작성 내용을 불러왔어요. " + next[step - 1], true);
  } catch {
    clearPlanDraft("이전 임시 내용을 읽을 수 없어 빈 계획을 열었어요. 과제 이름부터 입력해 주세요.");
  }
}

function clearPlanError(input, message) {
  input.classList.remove("has-error");
  input.removeAttribute("aria-invalid");
  message.textContent = "";
}

function setPlanError(input, message, text) {
  input.classList.toggle("has-error", Boolean(text));
  if (text) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
  if (message.textContent !== text) message.textContent = text;
}

function titleProblem() {
  if (!planTitle.value.trim()) return "과제 이름을 입력해 주세요.";
  if (planTitle.value.trim().length < 2) return "과제 이름을 2자 이상 입력해 주세요.";
  if (planTitle.value.length > 60) return "과제 이름을 60자 이내로 줄여 주세요.";
  return "";
}

function courseProblem() {
  return planCourse.value.length > 30 ? "과목을 30자 이내로 줄여 주세요." : "";
}

function modeProblem() {
  return ["date", "none"].includes(planMode.value) ? "" : "마감 방식을 선택해 주세요.";
}

function dateProblem() {
  if (planMode.value !== "date") return "";
  if (!planDate.value) return "마감일을 선택해 주세요.";
  if (!planDate.validity.valid || !/^\d{4}-\d{2}-\d{2}$/.test(planDate.value)) {
    return "올바른 날짜를 선택해 주세요. 연도는 네 자리까지 입력할 수 있어요.";
  }
  return "";
}

function updatePlanTitleFeedback() {
  const problem = titleProblem();
  planTitleCount.textContent = `${planTitle.value.length} / 60자`;
  planTitleField.classList.toggle("is-valid", !problem);
  const feedback = problem ? "" : "입력 조건을 충족했어요.";
  if (planTitleFeedback.textContent !== feedback) planTitleFeedback.textContent = feedback;
  // 처음 입력할 때는 조건만 안내하고, 이미 표시한 오류는 유효해질 때 해제합니다.
  if (planTitleError.textContent) setPlanError(planTitle, planTitleError, problem);
}

function syncPlanDateField() {
  const needsDate = planMode.value === "date";
  planDateField.hidden = !needsDate;
  planDate.disabled = !needsDate;
  planDate.required = needsDate;
  if (planModeError.textContent) setPlanError(planMode, planModeError, modeProblem());
  if (!needsDate) {
    planDate.value = "";
    clearPlanError(planDate, planDateError);
  }
}

// 항목을 순서대로 검사한 뒤 오류가 있는 단계와 첫 입력칸으로 돌아갑니다.
function validatePlan(includeOptions) {
  updatePlanTitleFeedback();
  const fields = [
    [planTitle, planTitleError, titleProblem(), 1],
    [planCourse, planCourseError, courseProblem(), 1]
  ];
  if (includeOptions) fields.push(
    [planMode, planModeError, modeProblem(), 2],
    [planDate, planDateError, dateProblem(), 2]
  );
  fields.forEach(([input, error, problem]) => setPlanError(input, error, problem));
  const firstError = fields.find(([, , problem]) => problem);
  if (!firstError) return true;
  if (planDialog.open) planModal.close({ restore: false });
  showPlanStep(firstError[3]);
  firstError[0].focus();
  return false;
}

function collectPlan() {
  const data = new FormData(planForm);
  return {
    title: String(data.get("title") || "").trim(),
    course: String(data.get("course") || "").trim(),
    deadline: data.get("deadline-mode") === "date" ? String(data.get("deadline") || "") : ""
  };
}

function renderPlanSummary() {
  const plan = collectPlan();
  const values = [plan.title, plan.course || "미지정", plan.deadline || "마감일 없음"];
  planSummaryFields.forEach(function (selectors, index) {
    selectors.forEach(function (selector) {
      document.querySelector(selector).textContent = values[index];
    });
  });
}

function startPlan() {
  if (planSubmitState === "loading") return;
  if (!planStarted) {
    planTitle.value = taskNameInput.value.trim();
    planStarted = true;
    updatePlanTitleFeedback();
    if (planTitle.value) savePlanDraft();
  }
  planFlow.hidden = false;
  planStart.setAttribute("aria-expanded", "true");
  planStart.textContent = "계획 이어서 보기";
  showPlanStep(currentPlanStep, false);
}

function paintPlanResult() {
  const [progress, title] = resultLabels[planSubmitState];
  planProgress.textContent = progress;
  document.querySelector("#plan-done-title").textContent = title;
  document.querySelector(".plan-complete .completion-mark").hidden = planSubmitState !== "success";
  planFlow.classList.toggle("is-complete", planSubmitState === "success");
}

function setPlanSubmitState(state, message) {
  if (state === "loading") {
    const controls = [...planForm.querySelectorAll("input, select, button"), planStart, draftDiscard,
      document.querySelector("#saved-new-plan"), document.querySelector("#saved-first-plan")];
    lockedPlanControls = controls.map(control => [control, control.disabled]);
    controls.forEach(control => { control.disabled = true; });
  } else {
    lockedPlanControls.forEach(([control, wasDisabled]) => { control.disabled = wasDisabled; });
    lockedPlanControls = [];
  }
  planSubmitState = state;
  planForm.setAttribute("aria-busy", String(state === "loading"));
  planSaveMessage.dataset.state = state;
  planSaveMessage.textContent = message;
  planSaveButton.textContent = state === "loading" ? "저장 중…" : "다시 저장하기";
  planSaveButton.hidden = state !== "error" && state !== "loading";
  planSaveButton.disabled = state !== "error";
  planViewList.hidden = planViewList.disabled = state !== "success";
  planEdit.hidden = planEdit.disabled = state !== "error";
  if (currentPlanStep === 4 && state !== "idle") paintPlanResult();
}

function resetPlanSubmission() {
  currentSavedTaskId = null;
  setPlanSubmitState("idle", "");
}

function restartPlan() {
  if (planSubmitState === "loading") return;
  planStarted = true;
  planFlow.hidden = false;
  planStart.setAttribute("aria-expanded", "true");
  planStart.textContent = "계획 이어서 보기";
  resetPlanSubmission();
  planForm.reset();
  [[planTitle, planTitleError], [planCourse, planCourseError], [planMode, planModeError], [planDate, planDateError]]
    .forEach(([input, error]) => clearPlanError(input, error));
  syncPlanDateField();
  updatePlanTitleFeedback();
  planSummaryFields.forEach(function (selectors) {
    selectors.forEach(function (selector) {
      document.querySelector(selector).textContent = "";
    });
  });
  clearPlanDraft("빈 계획을 열었어요. 과제 이름부터 입력해 주세요.");
  showPlanStep(1, false);
}

// 임시 보관에 실패한 입력도 보호하되, 이미 저장한 과제는 새 초안으로 보지 않습니다.
function requestNewPlan(event) {
  if (planSubmitState === "loading") return;
  const hasUnfinishedPlan = planStarted && (planSubmitState === "idle" || planSubmitState === "error") &&
    (planTitle.value || planCourse.value || planMode.value);
  if (!hasUnfinishedPlan) {
    restartPlan();
    return;
  }
  draftOpenedFromList = Boolean(event.currentTarget.closest("#my-tasks"));
  document.querySelector("#draft-confirm-name").textContent = planTitle.value.trim() || "제목 없는 초안";
  draftModal.open(event.currentTarget);
}

draftKeep.addEventListener("click", () => {
  if (!draftDialog.open) return;
  if (draftOpenedFromList) {
    draftModal.close({ restore: false });
    startPlan();
  } else {
    draftModal.close();
  }
});
document.querySelector("#draft-confirm-discard").addEventListener("click", () => {
  if (!draftDialog.open) return;
  draftModal.close({ restore: false });
  restartPlan();
});

function handlePlanSubmit(event) {
  event.preventDefault();
  if (planSubmitState === "loading" || (currentPlanStep === 4 && planSubmitState !== "error")) return;
  if (!validatePlan(currentPlanStep !== 1)) return;
  if (currentPlanStep === 1) {
    planTitle.value = planTitle.value.trim();
    planCourse.value = planCourse.value.trim();
    updatePlanTitleFeedback();
    showPlanStep(2);
  } else if (currentPlanStep === 2) {
    renderPlanSummary();
    showPlanStep(3);
  } else if (currentPlanStep === 3) {
    renderPlanSummary();
    if (event.submitter === planConfirmSubmit && planDialog.open) {
      planModal.close({ restore: false });
      addPlanToList(collectPlan());
    } else if (!planDialog.open) {
      planModal.open(planFinish);
    }
  } else if (currentPlanStep === 4 && event.submitter === planSaveButton) {
    renderPlanSummary();
    addPlanToList(collectPlan());
  }
}

planStart.addEventListener("click", startPlan);
planForm.addEventListener("submit", handlePlanSubmit);
// 텍스트 입력의 Enter도 같은 submit 경로를 사용합니다. 한글 조합 중 Enter는 제외합니다.
planForm.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.isComposing && event.target.matches('input[type="text"]')) {
    event.preventDefault();
    planForm.requestSubmit();
  }
});
["#plan-next-details", "#plan-next-options"].forEach(selector => {
  document.querySelector(selector).addEventListener("click", () => planForm.requestSubmit());
});
planTitle.addEventListener("input", updatePlanTitleFeedback);
planCourse.addEventListener("input", () => {
  if (planCourseError.textContent) setPlanError(planCourse, planCourseError, courseProblem());
});
planMode.addEventListener("change", syncPlanDateField);
planDate.addEventListener("input", () => {
  if (planDateError.textContent) setPlanError(planDate, planDateError, dateProblem());
});
document.querySelector("#plan-back-options").addEventListener("click", () => showPlanStep(1));
document.querySelector("#plan-back-review").addEventListener("click", () => showPlanStep(2));
planEdit.addEventListener("click", () => {
  if (planSubmitState === "loading" || currentSavedTaskId) return;
  resetPlanSubmission();
  showPlanStep(1);
});
document.querySelector("#plan-confirm-cancel").addEventListener("click", () => planModal.close());
document.querySelector("#plan-restart").addEventListener("click", requestNewPlan);
draftDiscard.addEventListener("click", requestNewPlan);
planForm.addEventListener("input", savePlanDraft);
planForm.addEventListener("change", savePlanDraft);
syncPlanDateField();
updatePlanTitleFeedback();

// 확정한 계획을 보관하고 실제 과제의 진행 상태를 관리합니다.
const savedStorageKey = "moabom.tasks.v1";
const savedSection = document.querySelector("#my-tasks");
const savedHeading = document.querySelector("#saved-heading");
const savedFilterButtons = document.querySelectorAll("#saved-filter button[data-filter]");
const savedList = document.querySelector("#saved-task-list");
const savedEmpty = document.querySelector("#saved-empty");
const savedStorageMessage = document.querySelector("#saved-storage-message");
const savedListMessage = document.querySelector("#saved-list-message");
const savedDialog = document.querySelector("#saved-task-dialog");
const savedDetailActions = document.querySelector("#saved-detail-actions");
const savedDeleteConfirm = document.querySelector("#saved-delete-confirm");
const savedToggleStatus = document.querySelector("#saved-toggle-status");
const savedDetailFeedback = document.querySelector("#saved-detail-feedback");
const planSaveButton = document.querySelector("#plan-save-button");
const planViewList = document.querySelector("#plan-view-list");
const planSaveMessage = document.querySelector("#plan-save-message");
let savedTasks = [];
let currentFilter = "all";
let storageWritable = true;
let lastSavedPayload;
let detailTaskId = null;
const savedModal = createDialogController(savedDialog, {
  initialFocus: () => document.querySelector("#saved-close"),
  returnFocus: () => document.getElementById(`saved-open-${detailTaskId}`) ||
    document.querySelector('#saved-filter [aria-pressed="true"]'),
  onCancel() {
    if (!savedDeleteConfirm.hidden) {
      cancelSavedDelete();
      return false;
    }
  },
  onClose() { detailTaskId = null; }
});

function showStorageWarning(message) {
  savedStorageMessage.textContent = message;
  savedStorageMessage.hidden = false;
}

function validSavedTask(task) {
  if (!task || typeof task !== "object") return false;
  const validDate = task.deadline === "" ||
    (typeof task.deadline === "string" && /^\d{4}-\d{2}-\d{2}$/.test(task.deadline) &&
      !Number.isNaN(Date.parse(task.deadline)) && new Date(task.deadline).toISOString().slice(0, 10) === task.deadline);
  return typeof task.id === "string" && /^[a-z0-9-]+$/.test(task.id) &&
    typeof task.title === "string" && task.title.trim().length > 0 && task.title.length <= 60 &&
    typeof task.course === "string" && task.course.length <= 30 &&
    validDate && typeof task.completed === "boolean";
}

function loadSavedTasks(onlyIfChanged = false) {
  try {
    const raw = localStorage.getItem(savedStorageKey);
    if (onlyIfChanged && storageWritable && raw === lastSavedPayload) return;
    if (raw === null) {
      lastSavedPayload = null;
      savedTasks = [];
      storageWritable = true;
      savedStorageMessage.hidden = true;
      savedStorageMessage.textContent = "";
      return;
    }
    const data = JSON.parse(raw);
    if (!data || data.version !== 1 || !Array.isArray(data.tasks) ||
        !data.tasks.every(validSavedTask) || new Set(data.tasks.map(task => task.id)).size !== data.tasks.length) {
      throw new Error("Invalid saved task data");
    }
    lastSavedPayload = raw;
    savedTasks = data.tasks;
    storageWritable = true;
    savedStorageMessage.hidden = true;
    savedStorageMessage.textContent = "";
  } catch {
    storageWritable = false;
    showStorageWarning("저장된 목록을 읽지 못했어요. 기존 데이터를 보호하기 위해 새 과제를 저장하지 않습니다. 브라우저의 저장 설정과 기존 데이터를 확인해 주세요.");
  }
}

function persistSavedTasks(tasks = savedTasks) {
  if (!storageWritable) return false;
  try {
    const raw = JSON.stringify({ version: 1, tasks });
    localStorage.setItem(savedStorageKey, raw);
    lastSavedPayload = raw;
    savedStorageMessage.hidden = true;
    savedStorageMessage.textContent = "";
    return true;
  } catch {
    showStorageWarning("변경 내용을 이 브라우저에 저장하지 못했어요. 현재 화면에서는 사용할 수 있지만, 새로고침하면 이번 변경이 사라질 수 있어요.");
    return false;
  }
}

function savedNode(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

// 목록은 필터와 개수를, 카드 함수는 과제 한 건의 구조와 행동을 맡습니다.
function createSavedTaskCard(task) {
  const card = savedNode("li", "saved-task-card", "");
  card.dataset.taskId = task.id;
  card.classList.toggle("is-complete", task.completed);
  const status = savedNode("span", "saved-status", task.completed ? "완료" : "진행 중");
  const title = savedNode("h3", "saved-task-title", task.title);
  const course = savedNode("p", "saved-course", task.course || "과목 미지정");
  const deadline = savedNode("p", "saved-deadline", task.deadline || "마감일 없음");
  const actions = savedNode("div", "saved-task-actions", "");
  const actionLabels = {
    open: "다시 열기",
    toggle: task.completed ? "진행 중으로 되돌리기" : "완료로 표시"
  };
  Object.entries(actionLabels).forEach(([action, label]) => {
    const button = savedNode("button", "button button--secondary secondary-button", label);
    button.type = "button";
    button.id = `saved-${action}-${task.id}`;
    button.dataset.action = action;
    button.dataset.taskId = task.id;
    button.setAttribute("aria-label", `${label}: ${task.title}`);
    actions.append(button);
  });
  card.append(status, title, course, deadline, actions);
  return card;
}

function renderSavedTasks() {
  savedFilterButtons.forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.filter === currentFilter));
  });
  const doneCount = savedTasks.filter(task => task.completed).length;
  document.querySelector("#saved-count").textContent = `전체 ${savedTasks.length}개 · 진행 중 ${savedTasks.length - doneCount}개 · 완료 ${doneCount}개`;
  const visibleTasks = savedTasks.filter(task => currentFilter === "all" ||
    (currentFilter === "done" ? task.completed : !task.completed));
  visibleTasks.sort((a, b) => (a.deadline || "9999-99-99").localeCompare(b.deadline || "9999-99-99"));
  savedList.replaceChildren();
  visibleTasks.forEach(task => savedList.append(createSavedTaskCard(task)));
  const filterName = { all: "전체", active: "진행 중", done: "완료" }[currentFilter];
  const resultText = `${filterName} 과제 ${visibleTasks.length}개 표시`;
  const result = document.querySelector("#saved-result");
  if (result.textContent !== resultText) result.textContent = resultText;
  savedEmpty.hidden = visibleTasks.length > 0;
  const hasTasks = savedTasks.length > 0;
  document.querySelector("#saved-empty-title").textContent = !hasTasks ? "아직 추가한 과제가 없어요" :
    currentFilter === "done" ? "완료한 과제가 없어요" : "진행 중인 과제가 없어요";
  document.querySelector("#saved-empty-help").textContent = hasTasks ?
    "다른 상태의 과제를 확인하려면 전체 과제 보기를 눌러 주세요." :
    "첫 과제의 이름과 마감을 정하고 계획을 확정해 보세요.";
  document.querySelector("#saved-first-plan").hidden = hasTasks;
  document.querySelector("#saved-show-all").hidden = !hasTasks;
}

async function addPlanToList(plan) {
  if (currentSavedTaskId || planSubmitState === "loading") return;
  // 저장이 끝나기 전 탭이 새로고침되더라도 3단계 요약에서 다시 확인할 수 있게 합니다.
  savePlanDraft();
  setPlanSubmitState("loading", "과제 목록에 저장하고 있어요. 잠시 기다려 주세요.");
  showPlanStep(4, false);
  // 저장 안내가 화면에 표시된 뒤 브라우저 저장 결과를 확인합니다.
  await new Promise(resolve => window.setTimeout(resolve, 400));
  // 다른 탭의 변경을 확인한 뒤에만 중복 여부를 판단하고 새 항목을 추가합니다.
  loadSavedTasks(true);
  const existing = storageWritable && savedTasks.find(task => task.title === plan.title &&
    task.course === plan.course && task.deadline === plan.deadline);
  if (existing) {
    currentSavedTaskId = existing.id;
    setPlanSubmitState("success", "같은 계획이 이미 목록에 있어요. 기존 과제를 확인해 주세요.");
  } else {
    const task = { ...plan, id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, completed: false };
    const nextTasks = [...savedTasks, task];
    // 성공한 경우에만 화면 목록을 바꿔 실패한 저장을 완료로 안내하지 않습니다.
    if (!persistSavedTasks(nextTasks)) {
      showStorageWarning(storageWritable ?
        "새 과제를 저장하지 못했어요. 작성한 내용은 그대로 남아 있어요. 브라우저의 저장 권한과 여유 공간을 확인한 뒤 다시 저장해 주세요." :
        "기존 목록을 읽지 못해 새 과제를 저장하지 못했어요. 원본은 덮어쓰지 않았습니다. 브라우저의 저장 설정과 기존 데이터를 확인해 주세요.");
      setPlanSubmitState("error", "저장하지 못했어요. 작성한 내용은 그대로예요. 브라우저의 저장 설정과 여유 공간을 확인한 뒤 ‘다시 저장하기’를 눌러 주세요.");
      if (location.hash === "#plan-flow") planSaveButton.focus({ preventScroll: true });
      return;
    }
    savedTasks = nextTasks;
    currentSavedTaskId = task.id;
    setPlanSubmitState("success", "내 과제 목록에 추가했어요.");
  }
  clearPlanDraft("이 탭의 임시 내용을 지웠어요.");
  renderSavedTasks();
  if (location.hash === "#plan-flow") planViewList.focus({ preventScroll: true });
}

function selectSavedFilter(filter) {
  currentFilter = filter;
  savedListMessage.textContent = "";
  renderSavedTasks();
}

function viewSavedList() {
  markDestination("my-tasks");
  selectSavedFilter("all");
  savedSection.scrollIntoView({ block: "start" });
  const target = document.getElementById(`saved-open-${currentSavedTaskId}`);
  (target || savedHeading).focus({ preventScroll: true });
}

function renderSavedDetail(task) {
  document.querySelector("#saved-detail-title").textContent = task.title;
  document.querySelector("#saved-detail-course").textContent = task.course || "과목 미지정";
  document.querySelector("#saved-detail-deadline").textContent = task.deadline || "마감일 없음";
  document.querySelector("#saved-detail-status").textContent = task.completed ? "완료" : "진행 중";
  savedToggleStatus.textContent = task.completed ? "진행 중으로 되돌리기" : "완료로 표시";
}

function openSavedTask(id) {
  const task = savedTasks.find(item => item.id === id);
  if (!task) return;
  detailTaskId = id;
  savedDetailFeedback.textContent = "";
  savedDeleteConfirm.hidden = true;
  savedDetailActions.hidden = false;
  renderSavedDetail(task);
  savedModal.open(document.getElementById(`saved-open-${id}`));
}

function toggleTaskCompletion(id) {
  const task = savedTasks.find(item => item.id === id);
  if (!task) return null;
  task.completed = !task.completed;
  const stored = persistSavedTasks();
  renderSavedTasks();
  if (savedDialog.open && detailTaskId === id) renderSavedDetail(task);
  return { task, stored };
}

function taskCompletionMessage(task, stored) {
  return (task.completed ? "완료로 표시했어요." : "진행 중으로 되돌렸어요.") +
    (stored ? "" : " 이번 변경은 저장하지 못했어요.");
}

function toggleSavedStatus() {
  const result = toggleTaskCompletion(detailTaskId);
  if (result) savedDetailFeedback.textContent = taskCompletionMessage(result.task, result.stored);
}

function toggleSavedCard(id) {
  const result = toggleTaskCompletion(id);
  if (!result) return;
  savedListMessage.textContent = `${result.task.title} · ${taskCompletionMessage(result.task, result.stored)}`;
  // 현재 필터에서 카드가 사라져도 키보드 탐색을 계속할 수 있습니다.
  const target = document.getElementById(`saved-toggle-${id}`) ||
    document.querySelector('#saved-filter [aria-pressed="true"]');
  target.focus();
}

function cancelSavedDelete() {
  savedDeleteConfirm.hidden = true;
  savedDetailActions.hidden = false;
  document.querySelector("#saved-delete").focus();
}

function deleteSavedTask() {
  savedTasks = savedTasks.filter(task => task.id !== detailTaskId);
  const stored = persistSavedTasks();
  if (currentSavedTaskId === detailTaskId) {
    currentSavedTaskId = null;
    setPlanSubmitState("removed", "다른 과제를 등록하려면 새 계획을 시작해 주세요.");
  }
  renderSavedTasks();
  savedListMessage.textContent = "과제를 목록에서 삭제했어요." + (stored ? "" : " 이번 변경은 저장하지 못했어요.");
  savedModal.close();
}

savedList.addEventListener("click", event => {
  const button = event.target.closest("button[data-action][data-task-id]");
  if (!button || !savedList.contains(button)) return;
  if (button.dataset.action === "open") openSavedTask(button.dataset.taskId);
  else if (button.dataset.action === "toggle") toggleSavedCard(button.dataset.taskId);
});
planViewList.addEventListener("click", viewSavedList);
savedFilterButtons.forEach(button => {
  button.addEventListener("click", () => selectSavedFilter(button.dataset.filter));
});
document.querySelector("#saved-show-all").addEventListener("click", () => {
  selectSavedFilter("all");
  document.querySelector('#saved-filter [data-filter="all"]').focus();
});
document.querySelector("#saved-new-plan").addEventListener("click", requestNewPlan);
document.querySelector("#saved-first-plan").addEventListener("click", requestNewPlan);
savedToggleStatus.addEventListener("click", toggleSavedStatus);
document.querySelector("#saved-close").addEventListener("click", () => savedModal.close());
document.querySelector("#saved-delete").addEventListener("click", () => {
  savedDetailActions.hidden = true;
  savedDeleteConfirm.hidden = false;
  document.querySelector("#saved-delete-cancel").focus();
});
document.querySelector("#saved-delete-cancel").addEventListener("click", cancelSavedDelete);
document.querySelector("#saved-delete-submit").addEventListener("click", deleteSavedTask);
loadSavedTasks();
renderSavedTasks();

// 메뉴 링크, 계획 시작 버튼, 목록 보기 버튼이 같은 주소 체계를 사용합니다.
const navigationBar = document.querySelector("#navigation-bar");
const mainNav = document.querySelector("#main-nav");
const menuToggle = document.querySelector("#menu-toggle");
const mobileNavTools = document.querySelector("#mobile-nav-tools");
const navLocation = document.querySelector("#nav-location");
const destinations = new Map([...mainNav.querySelectorAll("a")].map(link => {
  const id = link.hash.slice(1);
  return [id, { link, section: document.getElementById(id) }];
}));
let trackingScroll = false;
let scrollFrame = 0;

function paintDestination(id) {
  for (const [key, { link }] of destinations) {
    const selected = key === id;
    link.classList.toggle("is-current", selected);
    if (selected) {
      link.setAttribute("aria-current", "location");
      navLocation.textContent = link.textContent;
      document.title = link.textContent.trim() + " | 모아봄";
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

function markDestination(id) {
  trackingScroll = false;
  if (location.hash !== "#" + id) history.pushState(null, "", "#" + id);
  paintDestination(id);
}

function setMenuOpen(open) {
  open = smallScreen.matches && open;
  mobileNavTools.hidden = !smallScreen.matches;
  mainNav.hidden = smallScreen.matches && !open;
  menuToggle.setAttribute("aria-expanded", String(open));
  menuToggle.textContent = open ? "메뉴 닫기" : "메뉴 열기";
  if (!open) {
    document.documentElement.style.setProperty("--nav-height", navigationBar.offsetHeight + "px");
  }
}

function visitSection(id) {
  if (!destinations.has(id)) return;
  const { section } = destinations.get(id);
  if (id === "plan-flow" && planSubmitState !== "loading") {
    startPlan();
    return;
  }
  section.scrollIntoView({ block: "start" });
  const heading = section.querySelector("h2");
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function restoreDestination() {
  trackingScroll = false;
  for (const dialog of document.querySelectorAll("dialog[open]")) {
    dialogControllers.get(dialog).close({ restore: false });
  }
  setMenuOpen(false);
  const id = location.hash.slice(1);
  paintDestination(destinations.has(id) ? id : "about");
  if (destinations.has(id)) visitSection(id);
}

mainNav.addEventListener("click", event => {
  const link = event.target.closest("a");
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const id = link.hash.slice(1);
  setMenuOpen(false);
  markDestination(id);
  visitSection(id);
});

// 화면뿐 아니라 키보드의 다음 이동 위치도 본문 안으로 옮깁니다.
document.querySelector(".skip-link").addEventListener("click", event => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  trackingScroll = false;
  setMenuOpen(false);
  if (location.hash !== "#main-content") history.pushState(null, "", "#main-content");
  paintDestination("about");
  const main = document.querySelector("#main-content");
  main.scrollIntoView({ block: "start" });
  main.focus({ preventScroll: true });
});

menuToggle.addEventListener("click", () => setMenuOpen(mainNav.hidden));
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && smallScreen.matches && !mainNav.hidden) {
    setMenuOpen(false);
    menuToggle.focus();
    event.preventDefault();
  }
});
navigationBar.addEventListener("focusout", event => {
  if (smallScreen.matches && !navigationBar.contains(event.relatedTarget)) setMenuOpen(false);
});
document.addEventListener("pointerdown", event => {
  if (smallScreen.matches && !mainNav.hidden && !navigationBar.contains(event.target)) setMenuOpen(false);
});
smallScreen.addEventListener("change", () => {
  const focusInNav = mainNav.contains(document.activeElement);
  const focusOnToggle = document.activeElement === menuToggle;
  setMenuOpen(false);
  if (smallScreen.matches && focusInNav) menuToggle.focus({ preventScroll: true });
  if (!smallScreen.matches && focusOnToggle) mainNav.querySelector("[aria-current]").focus({ preventScroll: true });
});
window.addEventListener("hashchange", restoreDestination);
window.addEventListener("pageshow", event => { if (event.persisted) restoreDestination(); });

// 직접 스크롤할 때도 보이는 영역을 표시하되, 방문 기록을 구역마다 늘리지 않습니다.
function beginScroll(event) {
  if (menuToggle.getAttribute("aria-expanded") === "true" || document.querySelector("dialog[open]")) return;
  if (event.type === "keydown" && (!["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "].includes(event.key)
      || event.target.closest("input, select, textarea, button, [role=tablist]"))) return;
  if (event.type === "pointerdown" && event.clientX < document.documentElement.clientWidth) return;
  trackingScroll = true;
}
for (const name of ["wheel", "touchmove", "pointerdown", "keydown"]) {
  window.addEventListener(name, beginScroll, { passive: true });
}
function syncVisibleSection() {
    scrollFrame = 0;
    if (!trackingScroll) return;
    const top = navigationBar.offsetHeight + 32;
    let id = "about";
    for (const [key, { section }] of destinations) {
      if (!section.hidden && section.getBoundingClientRect().top <= top) id = key;
    }
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) id = "signup";
    if (location.hash !== "#" + id) {
      history.replaceState(history.state, "", "#" + id);
      paintDestination(id);
    }
}
window.addEventListener("scroll", () => {
  if (trackingScroll && !scrollFrame) scrollFrame = requestAnimationFrame(syncVisibleSection);
}, { passive: true });
window.addEventListener("scrollend", () => {
  cancelAnimationFrame(scrollFrame);
  syncVisibleSection();
  trackingScroll = false;
});

document.querySelector("#plan-nav-item").hidden = false;
navigationBar.classList.add("is-ready");
restorePlanDraft();
restoreDestination();
new ResizeObserver(() => {
  if (menuToggle.getAttribute("aria-expanded") === "false") {
    document.documentElement.style.setProperty("--nav-height", navigationBar.offsetHeight + "px");
  }
}).observe(navigationBar);
