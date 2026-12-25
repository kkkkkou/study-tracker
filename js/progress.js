/**
 * 日期、進度計算、「最快追回」警示與統計核心邏輯
 * 所有日期均以用戶手機本地時區 (YYYY-MM-DD) 計算，避免跨午夜 UTC 時差錯誤。
 */

export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // 星期一至星期日
export const WEEKDAY_LABELS = {
  1: '一',
  2: '二',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
  0: '日',
};

export function toLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return new Date();
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

export function addDays(dateStr, deltaDays) {
  const dt = parseLocalDate(dateStr);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalDateStr(dt);
}

export function getMondayStr(dateStr) {
  const dt = parseLocalDate(dateStr);
  const dow = dt.getDay(); // 0=Sun, 1=Mon...
  const diff = dow === 0 ? -6 : 1 - dow;
  dt.setDate(dt.getDate() + diff);
  return toLocalDateStr(dt);
}

export function formatDateWithWeekday(dateStr) {
  const dt = parseLocalDate(dateStr);
  const dow = WEEKDAY_LABELS[dt.getDay()];
  const [, m, d] = dateStr.split('-');
  return `${Number(m)}月${Number(d)}日（週${dow}）`;
}

export function formatClock(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [
    String(h).padStart(2, '0'),
    String(m).padStart(2, '0'),
    String(s).padStart(2, '0'),
  ].join(':');
}

