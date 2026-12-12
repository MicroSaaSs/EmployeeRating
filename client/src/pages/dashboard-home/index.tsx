import { Link } from "react-router-dom";
import { ArrowRight, BriefcaseBusiness, LifeBuoy, Mail, Star, UsersRound } from "lucide-react";
import { useAuth } from "../../providers/AuthProvider";
import { ratingCategoryLabel, useResource } from "../../utils/api";
import { pendingBrowserImport } from "../../utils/browserImport";
import { Avatar, PageHeading } from "../../components/ui/Workspace";

interface CategoryAverage {
  name: string;
  count: number;
  average: number;
}

interface DashboardSummary {
  workHistoryCount: number;
  eligibleColleagueCount: number;
  unopenedRatingCount: number;
  ratingStats?: {
    count: number;
    average: number | null;
    categories: CategoryAverage[];
  };
}

const workHistory = "/work-history";
const colleagues = "/professional-search-discovery";
const ratings = "/my-ratings-dashboard?tab=received";
const scoreFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function ratingCount(count: number) {
  return count === 1 ? "1 rating" : `${count} ratings`;
}

function CategoryAverages({ categories }: { categories: CategoryAverage[] }) {
  return <dl className="space-y-3">
    {categories.map(({ name, count, average }) => <div key={name} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1">
      <dt className="break-words text-sm font-semibold leading-snug">{ratingCategoryLabel(name)}</dt>
      <dd className="text-right text-sm font-semibold tabular-nums text-primary">
        {scoreFormat.format(average)} <span className="font-normal text-slate-600">/ 5</span>
      </dd>
      <dd className="h-1.5 self-center rounded-full bg-primary-100" aria-hidden="true">
        <span className="block h-full rounded-full bg-primary-600" style={{ width: `${average * 20}%` }} />
      </dd>
      <dd className="text-right text-xs text-slate-600">{ratingCount(count)}</dd>
    </div>)}
  </dl>;
}

function RatingSummary({ stats }: { stats: DashboardSummary["ratingStats"] }) {
  return <section className="pilot-card dashboard-stats" aria-labelledby="rating-summary">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="rating-summary" className="text-xl font-bold tracking-tight">Your ratings</h2>
      <Link to={ratings} className="workspace-action-link">View received ratings <ArrowRight size={15} aria-hidden="true" /></Link>
    </div>
    {stats?.average != null ? <>
      <div className="mt-3 flex items-center gap-3 rounded-xl bg-primary-50 p-4">
        <span className="workspace-icon !bg-white"><Star size={22} className="fill-primary-100" aria-hidden="true" /></span>
        <div>
          <h3 className="text-sm font-semibold">Overall rating</h3>
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-3xl font-bold leading-none tabular-nums text-primary">{scoreFormat.format(stats.average)}</span>
            <span className="text-sm text-slate-600">/ 5</span>
          </p>
          <p className="mt-1.5 text-sm text-slate-600">Based on {ratingCount(stats.count)}</p>
        </div>
      </div>
      {stats.categories.length > 0 ? <section className="mt-5" aria-labelledby="category-averages">
        <h3 id="category-averages" className="mb-3 text-sm font-semibold">Average by category</h3>
        <CategoryAverages categories={stats.categories.slice(0, 5)} />
        {stats.categories.length > 5 && <details className="mt-4 border-t pt-3">
          <summary className="cursor-pointer text-sm font-semibold text-primary">More categories</summary>
          <div className="mt-3"><CategoryAverages categories={stats.categories.slice(5)} /></div>
        </details>}
      </section> : <p className="mt-4 text-sm text-slate-600">No category scores yet.</p>}
    </> : <div className="mt-3 flex items-start gap-3 rounded-xl bg-primary-50 p-4">
      <span className="workspace-icon !bg-white"><Star size={21} aria-hidden="true" /></span>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{stats ? "No ratings received yet" : "Rating summary unavailable"}</p>
        <p className="mt-1 text-sm text-slate-600">Your overall score and category averages appear here once you receive feedback.</p>
      </div>
    </div>}
  </section>;
}

