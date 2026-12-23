// Writes the role/permission seed migration from packages/shared/src/access.ts (single source of truth).
import { writeFileSync } from "node:fs";
import { PERMISSIONS, ROLES, ROLE_PERMISSIONS } from "../packages/shared/src/access.ts";
const ar = { owner: "المالك", administrator: "مدير النظام", operations_manager: "مدير العمليات", dispatcher: "منسق التوزيع", customer_support: "خدمة العملاء", finance_manager: "مدير المالية", employee: "موظف ميداني", analyst: "محلل (قراءة فقط)" };
const en = (r) => r.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
const out = [`INSERT INTO permissions (id, area) VALUES ${PERMISSIONS.map((p) => `('${p}','${p.split(".")[0]}')`).join(",")};`,
  `INSERT INTO roles (id, name_en, name_ar, system) VALUES ${ROLES.map((r) => `('${r}','${en(r)}','${ar[r]}',1)`).join(",")};`,
  ...ROLES.map((r) => `INSERT INTO role_permissions (role_id, permission_id) VALUES ${ROLE_PERMISSIONS[r].map((p) => `('${r}','${p}')`).join(",")};`)];
writeFileSync(process.argv[2], out.join("\n--> statement-breakpoint\n") + "\n");
