import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const readSource = (relativePath) => readFileSync(new URL(relativePath, import.meta.url), "utf8");
const appLayout = readSource("./AppLayout.jsx");
const sidebar = readSource("./Sidebar.jsx");
const topbar = readSource("./Topbar.jsx");
const placeholders = readSource("../common/Placeholders.jsx");
const dashboards = readSource("../common/DashboardBits.jsx");
const roleDashboards = readSource("../../pages/dashboards/RoleDashboards.jsx");
const studentDashboard = readSource("../../pages/dashboards/StudentDashboard.jsx");
const demoBadge = readSource("../common/DemoModeBanner.jsx");

test("desktop sidebar occupies a coordinated grid column and never uses a desktop overlay", () => {
  assert.match(appLayout, /grid-cols-1 lg:grid-cols-\[var\(--sidebar-width\)_minmax\(0,1fr\)\]/);
  assert.match(appLayout, /"--sidebar-width": collapsed \? "72px" : "264px"/);
  assert.match(sidebar, /className="sticky top-0 hidden h-screen shrink-0 p-2 pr-1 transition-\[width\].*lg:block"/);
  assert.match(sidebar, /width: collapsed \? 72 : 264/);
  assert.doesNotMatch(sidebar, /fixed inset-y-0 left-0/);
  assert.doesNotMatch(sidebar, /drawer-collapse-toggle/);
  assert.match(sidebar, /rounded-\[18px\].*bg-\[#102F59\]/);
  assert.match(sidebar, /aria-label="Search navigation"/);
  assert.doesNotMatch(sidebar, /Avatar|user\?\.full_name/);
  assert.match(sidebar, /Workspace/);
  assert.match(topbar, /data-testid="desktop-sidebar-toggle"/);
  assert.match(topbar, /aria-label=\{collapsed \? "Expand sidebar" : "Collapse sidebar"\}/);
});

test("navigation sections are static headings and links remain available while collapsed", () => {
  assert.match(sidebar, /<h2/);
  assert.match(sidebar, /<NavItem key=\{item\.slug\} item=\{item\} base=\{base\} collapsed onNavigate=\{onNavigate\} \/>/);
  assert.doesNotMatch(sidebar, /aria-expanded|ChevronDown|DropdownMenu|toggleGroup/);
  assert.match(sidebar, /sidebarGroupsForRole\(role\)/);
});

test("main content resizes with sidebar and mobile drawer closes on route changes", () => {
  assert.match(appLayout, /<DesktopSidebar\s+role=\{activeRole\}\s+collapsed=\{collapsed\}/);
  assert.match(appLayout, /<main className="min-w-0 flex-1/);
  assert.match(appLayout, /useEffect\(\(\) => \{\s*setMobileOpen\(false\);\s*\}, \[location\.pathname\]\)/);
  assert.match(appLayout, /matchMedia\("\(min-width: 1024px\)"\)/);
  assert.match(topbar, /data-testid="mobile-drawer-toggle"/);
});

test("header displays a page title without breadcrumbs or decorative search", () => {
  assert.match(topbar, /data-testid="topbar-page-title"/);
  assert.doesNotMatch(topbar, /crumbLabel|CDOE Portal|topbar-search|Search syllabus/);
  assert.match(topbar, /demo && <DemoModeBadge \/>/);
  assert.match(demoBadge, /data-testid="demo-mode-indicator"/);
  assert.match(demoBadge, /aria-label="Demo mode\. Sample data is illustrative\."/);
  assert.doesNotMatch(appLayout, /<DemoModeBanner/);
});

test("placeholder modules use compact honest states and shared dashboard components are restrained", () => {
  assert.match(placeholders, /This destination is not an active workflow yet/);
  assert.match(placeholders, /Back to dashboard/);
  assert.match(dashboards, /text-2xl font-semibold text-\[#102F59\] sm:text-3xl/);
  assert.match(dashboards, /rounded-xl border p-4/);
  assert.match(dashboards, /Figures explicitly marked illustrative/);
  assert.match(roleDashboards, /Open student queries" value="—"/);
  assert.doesNotMatch(roleDashboards, /data\.announcements\.length/);
  assert.doesNotMatch(studentDashboard, /data\.syllabus_progress/);
});

test("workspace switching, notifications, profile navigation and sign-out controls remain present", () => {
  assert.match(topbar, /data-testid="workspace-switcher"/);
  assert.match(topbar, /switchWorkspace\(ws\)/);
  assert.match(topbar, /data-testid="topbar-notifications-btn"/);
  assert.match(topbar, /Live notifications are not connected yet/);
  assert.match(topbar, /data-testid="profile-my-profile"/);
  assert.match(topbar, /data-testid="profile-sign-out"/);
  assert.match(topbar, /await logout\(\)/);
});

test("shared interactions expose focus, disabled, pressed and hover feedback", () => {
  const css = readSource("../../index.css");
  const button = readSource("../ui/button.jsx");
  assert.match(css, /:focus-visible\s*\{\s*outline: 2px solid var\(--gold\)/);
  assert.match(css, /button:disabled/);
  assert.match(css, /button:not\(:disabled\):active/);
  assert.match(button, /active:brightness-95/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});