function DashboardOverview({ summary }: { summary: DashboardSummary }) {
  const { workHistoryCount, unopenedRatingCount, eligibleColleagueCount } = summary;
  const hero = !workHistoryCount
    ? { title: "Add your work history", description: "Save your roles to find colleagues you worked with.", label: "Add work history", to: workHistory }
    : { title: eligibleColleagueCount ? "Give feedback to a colleague" : "Find someone you worked with",
      description: eligibleColleagueCount ? "Give a private rating to a colleague with shared work dates." : "Search by name or LinkedIn link. You can invite people who haven’t joined yet.",
      label: "Find colleagues", to: colleagues };

  const metrics = [
    { icon: BriefcaseBusiness, label: "Saved roles", count: workHistoryCount, to: workHistory },
    { icon: UsersRound, label: "Colleagues you can rate", count: eligibleColleagueCount, to: colleagues },
    { icon: Mail, label: "Unread ratings", count: unopenedRatingCount, to: ratings },
  ];

  return <div className="dashboard-grid">
    <section className="workspace-hero dashboard-next" aria-labelledby="dashboard-next">
      <div className="max-w-lg">
        <h2 id="dashboard-next" className="max-w-sm text-2xl font-bold tracking-tight sm:text-3xl">{hero.title}</h2>
        <p className="mt-2 max-w-sm text-sm leading-relaxed">{hero.description}</p>
        <Link className="pilot-button-secondary mt-5 !border-transparent !bg-white hover:!bg-primary-50" to={hero.to}>
          {hero.label}<ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>
    </section>
    <RatingSummary stats={summary.ratingStats} />
    <section className="pilot-card dashboard-activity" aria-labelledby="dashboard-activity">
      <h2 id="dashboard-activity" className="text-lg font-bold tracking-tight">Your activity</h2>
      <ul className="mt-2 divide-y">
        {metrics.map(({ icon: Icon, label, count, to }) => <li key={label}>
          <Link to={to} className="dashboard-activity-link">
            <span className="workspace-icon"><Icon size={18} aria-hidden="true" /></span>
            <span className="min-w-0 text-sm font-semibold">{label}</span>
            <span className="font-bold tabular-nums text-primary">{count}</span>
            <ArrowRight size={16} aria-hidden="true" className="text-primary" />
          </Link>
        </li>)}
      </ul>
    </section>
  </div>;
}

export default function DashboardHome() {
  const { session } = useAuth();
  const summary = useResource<DashboardSummary>("/dashboard");
  const imported = pendingBrowserImport();
  const name = session?.user.name ?? "";
  const firstName = name.trim().split(/\s+/)[0];

  return <main className="pilot-main dashboard-home">
    <PageHeading title={firstName ? `Welcome, ${firstName}` : "Dashboard"}
      leading={name && <Avatar name={name} photoUrl={session?.user.avatarUrl} large />} />
    {imported && <section className="pilot-card mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold">LinkedIn profile ready to review</h2>
        {imported.profile.name && <p className="mt-1 text-slate-600">{imported.profile.name}</p>}
      </div>
      <Link className="pilot-button" to={"/colleague-drafts?import=" + imported.token}>Review import</Link>
    </section>}
    {summary.error && <div className="pilot-card flex flex-wrap items-center gap-3">
      <p className="text-red-800" role="alert">{summary.error}</p>
      <button type="button" className="pilot-button-secondary" onClick={summary.refresh}>Try again</button>
    </div>}
    {!summary.data && !summary.error && <p className="pilot-card text-slate-600" role="status">Loading your dashboard…</p>}
    {summary.data && <DashboardOverview summary={summary.data} />}
    <Link className="workspace-action-link mt-4" to="/support"><LifeBuoy size={16} aria-hidden="true" />Contact support</Link>
  </main>;
}
