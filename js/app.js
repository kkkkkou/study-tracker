import {
  StudyRepository,
  getDefaultDailySchedule,
  getDefaultDinoMilestones,
  SUBJECT_PALETTE,
} from './storage.js';
import {
  WEEKDAY_ORDER,
  WEEKDAY_LABELS,
  toLocalDateStr,
  addDays,
  formatDateWithWeekday,
  formatClock,
  formatDuration,
  formatMinutesLabel,
  sumScheduledMinutesInRange,
  computeProjectMetrics,
  computeAnalytics,
  computeSubjectBreakdown,
  computeDinoState,
} from './progress.js';
import { renderDinoIllustration, renderStageThumb } from './dino.js';

const PROJECT_COLORS = ['#007AFF', '#5856D6', '#34C759', '#FF9500', '#FF2D55', '#00C7BE'];

const repo = new StudyRepository();

const uiState = {
  activeTab: 'home', // 'home' | 'dino' | 'stats' | 'settings'
  detailProjectId: null, // 若不為 null，顯示單一項目詳情子頁
  detailSearchQuery: '',
  detailSubjectFilter: 'all',
  selectedTimerSubjectId: null,
  dinoProjectId: null,
  statsRangeDays: 7,
  statsProjectId: 'all',
  selectedChartDate: null,
  modalProjectColor: PROJECT_COLORS[0],
  modalProjectMode: 'deadline',
  modalSubjects: [],
};

// --- DOM 參照 ---
const el = {
  views: {
    home: document.getElementById('view-home'),
    detail: document.getElementById('view-project-detail'),
    dino: document.getElementById('view-dino'),
    stats: document.getElementById('view-stats'),
    settings: document.getElementById('view-settings'),
  },
  floatingBar: document.getElementById('floating-timer-bar'),
  floatingDot: document.getElementById('floating-timer-dot'),
  floatingProject: document.getElementById('floating-timer-project'),
  floatingClock: document.getElementById('floating-timer-clock'),

  homeDateSubtitle: document.getElementById('home-date-subtitle'),
  globalAlertContainer: document.getElementById('global-alert-container'),
  timerProjectSelect: document.getElementById('timer-project-select'),
  timerSubjectRow: document.getElementById('timer-subject-row'),
  timerStatusPill: document.getElementById('timer-status-pill'),
  timerClock: document.getElementById('timer-clock'),
  timerHint: document.getElementById('timer-hint'),
  timerControls: document.getElementById('timer-controls'),
  projectsList: document.getElementById('projects-list'),

  detailHeader: document.getElementById('project-detail-header'),
  detailSubjectsCard: document.getElementById('detail-subjects-card'),
  detailSubjectFilterChips: document.getElementById('detail-subject-filter-chips'),
  detailSessionCount: document.getElementById('detail-session-count'),
  detailSearchInput: document.getElementById('detail-search-input'),
  detailSessionsList: document.getElementById('detail-sessions-list'),

  dinoProjectSelect: document.getElementById('dino-project-select'),
  dinoStageContainer: document.getElementById('dino-stage-container'),
  dinoSubjectsContainer: document.getElementById('dino-subjects-container'),
  dinoCodexContainer: document.getElementById('dino-codex-container'),
  btnDinoMilestones: document.getElementById('btn-dino-milestones'),

  statsProjectFilter: document.getElementById('stats-project-filter'),
  statsKpiGrid: document.getElementById('stats-kpi-grid'),
  chartSummarySubtitle: document.getElementById('chart-summary-subtitle'),
  chartDayTooltip: document.getElementById('chart-selected-day-info'),
  barChartContainer: document.getElementById('bar-chart-container'),

  themeSegmented: document.getElementById('theme-segmented'),
  toast: document.getElementById('toast'),

  // Project Modal
  modalProject: document.getElementById('modal-project'),
  projectModalTitle: document.getElementById('project-modal-title'),
  projId: document.getElementById('proj-id'),
  projName: document.getElementById('proj-name'),
  projColorPicker: document.getElementById('proj-color-picker'),
  projModeSegmented: document.getElementById('proj-mode-segmented'),
  weeklySumBadge: document.getElementById('weekly-sum-badge'),
  presetWeekdayHours: document.getElementById('preset-weekday-hours'),
  presetWeekendHours: document.getElementById('preset-weekend-hours'),
  dailyScheduleGrid: document.getElementById('daily-schedule-grid'),
  projStartDate: document.getElementById('proj-start-date'),
  projDeadlineGroup: document.getElementById('proj-deadline-group'),
  projDeadlineDate: document.getElementById('proj-deadline-date'),
  projTargetHoursGroup: document.getElementById('proj-target-hours-group'),
  projTargetHours: document.getElementById('proj-target-hours'),
  projScheduleProjection: document.getElementById('proj-schedule-projection'),
  projSubjectInput: document.getElementById('proj-subject-input'),
  projSubjectsList: document.getElementById('proj-subjects-list'),
  projDeleteZone: document.getElementById('proj-delete-zone'),

  // Session Modal
  modalSession: document.getElementById('modal-session'),
  sessionModalTitle: document.getElementById('session-modal-title'),
  sessId: document.getElementById('sess-id'),
  sessFromTimer: document.getElementById('sess-from-timer'),
  sessRawSeconds: document.getElementById('sess-raw-seconds'),
  sessProject: document.getElementById('sess-project'),
  sessSubjectGroup: document.getElementById('sess-subject-group'),
  sessSubject: document.getElementById('sess-subject'),
  sessDate: document.getElementById('sess-date'),
  sessHours: document.getElementById('sess-hours'),
  sessMinutes: document.getElementById('sess-minutes'),
  sessDurationNote: document.getElementById('sess-duration-note'),
  sessNote: document.getElementById('sess-note'),
  sessDeleteZone: document.getElementById('sess-delete-zone'),

  // Dino Milestones Modal
  modalDinoMilestones: document.getElementById('modal-dino-milestones'),
  dinoModalProjectName: document.getElementById('dino-modal-project-name'),
  dinoMsHatch: document.getElementById('dino-ms-hatch'),
  dinoMsTeen: document.getElementById('dino-ms-teen'),
  dinoMsAdult: document.getElementById('dino-ms-adult'),
  dinoMsKing: document.getElementById('dino-ms-king'),
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let toastTimer = null;
function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.add('hidden');
  }, 2400);
}

// --- 主題套用 ---
function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.setAttribute('data-theme', theme);
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  for (const btn of el.themeSegmented.querySelectorAll('.seg-btn')) {
    btn.classList.toggle('active', btn.dataset.theme === theme);
  }
}

