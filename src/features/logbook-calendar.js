const dateLabel = new Intl.DateTimeFormat("de-CH", {
  dateStyle: "short",
  timeZone: "UTC",
});
const monthLabel = new Intl.DateTimeFormat("de-CH", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const weekDays = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const views = [
  ["week", "Woche"],
  ["month", "Monat"],
  ["year", "Jahr"],
];
const networkColors = new Map([
  ["marzili", "marzili"],
  ["moesli", "moesli"],
  ["buchsee", "buchsee"],
]);
const isoDay = (date) => date.toISOString().slice(0, 10);
const fromDay = (date) => new Date(date + "T00:00:00Z");
const shift = (date, days) => new Date(date.getTime() + days * 86400000);
const firstWeekDay = (date) => shift(date, -((date.getUTCDay() + 6) % 7));
const monthStart = (date, offset = 0) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));

export function createLogbookCalendar({
  data,
  user,
  esc,
  site,
  network,
  isVisible,
  today,
  author,
  recipient,
  responsibility,
}) {
  let anchor;
  let view;
  let account;
  function preference() {
    if (account === user.id) return;
    account = user.id;
    anchor = fromDay(today());
    try {
      view = localStorage.getItem("cockpit-calendar-view:" + account);
    } catch {}
    if (!views.some(([id]) => id === view)) view = "month";
  }
  function calendarView() {
    preference();
    const byDay = new Map();
    for (const entry of data.entries) {
      const day = entry.controlRoundPending
        ? entry.controlCalendarDate
        : entry.dueDate;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "") || !isVisible(entry)) continue;
      const entries = byDay.get(day) || [];
      entries.push(entry);
      byDay.set(day, entries);
    }
    const weekStart = firstWeekDay(anchor);
    const month = monthStart(anchor);
    const now = today();
    function dayCell(date, inside = true) {
      const key = isoDay(date);
      const entries = inside ? byDay.get(key) || [] : [];
      const buttons = entries
        .map((entry) => {
          const verbund = network(site(entry.siteId)?.heatNetworkId);
          const color = networkColors.get(verbund?.id) || "other";
          return `<button type="button" class="calendar-entry calendar-${color}" data-calendar-entry="${esc(entry.id)}"><strong>${esc(entry.title || "Logbucheintrag")}</strong><small>Ersteller: ${esc(author(entry))}</small><small>Zu erledigen durch: ${esc(responsibility(entry) ? recipient(responsibility(entry)).name : "—")}</small></button>`;
        })
        .join("");
      return `<div class="calendar-day${inside ? "" : " calendar-outside"}" ${inside ? "" : 'aria-hidden="true"'}><time datetime="${key}" ${key === now ? 'aria-current="date"' : ""}><span class="calendar-day-name">${weekDays[(date.getUTCDay() + 6) % 7]} </span>${date.getUTCDate()}</time>${buttons}</div>`;
    }
    function monthGrid(start, heading = false) {
      const first = firstWeekDay(start);
      const end = monthStart(start, 1);
      const count = Math.ceil((end - first) / (7 * 86400000)) * 7;
      const days = Array.from({ length: count }, (_, i) => {
        const date = shift(first, i);
        return dayCell(date, date >= start && date < end);
      }).join("");
      return `<section class="calendar-month">${heading ? `<h3>${esc(monthLabel.format(start))}</h3>` : ""}<div class="calendar-grid">${weekDays.map((day) => `<span class="calendar-weekday">${day}</span>`).join("")}${days}</div></section>`;
    }
    const label =
      view === "week"
        ? `${dateLabel.format(weekStart)} – ${dateLabel.format(shift(weekStart, 6))}`
        : view === "year"
          ? anchor.getUTCFullYear()
          : monthLabel.format(month);
    const grid =
      view === "week"
        ? `<div class="calendar-grid calendar-week">${Array.from({ length: 7 }, (_, i) => dayCell(shift(weekStart, i))).join("")}</div>`
        : view === "month"
          ? monthGrid(month)
          : `<div class="calendar-year">${Array.from({ length: 12 }, (_, i) => monthGrid(new Date(Date.UTC(anchor.getUTCFullYear(), i, 1)), true)).join("")}</div>`;
    return `<div class="page-heading"><div><h1>Kalender</h1></div></div><section class="panel form-body logbook-calendar">
      <div class="calendar-toolbar"><div><button class="secondary" type="button" data-calendar-move="-1" aria-label="Vorheriger Zeitraum">‹</button><button class="secondary" type="button" data-calendar-move="0">Heute</button><button class="secondary" type="button" data-calendar-move="1" aria-label="Nächster Zeitraum">›</button></div>
      <h2>${esc(label)}</h2><div aria-label="Kalenderansicht">${views.map(([id, name]) => `<button class="secondary" type="button" aria-pressed="${view === id}" data-calendar-view="${id}">${name}</button>`).join("")}</div></div>
      <div class="calendar-legend" aria-label="Wärmeverbünde">${[...networkColors].map(([id, color]) => `<span class="calendar-entry calendar-${color}">${esc(network(id)?.name || id)}</span>`).join("")}</div>${grid}</section>`;
  }
  function bindCalendar(container, render, openEntry) {
    container.querySelectorAll("[data-calendar-move]").forEach((button) => {
      button.onclick = () => {
        const step = Number(button.dataset.calendarMove);
        anchor = !step
          ? fromDay(today())
          : view === "week"
            ? shift(anchor, step * 7)
            : monthStart(anchor, step * (view === "year" ? 12 : 1));
        render();
      };
    });
    container.querySelectorAll("[data-calendar-view]").forEach((button) => {
      button.onclick = () => {
        view = button.dataset.calendarView;
        try {
          localStorage.setItem("cockpit-calendar-view:" + account, view);
        } catch {}
        render();
      };
    });
    container.querySelectorAll("[data-calendar-entry]").forEach((button) => {
      button.onclick = () => openEntry(button.dataset.calendarEntry);
    });
  }
  return { calendarView, bindCalendar };
}
