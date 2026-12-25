/**
 * 資料儲存抽象層 (Storage Repository Layer)
 *
 * 目前預設使用 LocalStorageAdapter 儲存於本機瀏覽器。
 * 未來如需升級雲端同步（例如 Supabase / Firebase），只需實作相同介面嘅 CloudStorageAdapter
 * 並傳入 StudyRepository 即可，UI 與業務邏輯無需改動。
 */

const STORAGE_KEY = 'study_tracker_pwa_v1';
const SCHEMA_VERSION = 1;

function generateId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getDefaultDailySchedule() {
  // JS getDay(): 1=星期一 ... 5=星期五 (60分鐘), 6=星期六, 0=星期日 (180分鐘)
  return {
    1: 60,
    2: 60,
    3: 60,
    4: 60,
    5: 60,
    6: 180,
    0: 180,
  };
}

export function getDefaultDinoMilestones() {
  // 階段 1: 0 -> hatch (孵蛋)
  // 階段 2: hatch -> teen (幼龍)
  // 階段 3: teen -> adult (少年霸王龍)
  // 階段 4: adult -> king (成年霸王龍)
  // 階段 5: >= king (霸王龍之王)
  return {
    hatch: 20,
    teen: 50,
    adult: 100,
    king: 200,
  };
}

export const SUBJECT_PALETTE = [
  '#007AFF',
  '#FF9500',
  '#34C759',
  '#AF52DE',
  '#FF2D55',
  '#00C7BE',
  '#5856D6',
  '#FF6B35',
];

export function sanitizeDinoMilestones(raw) {
  const def = getDefaultDinoMilestones();
  if (!raw || typeof raw !== 'object') return def;
  const hatch = Math.max(0.5, Number(raw.hatch) || def.hatch);
  const teen = Math.max(hatch + 0.5, Number(raw.teen) || Math.max(def.teen, hatch + 20));
  const adult = Math.max(teen + 0.5, Number(raw.adult) || Math.max(def.adult, teen + 30));
  const king = Math.max(adult + 0.5, Number(raw.king) || Math.max(def.king, adult + 50));
  return {
    hatch: Number(hatch.toFixed(1)),
    teen: Number(teen.toFixed(1)),
    adult: Number(adult.toFixed(1)),
    king: Number(king.toFixed(1)),
  };
}

function sanitizeSubjects(list) {
  if (!Array.isArray(list)) return [];
  const seenIds = new Set();
  const clean = [];
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item.name !== 'string' || !item.name.trim()) continue;
    let id = String(item.id || generateId('sub'));
    if (seenIds.has(id)) id = generateId('sub');
    seenIds.add(id);
    clean.push({
      id,
      name: item.name.trim().slice(0, 24),
      color: item.color || SUBJECT_PALETTE[clean.length % SUBJECT_PALETTE.length],
    });
  }
  return clean;
}

function createEmptyState() {
  return {
    version: SCHEMA_VERSION,
    settings: {
      theme: 'system', // 'system' | 'light' | 'dark'
      selectedProjectId: null,
      collapsedProjectIds: [],
    },
    activeTimer: null,
    // activeTimer schema:
    // {
    //   projectId: string,
    //   status: 'running' | 'paused',
    //   startedAt: number (epoch ms),
    //   lastResumedAt: number | null (epoch ms),
    //   accumulatedMs: number
    // }
    projects: [],
    sessions: [],
  };
}

/**
 * 本機儲存配接器 (LocalStorage Adapter)
 */
export class LocalStorageAdapter {
  constructor(storageKey = STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  load() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return createEmptyState();
      const parsed = JSON.parse(raw);
      return sanitizeState(parsed);
    } catch (err) {
      console.error('讀取本機資料失敗，使用預設空白狀態:', err);
      return createEmptyState();
    }
  }

  save(state) {
    const payload = {
      ...state,
      version: SCHEMA_VERSION,
      updatedAt: Date.now(),
    };
    localStorage.setItem(this.storageKey, JSON.stringify(payload));
    return payload;
  }
}

