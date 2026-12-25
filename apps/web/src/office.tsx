import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { ChangePassword, Login } from "./pages/auth";
import { More, Shell } from "./shell";
import { SessionProvider, useMe } from "./lib/session";
import { NAV } from "./lib/nav";
import { useTheme } from "./lib/hooks";
import { useI18n } from "./lib/i18n";
import { Boot, Crash, Empty, Failed, Page, Rows } from "./components/ui";

const pick = <K extends string>(f: () => Promise<Record<K, React.ComponentType>>, k: K) => lazy(async () => ({ default: (await f())[k] }));
const ov = () => import("./pages/overview"), od = () => import("./pages/orders"), dp = () => import("./pages/dispatch"), wa = () => import("./pages/whatsapp"), cu = () => import("./pages/customers"), ge = () => import("./pages/geo"), wf = () => import("./pages/workforce"), fi = () => import("./pages/finance"), an = () => import("./pages/analytics"), iv = () => import("./pages/inventory"), ad = () => import("./pages/admin"), fl = () => import("./pages/fleet"), ag = () => import("./pages/agent"), aa = () => import("./pages/agent-admin"), cs = () => import("./pages/studio");
const R: [string, React.ComponentType][] = [
  ["/operations", pick(() => import("./pages/operations"), "Operations")], ["/overview", pick(ov, "Dashboard")], ["/more", More], ["/daily", pick(ov, "Daily")], ["/notifications", pick(ov, "Notifications")], ["/account", pick(() => import("./pages/account"), "Account")],
  ["/orders", pick(od, "All")], ["/orders/new", pick(od, "New")], ["/orders/active", pick(od, "Active")], ["/orders/scheduled", pick(od, "Scheduled")], ["/orders/completed", pick(od, "Completed")], ["/orders/cancelled", pick(od, "Cancelled")], ["/orders/calendar", pick(() => import("./pages/calendar"), "CalendarPage")], ["/orders/recurring", pick(od, "Recurring")], ["/orders/:id", pick(() => import("./pages/order"), "OrderPage")],
  ["/dispatch", pick(dp, "Dispatch")], ["/routes", pick(dp, "Planner")],
  ["/whatsapp", pick(wa, "InboxPage")], ["/whatsapp/insights", pick(() => import("./pages/chat-insights"), "ChatInsights")], ["/whatsapp/:id", pick(wa, "InboxPage")], ["/conversations", pick(wa, "Conversations")], ["/quick-replies", pick(wa, "QuickReplies")], ["/templates", pick(wa, "Templates")], ["/communications", pick(wa, "CommAnalytics")],
  ["/customers", pick(cu, "Directory")], ["/customers/vehicles", pick(cu, "Vehicles")], ["/customers/locations", pick(cu, "Locations")], ["/customers/segments", pick(cu, "Segments")], ["/customers/retention", pick(cu, "Retention")], ["/customers/loyalty", pick(cu, "Loyalty")], ["/customers/subscriptions", pick(cu, "Subscriptions")], ["/customers/duplicates", pick(cu, "Duplicates")], ["/customers/:id", pick(cu, "Profile")],
  ["/map", pick(ge, "LiveMap")], ["/geo/heatmap", pick(ge, "Heatmap")], ["/geo/districts", pick(ge, "Districts")], ["/geo/coverage", pick(ge, "Coverage")], ["/geo/zones", pick(ge, "ZonePerformance")], ["/geo/profitability", pick(ge, "GeoProfit")], ["/geo/expansion", pick(ge, "Expansion")], ["/admin/zones", pick(() => import("./pages/zones"), "ZonesPage")],
  ["/workforce/employees", pick(wf, "Employees")], ["/workforce/teams", pick(wf, "Teams")], ["/workforce/fleet", pick(fl, "Fleet")], ["/workforce/schedules", pick(wf, "Schedules")], ["/workforce/attendance", pick(wf, "Attendance")], ["/workforce/assignments", pick(wf, "Assignments")], ["/workforce/performance", pick(wf, "Performance")],
  ["/finance/revenue", pick(fi, "Revenue")], ["/finance/payments", pick(fi, "Payments")], ["/finance/expenses", pick(fi, "Expenses")], ["/finance/refunds", pick(fi, "Refunds")], ["/finance/invoices", pick(fi, "Invoices")], ["/finance/reconciliation", pick(fi, "Reconciliation")], ["/finance/profitability", pick(fi, "Profitability")], ["/finance/reports", pick(fi, "Reports")],
  ["/analytics/overview", pick(ov, "FullReport")], ["/analytics/orders", pick(an, "OrderAnalytics")], ["/analytics/customers", pick(an, "CustomerAnalytics")], ["/analytics/revenue", pick(an, "RevenueAnalytics")], ["/analytics/services", pick(an, "ServiceAnalytics")], ["/analytics/employees", pick(wf, "Performance")], ["/analytics/geography", pick(ge, "Districts")], ["/analytics/forecast", pick(an, "ForecastPage")], ["/analytics/marketing", pick(an, "Marketing")],
  ["/ai", pick(ag, "Workspace")], ["/ai/c/:id", pick(ag, "Workspace")], ["/ai/conversations", pick(ag, "Conversations")], ["/ai/tasks", pick(ag, "Tasks")], ["/ai/studio", pick(cs, "Studio")], ["/ai/studio/:id", pick(cs, "Project")], ["/ai/approvals", pick(aa, "Approvals")], ["/ai/memory", pick(aa, "Memory")], ["/ai/knowledge", pick(aa, "Knowledge")], ["/ai/connections", pick(aa, "Connections")], ["/ai/oauth", pick(aa, "OAuth")], ["/ai/usage", pick(aa, "Usage")], ["/ai/activity", pick(aa, "ActivityLog")], ["/ai/settings", pick(aa, "AgentSettings")],
  ["/inventory/materials", pick(iv, "Materials")], ["/inventory/equipment", pick(iv, "EquipmentPage")], ["/inventory/movements", pick(iv, "Movements")], ["/inventory/suppliers", pick(iv, "Suppliers")], ["/inventory/maintenance", pick(iv, "Maintenance")], ["/inventory/alerts", pick(iv, "Alerts")],
  ["/admin/settings", pick(ad, "SettingsPage")], ["/admin/rules", pick(fl, "RulesPage")], ["/admin/brand", pick(fl, "BrandPage")], ["/admin/services", pick(ad, "Catalog")], ["/admin/users", pick(ad, "UsersPage")], ["/admin/integrations", pick(ad, "Integrations")], ["/admin/flags", pick(ad, "Flags")], ["/admin/audit", pick(ad, "Audit")], ["/admin/security", pick(ad, "Security")], ["/admin/data", pick(() => import("./pages/data"), "DataPage")], ["/admin/health", pick(ad, "Health")],
];
const Connect = lazy(() => import("./pages/whatsapp-connect"));
export default function Office() {
  const me = useMe(); useTheme();
  if (me.error?.code === "unauthenticated" || me.error?.code === "invalid_credentials") return <BrowserRouter basename="/app"><Login area="app" /></BrowserRouter>;
  if (!me.data) return me.error ? <Failed e={me.error} retry={() => void me.refetch()} /> : <Boot />;
  if (me.data.user.must_change_password) return <ChangePassword forced />;
  if (location.pathname === "/app/whatsapp/connect") return <SessionProvider value={me.data}><BrowserRouter basename="/app"><Crash><Suspense fallback={<Boot />}><Connect /></Suspense></Crash></BrowserRouter></SessionProvider>;
  const p = me.data.user.permissions; if (p.length === 1 && p[0] === "team.portal") { location.replace("/team"); return <Boot />; }
  const home = NAV.flatMap((g) => g.items).find((x) => x.perm && p.includes(x.perm))?.to ?? "/notifications";
  return <SessionProvider value={me.data}><BrowserRouter basename="/app"><Shell><Crash><Suspense fallback={<Rows n={9} />}><Routes><Route path="/" element={<Navigate to={home} replace />} /><Route path="/live" element={<Navigate to="/operations?tab=map" replace />} /><Route path="/analytics/assistant" element={<Navigate to="/ai" replace />} />{R.map(([path, C]) => <Route key={path} path={path} element={<C />} />)}<Route path="*" element={<Missing />} /></Routes></Suspense></Crash></Shell></BrowserRouter></SessionProvider>;
}
const Missing = () => { const i = useI18n(); return <Page title={i.t("u.not_found")}><Empty title={i.t("u.not_found_text")} /></Page>; };
