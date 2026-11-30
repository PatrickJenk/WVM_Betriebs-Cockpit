export const controlPointTypes = [
  ["check", "Abhaken"],
  ["text", "Text eingeben"],
  ["number", "Messwert eingeben"],
];

export const controlPoint = (point) =>
  typeof point === "string" ? { label: point, type: "check", unit: "" } : point;

export const controlKinds = [
  ["with-ash", "Mit Ascheleerung"],
  ["without-ash", "Ohne Ascheleerung"],
];

export const controlStatuses = [
  ["ok", "In Ordnung"],
  ["issue", "Nicht in Ordnung"],
  ["irrelevant", "Nicht relevant"],
];

export const controlChoices = [
  ["yes", "Ja"],
  ["no", "Nein"],
];

export const controlKindLabel = (kind) =>
  controlKinds.find(([value]) => value === kind)?.[1] || "";

export const controlStatusLabel = (status) =>
  controlStatuses.find(([value]) => value === status)?.[1] || "";

export const controlDateLabel = (date) => date.split("-").reverse().join(".");

export const isRoundSection = (point) => point?.type === "section";
export const isAshTask = (point) => point?.schedule?.ashOnly === true;
export function pointsForAshChoice(points, withAsh) {
  if (withAsh) return points;
  const visible = points.filter((point) => !isAshTask(point));
  return visible.filter(
    (point, index) =>
      !isRoundSection(point) ||
      (visible[index + 1] && !isRoundSection(visible[index + 1])),
  );
}
export const roundPointLabel = (point) =>
  typeof point === "string" ? point : point.label;

export const standardControlTemplate = "standard";
export const scheduledControlTemplate = "scheduled";
const defaultControlIntervals = [
  ["weekly", "Wöchentlich", "Wöchentlicher Kontrollrundgang", "weeks", 1],
  [
    "monthly",
    "Monatlich",
    "Monatlicher Kontrollrundgang",
    "months",
    1,
    "last-monday",
  ],
  [
    "half-yearly",
    "Halbjährlich",
    "Halbjährlicher Kontrollrundgang",
    "months",
    6,
  ],
  ["yearly", "Jährlich", "Jährlicher Kontrollrundgang", "months", 12],
].map(([id, label, title, unit, every, timing = "anchored"]) => ({
  id,
  label,
  title,
  unit,
  every,
  timing,
}));
export const intervalsFor = (template) =>
  template?.intervals?.map((entry) => ({
    timing:
      entry.id === "monthly" && entry.unit === "months" && entry.every === 1
        ? "last-monday"
        : "anchored",
    ...entry,
  })) ?? defaultControlIntervals;
export const generatedControlPrefix = "interval-";
export const controlIntervalTitle = (interval) =>
  "Kontrollblatt " + interval.label;
export const legacyControlTemplateId = (entry) =>
  entry.kind === standardControlTemplate
    ? entry.id
    : "legacy-" + (entry.kind || "pdf");
export const maxControlRoundRows = 250;
export const controlPointCountLabel = (count) =>
  `${count} Kontrollpunkt${count === 1 ? "" : "e"}`;

export function controlTemplateChoices(templates, siteId) {
  const own = (templates || []).filter(
    (entry) =>
      entry.siteId === siteId && entry.kind === standardControlTemplate,
  );
  const standard = own.find((entry) => !entry.id);
  return [
    {
      id: standardControlTemplate,
      title: standard?.title || "Kontrollblatt",
      interval: standard?.interval || "",
    },
    ...own
      .filter((entry) => entry.id)
      .map(({ id, title, interval }) => ({ id, title, interval })),
  ];
}

export const newestControlSheetFirst = (a, b) =>
  (Date.parse(b.uploadedAt) || 0) - (Date.parse(a.uploadedAt) || 0);
