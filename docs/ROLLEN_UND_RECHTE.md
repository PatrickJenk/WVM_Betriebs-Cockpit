# Rollen und Rechte im Betriebscockpit

| Bereich | User | Leiter EWB | Leiter WVM | Admin |
| --- | --- | --- | --- | --- |
| Dashboard, Logbuch, Kalender | Einträge lesen, öffnen, nach allen verfügbaren Personen filtern und erfassen | Wie User | Wie User | Wie User |
| Logbucheinträge bearbeiten und löschen | Eigene Einträge gemäss gespeicherter Konto-ID | Wie User | Wie User | Eigene und fremde Einträge |
| Zugewiesene Aufgaben | Eigene Zuweisungen abschliessen | Wie User | Wie User | Alle Aufgaben abschliessen |
| Dokumentation an allen Standorten | Ansehen, öffnen und herunterladen | Wie User | Wie User | Dokumente und Ordner verwalten |
| Betriebspersonal | Kontakte lesen | Kontakte von EWB hinzufügen und bearbeiten | Kontakte von WVM hinzufügen und bearbeiten | Kontakte aller Organisationen verwalten |
| Tätigkeiten je Wärmeverbund | Bei der Erfassung auswählen | Wie User | Wie User | Katalog verwalten |
| Kontrollblätter | Rundgänge erfassen und abgelegte PDFs öffnen | Wie User | Wie User | Zusätzlich Vorlagen und Ablageordner verwalten |
| Systemverwaltung | Eigenes Konto verwalten | Wie User | Wie User | Struktur, Anlagen und Benutzer verwalten. Für geschützte Konten und den E-Mail-Versand gelten zusätzliche Systemrechte. |

Die beiden Leiterrollen beziehen sich auf die gespeicherte Organisationszuordnung
des Kontakts. Bei Änderungen prüft der Server die bisherige und die gewünschte
Organisation. Historische Logbucheinträge ohne gespeicherte Konto-ID verwaltet
der Admin. Bestehende Freigaben für die Betriebsführung und die beiden Jourfixe
gelten weiterhin separat. [Rollenlogik](../src/auth/roles.js) · [Serverprüfung](../server-api.cjs)

## Zusätzliche Systemrechte

- **Hauptadmin** hat SMTP- und Rollenverwaltung und kann geschützte Hauptadmin-Konten verwalten. Der letzte aktive Hauptadmin muss erhalten bleiben.
- **Delegiertes SMTP-Recht** erlaubt die Konfiguration von Absender, Versand, Vorschau und Mailvorlage.
- **Delegiertes Rollenrecht** erlaubt die entsprechende Systemrollenverwaltung. Änderungen an Hauptadmin-Konten bleiben Haupt- oder Backup-Admin vorbehalten.
- **Backup-Admin** hat volle administrative Systemrechte für den Notfall. Er wird im separaten Setup angelegt und rotiert. Die normale Benutzerverwaltung kann ihn weder ändern noch deaktivieren oder löschen.

Ausgeblendete Buttons unterstützen die Bedienung. Die Zugriffsrechte werden zusätzlich im Server geprüft. [Konto- und Mailrechte](../server-collaboration.cjs) · [Führung](../server-leadership.cjs) · [Kontrollblatt](../server-control-sheet.cjs)
