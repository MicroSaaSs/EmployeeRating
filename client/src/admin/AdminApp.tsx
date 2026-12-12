import { useEffect, useState, type FormEvent } from "react";
import { Activity, BarChart3, FileUp, LifeBuoy, LogOut, Settings, ShieldCheck, Star, Users, type LucideIcon } from "lucide-react";
import { BrowserRouter, NavLink, Route, Routes, useSearchParams } from "react-router-dom";
import ErrorBoundary from "../components/ErrorBoundary";
import { AuthProvider, useAuth } from "../providers/AuthProvider";
import PilotOperations from "../pages/PilotOperations";
import Moderation from "../pages/Moderation";
import { SupportRequests } from "../pages/Support";
import { message, useResource } from "../utils/api";
import ConnectionImports from "./ConnectionImports";

type Trend = { day: string; users: number; ratings: number; errors: number };
type Event = { id: string; route: string; method: string; status: number; durationMs: number; createdAt: string; operator: string | null };
const integer = Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

function Chart({ data, field, label, icon: Icon }: {
  data: Trend[]; field: "users" | "ratings" | "errors"; label: string; icon: LucideIcon;
}) {
  const max = Math.max(1, ...data.map(point => point[field]));
  const total = data.reduce((sum, point) => sum + point[field], 0);
  const formatDate = (day: string) => date.format(new Date(day + "T00:00:00Z"));
  return <section className="pilot-card min-w-0">
    <div className="flex items-start justify-between gap-2">
      <h2 className="font-semibold">{label}</h2>
      <Icon className="text-primary-700" size={20} aria-hidden="true" />
    </div>
    <p className="mt-1 text-3xl font-semibold tabular-nums">{integer.format(total)}</p>
    <div aria-hidden="true" className="admin-chart">
      {data.map(point => <div key={point.day} className="admin-chart-column"
        title={`${formatDate(point.day)} · ${point[field]}`}>
        <span style={{ height: `${point[field] / max * 100}%` }} />
      </div>)}
    </div>
    <div className="mt-2 flex justify-between text-xs text-slate-600">
      <span>{formatDate(data[0].day)}</span><span>{formatDate(data[data.length - 1].day)}</span>
    </div>
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-primary-700">Daily counts</summary>
      <dl className="mt-2 max-h-52 overflow-y-auto">
        {data.map(point => <div className="flex justify-between gap-2 py-1" key={point.day}>
          <dt><time dateTime={point.day}>{formatDate(point.day)}</time></dt><dd>{point[field]}</dd>
        </div>)}
      </dl>
    </details>
  </section>;
}

function Overview() {
  const [days, setDays] = useState("30");
  const trends = useResource<Trend[]>("/admin/trends?days=" + days);
  return <>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="admin-title">Overview</h1><p className="mt-1 text-slate-600">Daily account, rating and API activity in UTC.</p></div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm font-medium">Date range
          <select className="pilot-field mt-1 block w-auto" value={days} onChange={event => setDays(event.target.value)}>
            <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
          </select>
        </label>
        <button className="pilot-button-secondary" onClick={trends.refresh}>Refresh</button>
      </div>
    </div>
    {trends.error && <p className="mt-5 text-red-800" role="alert">{trends.error}</p>}
    {!trends.data && !trends.error && <p className="mt-5" role="status">Loading activity…</p>}
    {Boolean(trends.data?.length) && <div className="mt-6 grid gap-4 md:grid-cols-3">
      <Chart data={trends.data!} field="users" label="New accounts" icon={Users} />
      <Chart data={trends.data!} field="ratings" label="Ratings created" icon={Star} />
      <Chart data={trends.data!} field="errors" label="API errors" icon={Activity} />
    </div>}
  </>;
}

function Events({ kind }: { kind: "error" | "admin_action" }) {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get("page")) || 1);
  const feed = useResource<{ events: Event[]; hasMore: boolean }>(`/admin/events?kind=${kind}&page=${page}`);
  const errors = kind === "error";
  return <>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="admin-title">{errors ? "API errors" : "Admin actions"}</h1>
        <p className="mt-1 text-slate-600">{errors ? "Server responses with an HTTP 5xx status." : "Changes attempted through the operator API."}</p>
      </div>
      <button className="pilot-button-secondary" onClick={feed.refresh}>Refresh</button>
    </div>
    <section className="pilot-card mt-6">
      {feed.error && <p className="text-red-800" role="alert">{feed.error}</p>}
      {!feed.error && !feed.data && <p role="status">Loading events…</p>}
      {feed.data?.events.length === 0 && <p className="text-slate-600">No {errors ? "errors" : "admin actions"} recorded on this page.</p>}
      {Boolean(feed.data?.events.length) && <div className="overflow-x-auto"><table className="admin-table">
        <thead><tr><th scope="col">Time</th><th scope="col">Endpoint</th><th scope="col">Status</th><th scope="col">Duration</th><th scope="col">Operator</th></tr></thead>
        <tbody>{feed.data?.events.map(event => <tr key={event.id}>
          <td><time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString()}</time></td>
          <td><code>{event.method} {event.route}</code></td>
          <td className={event.status >= 400 ? "text-red-800" : ""}>{event.status}</td>
          <td>{integer.format(event.durationMs)} ms</td><td>{event.operator ?? "—"}</td>
        </tr>)}</tbody>
      </table></div>}
      {(page > 1 || feed.data?.hasMore) && <div className="mt-4 flex items-center justify-between gap-2">
        <button className="pilot-button-secondary" disabled={page <= 1} onClick={() => setParams({ page: String(page - 1) })}>Previous</button>
        <span className="text-sm">Page {page}</span>
        <button className="pilot-button-secondary" disabled={!feed.data?.hasMore} onClick={() => setParams({ page: String(page + 1) })}>Next</button>
      </div>}
    </section>
  </>;
}

