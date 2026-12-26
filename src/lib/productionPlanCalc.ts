import type {
  BatchMonthPlanInput,
  DistributionMode,
  FeasibilityStatus,
  HealthStatus,
  PlanDayView,
  ProductionPlanView,
} from "@/types/productionPlan";

const VIETNAM_TZ = "Asia/Ho_Chi_Minh";

export function getTodayVN(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: VIETNAM_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getDayOfWeek(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isSunday(isoDate: string): boolean {
  return getDayOfWeek(isoDate) === 0;
}

export function getWeekdayShortLabel(isoDate: string): string {
  const labels = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  return labels[getDayOfWeek(isoDate)] ?? "";
}

export type CalendarDayCell = {
  iso: string;
  day: number;
  weekdayIndex: number; // 0 = T2 ... 5 = T7, 6 = CN
  sunday: boolean;
};

/**
 * Chia 1 tháng thành các tuần lịch chuẩn Thứ 2 -> Chủ nhật (7 cột cố định).
 * Ô trước ngày 1 và sau ngày cuối tháng trả về `null`.
 */
export function buildCalendarWeeks(
  year: number,
  month: number,
): Array<Array<CalendarDayCell | null>> {
  const dim = getDaysInMonth(year, month);
  const firstDow = getDayOfWeek(formatIsoDate(year, month, 1)); // 0=CN..6=T7
  const leadingEmpty = firstDow === 0 ? 6 : firstDow - 1; // 0=T2..6=CN

  const flat: Array<CalendarDayCell | null> = Array.from({ length: leadingEmpty }, () => null);
  for (let d = 1; d <= dim; d++) {
    const iso = formatIsoDate(year, month, d);
    const dow = getDayOfWeek(iso);
    flat.push({
      iso,
      day: d,
      weekdayIndex: dow === 0 ? 6 : dow - 1,
      sunday: dow === 0,
    });
  }
  while (flat.length % 7 !== 0) {
    flat.push(null);
  }

  const weeks: Array<Array<CalendarDayCell | null>> = [];
  for (let i = 0; i < flat.length; i += 7) {
    weeks.push(flat.slice(i, i + 7));
  }
  return weeks;
}

export type MonthCalendarCell = {
  iso: string;
  year: number;
  month: number;
  day: number;
  isCurrentMonth: boolean;
  isSunday: boolean;
  isSaturday: boolean;
  dayOfWeek: number; // 0 = CN ... 6 = T7
};

/**
 * Xây dựng ma trận lịch tháng chuẩn (5 hoặc 6 hàng × 7 cột), bao gồm các ngày mờ
 * của tháng trước và tháng sau giống tờ lịch Việt Nam.
 * Mặc định `weekStart = "sun"` (CHỦ NHẬT → THỨ 7).
 */
export function buildMonthCalendarMatrix(
  year: number,
  month: number,
  weekStart: "sun" | "mon" = "sun",
): MonthCalendarCell[][] {
  const firstDow = getDayOfWeek(formatIsoDate(year, month, 1)); // 0=CN..6=T7
  const leading = weekStart === "sun" ? firstDow : firstDow === 0 ? 6 : firstDow - 1;
  const dim = getDaysInMonth(year, month);
  const totalCells = Math.ceil((leading + dim) / 7) * 7;

  const startDateObj = new Date(Date.UTC(year, month - 1, 1 - leading));
  const flat: MonthCalendarCell[] = [];

  for (let i = 0; i < totalCells; i++) {
    const cur = new Date(
      Date.UTC(
        startDateObj.getUTCFullYear(),
        startDateObj.getUTCMonth(),
        startDateObj.getUTCDate() + i,
      ),
    );
    const cy = cur.getUTCFullYear();
    const cm = cur.getUTCMonth() + 1;
    const cd = cur.getUTCDate();
    const dow = cur.getUTCDay();
    flat.push({
      iso: formatIsoDate(cy, cm, cd),
      year: cy,
      month: cm,
      day: cd,
      isCurrentMonth: cy === year && cm === month,
      isSunday: dow === 0,
      isSaturday: dow === 6,
      dayOfWeek: dow,
    });
  }

  const weeks: MonthCalendarCell[][] = [];
  for (let i = 0; i < flat.length; i += 7) {
    weeks.push(flat.slice(i, i + 7));
  }
  return weeks;
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return formatIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Tách dữ liệu rải ngày (có thể vắt qua nhiều tháng) thành mảng `BatchMonthPlanInput[]`
 * tương thích trực tiếp với endpoint `POST /production-plans/batch`.
 */
export function splitCrossMonthDays(params: {
  plannedQuantity: number;
  startDate: string;
  endDate: string;
  note: string;
  days: Record<string, number>;
  lockedDates: Record<string, boolean>;
  fallbackYear: number;
  fallbackMonth: number;
  existingPlanId?: string;
  existingRowVersion?: number;
  existingPlanYear?: number;
  existingPlanMonth?: number;
  existingActualTotal?: number;
}): BatchMonthPlanInput[] {
  const {
    plannedQuantity,
    startDate,
    endDate,
    note,
    days,
    lockedDates,
    fallbackYear,
    fallbackMonth,
    existingPlanId,
    existingRowVersion,
    existingPlanYear,
    existingPlanMonth,
    existingActualTotal = 0,
  } = params;

  const safeExistingActual = Math.max(0, Math.floor(existingActualTotal));

  const withOriginalMonth = (result: BatchMonthPlanInput[]): BatchMonthPlanInput[] => {
    if (!existingPlanId || !existingPlanYear || !existingPlanMonth) return result;
    if (result.some((m) => m.planId === existingPlanId)) return result;

    // Trừ phần đã thực hiện ở tháng gốc khỏi các tháng mới để tổng plannedQuantity không đổi
    let actualToDeduct = safeExistingActual;
    const adjusted = result.map((m) => {
      if (actualToDeduct <= 0) return m;
      const take = Math.min(actualToDeduct, m.plannedQuantity);
      actualToDeduct -= take;
      return { ...m, plannedQuantity: Math.max(0, m.plannedQuantity - take) };
    });

    return [
      {
        planId: existingPlanId,
        rowVersion: existingRowVersion,
        planYear: existingPlanYear,
        planMonth: existingPlanMonth,
        plannedQuantity: safeExistingActual,
        startDate: null,
        endDate: null,
        note: note.trim() || null,
        days: [],
      },
      ...adjusted,
    ];
  };

  const dateKeys = new Set<string>();
  for (const [k, v] of Object.entries(days)) {
    if (v > 0) dateKeys.add(k);
  }
  for (const [k, locked] of Object.entries(lockedDates)) {
    if (locked) dateKeys.add(k);
  }

  const byMonth = new Map<string, { year: number; month: number; dates: string[] }>();
  for (const iso of [...dateKeys].sort()) {
    const [y, m] = iso.split("-").map(Number);
    const key = `${y}-${String(m).padStart(2, "0")}`;
    const bucket = byMonth.get(key) ?? { year: y, month: m, dates: [] };
    bucket.dates.push(iso);
    byMonth.set(key, bucket);
  }

  // Nếu chưa rải ngày nào, tạo 1 bản ghi cho tháng mặc định (hoặc tháng của startDate)
  if (byMonth.size === 0) {
    let targetYear = fallbackYear;
    let targetMonth = fallbackMonth;
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      const [sy, sm] = startDate.split("-").map(Number);
      targetYear = sy;
      targetMonth = sm;
    }
    const dim = getDaysInMonth(targetYear, targetMonth);
    const mStart = formatIsoDate(targetYear, targetMonth, 1);
    const mEnd = formatIsoDate(targetYear, targetMonth, dim);
    const clampedStart = startDate && startDate >= mStart && startDate <= mEnd ? startDate : mStart;
    const clampedEnd = endDate && endDate >= clampedStart && endDate <= mEnd ? endDate : mEnd;
    const isExisting =
      existingPlanId &&
      existingPlanYear === targetYear &&
      existingPlanMonth === targetMonth;

    return withOriginalMonth([
      {
        ...(isExisting ? { planId: existingPlanId, rowVersion: existingRowVersion } : {}),
        planYear: targetYear,
        planMonth: targetMonth,
        plannedQuantity: Math.max(0, Math.floor(plannedQuantity)),
        startDate: clampedStart,
        endDate: clampedEnd,
        note: note.trim() || null,
        days: [],
      },
    ]);
  }

  const sortedBuckets = [...byMonth.values()].sort(
    (a, b) => a.year - b.year || a.month - b.month,
  );
  const totalScheduled = sortedBuckets.reduce(
    (sum, b) => sum + b.dates.reduce((s, d) => s + Math.max(0, Math.floor(days[d] ?? 0)), 0),
    0,
  );

  // Nếu chỉ có 1 tháng: giữ nguyên plannedQuantity tự do của người dùng (không ép bằng tổng ngày)
  if (sortedBuckets.length === 1) {
    const b = sortedBuckets[0];
    const dim = getDaysInMonth(b.year, b.month);
    const mStart = formatIsoDate(b.year, b.month, 1);
    const mEnd = formatIsoDate(b.year, b.month, dim);
    const firstDate = b.dates[0];
    const lastDate = b.dates[b.dates.length - 1];
    const clampedStart =
      startDate && startDate >= mStart && startDate <= mEnd ? startDate : firstDate;
    const clampedEnd =
      endDate && endDate >= clampedStart && endDate <= mEnd ? endDate : lastDate;
    const isExisting =
      existingPlanId && existingPlanYear === b.year && existingPlanMonth === b.month;

    return withOriginalMonth([
      {
        ...(isExisting ? { planId: existingPlanId, rowVersion: existingRowVersion } : {}),
        planYear: b.year,
        planMonth: b.month,
        plannedQuantity: Math.max(0, Math.floor(plannedQuantity)),
        startDate: clampedStart,
        endDate: clampedEnd >= clampedStart ? clampedEnd : clampedStart,
        note: note.trim() || null,
        days: b.dates.map((iso) => ({
          planDate: iso,
          plannedQuantity: Math.max(0, Math.floor(days[iso] ?? 0)),
          isManualOverride: Boolean(lockedDates[iso]),
        })),
      },
    ]);
  }

  // Nhiều tháng: phân bổ plannedQuantity tương ứng với tổng ngày đã rải từng tháng (đảm bảo tổng khớp)
  let remainingPlan = Math.max(0, Math.floor(plannedQuantity));
  return withOriginalMonth(
    sortedBuckets.map((b, idx) => {
      const monthScheduled = b.dates.reduce(
        (s, d) => s + Math.max(0, Math.floor(days[d] ?? 0)),
        0,
      );
      let monthPlanned: number;
      if (idx === sortedBuckets.length - 1) {
        monthPlanned = remainingPlan;
      } else if (totalScheduled > 0) {
        monthPlanned = Math.min(remainingPlan, monthScheduled);
      } else {
        monthPlanned = Math.floor(remainingPlan / (sortedBuckets.length - idx));
      }
      remainingPlan = Math.max(0, remainingPlan - monthPlanned);

      const isExisting =
        existingPlanId && existingPlanYear === b.year && existingPlanMonth === b.month;

      return {
        ...(isExisting ? { planId: existingPlanId, rowVersion: existingRowVersion } : {}),
        planYear: b.year,
        planMonth: b.month,
        plannedQuantity: monthPlanned,
        startDate: b.dates[0],
        endDate: b.dates[b.dates.length - 1],
        note: note.trim() || null,
        days: b.dates.map((iso) => ({
          planDate: iso,
          plannedQuantity: Math.max(0, Math.floor(days[iso] ?? 0)),
          isManualOverride: Boolean(lockedDates[iso]),
        })),
      };
    }),
  );
}

export function getScheduledSummary(days: Record<string, number>): {
  total: number;
  activeDays: number;
  firstDate: string | null;
  lastDate: string | null;
  avgPerDay: number;
} {
  const entries = Object.entries(days)
    .filter(([, v]) => v > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  const total = entries.reduce((sum, [, v]) => sum + v, 0);
  const activeDays = entries.length;
  return {
    total,
    activeDays,
    firstDate: entries[0]?.[0] ?? null,
    lastDate: entries[entries.length - 1]?.[0] ?? null,
    avgPerDay: activeDays > 0 ? Math.round(total / activeDays) : 0,
  };
}

export function getNextYearMonth(
  year: number,
  month: number,
  step = 1,
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + step;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

export function listWorkingDatesInRange(
  startDate: string,
  endDate: string,
  includeSundays = false,
): string[] {
  if (!startDate || !endDate || startDate > endDate) return [];
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const result: string[] = [];
  let cursor = new Date(Date.UTC(sy, sm - 1, sd));
  for (let i = 0; i < 400; i++) {
    const iso = formatIsoDate(
      cursor.getUTCFullYear(),
      cursor.getUTCMonth() + 1,
      cursor.getUTCDate(),
    );
    if (iso > endDate) break;
    if (includeSundays || cursor.getUTCDay() !== 0) {
      result.push(iso);
    }
    cursor = new Date(
      Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 1),
    );
  }
  return result;
}

export function distributeQuantityPreview(
  totalQuantity: number,
  startDate: string,
  endDate: string,
  mode: DistributionMode,
  dailyCapacityLimit?: number,
  lockedDates: ReadonlySet<string> = new Set(),
  includeSundays = false,
): Record<string, number> {
  const workingDates = listWorkingDatesInRange(startDate, endDate, includeSundays).filter(
    (d) => !lockedDates.has(d),
  );
  const output: Record<string, number> = {};
  if (totalQuantity <= 0 || workingDates.length === 0) return output;

  if (mode === "MAX_CAPACITY") {
    const cap = Math.max(1, Math.floor(dailyCapacityLimit ?? totalQuantity));
    let rem = totalQuantity;
    for (const d of workingDates) {
      const q = Math.min(rem, cap);
      if (q > 0) output[d] = q;
      rem -= q;
    }
    return output;
  }

  if (mode === "RAMP_UP") {
    const weights = workingDates.map((_, idx) => (idx === 0 ? 0.5 : idx === 1 ? 0.75 : 1.0));
    const sumW = weights.reduce((a, b) => a + b, 0);
    const items = weights.map((w, idx) => {
      const exact = (totalQuantity * w) / sumW;
      return { idx, w, floor: Math.floor(exact), frac: exact - Math.floor(exact) };
    });
    let rem = totalQuantity - items.reduce((a, b) => a + b.floor, 0);
    const order = [...items].sort((a, b) => b.w - a.w || b.frac - a.frac || a.idx - b.idx);
    for (const it of order) {
      if (rem <= 0) break;
      it.floor += 1;
      rem -= 1;
    }
    for (const it of items) {
      if (it.floor > 0) output[workingDates[it.idx]] = it.floor;
    }
    return output;
  }

  const base = Math.floor(totalQuantity / workingDates.length);
  const rem = totalQuantity % workingDates.length;
  workingDates.forEach((d, idx) => {
    const q = base + (idx < rem ? 1 : 0);
    if (q > 0) output[d] = q;
  });
  return output;
}

export function getHealthBadgeClass(health: HealthStatus): string {
  switch (health) {
    case "green":
      return "border-success-200 bg-success-50 text-success-700 dark:border-success-500/30 dark:bg-success-500/15 dark:text-success-400";
    case "yellow":
    case "red":
      return "border-error-200 bg-error-50 text-error-700 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-400";
    case "in_progress":
      return "border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/15 dark:text-brand-300";
    default:
      return "border-gray-200 bg-gray-50 text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400";
  }
}

export function getHealthLabel(health: HealthStatus, rate: number | null): string {
  if (health === "green") {
    if (rate !== null && rate > 100) return "Vượt plan";
    return "Đạt plan";
  }
  if (health === "yellow" || health === "red") return "Dưới plan";
  if (health === "in_progress") return "Đang chạy";
  return "Chưa chạy";
}

export function getFeasibilityBadgeConfig(status: FeasibilityStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "completed":
      return {
        label: "Đã xong",
        className:
          "border-success-300 bg-success-100 text-success-800 dark:border-success-500/40 dark:bg-success-500/20 dark:text-success-300",
      };
    case "on_track":
      return {
        label: "Kịp mục tiêu",
        className:
          "border-success-200 bg-success-50 text-success-700 dark:border-success-500/30 dark:bg-success-500/15 dark:text-success-400",
      };
    case "at_risk":
      return {
        label: "Xấp xỉ — tăng tốc",
        className:
          "border-warning-200 bg-warning-50 text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-400",
      };
    case "off_track":
      return {
        label: "Không kịp mục tiêu",
        className:
          "border-error-200 bg-error-50 text-error-700 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-400",
      };
    default:
      return {
        label: "Chưa chạy",
        className:
          "border-gray-200 bg-gray-100 text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400",
      };
  }
}

export function formatVnNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("vi-VN");
}

export function formatShortDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function diffCalendarDays(aIso: string, bIso: string): number {
  const [ay, am, ad] = aIso.split("-").map(Number);
  const [by, bm, bd] = bIso.split("-").map(Number);
  const aMs = Date.UTC(ay, am - 1, ad);
  const bMs = Date.UTC(by, bm - 1, bd);
  return Math.round((aMs - bMs) / 86_400_000);
}

export function isPastMonth(year: number, month: number, todayVN: string): boolean {
  if (!todayVN) return false;
  const [ty, tm] = todayVN.split("-").map(Number);
  return year < ty || (year === ty && month < tm);
}

export function isDayLockedForPlan(
  isoDate: string,
  todayVN: string,
  actualQty = 0,
  lockPastDays = true,
): boolean {
  if (actualQty > 0) return true;
  if (lockPastDays && todayVN && isoDate < todayVN) return true;
  return false;
}

export type SequentialDistRowInput = {
  draftKey: string;
  plannedQuantity: number;
  days: Record<string, number>;
  lockedDates: Record<string, boolean>;
  actualByDate: Record<string, number>;
};

/**
 * Rải nối tiếp theo thứ tự ưu tiên sản phẩm & công suất xưởng, có trừ tải DB sẵn có
 * của các kế hoạch khác trong cùng xưởng, bảo vệ ô khóa tay / ngày quá khứ / đã có thực tế,
 * và tự tràn sang các tháng sau (tối đa 6 tháng, hỗ trợ vượt năm 12 -> 01).
 */
export function distributeSequentialAcrossRows(params: {
  rows: SequentialDistRowInput[];
  dailyCapacity: number;
  startYear: number;
  startMonth: number;
  todayVN: string;
  includeSundays: boolean;
  lockPastDays: boolean;
  externalWorkshopLoadByDate?: Record<string, number>;
  maxMonths?: number;
}): Record<string, Record<string, number>> {
  const {
    rows,
    dailyCapacity,
    startYear,
    startMonth,
    todayVN,
    includeSundays,
    lockPastDays,
    externalWorkshopLoadByDate = {},
    maxMonths = 6,
  } = params;

  const cap = Math.max(1, Math.floor(dailyCapacity));
  const startIso = formatIsoDate(startYear, startMonth, 1);
  const endYM = getNextYearMonth(startYear, startMonth, Math.max(0, maxMonths - 1));
  const endIso = formatIsoDate(endYM.year, endYM.month, getDaysInMonth(endYM.year, endYM.month));

  const candidateDates = listWorkingDatesInRange(startIso, endIso, includeSundays).filter((iso) =>
    lockPastDays && todayVN ? iso >= todayVN : true,
  );

  const result: Record<string, Record<string, number>> = {};
  const usedByDay: Record<string, number> = {};

  // Khởi tạo tải nền từ DB ngoài (các kế hoạch khác cùng xưởng)
  for (const [iso, qty] of Object.entries(externalWorkshopLoadByDate)) {
    if (qty > 0) usedByDay[iso] = (usedByDay[iso] ?? 0) + qty;
  }

  // Giữ nguyên các ô khóa tay / quá khứ / đã có thực tế của từng dòng và cộng vào tải nền
  const lockedSumByRow: Record<string, number> = {};
  for (const row of rows) {
    result[row.draftKey] = {};
    let lockedSum = 0;
    const allKeys = new Set([
      ...Object.keys(row.days),
      ...Object.keys(row.lockedDates),
      ...Object.keys(row.actualByDate),
    ]);
    for (const iso of allKeys) {
      const actual = row.actualByDate[iso] ?? 0;
      const val = row.days[iso] ?? 0;
      const locked =
        Boolean(row.lockedDates[iso]) || isDayLockedForPlan(iso, todayVN, actual, lockPastDays);
      if (locked && val > 0) {
        result[row.draftKey][iso] = val;
        lockedSum += val;
        usedByDay[iso] = (usedByDay[iso] ?? 0) + val;
      }
    }
    lockedSumByRow[row.draftKey] = lockedSum;
  }

  // Rải nối tiếp theo đúng thứ tự ưu tiên từ dòng đầu đến dòng cuối
  for (const row of rows) {
    let remaining = Math.max(0, Math.floor(row.plannedQuantity) - (lockedSumByRow[row.draftKey] ?? 0));
    if (remaining <= 0) continue;

    for (const iso of candidateDates) {
      if (remaining <= 0) break;
      const actual = row.actualByDate[iso] ?? 0;
      if (
        row.lockedDates[iso] ||
        isDayLockedForPlan(iso, todayVN, actual, lockPastDays)
      ) {
        continue;
      }
      const used = usedByDay[iso] ?? 0;
      const avail = Math.max(0, cap - used);
      if (avail <= 0) continue;

      const assign = Math.min(remaining, avail);
      result[row.draftKey][iso] = (result[row.draftKey][iso] ?? 0) + assign;
      usedByDay[iso] = used + assign;
      remaining -= assign;
    }
  }

  return result;
}

/**
 * Gợi ý công suất tối thiểu mỗi ngày để rải hết tổng SL các dòng trong tháng đang xem.
 */
export function computeSuggestedCapacity(params: {
  rows: Array<{ plannedQuantity: number }>;
  year: number;
  month: number;
  todayVN: string;
  includeSundays: boolean;
  lockPastDays: boolean;
}): number {
  const { rows, year, month, todayVN, includeSundays, lockPastDays } = params;
  const totalQty = rows.reduce((sum, r) => sum + Math.max(0, Math.floor(r.plannedQuantity)), 0);
  if (totalQty <= 0) return 0;

  const monthStart = formatIsoDate(year, month, 1);
  const monthEnd = formatIsoDate(year, month, getDaysInMonth(year, month));
  const effectiveStart =
    lockPastDays && todayVN && todayVN > monthStart ? todayVN : monthStart;
  if (effectiveStart > monthEnd) return 0;

  const workDays = listWorkingDatesInRange(effectiveStart, monthEnd, includeSundays).length;
  if (workDays <= 0) return 0;
  return Math.ceil(totalQty / workDays);
}

/**
 * Khi sửa `endDate` của dòng `changedIdx`, tự động nối `startDate` của các dòng sau = ngày làm việc kế tiếp.
 */
export function chainRowStartDates<T extends { startDate: string; endDate: string }>(
  rows: T[],
  changedIdx: number,
  newEndDate: string,
  includeSundays = false,
): T[] {
  if (!newEndDate || changedIdx < 0 || changedIdx >= rows.length) return rows;
  const nextRows = [...rows];
  let cursorEnd = newEndDate;

  for (let i = changedIdx + 1; i < nextRows.length; i++) {
    let nextStart = addDaysIso(cursorEnd, 1);
    if (!includeSundays) {
      while (isSunday(nextStart)) {
        nextStart = addDaysIso(nextStart, 1);
      }
    }
    nextRows[i] = { ...nextRows[i], startDate: nextStart };
    if (nextRows[i].endDate && nextRows[i].endDate >= nextStart) {
      cursorEnd = nextRows[i].endDate;
    } else {
      break;
    }
  }
  return nextRows;
}

export type MergedTimelineRow = {
  rowKey: string;
  anchorPlan: ProductionPlanView;
  isGrouped: boolean;
  workshopCodes: string[];
  workshopId: string;
  workshopCode: string;
  workshopName: string;
  workshopDailyCapacity: number;
  orderQuantity: number;
  plannedQuantity: number;
  totalActualQuantity: number;
  plansByMonth: Record<string, ProductionPlanView>;
  dayMap: Record<string, PlanDayView>;
};

export function classifyDayHealthClient(
  planDate: string,
  plannedQuantity: number,
  actualQuantity: number,
  todayVN: string,
): { rate: number | null; health: HealthStatus } {
  const rate =
    plannedQuantity > 0
      ? Math.round((actualQuantity / plannedQuantity) * 10000) / 100
      : null;
  if (plannedQuantity === 0 && actualQuantity === 0) {
    return { rate: null, health: "neutral" };
  }
  if (planDate > todayVN && actualQuantity === 0) {
    return { rate, health: "neutral" };
  }
  if (planDate === todayVN && actualQuantity === 0 && plannedQuantity > 0) {
    return { rate: 0, health: "in_progress" };
  }
  if (plannedQuantity <= 0) {
    return { rate: null, health: actualQuantity > 0 ? "green" : "neutral" };
  }
  if (rate !== null && rate >= 100) return { rate, health: "green" };
  return { rate, health: "red" };
}

/**
 * Gộp các bản ghi cùng (productId, workshopId) qua nhiều tháng (chế độ 3T/12T) thành 1 dòng liên tục,
 * giữ `plansByMonth` để mỗi ô ngày biết chính xác `planId + rowVersion` của tháng nó thuộc về.
 */
export function mergeTimelineRowsByProductWorkshop(
  plans: ProductionPlanView[],
  anchorYear: number,
  anchorMonth: number,
): MergedTimelineRow[] {
  const map = new Map<string, MergedTimelineRow>();

  for (const plan of plans) {
    const rowKey = `${plan.workshopId}::${plan.productId}`;
    const ymKey = `${plan.planYear}-${String(plan.planMonth).padStart(2, "0")}`;
    const existing = map.get(rowKey);

    if (!existing) {
      const dayMap: Record<string, PlanDayView> = {};
      for (const d of plan.days) dayMap[d.planDate] = d;
      map.set(rowKey, {
        rowKey,
        anchorPlan: plan,
        isGrouped: false,
        workshopCodes: [plan.workshopCode],
        workshopId: plan.workshopId,
        workshopCode: plan.workshopCode,
        workshopName: plan.workshopName,
        workshopDailyCapacity: plan.workshopDailyCapacity,
        orderQuantity: plan.orderQuantity,
        plannedQuantity: plan.plannedQuantity,
        totalActualQuantity: plan.totalActualQuantity,
        plansByMonth: { [ymKey]: plan },
        dayMap,
      });
      continue;
    }

    existing.plannedQuantity += plan.plannedQuantity;
    existing.totalActualQuantity += plan.totalActualQuantity;
    existing.plansByMonth[ymKey] = plan;
    for (const d of plan.days) {
      existing.dayMap[d.planDate] = d;
    }
    if (plan.planYear === anchorYear && plan.planMonth === anchorMonth) {
      existing.anchorPlan = plan;
    }
  }

  return [...map.values()];
}

/**
 * Chế độ "Gộp mã SP" (chỉ đọc cho TPKH/SA): gộp tất cả xưởng chạy cùng `productId` thành 1 dòng tổng hợp,
 * không nhân đôi `orderQuantity`, tính lại `%` & màu Xanh (≥100%) / Vàng (85–99.9%) / Đỏ (<85%).
 */
export function groupTimelineRowsByProduct(
  rows: MergedTimelineRow[],
  todayVN: string,
): MergedTimelineRow[] {
  const map = new Map<string, MergedTimelineRow>();

  for (const row of rows) {
    const key = row.anchorPlan.productId;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        ...row,
        rowKey: `grouped::${key}`,
        isGrouped: true,
        workshopCodes: [...row.workshopCodes],
        plansByMonth: { ...row.plansByMonth },
        dayMap: { ...row.dayMap },
      });
      continue;
    }

    existing.plannedQuantity += row.plannedQuantity;
    existing.totalActualQuantity += row.totalActualQuantity;
    for (const code of row.workshopCodes) {
      if (!existing.workshopCodes.includes(code)) {
        existing.workshopCodes.push(code);
      }
    }

    for (const [iso, d] of Object.entries(row.dayMap)) {
      const prev = existing.dayMap[iso];
      const nextPlanned = (prev?.plannedQuantity ?? 0) + d.plannedQuantity;
      const nextActual = (prev?.actualQuantity ?? 0) + d.actualQuantity;
      const { rate, health } = classifyDayHealthClient(iso, nextPlanned, nextActual, todayVN);
      existing.dayMap[iso] = {
        planDate: iso,
        plannedQuantity: nextPlanned,
        actualQuantity: nextActual,
        isManualOverride: Boolean(prev?.isManualOverride || d.isManualOverride),
        rate,
        health,
      };
    }
  }

  return [...map.values()];
}