export function formatDuration(totalSeconds, { compact = false, showSecondsUnderMin = true } = {}) {
  const sec = Math.max(0, Math.round(totalSeconds));
  if (sec === 0) return compact ? '0m' : '0 分鐘';
  if (sec < 60) {
    if (showSecondsUnderMin) return compact ? `${sec}s` : `${sec} 秒`;
    return compact ? '1m' : '1 分鐘';
  }
  const totalMinutes = Math.round(sec / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (compact) {
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }
  if (h > 0 && m > 0) return `${h} 小時 ${m} 分鐘`;
  if (h > 0) return `${h} 小時`;
  return `${m} 分鐘`;
}

export function formatMinutesLabel(minutes) {
  const mins = Math.max(0, Math.round(Number(minutes) || 0));
  if (mins === 0) return '休息';
  const h = mins / 60;
  if (Number.isInteger(h)) return `${h}h`;
  if (mins >= 60) return `${(mins / 60).toFixed(1).replace(/\.0$/, '')}h`;
  return `${mins}m`;
}

/**
 * 計算指定日期區間內，按星期一至日每日作息表加總嘅計劃分鐘數
 */
export function sumScheduledMinutesInRange(startDateStr, endDateStr, dailySchedule) {
  if (!startDateStr || !endDateStr || startDateStr > endDateStr) return 0;
  let totalMinutes = 0;
  let cursor = startDateStr;
  // 安全上限避免異常日期造成無窮迴圈（最多計算 15 年）
  let guard = 0;
  while (cursor <= endDateStr && guard < 5500) {
    const dow = parseLocalDate(cursor).getDay();
    totalMinutes += Math.max(0, Number(dailySchedule?.[dow] ?? 0));
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return totalMinutes;
}

/**
 * 計算單一學習項目嘅所有進度指標與「最快追回」狀態
 *
 * 規則重點：
 * - 唔將落後時數攤薄去未來每日平均追；直接計算：
 *   1. pastShortfallSeconds：截至昨日已累積欠落嘅進度時數（過往欠帳）
 *   2. catchUpTodaySeconds：最快今日即時追平所需時數（過往欠帳 ＋ 今日原定剩餘）
 */
export function computeProjectMetrics(
  project,
  allSessions,
  { activeTimerSeconds = 0, now = new Date() } = {}
) {
  const todayStr = toLocalDateStr(now);
  const projectSessions = allSessions.filter((s) => s.projectId === project.id);

  const loggedAllTimeSeconds = projectSessions.reduce((acc, s) => acc + s.durationSeconds, 0);
  const totalAllTimeSeconds = loggedAllTimeSeconds + activeTimerSeconds;

  const todayLoggedSeconds =
    projectSessions
      .filter((s) => s.date === todayStr)
      .reduce((acc, s) => acc + s.durationSeconds, 0) + activeTimerSeconds;

  const startDate = project.startDate || todayStr;
  const schedule = project.dailySchedule || {};
  const weeklyScheduleMinutes = WEEKDAY_ORDER.reduce(
    (sum, d) => sum + Math.max(0, Number(schedule[d] ?? 0)),
    0
  );

  if (project.goalMode === 'deadline') {
    const deadlineDate =
      project.deadlineDate && project.deadlineDate >= startDate
        ? project.deadlineDate
        : addDays(startDate, 30);

    const targetSeconds = Math.max(60, Math.round((Number(project.targetHours) || 1) * 3600));

    // 按期內每一日嘅作息比重分配目標時數（若總目標等於作息加總，每日即 1:1 精確等於設定時數）
    let totalWeight = 0;
    const dayWeights = [];
    let cursor = startDate;
    let guard = 0;
    while (cursor <= deadlineDate && guard < 5500) {
      const dow = parseLocalDate(cursor).getDay();
      const w = Math.max(0, Number(schedule[dow] ?? 0));
      dayWeights.push({ date: cursor, weight: w });
      totalWeight += w;
      cursor = addDays(cursor, 1);
      guard += 1;
    }

    if (totalWeight <= 0) {
      for (const item of dayWeights) item.weight = 1;
      totalWeight = Math.max(1, dayWeights.length);
    }

    let expectedBeforeTodaySeconds = 0;
    let todayPlannedSeconds = 0;

    for (const item of dayWeights) {
      const quotaSec = (targetSeconds * item.weight) / totalWeight;
      if (item.date < todayStr) {
        expectedBeforeTodaySeconds += quotaSec;
      } else if (item.date === todayStr) {
        todayPlannedSeconds += quotaSec;
      }
    }

    const expectedByEndOfTodaySeconds = expectedBeforeTodaySeconds + todayPlannedSeconds;
    const completionPct = (totalAllTimeSeconds / targetSeconds) * 100;
    const expectedPct = Math.min(100, (expectedByEndOfTodaySeconds / targetSeconds) * 100);

    const pastShortfallSeconds = Math.max(0, expectedBeforeTodaySeconds - totalAllTimeSeconds);
    const catchUpTodaySeconds = Math.max(0, expectedByEndOfTodaySeconds - totalAllTimeSeconds);
    const aheadSeconds = Math.max(0, totalAllTimeSeconds - expectedByEndOfTodaySeconds);
    const remainingTotalSeconds = Math.max(0, targetSeconds - totalAllTimeSeconds);
    const isPastDeadline = todayStr > deadlineDate;
    const isGoalCompleted = totalAllTimeSeconds >= targetSeconds - 30;

    const statusInfo = buildStatusInfo({
      isGoalCompleted,
      isPastDeadline,
      pastShortfallSeconds,
      catchUpTodaySeconds,
      todayPlannedSeconds,
      aheadSeconds,
    });

    return {
      goalMode: 'deadline',
      goalModeLabel: '總目標＋截止日',
      startDate,
      deadlineDate,
      weeklyScheduleMinutes,
      totalAllTimeSeconds,
      todayLoggedSeconds,
      periodActualSeconds: totalAllTimeSeconds,
      periodTargetSeconds: targetSeconds,
      completionPct,
      expectedPct,
      expectedBeforeTodaySeconds,
      todayPlannedSeconds,
      expectedByEndOfTodaySeconds,
      pastShortfallSeconds,
      catchUpTodaySeconds,
      aheadSeconds,
      remainingTotalSeconds,
      isGoalCompleted,
      sessionCount: projectSessions.length,
      ...statusInfo,
    };
  }

  // --- Mode: 'weekly' (每週固定作息計劃，同時追蹤由 startDate 起累計有冇欠帳) ---
  const weekMonStr = getMondayStr(todayStr);
  const weekSunStr = addDays(weekMonStr, 6);
  const effectiveWeekStart = startDate > weekMonStr ? startDate : weekMonStr;

  const weekPlannedMinutes = sumScheduledMinutesInRange(effectiveWeekStart, weekSunStr, schedule);
  const weekTargetSeconds = Math.max(0, weekPlannedMinutes * 60);

  const weekLoggedSeconds =
    projectSessions
      .filter((s) => s.date >= weekMonStr && s.date <= weekSunStr)
      .reduce((acc, s) => acc + s.durationSeconds, 0) + activeTimerSeconds;

  // 自 startDate 起累計應達時數（確保上星期欠落嘅時數唔會無故消失，真正做到最快追平）
  const yesterdayStr = addDays(todayStr, -1);
  const cumulativeBeforeTodayMinutes =
    startDate <= yesterdayStr
      ? sumScheduledMinutesInRange(startDate, yesterdayStr, schedule)
      : 0;
  const todayPlannedMinutes =
    todayStr >= startDate ? Math.max(0, Number(schedule[parseLocalDate(todayStr).getDay()] ?? 0)) : 0;

  const expectedBeforeTodaySeconds = cumulativeBeforeTodayMinutes * 60;
  const todayPlannedSeconds = todayPlannedMinutes * 60;
  const expectedByEndOfTodaySeconds = expectedBeforeTodaySeconds + todayPlannedSeconds;

  // 由 startDate 起計算嘅實際總時數
  const cumulativeSinceStartSeconds =
    projectSessions
      .filter((s) => s.date >= startDate)
      .reduce((acc, s) => acc + s.durationSeconds, 0) + activeTimerSeconds;

  const pastShortfallSeconds = Math.max(0, expectedBeforeTodaySeconds - cumulativeSinceStartSeconds);
  const catchUpTodaySeconds = Math.max(0, expectedByEndOfTodaySeconds - cumulativeSinceStartSeconds);
  const aheadSeconds = Math.max(0, cumulativeSinceStartSeconds - expectedByEndOfTodaySeconds);

  const completionPct =
    weekTargetSeconds > 0 ? (weekLoggedSeconds / weekTargetSeconds) * 100 : 100;

  const weekExpectedByTodayMinutes =
    effectiveWeekStart <= todayStr
      ? sumScheduledMinutesInRange(effectiveWeekStart, todayStr, schedule)
      : 0;
  const expectedPct =
    weekTargetSeconds > 0
      ? Math.min(100, ((weekExpectedByTodayMinutes * 60) / weekTargetSeconds) * 100)
      : 100;

  const statusInfo = buildStatusInfo({
    isGoalCompleted: false,
    isPastDeadline: false,
    pastShortfallSeconds,
    catchUpTodaySeconds,
    todayPlannedSeconds,
    aheadSeconds,
  });

  return {
    goalMode: 'weekly',
    goalModeLabel: '每週固定計劃',
    startDate,
    deadlineDate: null,
    weeklyScheduleMinutes,
    totalAllTimeSeconds,
    todayLoggedSeconds,
    periodActualSeconds: weekLoggedSeconds,
    periodTargetSeconds: weekTargetSeconds,
    completionPct,
    expectedPct,
    expectedBeforeTodaySeconds,
    todayPlannedSeconds,
    expectedByEndOfTodaySeconds,
    pastShortfallSeconds,
    catchUpTodaySeconds,
    aheadSeconds,
    remainingTotalSeconds: Math.max(0, weekTargetSeconds - weekLoggedSeconds),
    isGoalCompleted: weekTargetSeconds > 0 && weekLoggedSeconds >= weekTargetSeconds && pastShortfallSeconds <= 60,
    sessionCount: projectSessions.length,
    ...statusInfo,
  };
}

function buildStatusInfo({
  isGoalCompleted,
  isPastDeadline,
  pastShortfallSeconds,
  catchUpTodaySeconds,
  todayPlannedSeconds,
  aheadSeconds,
}) {
  if (isGoalCompleted) {
    return {
      status: 'on_track', // 'on_track' | 'today_pending' | 'behind'
      tone: 'green',
      badgeText: '已完成目標',
      headlineText: '已達成全部目標時數 🎉',
      catchUpText: aheadSeconds > 60 ? `額外多學 ${formatDuration(aheadSeconds)}` : '進度完美達標',
    };
  }

  // 過往日子已有欠帳（超過 1 分鐘），或已過截止日仍未完成 -> 紅色落後警示
  if (pastShortfallSeconds > 60 || (isPastDeadline && catchUpTodaySeconds > 60)) {
    const debtSec = isPastDeadline ? catchUpTodaySeconds : pastShortfallSeconds;
    const hasTodayExtra = !isPastDeadline && todayPlannedSeconds > 60;
    return {
      status: 'behind',
      tone: 'red',
      badgeText: `落後 ${formatDuration(debtSec, { compact: true, showSecondsUnderMin: false })}`,
      headlineText: isPastDeadline
        ? `已過截止日，尚欠 ${formatDuration(catchUpTodaySeconds)}`
        : `目前總落後 ${formatDuration(debtSec)}`,
      catchUpText: hasTodayExtra
        ? `最快今日追平（連今日原定 ${formatDuration(todayPlannedSeconds)}）：共需學 ${formatDuration(catchUpTodaySeconds)}`
        : `最快即時追平：需學 ${formatDuration(catchUpTodaySeconds)}`,
    };
  }

  // 過往無欠帳，但今日原定目標尚未完成 -> 黃色今日進行中（進度正常）
  if (catchUpTodaySeconds > 60) {
    return {
      status: 'today_pending',
      tone: 'amber',
      badgeText: '進度正常 · 今日待完成',
      headlineText: `今日尚餘 ${formatDuration(catchUpTodaySeconds)}`,
      catchUpText: `過往進度正常，完成今日剩餘時數即可保持領先`,
    };
  }

  // 今日目標亦已完成（或超前） -> 綠色達標
  return {
    status: 'on_track',
    tone: 'green',
    badgeText: aheadSeconds >= 1800 ? '進度超前' : '進度正常 · 今日達標',
    headlineText:
      aheadSeconds > 60 ? `進度超前 ${formatDuration(aheadSeconds)}` : '今日學習目標已達成',
    catchUpText: '沒有任何落後時數，繼續保持！',
  };
}

/**
 * 計算統計數據：連續學習天數 (Streak) ＋ 過去 N 日柱狀圖序列
 */
export function computeAnalytics(sessions, { projectId = 'all', days = 7, now = new Date() } = {}) {
  const todayStr = toLocalDateStr(now);
  const filtered =
    projectId === 'all' ? sessions : sessions.filter((s) => s.projectId === projectId);

  const byDate = new Map();
  let totalSecondsAllTime = 0;

  for (const s of filtered) {
    byDate.set(s.date, (byDate.get(s.date) || 0) + s.durationSeconds);
    totalSecondsAllTime += s.durationSeconds;
  }

  // 連續學習天數 (Current Streak)
  // 若今日已學 >0 由今日起算；若今日暫時 0 但昨日有學，保留昨日為止嘅連續紀錄並標記今日待延續
  let currentStreak = 0;
  const studiedToday = (byDate.get(todayStr) || 0) > 0;
  let cursor = studiedToday ? todayStr : addDays(todayStr, -1);
  while ((byDate.get(cursor) || 0) > 0) {
    currentStreak += 1;
    cursor = addDays(cursor, -1);
  }

  // 歷史最長連續學習天數 (Best Streak)
  const studiedDates = Array.from(byDate.entries())
    .filter(([, sec]) => sec > 0)
    .map(([d]) => d)
    .sort();

  let bestStreak = 0;
  let run = 0;
  let prevDate = null;
  for (const d of studiedDates) {
    if (prevDate && addDays(prevDate, 1) === d) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prevDate = d;
  }

  // 過去 N 日序列（由舊到新排列）
  const series = [];
  let rangeTotalSeconds = 0;
  let activeDaysInRange = 0;

  for (let i = days - 1; i >= 0; i -= 1) {
    const dStr = addDays(todayStr, -i);
    const sec = byDate.get(dStr) || 0;
    const dt = parseLocalDate(dStr);
    const [, m, d] = dStr.split('-');
    rangeTotalSeconds += sec;
    if (sec > 0) activeDaysInRange += 1;
    series.push({
      date: dStr,
      shortDate: `${Number(m)}/${Number(d)}`,
      weekday: WEEKDAY_LABELS[dt.getDay()],
      seconds: sec,
      isToday: dStr === todayStr,
    });
  }

  const weekMonStr = getMondayStr(todayStr);
  let thisWeekSeconds = 0;
  for (let i = 0; i < 7; i += 1) {
    const dStr = addDays(weekMonStr, i);
    thisWeekSeconds += byDate.get(dStr) || 0;
  }

  return {
    currentStreak,
    studiedToday,
    bestStreak,
    todaySeconds: byDate.get(todayStr) || 0,
    thisWeekSeconds,
    totalSecondsAllTime,
    rangeTotalSeconds,
    activeDaysInRange,
    averagePerDaySeconds: days > 0 ? Math.round(rangeTotalSeconds / days) : 0,
    series,
  };
}

/**
 * 計算單一項目內各子科目嘅學習時長與佔比
 */
export function computeSubjectBreakdown(
  project,
  allSessions,
  { activeTimerSeconds = 0, activeSubjectId = null } = {}
) {
  const subjects = Array.isArray(project?.subjects) ? project.subjects : [];
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const totals = new Map(subjects.map((s) => [s.id, 0]));
  let unassignedSeconds = 0;

  const projectSessions = allSessions.filter((s) => s.projectId === project.id);
  for (const s of projectSessions) {
    if (s.subjectId && subjectMap.has(s.subjectId)) {
      totals.set(s.subjectId, (totals.get(s.subjectId) || 0) + s.durationSeconds);
    } else {
      unassignedSeconds += s.durationSeconds;
    }
  }

  if (activeTimerSeconds > 0) {
    if (activeSubjectId && subjectMap.has(activeSubjectId)) {
      totals.set(activeSubjectId, (totals.get(activeSubjectId) || 0) + activeTimerSeconds);
    } else {
      unassignedSeconds += activeTimerSeconds;
    }
  }

  const grandTotal =
    Array.from(totals.values()).reduce((a, b) => a + b, 0) + unassignedSeconds;

  const items = subjects.map((sub) => {
    const seconds = totals.get(sub.id) || 0;
    return {
      id: sub.id,
      name: sub.name,
      color: sub.color,
      seconds,
      pct: grandTotal > 0 ? (seconds / grandTotal) * 100 : 0,
    };
  });

  if (unassignedSeconds > 0 && subjects.length > 0) {
    items.push({
      id: '__unassigned__',
      name: '未指定科目',
      color: '#8E8E93',
      seconds: unassignedSeconds,
      pct: grandTotal > 0 ? (unassignedSeconds / grandTotal) * 100 : 0,
    });
  }

  return {
    hasSubjects: subjects.length > 0,
    totalSeconds: grandTotal,
    items,
  };
}

/**
 * 計算項目專屬「霸王龍」成長階段與進度情緒狀態
 */
export function computeDinoState(project, metrics) {
  const ms = project?.dinoMilestones || { hatch: 20, teen: 50, adult: 100, king: 200 };
  const totalSeconds = metrics?.totalAllTimeSeconds || 0;
  const totalHours = totalSeconds / 3600;

  const stages = [
    {
      index: 0,
      key: 'egg',
      name: '霸王龍蛋',
      subtitle: '孵蛋蓄力中',
      minHours: 0,
      nextHours: ms.hatch,
    },
    {
      index: 1,
      key: 'baby',
      name: '霸王龍幼龍',
      subtitle: '破殼而出！',
      minHours: ms.hatch,
      nextHours: ms.teen,
    },
    {
      index: 2,
      key: 'teen',
      name: '少年霸王龍',
      subtitle: '實力急速成長',
      minHours: ms.teen,
      nextHours: ms.adult,
    },
    {
      index: 3,
      key: 'adult',
      name: '成年霸王龍',
      subtitle: '氣場全開',
      minHours: ms.adult,
      nextHours: ms.king,
    },
    {
      index: 4,
      key: 'king',
      name: '究極霸王龍之王',
      subtitle: '滿級完全體',
      minHours: ms.king,
      nextHours: null,
    },
  ];

  let stageIndex = 0;
  if (totalHours >= ms.king) stageIndex = 4;
  else if (totalHours >= ms.adult) stageIndex = 3;
  else if (totalHours >= ms.teen) stageIndex = 2;
  else if (totalHours >= ms.hatch) stageIndex = 1;

  const currentStage = stages[stageIndex];
  const nextStage = stages[stageIndex + 1] || null;

  let stageProgressPct = 100;
  let secondsToNextStage = 0;
  if (nextStage) {
    const spanHours = Math.max(0.1, nextStage.minHours - currentStage.minHours);
    const doneInStage = Math.max(0, totalHours - currentStage.minHours);
    stageProgressPct = Math.min(100, (doneInStage / spanHours) * 100);
    secondsToNextStage = Math.max(0, Math.round((nextStage.minHours - totalHours) * 3600));
  }

  // 進度情緒聯動（不死掉，落後會變肚餓／委屈催你追進度）
  let mood = 'happy'; // 'happy' | 'waiting' | 'hungry'
  let moodBadge = '精神奕奕';
  let speech = '';

  if (metrics?.status === 'behind') {
    mood = 'hungry';
    moodBadge = '肚餓委屈中';
    const debt = formatDuration(metrics.pastShortfallSeconds || metrics.catchUpTodaySeconds);
    const catchUp = formatDuration(metrics.catchUpTodaySeconds);
    if (stageIndex === 0) {
      speech = `蛋殼凍冰冰呀⋯⋯已經落後咗 ${debt}，快啲開計時暖返我！連今日目標共需 ${catchUp} 追平！`;
    } else {
      speech = `好肚餓呀⋯⋯已經落後咗 ${debt}，快啲溫書餵飽我！最快追平仲差 ${catchUp}！`;
    }
  } else if (metrics?.status === 'today_pending') {
    mood = 'waiting';
    moodBadge = '期待學習中';
    const rem = formatDuration(metrics.catchUpTodaySeconds);
    if (stageIndex === 0) {
      speech = `蛋入面有心跳聲啦！今日仲差 ${rem} 就達標，快啲繼續孵我出嚟～`;
    } else {
      speech = `進度正常！今日仲差 ${rem} 就完成目標，一齊加油變強！`;
    }
  } else {
    mood = 'happy';
    moodBadge = metrics?.aheadSeconds >= 1800 ? '超前發光中' : '飽足開心';
    if (stageIndex === 0) {
      speech =
        nextStage
          ? `暖笠笠好舒服！仲差 ${formatDuration(secondsToNextStage)} 我就會破殼而出！`
          : '準備破殼而出！';
    } else if (stageIndex === 4) {
      speech = `吼！！我已經進化成究極霸王龍之王，同你一齊稱霸「${project.name}」！`;
    } else {
      speech = `今日狀態超棒！仲差 ${formatDuration(secondsToNextStage)} 就可以進化做「${nextStage.name}」！`;
    }
  }

  return {
    stageIndex,
    currentStage,
    nextStage,
    stageProgressPct,
    secondsToNextStage,
    totalHours,
    milestones: ms,
    stages: stages.map((st) => ({
      ...st,
      unlocked: stageIndex >= st.index,
      isCurrent: stageIndex === st.index,
    })),
    mood,
    moodBadge,
    speech,
  };
}

