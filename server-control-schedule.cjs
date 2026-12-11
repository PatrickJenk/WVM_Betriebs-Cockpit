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
  const deadline = due.map((entry) => entry.due).sort()[0];
  return {
    title: selectedInterval
      ? controlIntervalTitle(intervals[longest])
      : intervals[longest].title || controlIntervalTitle(intervals[longest]),
    interval: intervals[longest].label,
    effectivePoints,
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

function pending(data, siteId) {
  return data.entries.find(
    (entry) =>
      entry.controlRoundPending === true &&
      entry.siteId === siteId &&
      entry.status !== "Erledigt",
  );
}

function sync(state, sites, now = new Date()) {
  const { data } = state;
  let changed = false;
  for (const site of sites) {
    const template = data.controlTemplates?.find(
      (entry) =>
        entry.siteId === site.id &&
        entry.kind === standardControlTemplate &&
        !entry.id,
    );
    const next =
      !site.type && template?.points.some((point) => point.schedule)
        ? plan(data, template, now)
        : null;
    const existing = pending(data, site.id);
    if (!next) {
      if (existing) {
        data.entries = data.entries.filter((entry) => entry !== existing);
        changed = true;
      }
      continue;
    }
    const description = `${controlPointCountLabel(next.count)} im fälligen Rundgang. Das PDF wird nach dem Speichern unter «Dokumente» abgelegt.`;
    if (existing) {
      if (
        existing.title !== next.title ||
        existing.description !== description ||
        existing.dueDate !== next.due ||
        existing.controlCalendarDate !== next.calendarDate ||
        existing.controlPointCount !== next.count
      ) {
        Object.assign(existing, {
          title: next.title,
          description,
          dueDate: next.due,
          controlCalendarDate: next.calendarDate,
          controlPointCount: next.count,
        });
        changed = true;
      }
      continue;
    }
    const createdAt = now.toISOString();
    const occurredAt =
      next.due === swissDate.format(now)
        ? createdAt
        : next.due + "T06:00:00.000Z";
    data.entries.push({
      id: randomUUID(),
      siteId: site.id,
      plantId: "control-round",
      controlRoundPending: true,
      controlPointCount: next.count,
      activity: "Kontrollrundgang",
      title: next.title,
      description,
      status: "Pendenz",
      priority: "Mittel",
      dueDate: next.due,
      controlCalendarDate: next.calendarDate,
      occurredAt,
      createdAt,
      updatedAt: createdAt,
      createdBy: "Cockpit",
      createdByName: "Cockpit",
      updatedByName: "Cockpit",
      assigneeIds: [],
      ccIds: [],
      attachments: [],
    });
    changed = true;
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
  sync,
  pending,
  complete,
  swissDate,
  monday,
  day,
  isoDate,
};