/**
 * Tính 2 badge trễ độc lập từ `projectedFinishDate` chuẩn của BE:
 * - `ycDelayDays`: trễ so với Ngày yêu cầu dự kiến (`plan.endDate`)
 * - `etdDelayDays`: trễ so với Ngày xuất hàng PO/SP (`productDeadline ?? poDeadline`)
 */
export function computeDualDeadlineBadges(plan: ProductionPlanView): {
  ycDelayDays: number;
  etdDelayDays: number;
  hasAnyRisk: boolean;
} {
  const finish = plan.metrics.feasibility.projectedFinishDate;
  if (!finish || plan.metrics.feasibility.status === "completed") {
    return { ycDelayDays: 0, etdDelayDays: 0, hasAnyRisk: false };
  }
  const ycDelayDays =
    plan.endDate && finish > plan.endDate ? diffCalendarDays(finish, plan.endDate) : 0;
  const etd = plan.productDeadline ?? plan.poDeadline;
  const etdDelayDays = etd && finish > etd ? diffCalendarDays(finish, etd) : 0;
  return {
    ycDelayDays,
    etdDelayDays,
    hasAnyRisk: ycDelayDays > 0 || etdDelayDays > 0,
  };
}

/**
 * Kiểm tra xem tổng KH đã rải cho các ngày tương lai còn lại trong tháng có bị thiếu so với SL còn lại không.
 */