// --- 導覽切換 ---
function switchTab(tabName) {
  uiState.activeTab = tabName;
  if (tabName !== 'home') {
    uiState.detailProjectId = null;
  }
  renderAll();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function openProjectDetail(projectId) {
  uiState.activeTab = 'home';
  uiState.detailProjectId = projectId;
  uiState.detailSearchQuery = '';
  uiState.detailSubjectFilter = 'all';
  el.detailSearchInput.value = '';
  renderAll();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// --- 渲染主入口 ---
function renderAll() {
  const state = repo.getState();
  applyTheme(state.settings.theme);

  // 切換可視區塊
  const showingDetail = uiState.activeTab === 'home' && Boolean(uiState.detailProjectId);
  el.views.home.classList.toggle('hidden', !(uiState.activeTab === 'home' && !showingDetail));
  el.views.detail.classList.toggle('hidden', !showingDetail);
  el.views.dino.classList.toggle('hidden', uiState.activeTab !== 'dino');
  el.views.stats.classList.toggle('hidden', uiState.activeTab !== 'stats');
  el.views.settings.classList.toggle('hidden', uiState.activeTab !== 'settings');

  for (const btn of document.querySelectorAll('.tab-item')) {
    btn.classList.toggle('active', btn.dataset.tab === uiState.activeTab);
  }

  renderFloatingTimerBar(state);

  if (showingDetail) {
    renderProjectDetail(state);
  } else if (uiState.activeTab === 'home') {
    renderHome(state);
  } else if (uiState.activeTab === 'dino') {
    renderDinoTab(state);
  } else if (uiState.activeTab === 'stats') {
    renderStats(state);
  }
}

function renderFloatingTimerBar(state) {
  const active = state.activeTimer;
  const onHomeMain = uiState.activeTab === 'home' && !uiState.detailProjectId;
  if (!active || onHomeMain) {
    el.floatingBar.classList.add('hidden');
    return;
  }
  const proj = state.projects.find((p) => p.id === active.projectId);
  const elapsed = repo.getActiveTimerElapsedSeconds();
  el.floatingBar.classList.remove('hidden');
  el.floatingDot.classList.toggle('paused', active.status === 'paused');
  el.floatingProject.textContent = `${proj ? proj.name : '學習中'}${active.status === 'paused' ? '（已暫停）' : ''}`;
  el.floatingClock.textContent = formatClock(elapsed);
}

// --- 首頁渲染 ---
function renderHome(state) {
  const todayStr = toLocalDateStr();
  el.homeDateSubtitle.textContent = formatDateWithWeekday(todayStr);

  const active = state.activeTimer;
  const liveElapsed = active ? repo.getActiveTimerElapsedSeconds() : 0;

  // 項目下拉選單與子科目快選
  let currentTimerProject = null;
  if (state.projects.length === 0) {
    el.timerProjectSelect.innerHTML = `<option value="">請先新增學習項目</option>`;
    el.timerProjectSelect.disabled = true;
  } else {
    const selectedId = active ? active.projectId : (state.settings.selectedProjectId || state.projects[0].id);
    currentTimerProject = state.projects.find((p) => p.id === selectedId) || state.projects[0];
    el.timerProjectSelect.innerHTML = state.projects
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}" ${p.id === currentTimerProject.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`
      )
      .join('');
    el.timerProjectSelect.disabled = Boolean(active); // 計時進行中鎖定切換項目
  }

  // 子科目快選膠囊
  const timerSubjects = currentTimerProject?.subjects || [];
  if (timerSubjects.length > 0) {
    const activeSubId = active ? active.subjectId : uiState.selectedTimerSubjectId;
    const validSubId = timerSubjects.some((s) => s.id === activeSubId) ? activeSubId : null;
    if (!active) uiState.selectedTimerSubjectId = validSubId;

    el.timerSubjectRow.classList.remove('hidden');
    el.timerSubjectRow.innerHTML = [
      `<button type="button" class="subject-chip ${!validSubId ? 'active' : ''}" data-timer-sub="">不指定科目</button>`,
      ...timerSubjects.map(
        (sub) => `
          <button type="button" class="subject-chip ${validSubId === sub.id ? 'active' : ''}" data-timer-sub="${escapeHtml(sub.id)}">
            <span class="subject-chip-dot" style="background:${escapeHtml(sub.color)}"></span>
            ${escapeHtml(sub.name)}
          </button>
        `
      ),
    ].join('');

    for (const chip of el.timerSubjectRow.querySelectorAll('[data-timer-sub]')) {
      chip.addEventListener('click', () => {
        const subId = chip.dataset.timerSub || null;
        if (repo.getState().activeTimer) {
          repo.setActiveTimerSubject(subId);
        } else {
          uiState.selectedTimerSubjectId = subId;
        }
        renderHome(repo.getState());
      });
    }
  } else {
    el.timerSubjectRow.classList.add('hidden');
    el.timerSubjectRow.innerHTML = '';
    if (!active) uiState.selectedTimerSubjectId = null;
  }

  // 計時器狀態與按鈕
  el.timerClock.textContent = formatClock(liveElapsed);
  if (!active) {
    el.timerStatusPill.className = 'timer-state-pill idle';
    el.timerStatusPill.textContent = '準備就緒';
    el.timerHint.textContent =
      state.projects.length === 0
        ? '先建立你第一個學習項目，設定平日同假日目標時長'
        : '鎖機或切換 App 仍會透過時間戳 100% 準確計時';
    el.timerControls.innerHTML =
      state.projects.length === 0
        ? `<button type="button" class="ios-btn primary" id="btn-cta-first-proj">＋ 建立第一個學習項目</button>`
        : `<button type="button" class="ios-btn primary" id="btn-timer-start">開始學習計時</button>`;
  } else if (active.status === 'running') {
    el.timerStatusPill.className = 'timer-state-pill running';
    el.timerStatusPill.textContent = '計時進行中';
    el.timerHint.textContent = '專注學習中 — 隨時可鎖機，返嚟時間會自動接續';
    el.timerControls.innerHTML = `
      <button type="button" class="ios-btn warning" id="btn-timer-pause">暫停</button>
      <button type="button" class="ios-btn success" id="btn-timer-finish">結束並寫心得</button>
    `;
  } else {
    el.timerStatusPill.className = 'timer-state-pill paused';
    el.timerStatusPill.textContent = '已暫停';
    el.timerHint.textContent = '休息完撳「繼續」，或撳「結束並寫心得」儲存記錄';
    el.timerControls.innerHTML = `
      <button type="button" class="ios-btn secondary" id="btn-timer-discard" style="flex:0.65">放棄</button>
      <button type="button" class="ios-btn primary" id="btn-timer-resume">繼續</button>
      <button type="button" class="ios-btn success" id="btn-timer-finish">結束記錄</button>
    `;
  }

  // 計算所有項目進度指標
  const projectMetricsList = state.projects.map((p) => {
    const extra = active && active.projectId === p.id ? liveElapsed : 0;
    return {
      project: p,
      metrics: computeProjectMetrics(p, state.sessions, { activeTimerSeconds: extra }),
    };
  });

  // 頂部全局落後追進度警示
  const behindItems = projectMetricsList.filter((x) => x.metrics.status === 'behind');
  if (behindItems.length > 0) {
    const totalDebtSec = behindItems.reduce((acc, x) => acc + x.metrics.pastShortfallSeconds, 0);
    const totalFastestCatchUpSec = behindItems.reduce((acc, x) => acc + x.metrics.catchUpTodaySeconds, 0);
    const names = behindItems.map((x) => `「${escapeHtml(x.project.name)}」`).join('、');
    el.globalAlertContainer.innerHTML = `
      <div class="global-behind-banner">
        <span class="global-behind-icon"></span>
        <div class="global-behind-body">
          <p class="global-behind-title">追進度提醒：你有 ${behindItems.length} 個項目進度落後</p>
          <p class="global-behind-desc">
            ${names} 目前累積欠 <strong>${formatDuration(totalDebtSec)}</strong>；若要最快今日完全追平（連同今日原定目標），合共仲需學 <strong>${formatDuration(totalFastestCatchUpSec)}</strong>。
          </p>
        </div>
      </div>
    `;
  } else {
    el.globalAlertContainer.innerHTML = '';
  }

  // 項目列表卡片（支援單個項目獨立折疊／展開）
  const collapsedSet = new Set(state.settings.collapsedProjectIds || []);
  if (projectMetricsList.length === 0) {
    el.projectsList.innerHTML = `
      <div class="empty-state">
        <h3 class="empty-state-title">尚未建立學習項目</h3>
        <p class="empty-state-desc">新增你想追蹤嘅科目或技能，自訂星期一至日學習時數，系統會自動幫你盯緊進度！</p>
        <button type="button" class="ios-btn primary" id="btn-empty-new-proj">＋ 新增學習項目</button>
      </div>
    `;
  } else {
    el.projectsList.innerHTML = projectMetricsList
      .map(({ project, metrics }) => {
        const pctDisplay = `${Math.min(999, metrics.completionPct).toFixed(1)}%`;
        const fillWidth = Math.min(100, Math.max(0, metrics.completionPct));
        const markerLeft = Math.min(100, Math.max(0, metrics.expectedPct));
        const isRunningThis = active && active.projectId === project.id;
        const isCardCollapsed = collapsedSet.has(project.id);

        const targetDesc =
          metrics.goalMode === 'deadline'
            ? `目標 ${formatDuration(metrics.periodTargetSeconds)} · 截止 ${metrics.deadlineDate}`
            : `本週已學 ${formatDuration(metrics.periodActualSeconds)} / 目標 ${formatDuration(metrics.periodTargetSeconds)}`;

        const collapseBtnHtml = `
          <button
            type="button"
            class="card-collapse-btn"
            data-toggle-card="${escapeHtml(project.id)}"
            aria-expanded="${String(!isCardCollapsed)}"
            aria-label="${isCardCollapsed ? '展開項目' : '折疊項目'}"
          >
            <svg class="collapse-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M5 7.5L10 12.5L15 7.5"></path>
            </svg>
          </button>
        `;

        if (isCardCollapsed) {
          return `
            <article class="project-card is-collapsed ${metrics.status === 'behind' ? 'is-behind' : ''}" data-project-card="${escapeHtml(project.id)}">
              <div class="proj-card-top">
                <div class="proj-title-group">
                  <span class="proj-color-dot" style="background:${escapeHtml(project.color)}"></span>
                  <h3 class="proj-name">${escapeHtml(project.name)}</h3>
                </div>
                <div class="proj-top-right">
                  <span class="status-badge ${metrics.tone}">
                    <span class="status-light"></span>
                    ${escapeHtml(metrics.badgeText)}
                  </span>
                  ${collapseBtnHtml}
                </div>
              </div>
              <div class="proj-collapsed-summary">
                <span class="tabular-nums">
                  <strong>${formatDuration(metrics.totalAllTimeSeconds, { compact: true })}</strong> ·
                  <span style="color:${escapeHtml(project.color)}; font-weight:700">${pctDisplay}</span>
                </span>
                <button
                  type="button"
                  class="quick-start-btn ${isRunningThis ? 'active-running' : ''}"
                  data-quick-start="${escapeHtml(project.id)}"
                >
                  ${isRunningThis ? '計時中 ●' : '▶ 計時'}
                </button>
              </div>
            </article>
          `;
        }

        return `
          <article class="project-card ${metrics.status === 'behind' ? 'is-behind' : ''}" data-project-card="${escapeHtml(project.id)}">
            <div class="proj-card-top">
              <div class="proj-title-group">
                <span class="proj-color-dot" style="background:${escapeHtml(project.color)}"></span>
                <h3 class="proj-name">${escapeHtml(project.name)}</h3>
                <span class="proj-mode-tag">${escapeHtml(metrics.goalModeLabel)}</span>
              </div>
              <div class="proj-top-right">
                <span class="status-badge ${metrics.tone}">
                  <span class="status-light"></span>
                  ${escapeHtml(metrics.badgeText)}
                </span>
                ${collapseBtnHtml}
              </div>
            </div>

            <div class="proj-metrics-row">
              <div>
                <span class="proj-total-time tabular-nums">${formatDuration(metrics.totalAllTimeSeconds)}</span>
                <span class="proj-total-sub">總累計</span>
              </div>
              <div class="proj-pct-number tabular-nums" style="color:${escapeHtml(project.color)}">${pctDisplay}</div>
            </div>

            <div class="progress-track-wrap" title="直線標記為截至今日應達進度 (${metrics.expectedPct.toFixed(0)}%)">
              <div class="progress-track">
                <div class="progress-fill" style="width:${fillWidth}%; background:${escapeHtml(project.color)}"></div>
              </div>
              <div class="expected-marker" style="left:${markerLeft}%"></div>
            </div>

            <div class="progress-legend-row">
              <span>${escapeHtml(targetDesc)}</span>
              <span>今日應達 ${metrics.expectedPct.toFixed(0)}%</span>
            </div>

            <div class="catchup-callout ${metrics.tone}">
              <span>${escapeHtml(metrics.catchUpText)}</span>
            </div>

            <div class="proj-card-footer">
              <span>共 ${metrics.sessionCount} 筆記錄 · 點擊查看心得 ›</span>
              <button
                type="button"
                class="quick-start-btn ${isRunningThis ? 'active-running' : ''}"
                data-quick-start="${escapeHtml(project.id)}"
              >
                ${isRunningThis ? '計時中 ●' : '▶ 開始計時'}
              </button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  bindHomeDynamicButtons();
}

function bindHomeDynamicButtons() {
  document.getElementById('btn-cta-first-proj')?.addEventListener('click', () => openProjectModal());
  document.getElementById('btn-empty-new-proj')?.addEventListener('click', () => openProjectModal());

  document.getElementById('btn-timer-start')?.addEventListener('click', () => {
    const pid = el.timerProjectSelect.value;
    if (!pid) return openProjectModal();
    repo.startTimer(pid, Date.now(), uiState.selectedTimerSubjectId);
    renderAll();
  });

  document.getElementById('btn-timer-pause')?.addEventListener('click', () => {
    repo.pauseTimer();
    renderAll();
  });

  document.getElementById('btn-timer-resume')?.addEventListener('click', () => {
    repo.resumeTimer();
    renderAll();
  });

  document.getElementById('btn-timer-discard')?.addEventListener('click', () => {
    if (confirm('確定要放棄目前呢段計時嗎？（放棄後唔會儲存）')) {
      repo.discardTimer();
      renderAll();
    }
  });

  document.getElementById('btn-timer-finish')?.addEventListener('click', () => {
    openFinishTimerModal();
  });

  for (const startBtn of el.projectsList.querySelectorAll('[data-quick-start]')) {
    startBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pid = startBtn.dataset.quickStart;
      const active = repo.getState().activeTimer;
      if (active && active.projectId === pid) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (active && active.projectId !== pid) {
        if (!confirm('目前另一個項目正在計時中，要切換並重新開始新項目計時嗎？')) return;
      }
      repo.startTimer(pid);
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  for (const toggleBtn of el.projectsList.querySelectorAll('[data-toggle-card]')) {
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      repo.toggleProjectCollapsed(toggleBtn.dataset.toggleCard);
      renderHome(repo.getState());
    });
  }

  for (const card of el.projectsList.querySelectorAll('[data-project-card]')) {
    card.addEventListener('click', () => {
      openProjectDetail(card.dataset.projectCard);
    });
  }
}

// --- 共用元件：子科目時長分佈卡片 ---
function renderSubjectBreakdownCardHtml(breakdown, title = '各科目學習時長分佈') {
  if (!breakdown.hasSubjects) return '';
  const hasAnyTime = breakdown.totalSeconds > 0;
  const segmentsHtml = hasAnyTime
    ? breakdown.items
        .filter((it) => it.seconds > 0)
        .map(
          (it) =>
            `<div class="subject-stacked-seg" style="width:${Math.max(2, it.pct)}%; background:${escapeHtml(it.color)}" title="${escapeHtml(it.name)} ${it.pct.toFixed(1)}%"></div>`
        )
        .join('')
    : '';

  const rowsHtml = breakdown.items
    .map(
      (it) => `
      <div class="subject-breakdown-row">
        <div class="subject-breakdown-left">
          <span class="subject-chip-dot" style="background:${escapeHtml(it.color)}"></span>
          <span>${escapeHtml(it.name)}</span>
        </div>
        <div class="subject-breakdown-right tabular-nums">
          <strong>${formatDuration(it.seconds)}</strong>
          <span>${it.pct.toFixed(1)}%</span>
        </div>
      </div>
    `
    )
    .join('');

  return `
    <div class="card">
      <h3 class="card-title">${escapeHtml(title)}</h3>
      <div class="subject-stacked-bar">
        ${segmentsHtml}
      </div>
      <div class="subject-breakdown-list">
        ${rowsHtml}
      </div>
    </div>
  `;
}

// --- 單一項目詳情頁渲染 ---
function renderProjectDetail(state) {
  const project = state.projects.find((p) => p.id === uiState.detailProjectId);
  if (!project) {
    uiState.detailProjectId = null;
    renderHome(state);
    return;
  }

  const active = state.activeTimer;
  const extra = active && active.projectId === project.id ? repo.getActiveTimerElapsedSeconds() : 0;
  const activeSubId = active && active.projectId === project.id ? active.subjectId : null;
  const m = computeProjectMetrics(project, state.sessions, { activeTimerSeconds: extra });
  const breakdown = computeSubjectBreakdown(project, state.sessions, {
    activeTimerSeconds: extra,
    activeSubjectId: activeSubId,
  });
  const subjectMap = new Map((project.subjects || []).map((s) => [s.id, s]));
  const todayDow = new Date().getDay();

  const fillWidth = Math.min(100, Math.max(0, m.completionPct));
  const markerLeft = Math.min(100, Math.max(0, m.expectedPct));

  const schedulePillsHtml = WEEKDAY_ORDER.map((dow) => {
    const mins = project.dailySchedule?.[dow] ?? 0;
    return `
      <div class="schedule-pill ${dow === todayDow ? 'is-today' : ''}">
        <span class="schedule-pill-day">週${WEEKDAY_LABELS[dow]}</span>
        <span class="schedule-pill-val">${formatMinutesLabel(mins)}</span>
      </div>
    `;
  }).join('');

  const metaLine =
    m.goalMode === 'deadline'
      ? `開始 ${m.startDate} · 截止 ${m.deadlineDate} · 總目標 ${formatDuration(m.periodTargetSeconds)}`
      : `開始計算 ${m.startDate} · 每週計劃共 ${formatDuration(m.weeklyScheduleMinutes * 60)}`;

  el.detailHeader.innerHTML = `
    <div class="card">
      <div class="proj-card-top">
        <div class="proj-title-group">
          <span class="proj-color-dot" style="background:${escapeHtml(project.color)}"></span>
          <h1 class="card-title" style="font-size:22px">${escapeHtml(project.name)}</h1>
        </div>
        <span class="status-badge ${m.tone}">
          <span class="status-light"></span>
          ${escapeHtml(m.badgeText)}
        </span>
      </div>
      <p class="card-subtitle" style="margin-top:6px">${escapeHtml(metaLine)}</p>

      <div class="proj-metrics-row" style="margin-top:16px">
        <div>
          <span class="proj-total-time tabular-nums" style="font-size:28px">${formatDuration(m.totalAllTimeSeconds)}</span>
          <span class="proj-total-sub">累計總時間</span>
        </div>
        <div style="text-align:right">
          <div class="proj-pct-number tabular-nums" style="font-size:22px; color:${escapeHtml(project.color)}">${m.completionPct.toFixed(1)}%</div>
          <span class="proj-total-sub">${m.goalMode === 'deadline' ? '完成總目標' : '本週完成率'}</span>
        </div>
      </div>

      <div class="progress-track-wrap">
        <div class="progress-track">
          <div class="progress-fill" style="width:${fillWidth}%; background:${escapeHtml(project.color)}"></div>
        </div>
        <div class="expected-marker" style="left:${markerLeft}%"></div>
      </div>
      <div class="progress-legend-row">
        <span>今日已學 ${formatDuration(m.todayLoggedSeconds)}</span>
        <span>截至今日應達 ${m.expectedPct.toFixed(0)}%</span>
      </div>

      <div class="catchup-callout ${m.tone}" style="margin-top:12px">
        <div>
          <strong>${escapeHtml(m.headlineText)}</strong><br/>
          <span>${escapeHtml(m.catchUpText)}</span>
        </div>
      </div>

      <div class="detail-schedule-strip">
        ${schedulePillsHtml}
      </div>
    </div>
  `;

  // 子科目分佈卡＋篩選膠囊
  el.detailSubjectsCard.innerHTML = renderSubjectBreakdownCardHtml(breakdown);
  if (breakdown.hasSubjects) {
    if (
      uiState.detailSubjectFilter !== 'all' &&
      uiState.detailSubjectFilter !== '__unassigned__' &&
      !subjectMap.has(uiState.detailSubjectFilter)
    ) {
      uiState.detailSubjectFilter = 'all';
    }
    el.detailSubjectFilterChips.classList.remove('hidden');
    el.detailSubjectFilterChips.innerHTML = [
      `<button type="button" class="subject-chip ${uiState.detailSubjectFilter === 'all' ? 'active' : ''}" data-filter-sub="all">全部科目</button>`,
      ...project.subjects.map(
        (sub) => `
          <button type="button" class="subject-chip ${uiState.detailSubjectFilter === sub.id ? 'active' : ''}" data-filter-sub="${escapeHtml(sub.id)}">
            <span class="subject-chip-dot" style="background:${escapeHtml(sub.color)}"></span>
            ${escapeHtml(sub.name)}
          </button>
        `
      ),
    ].join('');

    for (const chip of el.detailSubjectFilterChips.querySelectorAll('[data-filter-sub]')) {
      chip.addEventListener('click', () => {
        uiState.detailSubjectFilter = chip.dataset.filterSub;
        renderProjectDetail(repo.getState());
      });
    }
  } else {
    el.detailSubjectFilterChips.classList.add('hidden');
    el.detailSubjectFilterChips.innerHTML = '';
    uiState.detailSubjectFilter = 'all';
  }

  // 篩選及排序記錄
  const q = uiState.detailSearchQuery.trim().toLowerCase();
  const sessions = state.sessions
    .filter((s) => s.projectId === project.id)
    .filter((s) => {
      if (uiState.detailSubjectFilter === 'all') return true;
      return s.subjectId === uiState.detailSubjectFilter;
    })
    .filter((s) => {
      if (!q) return true;
      const subName = s.subjectId ? subjectMap.get(s.subjectId)?.name || '' : '';
      return (
        s.note.toLowerCase().includes(q) ||
        s.date.toLowerCase().includes(q) ||
        subName.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (b.date.localeCompare(a.date) || b.createdAt - a.createdAt));

  el.detailSessionCount.textContent =
    q || uiState.detailSubjectFilter !== 'all'
      ? `找到 ${sessions.length} 筆符合記錄`
      : `共 ${sessions.length} 筆記錄`;

  if (sessions.length === 0) {
    el.detailSessionsList.innerHTML = `
      <div class="empty-state">
        <h3 class="empty-state-title">${q || uiState.detailSubjectFilter !== 'all' ? '找不到符合條件嘅記錄' : '暫時未有學習記錄'}</h3>
        <p class="empty-state-desc">${q || uiState.detailSubjectFilter !== 'all' ? '試下切換「全部科目」或換個關鍵字' : '返去首頁開始計時，或者撳右上角「＋補錄」新增記錄'}</p>
      </div>
    `;
    return;
  }

  // 按日期分組顯示
  const groups = new Map();
  for (const s of sessions) {
    if (!groups.has(s.date)) groups.set(s.date, []);
    groups.get(s.date).push(s);
  }

  let html = '';
  for (const [dateStr, items] of groups.entries()) {
    const daySumSec = items.reduce((acc, s) => acc + s.durationSeconds, 0);
    html += `
      <div class="date-group">
        <div class="date-group-header">
          <span>${escapeHtml(formatDateWithWeekday(dateStr))}</span>
          <span>當日共 ${formatDuration(daySumSec)}</span>
        </div>
        ${items
          .map((s) => {
            const sub = s.subjectId ? subjectMap.get(s.subjectId) : null;
            const subBadge = sub
              ? `<span class="session-subject-badge"><span class="subject-chip-dot" style="background:${escapeHtml(sub.color)}"></span>${escapeHtml(sub.name)}</span>`
              : '';
            return `
          <div class="session-item">
            <div class="session-item-top">
              <div>
                <span class="session-duration tabular-nums">${formatDuration(s.durationSeconds)}</span>
                ${subBadge}
                ${s.isManual ? `<span class="session-meta-tag">手動補錄</span>` : ''}
              </div>
              <div class="session-actions">
                <button type="button" class="session-action-btn" data-edit-sess="${escapeHtml(s.id)}">編輯</button>
                <button type="button" class="session-action-btn delete" data-del-sess="${escapeHtml(s.id)}">刪除</button>
              </div>
            </div>
            ${
              s.note
                ? `<p class="session-note">${escapeHtml(s.note)}</p>`
                : `<p class="session-note empty">（未填寫學習心得）</p>`
            }
          </div>
        `;
          })
          .join('')}
      </div>
    `;
  }
  el.detailSessionsList.innerHTML = html;

  for (const editBtn of el.detailSessionsList.querySelectorAll('[data-edit-sess]')) {
    editBtn.addEventListener('click', () => openEditSessionModal(editBtn.dataset.editSess));
  }
  for (const delBtn of el.detailSessionsList.querySelectorAll('[data-del-sess]')) {
    delBtn.addEventListener('click', () => {
      if (confirm('確定要刪除呢筆學習記錄嗎？')) {
        repo.deleteSession(delBtn.dataset.delSess);
        showToast('已刪除學習記錄');
        renderAll();
      }
    });
  }
}

// --- 恐龍成長視覺化分頁渲染 ---
function renderDinoTab(state) {
  if (state.projects.length === 0) {
    el.dinoProjectSelect.innerHTML = `<option value="">請先新增學習項目</option>`;
    el.dinoProjectSelect.disabled = true;
    el.btnDinoMilestones.classList.add('hidden');
    el.dinoStageContainer.innerHTML = `
      <div class="empty-state">
        <h3 class="empty-state-title">未有可養成嘅霸王龍 🥚</h3>
        <p class="empty-state-desc">先建立你第一個學習項目，就會自動獲得一隻專屬霸王龍蛋，前 20 小時孵蛋破殼！</p>
        <button type="button" class="ios-btn primary" id="btn-dino-empty-new">＋ 新增學習項目</button>
      </div>
    `;
    el.dinoSubjectsContainer.innerHTML = '';
    el.dinoCodexContainer.innerHTML = '';
    document.getElementById('btn-dino-empty-new')?.addEventListener('click', () => openProjectModal());
    return;
  }

  el.dinoProjectSelect.disabled = false;
  el.btnDinoMilestones.classList.remove('hidden');

  if (!uiState.dinoProjectId || !state.projects.some((p) => p.id === uiState.dinoProjectId)) {
    uiState.dinoProjectId = state.settings.selectedProjectId || state.projects[0].id;
  }

  const project = state.projects.find((p) => p.id === uiState.dinoProjectId) || state.projects[0];
  el.dinoProjectSelect.innerHTML = state.projects
    .map(
      (p) =>
        `<option value="${escapeHtml(p.id)}" ${p.id === project.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`
    )
    .join('');

  const active = state.activeTimer;
  const extra = active && active.projectId === project.id ? repo.getActiveTimerElapsedSeconds() : 0;
  const activeSubId = active && active.projectId === project.id ? active.subjectId : null;
  const metrics = computeProjectMetrics(project, state.sessions, { activeTimerSeconds: extra });
  const dino = computeDinoState(project, metrics);
  const breakdown = computeSubjectBreakdown(project, state.sessions, {
    activeTimerSeconds: extra,
    activeSubjectId: activeSubId,
  });

  const moodToneClass = dino.mood === 'hungry' ? 'red' : dino.mood === 'waiting' ? 'amber' : 'green';
  const nextLabel = dino.nextStage
    ? `距離進化為「${dino.nextStage.name}」尚差 ${formatDuration(dino.secondsToNextStage)}`
    : '已進化至最高階究極霸王龍之王 👑';

  const feedBtnHtml =
    dino.mood === 'hungry' || dino.mood === 'waiting'
      ? `<button type="button" class="ios-btn ${dino.mood === 'hungry' ? 'warning' : 'primary'}" id="btn-dino-feed-now" style="width:100%; margin-top:14px">
          ${active && active.projectId === project.id ? '正在計時餵食中 · 返回計時器' : '▶ 立即開始計時餵霸王龍'}
        </button>`
      : '';

  el.dinoStageContainer.innerHTML = `
    <div class="card dino-stage-card">
      <div class="dino-stage-top">
        <span class="dino-stage-label">階段 ${dino.stageIndex + 1} / 5 · ${escapeHtml(dino.currentStage.subtitle)}</span>
        <span class="status-badge ${moodToneClass}">
          <span class="status-light"></span>
          ${escapeHtml(dino.moodBadge)}
        </span>
      </div>

      <div class="dino-canvas-wrap">
        ${renderDinoIllustration(dino)}
      </div>

      <h2 class="dino-title">${escapeHtml(dino.currentStage.name)}</h2>
      <p class="dino-hours-meta tabular-nums">
        「${escapeHtml(project.name)}」已累積學習 <strong>${formatDuration(metrics.totalAllTimeSeconds)}</strong>（目標達成 ${metrics.completionPct.toFixed(1)}%）
      </p>

      <div class="dino-speech-bubble ${dino.mood}">
        ${escapeHtml(dino.speech)}
      </div>

      <div class="dino-next-progress">
        <div class="dino-next-row">
          <span>${escapeHtml(nextLabel)}</span>
          <span class="tabular-nums">${dino.stageProgressPct.toFixed(0)}%</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${dino.stageProgressPct}%; background:${escapeHtml(project.color)}"></div>
        </div>
      </div>

      ${feedBtnHtml}
    </div>
  `;

  document.getElementById('btn-dino-feed-now')?.addEventListener('click', () => {
    const curActive = repo.getState().activeTimer;
    if (!curActive || curActive.projectId !== project.id) {
      if (curActive && !confirm('目前另一個項目正在計時中，要切換去餵呢隻霸王龍嗎？')) return;
      repo.startTimer(project.id);
    }
    uiState.detailProjectId = null;
    switchTab('home');
  });

  // 子科目分佈（如有）
  el.dinoSubjectsContainer.innerHTML = renderSubjectBreakdownCardHtml(
    breakdown,
    `「${project.name}」各科能量貢獻`
  );

  // 5 階段進化圖鑑
  el.dinoCodexContainer.innerHTML = `
    <div class="card">
      <div class="label-with-hint">
        <h3 class="card-title">霸王龍進化圖鑑</h3>
        <span class="section-meta">可按右上角自訂時數</span>
      </div>
      <div class="dino-codex-grid">
        ${dino.stages
          .map(
            (st) => `
            <div class="codex-item ${st.isCurrent ? 'current' : ''} ${st.unlocked ? '' : 'locked'}">
              <div class="codex-thumb">${renderStageThumb(st.index, st.name)}</div>
              <div class="codex-name">${escapeHtml(st.name.replace('究極', '').replace('霸王龍', '龍'))}</div>
              <div class="codex-hours tabular-nums">${st.minHours}h</div>
            </div>
          `
          )
          .join('')}
      </div>
    </div>
  `;
}

// --- 統計頁渲染 ---
function renderStats(state) {
  // 篩選器
  const validFilter =
    uiState.statsProjectId === 'all' || state.projects.some((p) => p.id === uiState.statsProjectId)
      ? uiState.statsProjectId
      : 'all';
  uiState.statsProjectId = validFilter;

  el.statsProjectFilter.innerHTML = [
    `<option value="all" ${validFilter === 'all' ? 'selected' : ''}>全部學習項目</option>`,
    ...state.projects.map(
      (p) =>
        `<option value="${escapeHtml(p.id)}" ${p.id === validFilter ? 'selected' : ''}>${escapeHtml(p.name)}</option>`
    ),
  ].join('');

  const analytics = computeAnalytics(state.sessions, {
    projectId: validFilter,
    days: uiState.statsRangeDays,
  });

  const streakHint =
    analytics.currentStreak > 0
      ? analytics.studiedToday
        ? '今日已打卡延續！'
        : '今日學習即可延續紀錄'
      : '今日開始累積連續天數';

  el.statsKpiGrid.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">連續學習天數</div>
      <div class="kpi-value tabular-nums">${analytics.currentStreak} 日</div>
      <div class="kpi-sub">${escapeHtml(streakHint)}（最長 ${analytics.bestStreak} 日）</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">今日學習時長</div>
      <div class="kpi-value tabular-nums">${formatDuration(analytics.todaySeconds, { compact: true })}</div>
      <div class="kpi-sub">本週共 ${formatDuration(analytics.thisWeekSeconds, { compact: true })}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">過去 ${uiState.statsRangeDays} 日總計</div>
      <div class="kpi-value tabular-nums">${formatDuration(analytics.rangeTotalSeconds, { compact: true })}</div>
      <div class="kpi-sub">活躍學習 ${analytics.activeDaysInRange} / ${uiState.statsRangeDays} 日</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">期內日均學習</div>
      <div class="kpi-value tabular-nums">${formatDuration(analytics.averagePerDaySeconds, { compact: true })}</div>
      <div class="kpi-sub">歷史總計 ${formatDuration(analytics.totalSecondsAllTime, { compact: true })}</div>
    </div>
  `;

  el.chartSummarySubtitle.textContent = `過去 ${uiState.statsRangeDays} 日趨勢（點擊柱條查看明細）`;

  const maxSec = Math.max(1800, ...analytics.series.map((d) => d.seconds));
  const selectedDay =
    analytics.series.find((d) => d.date === uiState.selectedChartDate) ||
    analytics.series[analytics.series.length - 1];

  if (selectedDay) {
    el.chartDayTooltip.textContent = `${formatDateWithWeekday(selectedDay.date)}：共學習 ${formatDuration(selectedDay.seconds)}`;
  }

  el.barChartContainer.innerHTML = analytics.series
    .map((item, idx) => {
      const heightPct = item.seconds > 0 ? Math.max(6, Math.round((item.seconds / maxSec) * 100)) : 3;
      const showLabel =
        uiState.statsRangeDays === 7
          ? `週${item.weekday}`
          : idx % 5 === 0 || item.isToday
          ? item.shortDate
          : '';
      const isSelected = selectedDay && selectedDay.date === item.date;
      return `
        <div
          class="bar-col ${item.seconds === 0 ? 'zero' : ''} ${item.isToday ? 'is-today' : ''} ${isSelected ? 'selected' : ''}"
          data-chart-date="${item.date}"
        >
          <div class="bar-track">
            <div class="bar-fill" style="height:${heightPct}%"></div>
          </div>
          <span class="bar-label">${escapeHtml(showLabel)}</span>
        </div>
      `;
    })
    .join('');

  for (const col of el.barChartContainer.querySelectorAll('[data-chart-date]')) {
    col.addEventListener('click', () => {
      uiState.selectedChartDate = col.dataset.chartDate;
      renderStats(repo.getState());
    });
  }
}

// ============================================================================
// Modal 1：新增 / 編輯學習項目（支援星期一至日自訂學習時長）
// ============================================================================

function renderColorPicker() {
  el.projColorPicker.innerHTML = PROJECT_COLORS.map(
    (c) => `
      <button
        type="button"
        class="color-swatch ${c === uiState.modalProjectColor ? 'selected' : ''}"
        style="background:${c}"
        data-pick-color="${c}"
        aria-label="選擇顏色 ${c}"
      ></button>
    `
  ).join('');

  for (const btn of el.projColorPicker.querySelectorAll('[data-pick-color]')) {
    btn.addEventListener('click', () => {
      uiState.modalProjectColor = btn.dataset.pickColor;
      renderColorPicker();
    });
  }
}

function renderDailyScheduleInputs(scheduleMinutes) {
  el.dailyScheduleGrid.innerHTML = WEEKDAY_ORDER.map((dow) => {
    const hoursVal = Number(((scheduleMinutes[dow] ?? 60) / 60).toFixed(2));
    return `
      <div class="day-input-cell">
        <label for="day-hours-${dow}">週${WEEKDAY_LABELS[dow]}</label>
        <input
          id="day-hours-${dow}"
          type="number"
          min="0"
          max="24"
          step="0.25"
          value="${hoursVal}"
          data-dow-input="${dow}"
        />
      </div>
    `;
  }).join('');

  for (const inp of el.dailyScheduleGrid.querySelectorAll('[data-dow-input]')) {
    inp.addEventListener('input', updateProjectSchedulePreview);
  }
}

function readScheduleMinutesFromModal() {
  const schedule = {};
  for (const dow of WEEKDAY_ORDER) {
    const inp = document.getElementById(`day-hours-${dow}`);
    const h = Math.max(0, Math.min(24, Number(inp?.value) || 0));
    schedule[dow] = Math.round(h * 60);
  }
  return schedule;
}

function updateProjectModeUI() {
  const isDeadline = uiState.modalProjectMode === 'deadline';
  for (const btn of el.projModeSegmented.querySelectorAll('.seg-btn')) {
    btn.classList.toggle('active', btn.dataset.mode === uiState.modalProjectMode);
  }
  el.projDeadlineGroup.classList.toggle('hidden', !isDeadline);
  el.projTargetHoursGroup.classList.toggle('hidden', !isDeadline);
  updateProjectSchedulePreview();
}

function updateProjectSchedulePreview() {
  const schedule = readScheduleMinutesFromModal();
  const weeklyMins = WEEKDAY_ORDER.reduce((acc, d) => acc + schedule[d], 0);
  el.weeklySumBadge.textContent = `每週共 ${Number((weeklyMins / 60).toFixed(1))} 小時`;

  if (uiState.modalProjectMode === 'deadline') {
    const start = el.projStartDate.value;
    const end = el.projDeadlineDate.value;
    if (start && end && end >= start) {
      const rangeMins = sumScheduledMinutesInRange(start, end, schedule);
      const rangeHours = Number((rangeMins / 60).toFixed(1));
      el.projScheduleProjection.textContent = `由 ${start} 至 ${end}，按上方星期一至日設定合共可學 ${rangeHours} 小時。`;
      el.projScheduleProjection.dataset.projectedHours = String(rangeHours);
    } else {
      el.projScheduleProjection.textContent = '請確認截止日期不早於開始日期';
      el.projScheduleProjection.dataset.projectedHours = '';
    }
  }
}

function renderModalSubjectsChips() {
  if (uiState.modalSubjects.length === 0) {
    el.projSubjectsList.innerHTML = '';
    return;
  }
  el.projSubjectsList.innerHTML = uiState.modalSubjects
    .map(
      (sub, idx) => `
      <span class="subject-edit-tag">
        <span class="subject-chip-dot" style="background:${escapeHtml(sub.color)}"></span>
        <span>${escapeHtml(sub.name)}</span>
        <button type="button" data-remove-sub="${idx}" aria-label="移除科目">×</button>
      </span>
    `
    )
    .join('');

  for (const btn of el.projSubjectsList.querySelectorAll('[data-remove-sub]')) {
    btn.addEventListener('click', () => {
      uiState.modalSubjects.splice(Number(btn.dataset.removeSub), 1);
      renderModalSubjectsChips();
    });
  }
}

function addModalSubjectFromInput() {
  const raw = el.projSubjectInput.value.trim();
  if (!raw) return;
  // 支援用頓號／逗號一次輸入多個科目，例：數學、化學、物理、中文
  const parts = raw
    .split(/[、,，/]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  for (const name of parts) {
    if (uiState.modalSubjects.some((s) => s.name === name)) continue;
    uiState.modalSubjects.push({
      id: `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.slice(0, 24),
      color: SUBJECT_PALETTE[uiState.modalSubjects.length % SUBJECT_PALETTE.length],
    });
  }
  el.projSubjectInput.value = '';
  renderModalSubjectsChips();
}

function openProjectModal(projectId = null) {
  const state = repo.getState();
  const existing = projectId ? state.projects.find((p) => p.id === projectId) : null;
  const todayStr = toLocalDateStr();

  el.projId.value = existing ? existing.id : '';
  el.projectModalTitle.textContent = existing ? '編輯學習項目' : '新增學習項目';
  el.projName.value = existing ? existing.name : '';

  uiState.modalProjectColor = existing ? existing.color : PROJECT_COLORS[state.projects.length % PROJECT_COLORS.length];
  uiState.modalProjectMode = existing ? existing.goalMode : 'deadline';
  uiState.modalSubjects = existing?.subjects ? existing.subjects.map((s) => ({ ...s })) : [];

  const sched = existing ? existing.dailySchedule : getDefaultDailySchedule();
  el.presetWeekdayHours.value = Number(((sched[1] ?? 60) / 60).toFixed(2));
  el.presetWeekendHours.value = Number(((sched[6] ?? 180) / 60).toFixed(2));

  el.projStartDate.value = existing?.startDate || todayStr;
  el.projDeadlineDate.value = existing?.deadlineDate || addDays(todayStr, 30);
  el.projTargetHours.value = existing ? existing.targetHours : 55;
  el.projSubjectInput.value = '';

  renderColorPicker();
  renderDailyScheduleInputs(sched);
  renderModalSubjectsChips();
  updateProjectModeUI();

  // 新建時預設自動對齊期內作息時數，直覺零誤差
  if (!existing && el.projScheduleProjection.dataset.projectedHours) {
    const ph = Number(el.projScheduleProjection.dataset.projectedHours);
    if (ph > 0) el.projTargetHours.value = ph;
  }

  el.projDeleteZone.classList.toggle('hidden', !existing);
  el.modalProject.classList.remove('hidden');
}

function closeProjectModal() {
  el.modalProject.classList.add('hidden');
}

function handleSaveProject() {
  const name = el.projName.value.trim();
  if (!name) {
    showToast('請輸入學習項目名稱');
    el.projName.focus();
    return;
  }

  const startDate = el.projStartDate.value || toLocalDateStr();
  const deadlineDate = el.projDeadlineDate.value || addDays(startDate, 30);
  if (uiState.modalProjectMode === 'deadline' && deadlineDate < startDate) {
    showToast('截止日期唔可以早過開始日期');
    return;
  }

  const dailySchedule = readScheduleMinutesFromModal();
  const weeklyMins = WEEKDAY_ORDER.reduce((acc, d) => acc + dailySchedule[d], 0);
  if (weeklyMins <= 0) {
    showToast('每週學習時數不能全部為 0');
    return;
  }

  // 若輸入框內有打咗但未撳「加入」嘅科目，儲存時自動幫手加入
  if (el.projSubjectInput.value.trim()) {
    addModalSubjectFromInput();
  }

  const saved = repo.saveProject({
    id: el.projId.value || undefined,
    name,
    color: uiState.modalProjectColor,
    goalMode: uiState.modalProjectMode,
    targetHours: Math.max(0.5, Number(el.projTargetHours.value) || 10),
    startDate,
    deadlineDate,
    dailySchedule,
    subjects: uiState.modalSubjects,
  });

  closeProjectModal();
  showToast('已儲存學習項目');
  if (!uiState.detailProjectId) {
    repo.setSelectedProject(saved.id);
  }
  renderAll();
}

// ============================================================================
// Modal 2：結束計時寫心得 / 手動補錄 / 編輯記錄
// ============================================================================

function populateSessionProjectSelect(selectedId) {
  const projects = repo.getState().projects;
  el.sessProject.innerHTML = projects
    .map(
      (p) =>
        `<option value="${escapeHtml(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`
    )
    .join('');
}

function populateSessionSubjectSelect(projectId, selectedSubjectId = null) {
  const proj = repo.getState().projects.find((p) => p.id === projectId);
  const subs = proj?.subjects || [];
  if (subs.length === 0) {
    el.sessSubjectGroup.classList.add('hidden');
    el.sessSubject.innerHTML = `<option value="">不指定科目</option>`;
    return;
  }
  el.sessSubjectGroup.classList.remove('hidden');
  el.sessSubject.innerHTML = [
    `<option value="" ${!selectedSubjectId ? 'selected' : ''}>不指定科目</option>`,
    ...subs.map(
      (s) =>
        `<option value="${escapeHtml(s.id)}" ${s.id === selectedSubjectId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`
    ),
  ].join('');
}

function openFinishTimerModal() {
  const state = repo.getState();
  if (!state.activeTimer) return;

  // 先自動暫停，避免填心得期間秒數繼續跳動或忘記按停擴大誤差
  if (state.activeTimer.status === 'running') {
    repo.pauseTimer();
  }

  const elapsedSec = Math.max(1, repo.getActiveTimerElapsedSeconds());
  const h = Math.floor(elapsedSec / 3600);
  const m = Math.floor((elapsedSec % 3600) / 60);

  el.sessionModalTitle.textContent = '完成學習 · 寫低心得';
  el.sessId.value = '';
  el.sessFromTimer.value = '1';
  el.sessRawSeconds.value = String(elapsedSec);

  populateSessionProjectSelect(state.activeTimer.projectId);
  populateSessionSubjectSelect(state.activeTimer.projectId, state.activeTimer.subjectId);
  el.sessProject.disabled = false;
  el.sessDate.value = toLocalDateStr();
  el.sessHours.value = h;
  el.sessMinutes.value = m;
  el.sessHours.dataset.touched = '0';
  el.sessMinutes.dataset.touched = '0';

  if (elapsedSec < 60) {
    el.sessDurationNote.textContent = `本次實際計時 ${elapsedSec} 秒（不改動時分將直接保存 ${elapsedSec} 秒；亦可手動改為實際學習分鐘）`;
  } else {
    el.sessDurationNote.textContent = `本次計時 ${formatDuration(elapsedSec)}。如忘記按停，可直接修改上方小時／分鐘。`;
  }

  el.sessNote.value = '';
  el.sessDeleteZone.classList.add('hidden');
  el.modalSession.classList.remove('hidden');
  renderAll();
}

function openManualSessionModal(defaultProjectId = null) {
  const state = repo.getState();
  if (state.projects.length === 0) {
    showToast('請先新增一個學習項目');
    openProjectModal();
    return;
  }

  const pid = defaultProjectId || uiState.detailProjectId || state.settings.selectedProjectId || state.projects[0].id;
  el.sessionModalTitle.textContent = '手動補錄學習時間';
  el.sessId.value = '';
  el.sessFromTimer.value = '0';
  el.sessRawSeconds.value = '0';

  populateSessionProjectSelect(pid);
  populateSessionSubjectSelect(pid, null);
  el.sessProject.disabled = false;
  el.sessDate.value = toLocalDateStr();
  el.sessHours.value = 1;
  el.sessMinutes.value = 0;
  el.sessHours.dataset.touched = '1';
  el.sessMinutes.dataset.touched = '1';
  el.sessDurationNote.textContent = '補錄忘記計時嘅學習時段與心得';
  el.sessNote.value = '';
  el.sessDeleteZone.classList.add('hidden');
  el.modalSession.classList.remove('hidden');
}

function openEditSessionModal(sessionId) {
  const state = repo.getState();
  const sess = state.sessions.find((s) => s.id === sessionId);
  if (!sess) return;

  const h = Math.floor(sess.durationSeconds / 3600);
  const m = Math.floor((sess.durationSeconds % 3600) / 60);

  el.sessionModalTitle.textContent = '編輯學習記錄';
  el.sessId.value = sess.id;
  el.sessFromTimer.value = '0';
  el.sessRawSeconds.value = String(sess.durationSeconds);

  populateSessionProjectSelect(sess.projectId);
  populateSessionSubjectSelect(sess.projectId, sess.subjectId);
  el.sessProject.disabled = false;
  el.sessDate.value = sess.date;
  el.sessHours.value = h;
  el.sessMinutes.value = m;
  el.sessHours.dataset.touched = '0';
  el.sessMinutes.dataset.touched = '0';
  el.sessDurationNote.textContent = `原記錄時長：${formatDuration(sess.durationSeconds)}`;
  el.sessNote.value = sess.note;
  el.sessDeleteZone.classList.remove('hidden');
  el.modalSession.classList.remove('hidden');
}

function closeSessionModal() {
  el.modalSession.classList.add('hidden');
}

function handleSaveSession() {
  const projectId = el.sessProject.value;
  const date = el.sessDate.value || toLocalDateStr();
  const hours = Math.max(0, Number(el.sessHours.value) || 0);
  const minutes = Math.max(0, Number(el.sessMinutes.value) || 0);
  const rawSeconds = Number(el.sessRawSeconds.value) || 0;
  const edited =
    el.sessHours.dataset.touched === '1' || el.sessMinutes.dataset.touched === '1';

  let durationSeconds = Math.round(hours * 3600 + minutes * 60);
  if (!edited && rawSeconds > 0) {
    durationSeconds = rawSeconds;
  }

  if (durationSeconds <= 0) {
    showToast('學習時長必須大於 0 分鐘');
    return;
  }

  const fromTimer = el.sessFromTimer.value === '1';
  const existingId = el.sessId.value || undefined;

  repo.saveSession(
    {
      id: existingId,
      projectId,
      subjectId: el.sessSubject.value || null,
      date,
      durationSeconds,
      note: el.sessNote.value,
      isManual: !fromTimer && !existingId,
    },
    { clearActiveTimer: fromTimer }
  );

  closeSessionModal();
  showToast(fromTimer ? '已儲存本次學習記錄！' : '已更新學習記錄');
  renderAll();
}

// ============================================================================
// Modal 3：自訂霸王龍進化時數門檻
// ============================================================================

function openDinoMilestonesModal() {
  const state = repo.getState();
  const project = state.projects.find((p) => p.id === uiState.dinoProjectId);
  if (!project) return;

  const ms = project.dinoMilestones || getDefaultDinoMilestones();
  el.dinoModalProjectName.textContent = `目前設定項目：「${project.name}」（需按階段由細至大遞增）`;
  el.dinoMsHatch.value = ms.hatch;
  el.dinoMsTeen.value = ms.teen;
  el.dinoMsAdult.value = ms.adult;
  el.dinoMsKing.value = ms.king;
  el.modalDinoMilestones.classList.remove('hidden');
}

function closeDinoMilestonesModal() {
  el.modalDinoMilestones.classList.add('hidden');
}

function handleSaveDinoMilestones() {
  const hatch = Number(el.dinoMsHatch.value);
  const teen = Number(el.dinoMsTeen.value);
  const adult = Number(el.dinoMsAdult.value);
  const king = Number(el.dinoMsKing.value);

  if (!(hatch > 0 && teen > hatch && adult > teen && king > adult)) {
    showToast('各階段小時數必須嚴格遞增（例：20 < 50 < 100 < 200）');
    return;
  }

  repo.updateProjectDinoMilestones(uiState.dinoProjectId, { hatch, teen, adult, king });
  closeDinoMilestonesModal();
  showToast('已更新霸王龍進化時數門檻');
  renderAll();
}

// ============================================================================
// 事件綁定與每秒即時刷新 Loop
// ============================================================================

function initEvents() {
  // 底部導覽列
  for (const btn of document.querySelectorAll('.tab-item')) {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  }

  // 懸浮計時條點擊跳回首頁計時器
  el.floatingBar.addEventListener('click', () => {
    uiState.detailProjectId = null;
    switchTab('home');
  });

  // 首頁操作
  el.timerProjectSelect.addEventListener('change', () => {
    uiState.selectedTimerSubjectId = null;
    repo.setSelectedProject(el.timerProjectSelect.value);
    renderHome(repo.getState());
  });
  document.getElementById('btn-new-project').addEventListener('click', () => openProjectModal());
  document.getElementById('btn-quick-manual').addEventListener('click', () => openManualSessionModal());

  // 恐龍成長頁操作
  el.dinoProjectSelect.addEventListener('change', () => {
    uiState.dinoProjectId = el.dinoProjectSelect.value;
    renderDinoTab(repo.getState());
  });
  el.btnDinoMilestones.addEventListener('click', openDinoMilestonesModal);
  document.getElementById('btn-close-dino-modal').addEventListener('click', closeDinoMilestonesModal);
  document.getElementById('btn-save-dino-milestones').addEventListener('click', handleSaveDinoMilestones);
  document.getElementById('form-dino-milestones').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveDinoMilestones();
  });
  document.getElementById('btn-reset-dino-milestones').addEventListener('click', () => {
    const def = getDefaultDinoMilestones();
    el.dinoMsHatch.value = def.hatch;
    el.dinoMsTeen.value = def.teen;
    el.dinoMsAdult.value = def.adult;
    el.dinoMsKing.value = def.king;
  });

  // 項目詳情頁操作
  document.getElementById('btn-detail-back').addEventListener('click', () => {
    uiState.detailProjectId = null;
    renderAll();
  });
  document.getElementById('btn-detail-manual').addEventListener('click', () => {
    openManualSessionModal(uiState.detailProjectId);
  });
  document.getElementById('btn-detail-edit-project').addEventListener('click', () => {
    if (uiState.detailProjectId) openProjectModal(uiState.detailProjectId);
  });
  el.detailSearchInput.addEventListener('input', () => {
    uiState.detailSearchQuery = el.detailSearchInput.value;
    renderProjectDetail(repo.getState());
  });

  // 統計頁操作
  el.statsProjectFilter.addEventListener('change', () => {
    uiState.statsProjectId = el.statsProjectFilter.value;
    renderStats(repo.getState());
  });
  for (const seg of document.querySelectorAll('#view-stats .seg-btn')) {
    seg.addEventListener('click', () => {
      for (const b of document.querySelectorAll('#view-stats .seg-btn')) b.classList.remove('active');
      seg.classList.add('active');
      uiState.statsRangeDays = Number(seg.dataset.range) || 7;
      uiState.selectedChartDate = null;
      renderStats(repo.getState());
    });
  }

  // 設定與備份
  for (const btn of el.themeSegmented.querySelectorAll('.seg-btn')) {
    btn.addEventListener('click', () => {
      repo.setTheme(btn.dataset.theme);
      renderAll();
    });
  }

  document.getElementById('btn-export-backup').addEventListener('click', () => {
    const json = repo.exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `study-tracker-backup-${toLocalDateStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('已匯出 JSON 備份檔');
  });

  document.getElementById('input-import-backup').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (!confirm('匯入備份會覆蓋目前本機記錄，確定要繼續嗎？')) {
        e.target.value = '';
        return;
      }
      const res = repo.importBackupJson(text);
      showToast(`成功還原 ${res.projectCount} 個項目、${res.sessionCount} 筆記錄`);
      uiState.detailProjectId = null;
      renderAll();
    } catch (err) {
      alert(err.message || '匯入失敗');
    } finally {
      e.target.value = '';
    }
  });

  // Project Modal 事件
  document.getElementById('btn-close-project-modal').addEventListener('click', closeProjectModal);
  document.getElementById('btn-save-project').addEventListener('click', handleSaveProject);
  document.getElementById('form-project').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveProject();
  });

  for (const btn of el.projModeSegmented.querySelectorAll('.seg-btn')) {
    btn.addEventListener('click', () => {
      uiState.modalProjectMode = btn.dataset.mode;
      updateProjectModeUI();
    });
  }

  document.getElementById('btn-apply-preset').addEventListener('click', () => {
    const wd = Math.max(0, Math.min(24, Number(el.presetWeekdayHours.value) || 0));
    const we = Math.max(0, Math.min(24, Number(el.presetWeekendHours.value) || 0));
    const sched = {
      1: Math.round(wd * 60),
      2: Math.round(wd * 60),
      3: Math.round(wd * 60),
      4: Math.round(wd * 60),
      5: Math.round(wd * 60),
      6: Math.round(we * 60),
      0: Math.round(we * 60),
    };
    renderDailyScheduleInputs(sched);
    updateProjectSchedulePreview();
    showToast('已套用平日與非工作日設定');
  });

  el.projStartDate.addEventListener('change', updateProjectSchedulePreview);
  el.projDeadlineDate.addEventListener('change', updateProjectSchedulePreview);
  document.getElementById('btn-use-scheduled-sum').addEventListener('click', () => {
    updateProjectSchedulePreview();
    const ph = Number(el.projScheduleProjection.dataset.projectedHours);
    if (ph > 0) {
      el.projTargetHours.value = ph;
      showToast(`已設為 ${ph} 小時`);
    } else {
      showToast('請先確認開始與截止日期');
    }
  });

  document.getElementById('btn-delete-project').addEventListener('click', () => {
    const id = el.projId.value;
    if (!id) return;
    if (confirm('確定要刪除此學習項目及所有相關學習心得記錄嗎？此動作無法復原。')) {
      repo.deleteProject(id);
      if (uiState.detailProjectId === id) uiState.detailProjectId = null;
      closeProjectModal();
      showToast('已刪除學習項目');
      renderAll();
    }
  });

  // Project Modal 子科目加入事件
  document.getElementById('btn-add-subject').addEventListener('click', addModalSubjectFromInput);
  el.projSubjectInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addModalSubjectFromInput();
    }
  });

  // Session Modal 事件
  el.sessProject.addEventListener('change', () => {
    populateSessionSubjectSelect(el.sessProject.value, null);
  });
  document.getElementById('btn-close-session-modal').addEventListener('click', closeSessionModal);
  document.getElementById('btn-save-session').addEventListener('click', handleSaveSession);
  document.getElementById('form-session').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveSession();
  });
  el.sessHours.addEventListener('input', () => {
    el.sessHours.dataset.touched = '1';
  });
  el.sessMinutes.addEventListener('input', () => {
    el.sessMinutes.dataset.touched = '1';
  });
  document.getElementById('btn-delete-session').addEventListener('click', () => {
    const sid = el.sessId.value;
    if (!sid) return;
    if (confirm('確定要刪除呢筆學習記錄嗎？')) {
      repo.deleteSession(sid);
      closeSessionModal();
      showToast('已刪除記錄');
      renderAll();
    }
  });

  // 點擊背景關閉 Modal
  for (const backdrop of [el.modalProject, el.modalSession, el.modalDinoMilestones]) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  }

  // 當手機解鎖或從背景切回 Safari / PWA 時，立即用最新 Timestamp 刷新畫面
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) renderAll();
  });

  // 每秒輕量更新計時數字（只更新時鐘 DOM，唔重繪整個列表以免干擾點擊）
  setInterval(() => {
    const state = repo.getState();
    if (!state.activeTimer || state.activeTimer.status !== 'running') return;
    const sec = repo.getActiveTimerElapsedSeconds();
    const clockStr = formatClock(sec);
    if (el.timerClock) el.timerClock.textContent = clockStr;
    if (el.floatingClock) el.floatingClock.textContent = clockStr;
    // 每滿 30 秒同步更新一次進度百分比與追進度剩餘時間
    if (sec % 30 === 0) {
      renderAll();
    }
  }, 1000);
}

// 註冊 PWA Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

initEvents();
renderAll();
