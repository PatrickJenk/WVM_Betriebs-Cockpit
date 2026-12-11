export const isAdministrator = (user) =>
  ["Admin", "Administrator"].includes(user?.role);

export const canManageMain = (user) =>
  isAdministrator(user) &&
  (user.systemRole === "main" || user.backupAdmin === true);

// Older accounts retain their access until an administrator assigns a role.
export const canLead = (user) =>
  user?.leadership ?? (user?.role === "WVM" || isAdministrator(user));

export const operationalRoles = ["Admin", "Leiter EWB", "Leiter WVM", "User"];
export const operationalRole = (user) =>
  isAdministrator(user)
    ? "Admin"
    : operationalRoles.includes(user?.role)
      ? user.role
      : "User";
export const contactScope = (user) =>
  ({ "Leiter EWB": "EWB", "Leiter WVM": "WVM" })[user?.role];
export const canManageContacts = (user, organization = contactScope(user)) =>
  isAdministrator(user) ||
  (!!organization && contactScope(user) === organization);