/**
 * 預留雲端儲存配接器介面範本（日後接駁 Supabase 可直接擴充）
 */
export class CloudStorageAdapterStub {
  constructor(config = {}) {
    this.config = config;
  }
  async pullRemoteState() {
    throw new Error('CloudStorageAdapter 尚未啟用，請先設定雲端連線參數。');
  }
  async pushRemoteState(_state) {
    throw new Error('CloudStorageAdapter 尚未啟用，請先設定雲端連線參數。');
  }
}

function sanitizeDailySchedule(schedule) {
  const fallback = getDefaultDailySchedule();
  if (!schedule || typeof schedule !== 'object') return fallback;
  const clean = {};
  for (let d = 0; d <= 6; d += 1) {
    const val = Number(schedule[d]);
    clean[d] = Number.isFinite(val) && val >= 0 ? Math.min(1440, Math.round(val)) : fallback[d];
  }
  return clean;
}

export function sanitizeState(raw) {
  const base = createEmptyState();
  if (!raw || typeof raw !== 'object') return base;

  const projects = Array.isArray(raw.projects)
    ? raw.projects
        .filter((p) => p && typeof p.name === 'string' && p.name.trim())
        .map((p) => ({
          id: String(p.id || generateId('proj')),
          name: p.name.trim(),
          color: p.color || '#007AFF',
          goalMode: p.goalMode === 'weekly' ? 'weekly' : 'deadline',
          targetHours: Number.isFinite(Number(p.targetHours)) && Number(p.targetHours) > 0
            ? Number(p.targetHours)
            : 50,
          startDate: typeof p.startDate === 'string' ? p.startDate : '',
          deadlineDate: typeof p.deadlineDate === 'string' ? p.deadlineDate : '',
          dailySchedule: sanitizeDailySchedule(p.dailySchedule),
          subjects: sanitizeSubjects(p.subjects),
          dinoMilestones: sanitizeDinoMilestones(p.dinoMilestones),
          archived: Boolean(p.archived),
          createdAt: Number(p.createdAt) || Date.now(),
        }))
    : [];

  const validProjectIds = new Set(projects.map((p) => p.id));

  const sessions = Array.isArray(raw.sessions)
    ? raw.sessions
        .filter((s) => s && validProjectIds.has(s.projectId) && Number(s.durationSeconds) > 0)
        .map((s) => ({
          id: String(s.id || generateId('sess')),
          projectId: String(s.projectId),
          subjectId: s.subjectId ? String(s.subjectId) : null,
          date: String(s.date),
          startedAt: s.startedAt ? Number(s.startedAt) : null,
          endedAt: s.endedAt ? Number(s.endedAt) : null,
          durationSeconds: Math.max(1, Math.round(Number(s.durationSeconds))),
          note: typeof s.note === 'string' ? s.note.trim() : '',
          isManual: Boolean(s.isManual),
          createdAt: Number(s.createdAt) || Date.now(),
        }))
    : [];

  let activeTimer = null;
  if (
    raw.activeTimer &&
    typeof raw.activeTimer === 'object' &&
    validProjectIds.has(raw.activeTimer.projectId)
  ) {
    const status = raw.activeTimer.status === 'paused' ? 'paused' : 'running';
    activeTimer = {
      projectId: String(raw.activeTimer.projectId),
      subjectId: raw.activeTimer.subjectId ? String(raw.activeTimer.subjectId) : null,
      status,
      startedAt: Number(raw.activeTimer.startedAt) || Date.now(),
      lastResumedAt:
        status === 'running'
          ? Number(raw.activeTimer.lastResumedAt) || Date.now()
          : null,
      accumulatedMs: Math.max(0, Number(raw.activeTimer.accumulatedMs) || 0),
    };
  }

  const settings = {
    theme: ['system', 'light', 'dark'].includes(raw.settings?.theme)
      ? raw.settings.theme
      : 'system',
    selectedProjectId:
      raw.settings?.selectedProjectId && validProjectIds.has(raw.settings.selectedProjectId)
        ? raw.settings.selectedProjectId
        : projects[0]?.id || null,
    collapsedProjectIds: Array.isArray(raw.settings?.collapsedProjectIds)
      ? raw.settings.collapsedProjectIds.filter((id) => validProjectIds.has(id))
      : [],
  };

  return {
    version: SCHEMA_VERSION,
    settings,
    activeTimer,
    projects,
    sessions,
  };
}