export function hasMonthlyInsufficiency(plan: ProductionPlanView, todayVN: string): boolean {
  const remaining = Math.max(0, plan.plannedQuantity - plan.totalActualQuantity);
  if (remaining <= 0 || !todayVN) return false;
  const futurePlanned = plan.days
    .filter((d) => d.planDate > todayVN)
    .reduce((sum, d) => sum + d.plannedQuantity, 0);
  const todayEntry = plan.days.find((d) => d.planDate === todayVN);
  const todayPending =
    todayEntry && todayEntry.actualQuantity === 0 ? todayEntry.plannedQuantity : 0;
  return futurePlanned + todayPending < remaining;
}

export type WorkshopCascadePlanUpdate = {
  plan: ProductionPlanView;
  days: Array<{ planDate: string; plannedQuantity: number; isManualOverride: boolean }>;
  allDaysByIso: Record<string, number>;
  projectedFinishDate: string | null;
};

/**
 * Đẩy tiến độ nối tiếp cho nhiều mã chạy chung 1 xưởng theo tổng mục tiêu ngày mới (`dailyTarget`):
 * - Giữ nguyên toàn bộ ngày `<= cutoffDate` (ngày đã chạy / đã chấm thực tế)
 * - Tính phần còn lại thực sự của từng mã = `max(0, plannedQuantity - totalActualQuantity)`
 * - Rải nối tiếp từ ngày `cutoffDate + 1` trở đi: mã trước xong trong ngày còn dư bao nhiêu
 *   công suất thì lập tức đẩy mã sau chạy nối ngay trong ngày đó để tổng xưởng đạt `dailyTarget`.
 */
