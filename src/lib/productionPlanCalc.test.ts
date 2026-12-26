import { describe, expect, it } from "vitest";
import {
  buildCalendarWeeks,
  buildMonthCalendarMatrix,
  chainRowStartDates,
  computeSuggestedCapacity,
  distributeQuantityPreview,
  distributeSequentialAcrossRows,
  getHealthLabel,
  isSunday,
  listWorkingDatesInRange,
  splitCrossMonthDays,
} from "./productionPlanCalc";

describe("productionPlanCalc", () => {
  it("skips Sundays when listing working dates and distributing evenly", () => {
    expect(isSunday("2026-04-12")).toBe(true);
    const working = listWorkingDatesInRange("2026-04-11", "2026-04-14", false);
    expect(working).toEqual(["2026-04-11", "2026-04-13", "2026-04-14"]);

    const spread = distributeQuantityPreview(100, "2026-04-11", "2026-04-14", "EVEN");
    expect(spread).toEqual({
      "2026-04-11": 34,
      "2026-04-13": 33,
      "2026-04-14": 33,
    });
  });

  it("preserves locked dates when spreading automatically", () => {
    const spread = distributeQuantityPreview(
      60,
      "2026-04-11",
      "2026-04-14",
      "EVEN",
      undefined,
      new Set(["2026-04-13"]),
    );
    expect(spread).toEqual({
      "2026-04-11": 30,
      "2026-04-14": 30,
    });
  });

  it("applies RAMP_UP weights without losing total quantity", () => {
    const spread = distributeQuantityPreview(100, "2026-04-06", "2026-04-09", "RAMP_UP");
    const total = Object.values(spread).reduce((a, b) => a + b, 0);
    expect(total).toBe(100);
    expect(spread["2026-04-06"]).toBeLessThan(spread["2026-04-07"]);
    expect(spread["2026-04-07"]).toBeLessThan(spread["2026-04-08"]);
  });

  it("returns accurate Vietnamese health labels", () => {
    expect(getHealthLabel("green", 112)).toBe("Vượt plan");
    expect(getHealthLabel("green", 100)).toBe("Đạt plan");
    expect(getHealthLabel("yellow", 92)).toBe("Dưới plan");
    expect(getHealthLabel("red", 70)).toBe("Dưới plan");
  });

  it("builds Monday-to-Sunday calendar weeks accurately for Dec 2026", () => {
    const weeks = buildCalendarWeeks(2026, 12);
    expect(weeks.length).toBe(5);
    // 01/12/2026 là Thứ 3 -> cột T2 (index 0) trống, cột T3 (index 1) là ngày 1
    expect(weeks[0][0]).toBeNull();
    expect(weeks[0][1]?.iso).toBe("2026-12-01");
    // Các ngày Chủ nhật luôn nằm thẳng ở cột 7 (index 6)
    expect(weeks[0][6]?.iso).toBe("2026-12-06");
    expect(weeks[0][6]?.sunday).toBe(true);
    expect(weeks[1][6]?.iso).toBe("2026-12-13");
    expect(weeks[2][6]?.iso).toBe("2026-12-20");
    expect(weeks[3][6]?.iso).toBe("2026-12-27");
    expect(weeks[4][3]?.iso).toBe("2026-12-31");
    expect(weeks[4][4]).toBeNull();
  });

  it("builds Sunday-first Vietnamese calendar matrix accurately for Feb 2024 and Dec 2026", () => {
    // Kiểm tra đúng như ảnh mẫu tháng 2/2024: 01/02/2024 là Thứ 5 (index 4), 04/02 là Chủ nhật (index 0)
    const feb2024 = buildMonthCalendarMatrix(2024, 2, "sun");
    expect(feb2024.length).toBe(5);
    expect(feb2024[0][0].isCurrentMonth).toBe(false);
    expect(feb2024[0][0].iso).toBe("2024-01-28");
    expect(feb2024[0][4].iso).toBe("2024-02-01");
    expect(feb2024[0][4].isCurrentMonth).toBe(true);
    expect(feb2024[1][0].iso).toBe("2024-02-04");
    expect(feb2024[1][0].isSunday).toBe(true);
    expect(feb2024[0][6].iso).toBe("2024-02-03");
    expect(feb2024[0][6].isSaturday).toBe(true);

    // Tháng 12/2026: 01/12/2026 là Thứ 3 (index 2), 06/12 là Chủ nhật (index 0 hàng 2)
    const dec2026 = buildMonthCalendarMatrix(2026, 12, "sun");
    expect(dec2026[0][2].iso).toBe("2026-12-01");
    expect(dec2026[1][0].iso).toBe("2026-12-06");
    expect(dec2026[1][0].isSunday).toBe(true);
  });

  it("splits cross-month scheduled days cleanly into separate month payloads", () => {
    const months = splitCrossMonthDays({
      plannedQuantity: 1000,
      startDate: "2026-12-29",
      endDate: "2027-01-03",
      note: "Chạy vắt năm",
      days: {
        "2026-12-29": 200,
        "2026-12-30": 200,
        "2026-12-31": 200,
        "2027-01-01": 200,
        "2027-01-02": 200,
      },
      lockedDates: { "2026-12-31": true },
      fallbackYear: 2026,
      fallbackMonth: 12,
    });

    expect(months).toHaveLength(2);
    expect(months[0].planYear).toBe(2026);
    expect(months[0].planMonth).toBe(12);
    expect(months[0].plannedQuantity).toBe(600);
    expect(months[0].days).toHaveLength(3);
    expect(months[0].days?.[2]?.isManualOverride).toBe(true);

    expect(months[1].planYear).toBe(2027);
    expect(months[1].planMonth).toBe(1);
    expect(months[1].plannedQuantity).toBe(400);
    expect(months[1].days).toHaveLength(2);
  });

  it("distributes sequentially across multiple rows respecting external DB workshop load and past days", () => {
    const res = distributeSequentialAcrossRows({
      rows: [
        {
          draftKey: "p1",
          plannedQuantity: 1000,
          days: {},
          lockedDates: {},
          actualByDate: {},
        },
        {
          draftKey: "p2",
          plannedQuantity: 800,
          days: {},
          lockedDates: {},
          actualByDate: {},
        },
      ],
      dailyCapacity: 1000,
      startYear: 2026,
      startMonth: 12,
      todayVN: "2026-12-21",
      includeSundays: false,
      lockPastDays: true,
      externalWorkshopLoadByDate: {
        "2026-12-21": 600, // Xưởng đã có 600 sp từ kế hoạch khác -> chỉ còn trống 400
      },
    });

    // Ngày 21/12 chỉ trống 400 -> p1 nhận 400; ngày 22/12 nhận 600 (đủ 1000), dư 400 sang p2; ngày 23/12 p2 nhận 400
    expect(res.p1["2026-12-21"]).toBe(400);
    expect(res.p1["2026-12-22"]).toBe(600);
    expect(res.p2["2026-12-22"]).toBe(400);
    expect(res.p2["2026-12-23"]).toBe(400);
    // Không bao giờ rải vào ngày quá khứ < 2026-12-21
    expect(res.p1["2026-12-19"]).toBeUndefined();
  });

  it("chains start dates skipping Sundays and suggests minimum capacity", () => {
    // 2026-12-19 là Thứ 7 -> ngày làm việc kế tiếp bỏ qua CN 20/12 là 21/12
    const chained = chainRowStartDates(
      [
        { startDate: "2026-12-15", endDate: "2026-12-19" },
        { startDate: "2026-12-15", endDate: "" },
      ],
      0,
      "2026-12-19",
      false,
    );
    expect(chained[1].startDate).toBe("2026-12-21");

    const cap = computeSuggestedCapacity({
      rows: [{ plannedQuantity: 1000 }, { plannedQuantity: 500 }],
      year: 2026,
      month: 12,
      todayVN: "2026-12-21",
      includeSundays: false,
      lockPastDays: true,
    });
    // Từ 21/12 đến 31/12 có 10 ngày làm việc (trừ CN 27/12) -> ceil(1500 / 10) = 150
    expect(cap).toBe(150);
  });

  it("includes original month clearing entry when moving all days to a new month", () => {
    // Trường hợp chưa có thực tế: T12 = 0, T01 = 200 (tổng không đổi = 200)
    const movedNoActual = splitCrossMonthDays({
      plannedQuantity: 200,
      startDate: "2027-01-04",
      endDate: "2027-01-05",
      note: "Dời trọn sang T01",
      days: { "2027-01-04": 100, "2027-01-05": 100 },
      lockedDates: {},
      fallbackYear: 2026,
      fallbackMonth: 12,
      existingPlanId: "plan-dec",
      existingRowVersion: 3,
      existingPlanYear: 2026,
      existingPlanMonth: 12,
      existingActualTotal: 0,
    });

    expect(movedNoActual).toHaveLength(2);
    expect(movedNoActual[0]).toMatchObject({
      planId: "plan-dec",
      rowVersion: 3,
      planYear: 2026,
      planMonth: 12,
      plannedQuantity: 0,
      days: [],
    });
    expect(movedNoActual[1]).toMatchObject({
      planYear: 2027,
      planMonth: 1,
      plannedQuantity: 200,
    });

    // Trường hợp đã sản xuất 80 sp ở T12: T12 giữ 80, T01 chỉ nhận 120 (tổng vẫn = 200)
    const movedWithActual = splitCrossMonthDays({
      plannedQuantity: 200,
      startDate: "2027-01-04",
      endDate: "2027-01-05",
      note: "",
      days: { "2027-01-04": 60, "2027-01-05": 60 },
      lockedDates: {},
      fallbackYear: 2026,
      fallbackMonth: 12,
      existingPlanId: "plan-dec",
      existingRowVersion: 4,
      existingPlanYear: 2026,
      existingPlanMonth: 12,
      existingActualTotal: 80,
    });

    expect(movedWithActual).toHaveLength(2);
    expect(movedWithActual[0].plannedQuantity).toBe(80);
    expect(movedWithActual[1].plannedQuantity).toBe(120);
    expect(
      movedWithActual.reduce((sum, m) => sum + m.plannedQuantity, 0),
    ).toBe(200);
  });
});