export class StudyRepository {
  constructor(adapter = new LocalStorageAdapter()) {
    this.adapter = adapter;
    this.state = this.adapter.load();
    this.listeners = new Set();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  _commit() {
    this.adapter.save(this.state);
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  getState() {
    return this.state;
  }

  setTheme(theme) {
    this.state.settings.theme = ['system', 'light', 'dark'].includes(theme) ? theme : 'system';
    this._commit();
  }

  setSelectedProject(projectId) {
    if (this.state.projects.some((p) => p.id === projectId)) {
      this.state.settings.selectedProjectId = projectId;
      this._commit();
    }
  }

  toggleProjectCollapsed(projectId) {
    const list = Array.isArray(this.state.settings.collapsedProjectIds)
      ? [...this.state.settings.collapsedProjectIds]
      : [];
    const idx = list.indexOf(projectId);
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.push(projectId);
    }
    this.state.settings.collapsedProjectIds = list;
    this._commit();
  }

  // --- 學習項目 CRUD ---

  saveProject(projectInput) {
    const existingIdx = projectInput.id
      ? this.state.projects.findIndex((p) => p.id === projectInput.id)
      : -1;
    const prev = existingIdx >= 0 ? this.state.projects[existingIdx] : null;

    const record = {
      id: prev ? prev.id : generateId('proj'),
      name: String(projectInput.name || '').trim(),
      color: projectInput.color || '#007AFF',
      goalMode: projectInput.goalMode === 'weekly' ? 'weekly' : 'deadline',
      targetHours: Math.max(0.5, Number(projectInput.targetHours) || 10),
      startDate: String(projectInput.startDate || ''),
      deadlineDate: String(projectInput.deadlineDate || ''),
      dailySchedule: sanitizeDailySchedule(projectInput.dailySchedule),
      subjects:
        projectInput.subjects !== undefined
          ? sanitizeSubjects(projectInput.subjects)
          : prev?.subjects || [],
      dinoMilestones:
        projectInput.dinoMilestones !== undefined
          ? sanitizeDinoMilestones(projectInput.dinoMilestones)
          : prev?.dinoMilestones || getDefaultDinoMilestones(),
      archived: Boolean(projectInput.archived),
      createdAt: prev ? prev.createdAt : Date.now(),
    };

    if (existingIdx >= 0) {
      this.state.projects[existingIdx] = record;
    } else {
      this.state.projects.push(record);
      if (!this.state.settings.selectedProjectId) {
        this.state.settings.selectedProjectId = record.id;
      }
    }

    this._commit();
    return record;
  }

  updateProjectDinoMilestones(projectId, milestones) {
    const proj = this.state.projects.find((p) => p.id === projectId);
    if (!proj) return null;
    proj.dinoMilestones = sanitizeDinoMilestones(milestones);
    this._commit();
    return proj;
  }

  deleteProject(projectId) {
    this.state.projects = this.state.projects.filter((p) => p.id !== projectId);
    this.state.sessions = this.state.sessions.filter((s) => s.projectId !== projectId);
    if (this.state.activeTimer?.projectId === projectId) {
      this.state.activeTimer = null;
    }
    if (this.state.settings.selectedProjectId === projectId) {
      this.state.settings.selectedProjectId = this.state.projects[0]?.id || null;
    }
    this._commit();
  }

  // --- 計時器操作（基於 Timestamp，鎖機／關閉瀏覽器亦 100% 準確） ---

  startTimer(projectId, now = Date.now(), subjectId = null) {
    const targetId = projectId || this.state.settings.selectedProjectId;
    if (!targetId || !this.state.projects.some((p) => p.id === targetId)) {
      throw new Error('請先選擇或建立一個學習項目');
    }
    this.state.settings.selectedProjectId = targetId;
    this.state.activeTimer = {
      projectId: targetId,
      subjectId: subjectId ? String(subjectId) : null,
      status: 'running',
      startedAt: now,
      lastResumedAt: now,
      accumulatedMs: 0,
    };
    this._commit();
  }

  setActiveTimerSubject(subjectId) {
    if (!this.state.activeTimer) return;
    this.state.activeTimer.subjectId = subjectId ? String(subjectId) : null;
    this._commit();
  }

  pauseTimer(now = Date.now()) {
    const t = this.state.activeTimer;
    if (!t || t.status !== 'running') return;
    const elapsedSegment = Math.max(0, now - (t.lastResumedAt || now));
    this.state.activeTimer = {
      ...t,
      status: 'paused',
      lastResumedAt: null,
      accumulatedMs: t.accumulatedMs + elapsedSegment,
    };
    this._commit();
  }

  resumeTimer(now = Date.now()) {
    const t = this.state.activeTimer;
    if (!t || t.status !== 'paused') return;
    this.state.activeTimer = {
      ...t,
      status: 'running',
      lastResumedAt: now,
    };
    this._commit();
  }

  discardTimer() {
    this.state.activeTimer = null;
    this._commit();
  }

  getActiveTimerElapsedSeconds(now = Date.now()) {
    const t = this.state.activeTimer;
    if (!t) return 0;
    const liveMs =
      t.accumulatedMs +
      (t.status === 'running' && t.lastResumedAt ? Math.max(0, now - t.lastResumedAt) : 0);
    return Math.max(0, Math.floor(liveMs / 1000));
  }

  // --- 學習記錄 CRUD ---

  saveSession(sessionInput, { clearActiveTimer = false } = {}) {
    const existingIdx = sessionInput.id
      ? this.state.sessions.findIndex((s) => s.id === sessionInput.id)
      : -1;

    const record = {
      id: existingIdx >= 0 ? this.state.sessions[existingIdx].id : generateId('sess'),
      projectId: String(sessionInput.projectId),
      subjectId: sessionInput.subjectId ? String(sessionInput.subjectId) : null,
      date: String(sessionInput.date),
      startedAt: sessionInput.startedAt ? Number(sessionInput.startedAt) : null,
      endedAt: sessionInput.endedAt ? Number(sessionInput.endedAt) : null,
      durationSeconds: Math.max(1, Math.round(Number(sessionInput.durationSeconds) || 60)),
      note: String(sessionInput.note || '').trim(),
      isManual: Boolean(sessionInput.isManual),
      createdAt:
        existingIdx >= 0 ? this.state.sessions[existingIdx].createdAt : Date.now(),
    };

    if (existingIdx >= 0) {
      this.state.sessions[existingIdx] = record;
    } else {
      this.state.sessions.push(record);
    }

    if (clearActiveTimer) {
      this.state.activeTimer = null;
    }

    this._commit();
    return record;
  }

  deleteSession(sessionId) {
    this.state.sessions = this.state.sessions.filter((s) => s.id !== sessionId);
    this._commit();
  }

  // --- 備份匯出與匯入 ---

  exportBackupJson() {
    const payload = {
      app: 'AntigravityStudyTrackerPWA',
      exportedAt: new Date().toISOString(),
      ...this.state,
    };
    return JSON.stringify(payload, null, 2);
  }

  importBackupJson(jsonText) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (_e) {
      throw new Error('檔案格式無效，請選擇正確嘅 JSON 備份檔');
    }
    if (!parsed || (!Array.isArray(parsed.projects) && !Array.isArray(parsed.sessions))) {
      throw new Error('呢個 JSON 檔案唔包含有效嘅學習項目或記錄');
    }
    this.state = sanitizeState(parsed);
    this._commit();
    return {
      projectCount: this.state.projects.length,
      sessionCount: this.state.sessions.length,
    };
  }
}