export function cascadeWorkshopPlansSequential(params: {
  plans: ProductionPlanView[];
  dailyTarget: number;
  cutoffDate: string;
  includeSundays?: boolean;
  maxDays?: number;
}): WorkshopCascadePlanUpdate[] {
  const { plans, dailyTarget, cutoffDate, includeSundays = false, maxDays = 180 } = params;
  if (plans.length === 0 || dailyTarget <= 0) return [];

  const usedByDate: Record<string, number> = {};
  const results: WorkshopCascadePlanUpdate[] = [];
  let cursor = addDaysIso(cutoffDate, 1);

  for (const plan of plans) {
    const planYm = `${plan.planYear}-${String(plan.planMonth).padStart(2, "0")}`;
    const nextDayMap = new Map<string, number>();
    const lockedSet = new Set<string>();
    let lockedFutureTotal = 0;

    for (const d of plan.days) {
      if (d.planDate <= cutoffDate && d.plannedQuantity > 0) {
        nextDayMap.set(d.planDate, d.plannedQuantity);
      } else if (d.planDate > cutoffDate && d.isManualOverride) {
        lockedSet.add(d.planDate);
        if (d.plannedQuantity > 0) {
          nextDayMap.set(d.planDate, d.plannedQuantity);
          usedByDate[d.planDate] = (usedByDate[d.planDate] ?? 0) + d.plannedQuantity;
          lockedFutureTotal += d.plannedQuantity;
        }
      }
    }

    let remaining = Math.max(
      0,
      plan.plannedQuantity - plan.totalActualQuantity - lockedFutureTotal,
    );
    let lastDate: string | null = null;
    let guard = 0;

    while (remaining > 0 && guard < maxDays) {
      guard += 1;
      if (!includeSundays && isSunday(cursor)) {
        cursor = addDaysIso(cursor, 1);
        continue;
      }
      if (lockedSet.has(cursor)) {
        cursor = addDaysIso(cursor, 1);
        continue;
      }
      const used = usedByDate[cursor] ?? 0;
      const room = Math.max(0, dailyTarget - used);
      if (room <= 0) {
        cursor = addDaysIso(cursor, 1);
        continue;
      }
      const alloc = Math.min(remaining, room);
      nextDayMap.set(cursor, (nextDayMap.get(cursor) ?? 0) + alloc);
      usedByDate[cursor] = used + alloc;
      remaining -= alloc;
      lastDate = cursor;

      if (usedByDate[cursor] >= dailyTarget) {
        cursor = addDaysIso(cursor, 1);
      }
    }

    const allDaysByIso: Record<string, number> = {};
    for (const [iso, qty] of nextDayMap.entries()) {
      if (qty > 0) allDaysByIso[iso] = qty;
    }

    const daysInMonth = [...nextDayMap.entries()]
      .filter(([iso]) => iso.startsWith(`${planYm}-`))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([planDate, plannedQuantity]) => ({
        planDate,
        plannedQuantity,
        isManualOverride: lockedSet.has(planDate),
      }));

    results.push({
      plan,
      days: daysInMonth,
      allDaysByIso,
      projectedFinishDate: lastDate,
    });
  }

  return results;
}
