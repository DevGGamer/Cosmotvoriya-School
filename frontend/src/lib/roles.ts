// Single source of truth for user roles across the app.
export const ROLES = [
  "admin",
  "methodologist",
  "manager",
  "teacher",
  "student",
  "parent",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Администратор",
  methodologist: "Методист",
  manager: "Менеджер",
  teacher: "Учитель",
  student: "Ученик",
  parent: "Родитель",
};
