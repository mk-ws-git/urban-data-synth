import { describe, expect, it } from "vitest";
import { aggregateYears, rollingMean, summerYear } from "../data/climate";
import { currentHourIndex, liveFrame } from "../data/sources";
import type { Dataset } from "../data/types";

describe("summerYear", () => {
  it("uses June–August in the north", () => {
    expect(summerYear("2000-07-15", false)).toBe(2000);
    expect(summerYear("2000-01-15", false)).toBeNull();
  });
  it("uses December–February in the south, December counting forward", () => {
    expect(summerYear("2000-12-20", true)).toBe(2001);
    expect(summerYear("2001-02-01", true)).toBe(2001);
    expect(summerYear("2001-07-01", true)).toBeNull();
  });
});

describe("aggregateYears", () => {
  it("counts hot days, tropical nights and summer means per year", () => {
    const s = aggregateYears(
      {
        time: ["1950-07-01", "1950-07-02", "1950-01-01"],
        tmax: [32, 28, 5],
        tmin: [21, 15, -2],
        precip: [1, 2, 3],
      },
      false,
    );
    expect(s.years[0]).toBe(1950);
    expect(s.hotDays[0]).toBe(1);
    expect(s.tropicalNights[0]).toBe(1);
    expect(s.summerMax[0]).toBe(30);
    expect(s.precipTotal[0]).toBe(6);
  });
});

describe("rollingMean", () => {
  it("averages a centred window and shrinks at the edges", () => {
    expect(rollingMean([0, 3, 6], 3)).toEqual([1.5, 3, 4.5]);
  });
});

const ds: Dataset = {
  kind: "forecast",
  utcOffsetSeconds: 3600, // e.g. Berlin in winter
  times: ["2026-12-24T11:00", "2026-12-24T12:00", "2026-12-24T13:00"],
  channels: [
    { id: "t", label: "T", unit: "", source: "", raw: [0, 10, 20], normalized: [0, 0.5, 1] },
  ],
};

describe("live mode", () => {
  it("finds the hour containing now, respecting the location's UTC offset", () => {
    // 11:30 UTC = 12:30 local
    expect(currentHourIndex(ds, Date.parse("2026-12-24T11:30:00Z"))).toBe(1);
  });
  it("blends between the current and next hour", () => {
    const f = liveFrame(ds, Date.parse("2026-12-24T11:30:00Z"));
    expect(f.get("t")!.raw[0]).toBeCloseTo(15);
  });
});
