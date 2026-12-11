export function controlWeekLabel(start) {
  const thursday = new Date(start + "T00:00:00Z");
  thursday.setUTCDate(thursday.getUTCDate() + 3);
  const year = thursday.getUTCFullYear();
  const week = Math.ceil(
    ((thursday - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7,
  );
  return `KW ${week}/${year}`;
}
// Nicht erledigte Arbeiten: abgelaufenes Fälligkeitsdatum oder mehr als 30 Tage alt.
export function isOverdue(entry, now = new Date()) {
  if (entry.status === "Erledigt") return false;
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Zurich",
  }).format(now);
  if (entry.controlWeekStart) {
    const sunday = new Date(entry.controlWeekStart + "T00:00:00Z");
    sunday.setUTCDate(sunday.getUTCDate() + 6);
    return sunday.toISOString().slice(0, 10) < today;
  }
  const started = Date.parse(entry.createdAt || entry.occurredAt);
  return Boolean(
    (entry.dueDate && entry.dueDate < today) ||
    (Number.isFinite(started) &&
      now.getTime() - started > 30 * 24 * 60 * 60 * 1000),
  );
}
import { isAdministrator } from "../auth/roles.js";

export const logbookAttachmentCount = 10;
export const logbookAttachmentBytes = 2_000_000_000;

export const canCorrectEntryTime = (user, entry) =>
  isAdministrator(user) || (!!user?.id && entry.createdById === user.id);
export const canDeleteEntry = canCorrectEntryTime;
export const canCompleteEntry = (user, entry) =>
  !!user?.id &&
  entry.status !== "Erledigt" &&
  (canCorrectEntryTime(user, entry) || entry.assigneeIds?.[0] === user.id);

export function archived(entry, now = new Date()) {
  if (entry.status !== "Erledigt") return false;
  const date = new Date(
    entry.completedAt || entry.updatedAt || entry.createdAt,
  );
  const swiss = (d) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Zurich",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(d);
  if (!Number.isFinite(date.getTime())) return false;
  const quarter = (d) => {
    const p = swiss(d);
    return (
      Number(p.find((x) => x.type === "year").value) * 4 +
      Math.floor((Number(p.find((x) => x.type === "month").value) - 1) / 3)
    );
  };
  return quarter(date) < quarter(now);
}
