const { randomUUID } = require("node:crypto");
const {
  intervalsFor,
  generatedControlPrefix,
  controlIntervalTitle,
  controlPointCountLabel,
  isRoundSection,
  isAshTask,
  standardControlTemplate,
  scheduledControlTemplate,
} = require("./src/services/control-sheet.js");

const swissDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Zurich",
});
const isoDate = (date) => date.toISOString().slice(0, 10);
const day = (date) => new Date(date + "T00:00:00Z");
const shiftDays = (date, offset) =>
  new Date(date.getTime() + offset * 86400000);
const monday = (date) => shiftDays(date, -((date.getUTCDay() + 6) % 7));
function nextDate(date, interval, firstDue) {
  if (interval.unit === "days")
    return isoDate(shiftDays(day(date), interval.every));
  if (interval.unit === "weeks")
    return isoDate(shiftDays(monday(day(date)), 7 * interval.every));
  const target = day(date);
  const originalDay = day(firstDue).getUTCDate();
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() + interval.every);
  const end = new Date(target);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(originalDay, end.getUTCDate()));
  const rounded = shiftDays(target, (8 - target.getUTCDay()) % 7);
  return isoDate(rounded > end ? shiftDays(rounded, -7) : rounded);
}

function calendarDue(firstDue, last, every, weekday = 1, ordinal = -1) {
  const anchor = day(firstDue);
  const latest = last && day(last);
  const monthDistance = latest
    ? (latest.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
      latest.getUTCMonth() -
      anchor.getUTCMonth()
    : 0;
  let offset = Math.max(0, Math.floor(monthDistance / every) * every);
  const occurrence = () => {
    const year = anchor.getUTCFullYear();
    const month = anchor.getUTCMonth() + offset;
    const end = new Date(Date.UTC(year, month + 1, 0));
    if (ordinal === -1)
      return isoDate(shiftDays(end, -((end.getUTCDay() - weekday + 7) % 7)));
    const first = new Date(Date.UTC(year, month, 1));
    return isoDate(
      shiftDays(
        first,
        ((weekday - first.getUTCDay() + 7) % 7) + (ordinal - 1) * 7,
      ),
    );
  };
  let due = occurrence();
  if (due < firstDue || (last && due <= last)) {
    offset += every;
    due = occurrence();
  }
  return due;
}

function weeklyDue(start, last, every, weekday) {
  const first = day(start);
  const period = 7 * every;
  let anchor = shiftDays(monday(first), (weekday + 6) % 7);
  if (anchor < first) anchor = shiftDays(anchor, period);
  const elapsed = last ? (day(last) - anchor) / 86400000 : -1;
  return isoDate(
    shiftDays(
      anchor,
      elapsed >= 0 ? (Math.floor(elapsed / period) + 1) * period : 0,
    ),
  );
}

function plan(data, template, now = new Date(), selectedInterval) {
  const intervals = intervalsFor(template);
  const rankOf = (id) => intervals.findIndex((interval) => interval.id === id);
  const today = swissDate.format(now);
  const points = template.points.filter(
    (point) => point.schedule && !isAshTask(point),
  );
  const latest = new Map();
  for (const run of data.controlRuns || []) {
    if (
      run.siteId !== template.siteId ||
      (run.templateId !== scheduledControlTemplate &&
        !run.templateId?.startsWith(generatedControlPrefix))
    )
      continue;
    const date = swissDate.format(new Date(run.at));
    for (const item of run.items) {
      if (!item.pointId) continue;
      if ((latest.get(item.pointId) || "") < date)
        latest.set(item.pointId, date);
    }
  }
  const schedule = points
    .filter((point) => rankOf(point.schedule.interval) !== -1)
    .map((point) => {
      const { firstDue, interval } = point.schedule;
      const rank = rankOf(interval);
      const last = latest.get(point.id);
      const frequency = intervals[rank];
      const start = frequency.startDate || firstDue;
      const next =
        frequency.timing === "weekday"
          ? weeklyDue(start, last, frequency.every, frequency.weekday)
          : ["last-monday", "ordinal-weekday"].includes(frequency.timing)
            ? calendarDue(
                start,
                last,
                frequency.every,
                frequency.weekday,
                frequency.ordinal,
              )
            : last && last >= start
              ? nextDate(last, frequency, start)
              : start;
      return {
        point,
        rank,
        start,
        due: next < start ? start : next,
        fixed: frequency.timing !== "anchored",
      };
    });
  const due = schedule.filter(({ due }) => due <= today);
  const longest = selectedInterval
    ? rankOf(selectedInterval)
    : Math.max(...due.map(({ rank }) => rank));
  if (longest < 0) return null;
  const included = schedule.filter(({ rank, start, due }) =>
    selectedInterval
      ? rank <= longest
      : due <= today || (rank < longest && start <= today),
  );
  const deadline = due.map((entry) => entry.due).sort()[0];
  return {
    title: selectedInterval
      ? controlIntervalTitle(intervals[longest])
      : intervals[longest].title || controlIntervalTitle(intervals[longest]),
    interval: intervals[longest].label,
    effectivePoints: plannedPoints(template, intervals, included),
    due: deadline,
    calendarDate: due.some((entry) => entry.due === deadline && entry.fixed)
      ? deadline
      : "",
    count: included.length,
    counts: intervals.map(
      (_, rank) => included.filter((point) => point.rank === rank).length,
    ),
    intervalLabels: intervals.map(({ label }) => label),
  };
}

function plannedPoints(template, intervals, included) {
  const rankOf = (id) => intervals.findIndex((interval) => interval.id === id);
  const selected = new Set(included.map(({ point }) => point.id));
  const effectivePoints = [];
  let section;
  for (const point of template.points) {
    if (isRoundSection(point)) section = point;
    else if (
      selected.has(point.id) ||
      (template.ashEnabled !== false && isAshTask(point))
    ) {
      if (section) effectivePoints.push(section);
      section = undefined;
      effectivePoints.push({
        ...point,
        cells: [
          ...template.columns.map((_, index) => point.cells?.[index] || ""),
          isAshTask(point)
            ? "Bei Ascheentleerung"
            : intervals[rankOf(point.schedule.interval)].label,
        ],
      });
    }
  }
  return effectivePoints;
}

const priority = (interval) =>
  interval.every * { days: 1, weeks: 7, months: 31 }[interval.unit];

function stripHandbookColumn(template) {
  const columns = template.columns || [];
  const retained = columns.flatMap((label, index) =>
    /^hinweis aus dem pflichtenheft$/i.test(label.trim()) ? [] : [index],
  );
  return {
    ...template,
    columns: retained.map((index) => columns[index]),
    fixedColumns: retained.map(
      (index) => template.fixedColumns?.[index] ?? false,
    ),
    points: template.points.map((point) =>
      isRoundSection(point) || typeof point === "string"
        ? point
        : {
            ...point,
            cells: retained.map((index) => point.cells?.[index] || ""),
          },
    ),
  };
}

function periodMatches(interval, start, week) {
  const first = day(start);
  if (!Number.isFinite(first.getTime()) || start > isoDate(shiftDays(week, 6)))
    return false;
  if (interval.unit === "weeks") {
    const distance = (week - monday(first)) / (7 * 86400000);
    return distance % interval.every === 0;
  }
  if (interval.unit === "days") {
    const elapsed = Math.max(0, (week - first) / 86400000);
    return (
      shiftDays(first, Math.ceil(elapsed / interval.every) * interval.every) <=
      shiftDays(week, 6)
    );
  }
  const anchorMonth = interval.month ?? first.getUTCMonth() + 1;
  const monthDifference =
    (week.getUTCFullYear() - first.getUTCFullYear()) * 12 +
    week.getUTCMonth() +
    1 -
    anchorMonth;
  const occurrence = Math.floor((week.getUTCDate() - 1) / 7) + 1;
  const ordinal =
    interval.week ??
    (interval.timing === "last-monday" || interval.ordinal === -1
      ? 4
      : (interval.ordinal ?? Math.min(4, Math.ceil(first.getUTCDate() / 7))));
  return monthDifference % interval.every === 0 && occurrence === ordinal;
}

function weeklyPlan(template, week) {
  const intervals = intervalsFor(template);
  const end = isoDate(shiftDays(week, 6));
  const active = template.points.flatMap((point) => {
    if (!point.schedule || isAshTask(point)) return [];
    const rank = intervals.findIndex(
      ({ id }) => id === point.schedule.interval,
    );
    if (rank < 0) return [];
    const interval = intervals[rank];
    const start = interval.startDate || point.schedule.firstDue;
    return start && start <= end ? [{ point, interval, rank, start }] : [];
  });
  const selected = active
    .filter(({ interval, start }) => periodMatches(interval, start, week))
    .sort(
      (a, b) => priority(b.interval) - priority(a.interval) || b.rank - a.rank,
    )[0];
  if (!selected) return null;
  const { interval } = selected;
  const included = active.filter(
    (item) => priority(item.interval) <= priority(interval),
  );
  return {
    title: interval.title || controlIntervalTitle(interval),
    interval: interval.label,
    intervalId: interval.id,
    effectivePoints: plannedPoints(template, intervals, included),
    due: end,
    weekStart: isoDate(week),
    count: included.length,
    counts: intervals.map(
      (_, rank) => included.filter((item) => item.rank === rank).length,
    ),
    intervalLabels: intervals.map(({ label }) => label),
  };
}

function pending(data, siteId, entryId) {
  const open = (entry) =>
    entry.controlRoundPending &&
    entry.siteId === siteId &&
    entry.status !== "Erledigt";
  if (entryId)
    return data.entries.find((entry) => entry.id === entryId && open(entry));
  return data.entries
    .filter(open)
    .sort((a, b) =>
      (b.controlWeekStart || b.dueDate || "").localeCompare(
        a.controlWeekStart || a.dueDate || "",
      ),
    )[0];
}

function snapshot(template, plan) {
  return {
    ...plan,
    templateVersion: template.version,
    folderId: template.folderId,
    columns: template.columns,
    fixedColumns: template.fixedColumns,
    askAsh: template.ashEnabled ?? template.points.some(isAshTask),
  };
}

function createEntry(siteId, plan, template, now) {
  const createdAt = now.toISOString();
  return {
    id: randomUUID(),
    siteId,
    plantId: "control-round",
    controlRoundPending: true,
    controlPointCount: plan.count,
    ...(plan.weekStart
      ? { controlWeekStart: plan.weekStart, controlIntervalId: plan.intervalId }
      : {}),
    controlFormSnapshot: snapshot(template, plan),
    activity: "Kontrollrundgang",
    title: plan.title,
    description: `${controlPointCountLabel(plan.count)} im Kontrollrundgang. Das PDF wird nach dem Speichern unter «Dokumente» abgelegt.`,
    status: "Pendenz",
    priority: "Mittel",
    dueDate: plan.due,
    occurredAt: plan.weekStart ? plan.weekStart + "T12:00:00.000Z" : createdAt,
    createdAt,
    updatedAt: createdAt,
    createdBy: "Cockpit",
    createdByName: "Cockpit",
    updatedByName: "Cockpit",
    assigneeIds: [],
    ccIds: [],
    attachments: [],
  };
}

function sync(state, sites, now = new Date()) {
  const { data } = state;
  const today = swissDate.format(now);
  const currentWeek = isoDate(monday(day(today)));
  let changed = false;
  for (const site of sites) {
    const stored = data.controlTemplates?.find(
      (entry) =>
        entry.siteId === site.id &&
        entry.kind === standardControlTemplate &&
        !entry.id,
    );
    const previousWeek = data.controlScheduleWeeks?.[site.id];
    if (site.type || !stored?.points.some((point) => point.schedule)) {
      if (previousWeek && previousWeek < currentWeek) {
        data.controlScheduleWeeks[site.id] = currentWeek;
        changed = true;
      }
      continue;
    }
    if (previousWeek > currentWeek) continue;
    const template = stripHandbookColumn(stored);
    const entries = data.entries.filter(
      (entry) => entry.controlRoundPending && entry.siteId === site.id,
    );
    const occupied = new Set(
      entries.map((entry) => entry.controlWeekStart).filter(Boolean),
    );
    // On upgrade, the old planner had only one mutable open entry per site.
    // Keep that entry and its ID, assignment, and original deadline.
    for (const entry of entries) {
      if (entry.controlFormSnapshot || entry.status === "Erledigt") continue;
      const legacy = plan(data, template, now);
      if (!legacy) continue;
      const originalDate = day(entry.dueDate);
      if (Number.isFinite(originalDate.getTime())) {
        entry.controlWeekStart = isoDate(monday(originalDate));
        legacy.weekStart = entry.controlWeekStart;
        occupied.add(entry.controlWeekStart);
      }
      entry.controlFormSnapshot = snapshot(template, legacy);
      changed = true;
    }
    const start =
      previousWeek && previousWeek < currentWeek
        ? shiftDays(day(previousWeek), 7)
        : day(currentWeek);
    for (
      let week = start;
      isoDate(week) <= currentWeek;
      week = shiftDays(week, 7)
    ) {
      if (occupied.has(isoDate(week))) continue;
      const planned = weeklyPlan(template, week);
      if (planned) {
        data.entries.push(createEntry(site.id, planned, template, now));
        changed = true;
      }
    }
    if (previousWeek !== currentWeek) {
      (data.controlScheduleWeeks ??= {})[site.id] = currentWeek;
      changed = true;
    }
  }
  return changed;
}

function complete(entry, run, user) {
  Object.assign(entry, {
    status: "Erledigt",
    dueDate: "",
    completedAt: run.at,
    updatedAt: run.at,
    updatedBy: user.initials,
    updatedById: user.id,
    updatedByName: user.name,
    updatedCompany: user.company,
    assigneeIds: [user.id],
    controlRunId: run.id,
  });
}

module.exports = {
  plan,
  weeklyPlan,
  stripHandbookColumn,
  sync,
  pending,
  complete,
  swissDate,
  monday,
  day,
  isoDate,
};
