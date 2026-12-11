const assert = require("node:assert/strict");
const { test } = require("node:test");
const schedule = require("../server-control-schedule.cjs");
const {
  controlWeekLabel,
  isOverdue,
} = require("../src/services/entry-status.js");

const at = (date) => new Date(date + "T12:00:00Z");
const point = (interval, firstDue = "2026-01-01") => ({
  id: interval,
  type: "point",
  label: interval,
  schedule: { interval, firstDue },
});
const site = { id: "central" };
const weekly = { id: "weekly", label: "Wöchentlich", unit: "weeks", every: 1 };
const monthly = {
  id: "monthly",
  label: "Monatlich",
  unit: "months",
  every: 1,
  week: 2,
};
const halfYear = {
  id: "half-yearly",
  label: "Halbjährlich",
  unit: "months",
  every: 6,
  month: 2,
  week: 2,
};
const yearly = {
  id: "yearly",
  label: "Jährlich",
  unit: "months",
  every: 12,
  month: 8,
  week: 2,
};
const daily = { id: "daily", label: "Täglich", unit: "days", every: 1 };

function fixture(
  intervals = [weekly],
  points = intervals.map(({ id }) => point(id)),
) {
  const template = {
    siteId: site.id,
    kind: "standard",
    version: "v1",
    columns: [],
    fixedColumns: [],
    points,
    intervals,
  };
  const state = { data: { controlTemplates: [template], entries: [] } };
  return { state, template };
}

test("Swiss Monday creates a new week and makes Sunday’s unfinished round overdue", () => {
  const { state } = fixture();
  const beforeMonday = new Date("2026-12-27T22:59:59Z");
  const swissMonday = new Date("2026-12-27T23:00:00Z");
  assert.equal(schedule.sync(state, [site], beforeMonday), true);
  const old = schedule.pending(state.data, site.id);
  assert.equal(old.controlWeekStart, "2026-12-21");
  assert.equal(old.dueDate, "2026-12-27");
  assert.equal(isOverdue(old, beforeMonday), false);
  assert.equal(isOverdue(old, swissMonday), true);
  assert.equal(schedule.sync(state, [site], swissMonday), true);
  const current = schedule.pending(state.data, site.id);
  assert.equal(current.controlWeekStart, "2026-12-28");
  assert.equal(controlWeekLabel(current.controlWeekStart), "KW 53/2026");
  assert.equal(controlWeekLabel("2027-01-04"), "KW 1/2027");
  assert.equal(isOverdue(current, at("2027-01-03")), false);
  assert.equal(schedule.pending(state.data, site.id, old.id), old);
  assert.equal(schedule.sync(state, [site], swissMonday), false);
  schedule.complete(
    old,
    { id: "completed", at: swissMonday.toISOString() },
    { id: "operator" },
  );
  assert.equal(old.status, "Erledigt");
  assert.equal(schedule.pending(state.data, site.id, old.id), undefined);
  assert.equal(schedule.pending(state.data, site.id).id, current.id);
});

test("restart catches up missed weeks and keeps existing checklists and assignees", () => {
  const { state } = fixture();
  schedule.sync(state, [site], at("2026-03-16"));
  const first = state.data.entries[0];
  first.assigneeIds = ["operator"];
  const original = structuredClone(first);
  const restarted = structuredClone(state);
  restarted.data.controlTemplates[0].points[0].label = "Updated";
  restarted.data.controlTemplates[0].version = "v2";
  assert.equal(schedule.sync(restarted, [site], at("2026-04-06")), true);
  assert.deepEqual(
    restarted.data.entries.map((entry) => entry.controlWeekStart),
    ["2026-03-16", "2026-03-23", "2026-03-30", "2026-04-06"],
  );
  assert.deepEqual(restarted.data.entries[0], original);
  assert.equal(
    restarted.data.entries[1].controlFormSnapshot.effectivePoints[0].label,
    "Updated",
  );
  assert.equal(schedule.sync(restarted, [site], at("2026-04-07")), false);
});

test("monthly, half-yearly and yearly rounds include every shorter interval on collision", () => {
  const { state, template } = fixture([
    yearly,
    daily,
    halfYear,
    weekly,
    monthly,
  ]);
  const cases = [
    ["2026-01-12", "monthly", 3],
    ["2026-02-09", "half-yearly", 4],
    ["2026-08-10", "yearly", 5],
    ["2026-08-17", "weekly", 2],
    ["2027-02-08", "half-yearly", 4],
    ["2027-08-09", "yearly", 5],
  ];
  for (const [week, interval, count] of cases) {
    const planned = schedule.weeklyPlan(template, schedule.day(week));
    assert.equal(planned.intervalId, interval);
    assert.equal(planned.count, count);
    assert.equal(
      new Set(planned.effectivePoints.map(({ id }) => id)).size,
      count,
    );
  }
  schedule.sync(state, [site], at("2026-08-10"));
  assert.equal(state.data.entries.length, 1);
  assert.equal(state.data.entries[0].controlIntervalId, "yearly");
});

test("first Monday belongs to its own month, and daily cadence is grouped by week", () => {
  const { template } = fixture([{ ...monthly, week: 1 }]);
  assert.equal(schedule.weeklyPlan(template, schedule.day("2026-07-27")), null);
  assert.equal(
    schedule.weeklyPlan(template, schedule.day("2026-08-03")).due,
    "2026-08-09",
  );
  const custom = fixture(
    [{ ...daily, every: 10 }],
    [point("daily", "2026-08-04")],
  );
  schedule.sync(custom.state, [site], at("2026-08-03"));
  schedule.sync(custom.state, [site], at("2026-08-24"));
  assert.deepEqual(
    custom.state.data.entries.map((entry) => entry.controlWeekStart),
    ["2026-08-03", "2026-08-10", "2026-08-24"],
  );
});

test("existing pending entries survive migration and reserve their week", () => {
  const { state } = fixture();
  const legacy = {
    id: "legacy",
    siteId: site.id,
    title: "Legacy round",
    assigneeIds: ["operator"],
    dueDate: "2026-08-03",
    controlRoundPending: true,
    status: "Pendenz",
  };
  state.data.entries.push(legacy);
  assert.equal(schedule.sync(state, [site], at("2026-08-03")), true);
  assert.equal(legacy.controlWeekStart, "2026-08-03");
  assert.equal(legacy.title, "Legacy round");
  assert.deepEqual(legacy.assigneeIds, ["operator"]);
  assert.equal(schedule.sync(state, [site], at("2026-08-06")), false);
  assert.equal(state.data.entries.length, 1);
});
