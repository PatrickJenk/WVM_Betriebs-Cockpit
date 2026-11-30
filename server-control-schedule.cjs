const { randomUUID } = require("node:crypto");
const {
  controlPointIntervals: intervals,
  controlPointCountLabel,
  isRoundSection,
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
const rankOf = (interval) => intervals.findIndex(([key]) => key === interval);

function nextMonday(date, rank, firstDue) {
  if (rank === 0) return isoDate(shiftDays(monday(day(date)), 7));
  const target = day(date);
  const originalDay = day(firstDue).getUTCDate();
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() + [0, 1, 6, 12][rank]);
  const end = new Date(target);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(originalDay, end.getUTCDate()));
  const rounded = shiftDays(target, (8 - target.getUTCDay()) % 7);
  return isoDate(rounded > end ? shiftDays(rounded, -7) : rounded);
}

function plan(data, template, now = new Date()) {
  const week = isoDate(monday(day(swissDate.format(now))));
  const points = template.points.filter((point) => point.schedule);
  const latest = new Map();
  for (const run of data.controlRuns || []) {
    if (
      run.siteId !== template.siteId ||
      run.templateId !== scheduledControlTemplate
    )
      continue;
    const date = swissDate.format(new Date(run.at));
    for (const item of run.items) {
      if (!item.pointId) continue;
      if ((latest.get(item.pointId) || "") < date)
        latest.set(item.pointId, date);
    }
  }
  const schedule = points.map((point) => {
    const { firstDue, interval } = point.schedule;
    const rank = rankOf(interval);
    const last = latest.get(point.id);
    const next = last ? nextMonday(last, rank, firstDue) : firstDue;
    return { point, rank, due: next < firstDue ? firstDue : next };
  });
  const due = schedule.filter(({ due }) => due <= week);
  if (!due.length) return null;
  const longest = Math.max(...due.map(({ rank }) => rank));
  const included = schedule.filter(
    ({ rank, point, due }) =>
      due <= week || (rank < longest && point.schedule.firstDue <= week),
  );
  const selected = new Set(included.map(({ point }) => point.id));
  const effectivePoints = [];
  let section;
  for (const point of template.points) {
    if (isRoundSection(point)) section = point;
    else if (selected.has(point.id)) {
      if (section) effectivePoints.push(section);
      section = undefined;
      effectivePoints.push({
        ...point,
        cells: [
          ...template.columns.map((_, index) => point.cells?.[index] || ""),
          intervals[rankOf(point.schedule.interval)][1],
        ],
      });
    }
  }
  return {
    title: intervals[longest][2],
    interval: intervals[longest][1],
    effectivePoints,
    due: due.map((entry) => entry.due).sort()[0],
    count: included.length,
    counts: intervals.map(
      (_, rank) => included.filter((point) => point.rank === rank).length,
    ),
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
        existing.controlPointCount !== next.count
      ) {
        Object.assign(existing, {
          title: next.title,
          description,
          dueDate: next.due,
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