const sections: { path: string; label: string; icon: LucideIcon }[] = [
  { path: "/", label: "Overview", icon: BarChart3 },
  { path: "/support", label: "Support inbox", icon: LifeBuoy },
  { path: "/imports", label: "Connection imports", icon: FileUp },
  { path: "/errors", label: "API errors", icon: Activity },
  { path: "/actions", label: "Admin actions", icon: ShieldCheck },
  { path: "/administration", label: "Manage service", icon: Settings },
  { path: "/moderation", label: "Moderation", icon: ShieldCheck },
];

function Console() {
  const { session, isLoading, error, loginAdmin, logout } = useAuth();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const operator = session?.user.role === "operator";

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setNotice("");
    try {
      await loginAdmin(String(form.get("username")), String(form.get("password")));
    } catch (failure) {
      setNotice(message(failure));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setNotice("");
    try { await logout(); } catch (failure) { setNotice(message(failure)); }
  }

  return <div className="admin-shell">
    <header className="admin-header">
      <div className="admin-header-inner">
        <NavLink className="admin-brand" to="/"><ShieldCheck size={24} aria-hidden="true" /> E-ProRate Admin</NavLink>
        {session && <div className="flex items-center gap-3">
          <span className="text-sm font-medium">{session.user.name}</span>
          <button className="admin-signout" onClick={() => void signOut()} aria-label="Sign out" title="Sign out"><LogOut size={20} aria-hidden="true" /></button>
        </div>}
      </div>
    </header>
    {operator ? <div className="admin-body">
      <nav className="admin-navigation" aria-label="Admin sections">
        {sections.map(({ path, label, icon: Icon }) => <NavLink key={path} end={path === "/"} to={path}>
          <Icon size={18} aria-hidden="true" />{label}
        </NavLink>)}
      </nav>
      <div className="admin-content">
        {notice && <p className="mb-4 text-red-800" role="alert">{notice}</p>}
        <Routes>
          <Route path="/support" element={<><h1 className="admin-title">Support inbox</h1><div className="mt-6"><SupportRequests operator /></div></>} />
          <Route path="/imports" element={<><h1 className="admin-title">Connection imports</h1><ConnectionImports /></>} />
          <Route path="/errors" element={<Events key="error" kind="error" />} />
          <Route path="/actions" element={<Events key="admin_action" kind="admin_action" />} />
          <Route path="/administration" element={<PilotOperations />} />
          <Route path="/moderation" element={<Moderation />} />
          <Route path="*" element={<Overview />} />
        </Routes>
      </div>
    </div> : <main className="admin-login pilot-card">
      <h1 className="admin-title">Administration</h1>
      {isLoading ? <p className="mt-4" role="status">Checking your session…</p> : <>
        <p className="mt-2 text-slate-600">Use your E-ProRate admin credentials.</p>
        {(error || notice || session) && <p role="alert" className="mt-3 text-red-800">
          {notice || error || "An operator account is required."}
        </p>}
        {!session && <form className="mt-5 space-y-4" onSubmit={signIn}>
          <label className="block text-sm font-medium">Username
            <input className="pilot-field mt-1" name="username" autoComplete="username" autoCapitalize="none"
              spellCheck={false} maxLength={64} required disabled={busy} />
          </label>
          <label className="block text-sm font-medium">Password
            <input className="pilot-field mt-1" name="password" type="password" autoComplete="current-password"
              maxLength={256} required disabled={busy} />
          </label>
          <button className="pilot-button w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>}
      </>}
    </main>}
  </div>;
}

export default function AdminApp() {
  useEffect(() => { document.title = "E-ProRate Admin"; }, []);
  return <BrowserRouter><ErrorBoundary><AuthProvider><Console /></AuthProvider></ErrorBoundary></BrowserRouter>;
}
