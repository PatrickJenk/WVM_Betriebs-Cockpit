import {
  controlChoices,
  controlDateLabel,
  controlPointCountLabel,
  controlPointIntervals,
  maxControlRoundRows,
  scheduledControlTemplate,
  isRoundSection,
  roundPointLabel,
  standardControlTemplate,
} from "../services/control-sheet.js";
import { isAdministrator } from "../auth/roles.js";
import { formDraft } from "../services/form-drafts.js";
import { uuid } from "../services/ids.js";

export function createControlRounds({
  data,
  user,
  site,
  show,
  modal,
  esc,
  options,
  render,
  toast,
  repository,
  recoverSession,
}) {
  const drafts = new Map();
  const configuration = (siteId, templateId) =>
    repository.call(
      "GET",
      "/api/sites/" +
        encodeURIComponent(siteId) +
        "/control-form" +
        (templateId ? "?templateId=" + encodeURIComponent(templateId) : ""),
    );
  const templateLabel = ({ title, interval }) =>
    [title, interval].filter(Boolean).join(" · ");
  const heading = (label) =>
    `<div class="modal-heading"><h2>${esc(label)}</h2><button type="button" class="close icon-button" aria-label="Schliessen">×</button></div>`;
  const field = (form, name) => form.elements.namedItem(name);
  const mark = '<span class="round-mark" aria-hidden="true"></span>';
  const choices = (cells) =>
    controlChoices
      .map(
        ([value, label]) =>
          `<td class="round-choice">${cells(value, label)}</td>`,
      )
      .join("");
  const table = (
    rows,
    editing = false,
    columns = [],
    scheduling = false,
  ) => `<div class="round-table-scroll"><table class="round-table${editing ? " round-editor-table" : ""}" ${columns.length || scheduling ? `style="min-width:${(scheduling ? 620 : 450) + columns.length * 115}px"` : ""}>
    <colgroup><col>${scheduling ? '<col class="round-interval-col">' : ""}${columns.map(() => '<col class="round-extra-col">').join("")}${editing ? "" : '<col class="round-choice-col"><col class="round-choice-col">'}<col class="round-comment-col"></colgroup>
    <thead><tr><th scope="col">Kontrollpunkt / Anlagenbereich</th>${scheduling ? '<th scope="col">Prüfintervall</th>' : ""}${columns.map((label) => `<th scope="col" data-extra-heading>${esc(label || "Zusatzspalte")}</th>`).join("")}${editing ? "" : '<th scope="col" class="round-choice">Ja</th><th scope="col" class="round-choice">Nein</th>'}<th scope="col">${editing ? "Reihenfolge und Aktionen" : "Bemerkung"}</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
  const paper = (title, siteName, body) =>
    `<div class="round-scroll"><article class="round-paper"><header><h3>${esc(title)}</h3><p>${esc(siteName)}</p></header>${body}</article></div>`;

  function openPaper(html) {
    show(html);
    if (modal.classList.contains("control-round-dialog")) return;
    modal.classList.add("control-round-dialog");
    modal.addEventListener(
      "close",
      () => {
        if (!modal.open) modal.classList.remove("control-round-dialog");
      },
      { once: true },
    );
  }

  function create(siteId, templateId, pendingId) {
    let definition, start;
    try {
      ({ form: definition, start } = configuration(siteId, templateId));
      if (pendingId && definition?.pendingId !== pendingId)
        throw Error("Diese Rundgangspendenz ist nicht mehr offen.");
      if (!definition || !start)
        throw Error(
          "Der Server muss für diese Kontrollblatt-Version neu gestartet werden.",
        );
    } catch (error) {
      toast(error.message);
      return;
    }
    if (!definition.effectivePoints.some((point) => !isRoundSection(point))) {
      toast("Diese Vorlage enthält keine manuell auslösbaren Kontrollpunkte.");
      return;
    }
    const scheduled = definition.id === scheduledControlTemplate;
    const key =
      !definition.id || definition.id === standardControlTemplate
        ? siteId
        : siteId + ":" + definition.id;
    const saved = formDraft(user.id, "control-round", key);
    const previous = drafts.get(key) || saved.read();
    const columns = definition.columns || [];
    const fixedColumns = definition.fixedColumns || [];
    let draft = previous?.userId === user.id ? previous : undefined;
    if (scheduled && draft?.pendingId !== definition.pendingId)
      draft = undefined;
    const changed = draft && draft.version !== definition.version;
    if (!draft || changed) {
      const oldRows = draft?.rows || [];
      draft = {
        userId: user.id,
        pendingId: definition.pendingId,
        stamp: draft?.stamp || start,
        version: definition.version,
        roundType: definition.roundTypes.includes(draft?.roundType)
          ? draft.roundType
          : "",
        remarks: draft?.remarks || "",
        dirty: draft?.dirty || false,
        columns,
        rows: definition.effectivePoints
          .filter((point) => !isRoundSection(point))
          .map((point, index) => {
            const label = roundPointLabel(point);
            const old = scheduled
              ? oldRows.find((row) => row.id === point.id)
              : oldRows[index];
            const samePoint = old?.point === label;
            return {
              id: point.id,
              point: label,
              status: samePoint ? old.status : "",
              comment: samePoint ? old.comment : "",
              cells: columns.map((label) =>
                samePoint ? old.cells[draft.columns.indexOf(label)] || "" : "",
              ),
            };
          }),
      };
      drafts.set(key, draft);
    }
    let answerIndex = 0;
    const rows = definition.effectivePoints
      .map((point) => {
        if (isRoundSection(point))
          return `<tr class="round-section"><th colspan="${4 + columns.length}">${esc(point.label)}</th></tr>`;
        const index = answerIndex++;
        const row = draft.rows[index];
        return `<tr><th scope="row">${esc(row.point)}</th>${columns
          .map((label, col) => {
            if (fixedColumns[col])
              return `<td>${esc(point.cells?.[col] || "")}</td>`;
            const measurement = col === definition.measurementIndex;
            if (measurement && !point.schedule.inputType) return "<td></td>";
            const unit = measurement ? point.schedule.unit : "";
            return `<td><input name="cell-${index}-${col}" aria-label="${esc([label, row.point, unit].filter(Boolean).join(" – "))}" ${measurement ? "required" : ""} ${unit || (measurement && point.schedule.inputType === "number") ? 'inputmode="decimal"' : ""} maxlength="150" value="${esc(row.cells[col])}">${unit ? `<small>${esc(unit)}</small>` : ""}</td>`;
          })
          .join("")}${choices(
          (value, label) =>
            `<label class="round-choice-label"><input type="radio" name="status-${index}" value="${value}" aria-label="${esc(row.point + " – " + label)}" required ${row.status === value ? "checked" : ""}>${mark}</label>`,
        )}
      <td><textarea name="comment-${index}" aria-label="${esc("Bemerkung zu " + row.point)}" rows="2" maxlength="1500">${esc(row.comment)}</textarea></td></tr>`;
      })
      .join("");
    const type = definition.roundTypes.length
      ? `<label>Art des Kontrollrundgangs<select name="roundType" required>
      <option value="">Bitte auswählen</option>${options(definition.roundTypes, draft.roundType)}</select></label>`
      : "";
    openPaper(`<form id="control-round-form">${heading("Kontrollrundgang erfassen")}${paper(
      definition.title || "Kontrollblatt",
      site(siteId).name,
      `
      <div class="round-fields round-metadata">
        <dl class="round-facts"><dt>Datum und Uhrzeit</dt><dd>${esc(controlDateLabel(draft.stamp.date))} · ${esc(draft.stamp.time)} Uhr</dd></dl>
        <dl class="round-facts"><dt>Kontrollierende Person</dt><dd>${esc(user.name)}</dd></dl>
        ${definition.interval ? `<dl class="round-facts"><dt>Kontrollintervall</dt><dd>${esc(definition.interval)}</dd></dl>` : ""}
        ${type}
      </div>
      ${
        scheduled
          ? `<p><strong>${esc(controlPointCountLabel(definition.count))}</strong> · Logbuchpendenz fällig seit ${esc(controlDateLabel(definition.due))}<br>${controlPointIntervals
              .map(([, name], index) =>
                definition.counts[index]
                  ? esc(`${name} ${definition.counts[index]}`)
                  : "",
              )
              .filter(Boolean)
              .join(" · ")}</p>`
          : ""
      }
      ${definition.example ? '<p class="muted">Kontrollpunkte aus der gemeinsamen Grundvorlage.</p>' : ""}
      ${table(rows, false, columns)}
      <label class="round-general">Allgemeine Bemerkungen<textarea name="remarks" rows="4" maxlength="3000">${esc(draft.remarks)}</textarea></label>`,
    )}
      <div class="modal-footer round-footer"><p data-round-status role="alert">${changed ? "Die Vorlage wurde aktualisiert. Bitte die Kontrollpunkte prüfen." : ""}</p><button class="primary" type="submit">Kontrollblatt speichern</button></div></form>`);
    const form = modal.querySelector("#control-round-form");
    const status = form.querySelector("[data-round-status]");
    if (draft.dirty) status.textContent = "Entwurf wiederhergestellt.";
    function remember() {
      draft.roundType = field(form, "roundType")?.value || "";
      draft.remarks = field(form, "remarks").value;
      draft.rows.forEach((row, index) => {
        row.status = field(form, "status-" + index).value;
        row.comment = field(form, "comment-" + index).value;
        row.cells = columns.map(
          (_, col) => field(form, `cell-${index}-${col}`)?.value || "",
        );
      });
    }
    form.oninput = () => {
      remember();
      draft.dirty = true;
      saved.write(draft);
      status.textContent = "";
    };
    modal.querySelector(".close").onclick = () => {
      remember();
      modal.close();
      if (draft.dirty) toast("Entwurf bleibt in diesem Browser-Tab erhalten.");
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      remember();
      try {
        repository.saveControlSheet(
          siteId,
          "submit",
          {
            id: draft.stamp.id,
            startToken: draft.stamp.startToken,
            version: draft.version,
            templateId: definition.id,
            roundType: draft.roundType,
            answers: draft.rows,
            remarks: draft.remarks,
          },
          data,
        );
        drafts.delete(key);
        saved.clear();
        modal.close();
        render();
        toast("Kontrollblatt gespeichert und PDF unter «Dokumente» abgelegt.");
      } catch (error) {
        status.textContent = error.message;
        recoverSession?.(error);
      }
    };
  }

  function edit(siteId) {
    if (!isAdministrator(user)) return;
    let config;
    try {
      config = configuration(siteId);
      if (!config.form || !config.base)
        throw Error(
          "Der Server muss für diese Kontrollblatt-Version neu gestartet werden.",
        );
    } catch (error) {
      toast(error.message);
      return;
    }
    const folders = data.folders.filter(
      (folder) => folder.siteId === siteId && !folder.sectionId,
    );
    const folderName = (folder) => {
      const names = [folder.name];
      let parent = folders.find(
        (candidate) => candidate.id === folder.parentId,
      );
      while (parent) {
        names.unshift(parent.name);
        const id = parent.parentId;
        parent = folders.find((candidate) => candidate.id === id);
      }
      return names.join(" / ");
    };
    const folderOptions = [
      ["", "Kontrollrundgänge (Standard)"],
      ...folders.map((folder) => [folder.id, folderName(folder)]),
    ];
    const saved = formDraft(user.id, "control-template", siteId);
    const previous = saved.read();
    const copies = new Map(previous?.copies || []);
    let scope = previous?.scope || "site";
    let newTemplateId = previous?.newTemplateId;
    const isAdditional = () => !["site", "base", "new"].includes(scope);
    const newTemplate = {
      version: "",
      points: [""],
      useBase: false,
      folderId: config.form.folderId,
    };
    const currentTemplate = () =>
      scope === "base"
        ? config.base
        : scope === "new"
          ? newTemplate
          : config.form;
    if (isAdditional()) {
      try {
        config = configuration(siteId, scope);
      } catch (error) {
        toast(error.message);
        scope = "site";
      }
    }
    openPaper(`<form id="control-form-editor">${heading("Kontrollblatt-Vorlagen verwalten")}${paper(
      "Kontrollrundgänge einrichten",
      site(siteId).name,
      `
      <div class="round-template-picker"><label>Vorlage bearbeiten<select name="scope"></select></label>
      <button type="button" class="secondary" data-new-manual>+ Manuelle Vorlage</button></div>
      <div data-template-fields></div>`,
    )}
      <div class="modal-footer round-footer"><button class="danger-button" type="button" data-template-delete hidden>Vorlage löschen</button><p data-template-status role="status"></p><button class="secondary" type="button" data-template-discard hidden>Entwurf verwerfen</button><button class="primary" type="submit">Vorlage speichern</button></div></form>`);
    const form = modal.querySelector("#control-form-editor");
    const status = form.querySelector("[data-template-status]");
    const fields = form.querySelector("[data-template-fields]");
    const discard = form.querySelector("[data-template-discard]");
    const removeTemplate = form.querySelector("[data-template-delete]");
    const intervalOptions = controlPointIntervals.map(([key, name]) => [
      key,
      name,
    ]);
    const selectScope = field(form, "scope");
    function showTemplates() {
      selectScope.innerHTML = options(
        [
          ...(
            config.templates || [
              { id: standardControlTemplate, title: config.form.title },
            ]
          ).map((entry) => [
            entry.id === standardControlTemplate ? "site" : entry.id,
            entry.id === standardControlTemplate
              ? "Hauptvorlage – automatische Rundgänge"
              : `Manuell · ${templateLabel(entry)}`,
          ]),
          ["base", "Gemeinsame Grundvorlage"],
          ...(scope === "new" || copies.has("new")
            ? [["new", "Neue manuelle Vorlage"]]
            : []),
        ],
        scope,
      );
    }
    showTemplates();
    const pointValues = () =>
      Array.from(form.querySelectorAll("[data-template-point]"), (input) => {
        if (input.dataset.templatePoint === "section")
          return { type: "section", label: input.value };
        const cells = Array.from(
          input.closest("tr").querySelectorAll("[data-template-cell]"),
          (cell) => cell.value,
        );
        const row = input.closest("tr");
        const interval = row.querySelector("[data-point-interval]")?.value;
        return {
          type: "point",
          label: input.value,
          cells,
          ...(interval
            ? {
                id: input.dataset.pointId,
                schedule: {
                  interval,
                  firstDue: row.querySelector("[data-point-first-due]").value,
                  inputType: row.querySelector("[data-point-input-type]").value,
                  unit: row.querySelector("[data-point-unit]").value,
                },
              }
            : {}),
        };
      });
    const columnValues = () =>
      Array.from(
        fields.querySelectorAll("[data-template-column]"),
        (input) => input.value,
      );
    const fixedValues = () =>
      Array.from(
        fields.querySelectorAll("[data-column-mode]"),
        (select) => select.value === "fixed",
      );
    const typeValues = () =>
      Array.from(
        form.querySelectorAll("[data-template-type]"),
        (input) => input.value,
      );
    const keepBase = () => field(form, "useBase")?.checked || false;
    const useTypes = () => field(form, "useTypes")?.checked || false;

    function renderPoints(points) {
      const columns = columnValues();
      const fixed = fixedValues();
      const automatic = scope === "site";
      const span = 1 + columns.length + Number(automatic);
      fields.querySelector("[data-fixed-base-note]").hidden =
        !keepBase() || !fixed.some(Boolean);
      const inherited = keepBase()
        ? config.base.points
            .map((point) =>
              isRoundSection(point)
                ? `<tr class="round-section"><th colspan="${span + 1}">${esc(point.label)}</th></tr>`
                : `<tr><th scope="row">${esc(roundPointLabel(point))}</th>${automatic ? "<td>Manuell</td>" : ""}${"<td></td>".repeat(columns.length)}<td class="muted">Grundvorlage</td></tr>`,
            )
            .join("")
        : "";
      const rows = points
        .map((point, index) => {
          const section = isRoundSection(point);
          const canMoveUp = section
            ? points.slice(0, index).some(isRoundSection)
            : index > 0;
          const canMoveDown = section
            ? points.slice(index + 1).some(isRoundSection)
            : index < points.length - 1;
          const label = section ? "Abschnittstitel" : "Kontrollpunkt";
          const scheduling =
            scope === "site" && !section
              ? `<td><select data-point-interval aria-label="Prüfintervall für Kontrollpunkt ${index + 1}">
              ${options([["", "Manuell"], ...intervalOptions], point.schedule?.interval || "")}
              </select>
              <details data-point-schedule ${point.schedule ? "" : "hidden"}><summary>Startdatum und Eingabe</summary>
                <label>Erste Fälligkeit (Montag)<input type="date" data-point-first-due value="${esc(point.schedule?.firstDue || "")}"></label>
                <label>Eingabe<select data-point-input-type>${options(
                  [
                    ["", "Ja / Nein"],
                    ["number", "Ja / Nein mit Messwert"],
                    ["text", "Ja / Nein mit Text"],
                  ],
                  point.schedule?.inputType || "",
                )}</select></label>
                <label data-point-unit-label ${point.schedule?.inputType === "number" ? "" : "hidden"}>Einheit<input data-point-unit maxlength="30" value="${esc(point.schedule?.unit || "")}"></label>
              </details></td>`
              : "";
          const extraCells = section
            ? ""
            : columns
                .map(
                  (column, col) =>
                    `<td><input ${fixed[col] ? 'type="text"' : 'type="hidden"'} data-template-cell aria-label="${esc((column || "Zusatzspalte") + " – Kontrollpunkt " + (index + 1))}" maxlength="150" value="${esc(point.cells?.[col] || "")}"></td>`,
                )
                .join("");
          return `<tr class="${section ? "round-section" : ""}"><td ${section ? `colspan="${span}"` : ""}><textarea data-template-point="${section ? "section" : "check"}" data-point-id="${esc(point.id || "")}" aria-label="${label} ${index + 1}" placeholder="${section ? "Anlagenbereich, z. B. Fernwärmepumpen" : label}" rows="${section ? 1 : 2}" maxlength="240" required>${esc(roundPointLabel(point))}</textarea></td>
        ${scheduling}${extraCells}<td><div class="round-point-actions">
        ${section ? `<button type="button" class="secondary" data-point-action="add-under" data-index="${index}">+ Punkt hier</button>` : ""}
        <button type="button" class="secondary" data-point-action="up" data-index="${index}" aria-label="${label} nach oben" ${canMoveUp ? "" : "disabled"}>↑</button>
        <button type="button" class="secondary" data-point-action="down" data-index="${index}" aria-label="${label} nach unten" ${canMoveDown ? "" : "disabled"}>↓</button>
        <button type="button" class="secondary round-remove-point" data-point-action="remove" data-index="${index}" ${!keepBase() && !section && points.filter((point) => !isRoundSection(point)).length === 1 ? "disabled" : ""}>Entfernen</button></div></td></tr>`;
        })
        .join("");
      fields.querySelector("[data-template-rows]").innerHTML = table(
        inherited + rows,
        true,
        columns,
        automatic,
      );
      for (const button of fields.querySelectorAll("[data-point-action^=add]"))
        button.disabled =
          points.length >= (scope === "site" ? maxControlRoundRows : 50);
    }

    function renderColumns(columns, fixed) {
      fields.querySelector("[data-column-rows]").innerHTML = columns
        .map(
          (label, index) =>
            `<div class="round-type-row round-column-row"><input data-template-column aria-label="Zusatzspalte ${index + 1}" placeholder="Spaltenname" value="${esc(label)}" maxlength="40" required><select data-column-mode aria-label="Eingabeart der Zusatzspalte ${index + 1}"><option value="fixed" ${fixed[index] ? "selected" : ""}>Fixtext in Vorlage</option><option value="round" ${fixed[index] ? "" : "selected"}>Eingabe im Rundgang</option></select><button type="button" class="secondary" data-column-remove="${index}">Entfernen</button></div>`,
        )
        .join("");
      fields.querySelector("[data-column-add]").disabled = columns.length >= 4;
    }

    function renderTypes(types) {
      const wrapper = fields.querySelector("[data-types]");
      wrapper.hidden = !useTypes();
      wrapper.querySelector("[data-type-rows]").innerHTML = types
        .map(
          (type, index) =>
            `<div class="round-type-row"><input data-template-type aria-label="Rundgangsart ${index + 1}" value="${esc(type)}" maxlength="100" ${useTypes() ? "required" : "disabled"}><button type="button" class="secondary" data-type-remove="${index}" ${types.length === 1 ? "disabled" : ""}>Entfernen</button></div>`,
        )
        .join("");
      wrapper.querySelector("[data-type-add]").disabled = types.length >= 30;
    }

    function showFields() {
      discard.hidden = !copies.has(scope);
      removeTemplate.hidden = !isAdditional();
      const current = copies.get(scope)?.values || currentTemplate();
      const automatic = scope === "site";
      const manualIntervals = [
        ...intervalOptions.map(([, label]) => label),
        "Vierteljährlich",
        "Nach Bedarf",
      ];
      const sources = (config.templates || []).filter(
        ({ id }) => id !== standardControlTemplate,
      );
      if (current.interval && !manualIntervals.includes(current.interval))
        manualIntervals.push(current.interval);
      const manualHeading =
        scope !== "base"
          ? `
        <label>${automatic ? "Titel des manuellen Kontrollblatts" : "Titel der manuellen Vorlage"}<input name="title" maxlength="100" ${automatic ? "" : "required"} value="${esc(current.title || "")}"></label>
        <label>Intervall auf dem manuellen Blatt<select name="interval">${options([["", automatic ? "Ohne Angabe" : "Nach Bedarf"], ...manualIntervals.filter((label) => automatic || label !== "Nach Bedarf")], current.interval || "")}</select></label>`
          : "";
      const extras =
        scope !== "base"
          ? `<details class="round-template-settings"><summary>Vorlageneinstellungen</summary><div class="round-template-options">
        ${automatic ? manualHeading : ""}
        <label>Ablageordner für PDFs<select name="folderId">${options(folderOptions, current.folderId)}</select></label>
        <label class="check-label"><input type="checkbox" name="useBase" ${current.useBase ? "checked" : ""}> Gemeinsame Grundvorlage verwenden</label>
        <label class="check-label"><input type="checkbox" name="useTypes" ${(current.useTypes ?? !!current.roundTypes?.length) ? "checked" : ""}> Rundgangsart abfragen</label>
        <div data-types><div data-type-rows></div><button type="button" class="secondary" data-type-add>+ Auswahlwert ergänzen</button></div>
        <div><div data-column-rows></div><button type="button" class="secondary" data-column-add>+ Zusatzspalte ergänzen</button></div></div></details>`
          : "";
      fields.innerHTML = `
        ${
          automatic
            ? `<div class="round-editor-intro"><h4>Automatische Rundgänge</h4><p>Erfasse jeden Punkt einmal. Wähle sein Prüfintervall in der Tabelle. Das Cockpit bündelt fällige Punkte und die kürzeren Intervalle in einer Logbuchpendenz. Ohne erstes Startdatum beginnt die Planung in der laufenden Woche.</p></div>`
            : scope === "base"
              ? '<p class="muted">Diese Punkte gelten für alle Heizzentralen, die die Grundvorlage verwenden.</p>'
              : `<div class="round-editor-intro"><h4>Manuelle Vorlage</h4><p>Das Betriebsteam öffnet dieses Blatt bei Bedarf. Die Intervallangabe dient als Hinweis auf dem Blatt.</p></div><div class="round-manual-heading">${manualHeading}</div>`
        }
        <div class="round-editor-toolbar">
          <button type="button" class="secondary" data-point-action="add">+ Kontrollpunkt</button>
          <button type="button" class="secondary" data-point-action="add-section">+ Anlagenbereich</button>
          ${automatic ? `<label>Intervall für eigene manuelle Punkte<select data-bulk-interval>${options([["", "Bitte auswählen"], ...intervalOptions], "")}</select></label><button type="button" class="secondary" data-apply-interval>Intervall anwenden</button>` : ""}
        </div>
        ${automatic && sources.length ? `<details class="round-template-settings"><summary>Punkte aus einer manuellen Vorlage kopieren</summary><div class="round-editor-toolbar"><label>Quellvorlage<select data-import-template>${options([["", "Bitte auswählen"], ...sources.map((entry) => [entry.id, templateLabel(entry)])], "")}</select></label><label>Prüfintervall für neue Punkte<select data-import-interval>${options([["", "Bitte auswählen"], ...intervalOptions], "")}</select></label><button type="button" class="secondary" data-import-points>In den Entwurf kopieren</button></div><p class="muted">Gleichnamige Punkte im selben Anlagenbereich werden übersprungen. Fixtexte werden bei gleichnamigen Fixtextspalten übernommen.</p></details>` : ""}
        <p class="muted" data-fixed-base-note hidden>Für Fixtexte bei übernommenen Kontrollpunkten zuerst «Gemeinsame Grundvorlage verwenden» abwählen.</p>
        <div data-template-rows></div>${extras}
        <div class="round-delete-confirm" data-template-confirm hidden><p>Vorlage «${esc(current.title || "")}» endgültig entfernen? Bereits erstellte PDFs bleiben unter «Dokumente» verfügbar.</p><div class="round-point-actions"><button type="button" class="secondary" data-delete-cancel>Abbrechen</button><button type="button" class="danger-button" data-delete-confirm>Endgültig löschen</button></div></div>`;
      if (scope !== "base") {
        renderColumns(current.columns || [], current.fixedColumns || []);
        renderTypes(current.roundTypes?.length ? current.roundTypes : [""]);
      }
      renderPoints(current.points);
    }
    showFields();
    if (copies.has(scope)) status.textContent = "Entwurf wiederhergestellt.";

    fields.oninput = (event) => {
      if (!event.target.matches("[data-template-column]")) return;
      const inputs = Array.from(
        fields.querySelectorAll("[data-template-column]"),
      );
      const col = inputs.indexOf(event.target);
      const label = event.target.value || "Zusatzspalte";
      fields.querySelectorAll("[data-extra-heading]")[col].textContent = label;
      fields.querySelectorAll("tr:has([data-template-cell])").forEach((row) => {
        const point = row.querySelector("[data-template-point]");
        row
          .querySelectorAll("[data-template-cell]")
          [col].setAttribute(
            "aria-label",
            label + " – " + point.getAttribute("aria-label"),
          );
      });
    };
    fields.onchange = (event) => {
      if (event.target.matches("[data-point-interval]"))
        event.target
          .closest("tr")
          .querySelector("[data-point-schedule]").hidden = !event.target.value;
      if (event.target.matches("[data-point-input-type]"))
        event.target
          .closest("tr")
          .querySelector("[data-point-unit-label]").hidden =
          event.target.value !== "number";
      if (event.target.matches("[data-column-mode]"))
        renderPoints(pointValues());
      if (event.target.name === "useTypes") renderTypes(typeValues());
      if (event.target.name === "useBase") {
        const points = pointValues();
        const next = keepBase()
          ? points.filter(
              (point) =>
                point.schedule ||
                point.cells?.some(Boolean) ||
                !config.base.points.some(
                  (base) =>
                    isRoundSection(base) === isRoundSection(point) &&
                    roundPointLabel(base) === roundPointLabel(point),
                ),
            )
          : [...config.base.points, ...points];
        const limit = scope === "site" ? maxControlRoundRows : 50;
        if (next.length > limit && !keepBase()) {
          event.target.checked = true;
          status.textContent = `Die eigene Liste kann höchstens ${limit} Einträge enthalten.`;
        } else {
          renderPoints(next);
          status.textContent = "";
        }
      }
    };
    function importPoints() {
      const sourceId = fields.querySelector("[data-import-template]").value;
      const interval = fields.querySelector("[data-import-interval]").value;
      if (!sourceId || !interval) {
        status.textContent = "Quellvorlage und Prüfintervall auswählen.";
        return;
      }
      try {
        const { form: source } = configuration(siteId, sourceId);
        const points = pointValues();
        const normalized = (value) =>
          value.trim().replace(/\s+/g, " ").toLocaleLowerCase("de-CH");
        const fixed = fixedValues();
        const cols = columnValues().map((label, index) =>
          fixed[index]
            ? source.columns.findIndex(
                (column, col) =>
                  source.fixedColumns[col] &&
                  normalized(column) === normalized(label),
              )
            : -1,
        );
        let area = "";
        let count = 0;
        for (const point of source.points) {
          if (isRoundSection(point)) {
            area = point.label;
            continue;
          }
          const label = roundPointLabel(point);
          let insertion = area ? undefined : 0;
          let sameArea = !area;
          let duplicate = false;
          points.forEach((row, index) => {
            if (isRoundSection(row))
              sameArea = normalized(row.label) === normalized(area);
            if (!sameArea) return;
            insertion = index + 1;
            if (
              !isRoundSection(row) &&
              normalized(roundPointLabel(row)) === normalized(label)
            )
              duplicate = true;
          });
          if (duplicate) continue;
          if (insertion === undefined) {
            points.push({ type: "section", label: area });
            insertion = points.length;
          }
          points.splice(insertion, 0, {
            type: "point",
            label,
            schedule: { interval },
            cells: cols.map((index) => point.cells?.[index] || ""),
          });
          count++;
        }
        if (!count) {
          status.textContent =
            "Keine neuen Kontrollpunkte in dieser Vorlage gefunden.";
          return;
        }
        if (points.length > maxControlRoundRows) {
          status.textContent = `Die Hauptvorlage kann höchstens ${maxControlRoundRows} Einträge enthalten.`;
          return;
        }
        renderPoints(points);
        remember();
        status.textContent = `${controlPointCountLabel(count)} kopiert. Speichere die Hauptvorlage, um sie zu übernehmen.`;
      } catch (error) {
        status.textContent = error.message;
        recoverSession?.(error);
      }
    }
    fields.onclick = (event) => {
      if (event.target.closest("[data-import-points]")) {
        importPoints();
        return;
      }
      if (event.target.closest("[data-delete-cancel]")) {
        fields.querySelector("[data-template-confirm]").hidden = true;
        removeTemplate.focus();
        return;
      }
      if (event.target.closest("[data-delete-confirm]")) {
        if (!isAdditional()) return;
        try {
          repository.saveControlSheet(
            siteId,
            "form",
            {
              templateId: scope,
              version: currentTemplate().version,
            },
            data,
            "DELETE",
          );
          copies.delete(scope);
          scope = "site";
          storeCopies();
          config = configuration(siteId);
          showTemplates();
          showFields();
          render();
          status.textContent =
            "Vorlage gelöscht. Abgelegte PDFs bleiben verfügbar.";
        } catch (error) {
          status.textContent = error.message;
          recoverSession?.(error);
        }
        return;
      }
      if (event.target.closest("[data-apply-interval]")) {
        const interval = fields.querySelector("[data-bulk-interval]").value;
        if (!interval) {
          status.textContent = "Zuerst ein Prüfintervall auswählen.";
          return;
        }
        const points = pointValues();
        const manual = points.filter(
          (point) => !isRoundSection(point) && !point.schedule,
        );
        for (const point of manual) point.schedule = { interval };
        renderPoints(points);
        remember();
        status.textContent = manual.length
          ? `${controlPointCountLabel(manual.length)} im Entwurf angepasst.`
          : "Es gibt keine eigenen manuellen Punkte.";
        return;
      }
      if (event.target.closest("[data-column-add], [data-column-remove]")) {
        const columns = columnValues();
        const fixed = fixedValues();
        const points = pointValues();
        const remove = event.target.closest("[data-column-remove]");
        if (remove) {
          const index = Number(remove.dataset.columnRemove);
          columns.splice(index, 1);
          fixed.splice(index, 1);
          for (const point of points) point.cells?.splice(index, 1);
        } else {
          columns.push("");
          fixed.push(true);
        }
        renderColumns(columns, fixed);
        renderPoints(points);
        if (!remove)
          fields
            .querySelectorAll("[data-template-column]")
            [columns.length - 1].focus();
        return;
      }
      if (event.target.closest("[data-type-add], [data-type-remove]")) {
        const types = typeValues();
        const remove = event.target.closest("[data-type-remove]");
        if (remove) types.splice(Number(remove.dataset.typeRemove), 1);
        else types.push("");
        renderTypes(types);
        if (!remove)
          fields
            .querySelectorAll("[data-template-type]")
            [types.length - 1].focus();
        return;
      }
      const action = event.target.closest("[data-point-action]");
      if (!action) return;
      const points = pointValues();
      const index = Number(action.dataset.index);
      const type = action.dataset.pointAction;
      let added = points.length;
      if (type === "add") points.push("");
      else if (type === "add-under") {
        added = index + 1;
        points.splice(added, 0, "");
      } else if (type === "add-section")
        points.push({ type: "section", label: "" });
      else if (type === "remove") points.splice(index, 1);
      else if (isRoundSection(points[index])) {
        const nextSection = points.findIndex(
          (point, row) => row > index && isRoundSection(point),
        );
        const end = nextSection === -1 ? points.length : nextSection;
        const before = points.slice(0, index).findLastIndex(isRoundSection);
        const after = points.findIndex(
          (point, row) => row > end && isRoundSection(point),
        );
        const block = points.splice(index, end - index);
        points.splice(
          type === "up"
            ? before
            : after === -1
              ? points.length
              : after - block.length,
          0,
          ...block,
        );
      } else {
        const next = index + (type === "up" ? -1 : 1);
        [points[index], points[next]] = [points[next], points[index]];
      }
      renderPoints(points);
      if (type.startsWith("add"))
        fields.querySelectorAll("[data-template-point]")[added].focus();
    };
    function editorValues() {
      const points = pointValues();
      if (scope === "base") return { points };
      return {
        points,
        title: field(form, "title").value,
        interval:
          field(form, "interval").value ||
          (scope === "site" ? "" : "Nach Bedarf"),
        columns: columnValues(),
        fixedColumns: fixedValues(),
        folderId: field(form, "folderId").value,
        useBase: keepBase(),
        useTypes: useTypes(),
        roundTypes: typeValues(),
      };
    }
    function storeCopies() {
      if (copies.size)
        saved.write({ scope, copies: [...copies], newTemplateId });
      else saved.clear();
    }
    function remember() {
      copies.set(scope, {
        values: editorValues(),
        version: copies.get(scope)?.version ?? currentTemplate().version,
      });
      storeCopies();
      discard.hidden = false;
    }
    discard.onclick = () => {
      copies.delete(scope);
      if (scope === "new") newTemplateId = undefined;
      storeCopies();
      showFields();
      status.textContent = "";
    };
    form.oninput = (event) => {
      if (fields.contains(event.target)) remember();
    };
    fields.addEventListener("change", remember);
    fields.addEventListener("click", (event) => {
      if (
        event.target.closest(
          "[data-column-add], [data-column-remove], [data-type-add], [data-type-remove], [data-point-action]",
        )
      )
        remember();
    });
    function selectTemplate(next) {
      try {
        if (next !== "new" && next !== "base")
          config = configuration(siteId, next === "site" ? undefined : next);
      } catch (error) {
        selectScope.value = scope;
        status.textContent = error.message;
        recoverSession?.(error);
        return;
      }
      scope = next;
      storeCopies();
      status.textContent = "";
      showTemplates();
      showFields();
    }
    selectScope.onchange = () => selectTemplate(selectScope.value);
    form.querySelector("[data-new-manual]").onclick = () =>
      selectTemplate("new");
    removeTemplate.onclick = () => {
      const confirmation = fields.querySelector("[data-template-confirm]");
      confirmation.hidden = false;
      confirmation.querySelector("[data-delete-cancel]").focus();
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      const current = editorValues();
      if (scope === "new") {
        newTemplateId ??= uuid();
        remember();
      }
      const templateId =
        scope === "new" ? newTemplateId : isAdditional() ? scope : undefined;
      try {
        repository.saveControlSheet(
          siteId,
          "form",
          {
            scope: scope === "base" ? "base" : "site",
            templateId,
            version: copies.get(scope)?.version ?? currentTemplate().version,
            ...current,
            roundTypes: current.useTypes ? current.roundTypes : [],
            points: current.points.map((point) => {
              const label = roundPointLabel(point)
                .trim()
                .replace(/\s*[\r\n]+\s*/g, " ");
              return isRoundSection(point) ||
                point.schedule ||
                point.cells?.some(Boolean)
                ? { ...point, label }
                : label;
            }),
          },
          data,
        );
        config = configuration(siteId, templateId);
        copies.delete(scope);
        if (scope === "new") {
          scope = templateId;
          newTemplateId = undefined;
        }
        storeCopies();
        showTemplates();
        showFields();
        render();
        status.textContent = "Vorlage gespeichert.";
      } catch (error) {
        status.textContent = error.message;
        recoverSession?.(error);
      }
    };
  }

  return { create, edit, clear: () => drafts.clear() };
}
