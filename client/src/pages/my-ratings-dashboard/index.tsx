import { ArrowDownLeft, ArrowUpRight, Flag, Inbox, Star } from "lucide-react";
import { Avatar, EmptyState, PageHeading } from "../../components/ui/Workspace";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { message, ratingCategoryLabel, send, useResource, type Rating } from "../../utils/api";
import { RatingStars } from "../../components/RatingStars";

const ratingTabs = [
  { id: "received", label: "Received", icon: ArrowDownLeft, description: "Feedback colleagues sent you." },
  { id: "given", label: "Given", icon: ArrowUpRight, description: "Feedback you’ve sent to colleagues." },
  { id: "reports", label: "Reported ratings", icon: Flag, description: "Ratings you flagged for review and the status of each report." },
] as const;

const reportOutcomes = {
  open: "Under review",
  hidden: "Rating hidden",
  kept: "Rating kept",
  restored: "Rating restored",
};

function FiledReports() {
  const reports = useResource<Array<{
    id: string;
    reason: string;
    createdAt: string;
    decidedAt: string | null;
    outcome: keyof typeof reportOutcomes;
  }>>("/ratings/reports/mine");

  if (reports.error) return <p className="mt-5 text-red-800" role="alert">{reports.error}</p>;
  if (!reports.data) return <p className="mt-5" role="status">Loading reports…</p>;
  if (!reports.data.length) return <div className="pilot-card mt-3"><EmptyState icon={Flag} title="No ratings reported"
    description="When you report a rating you received, you can follow its review here." /></div>;

  return <ul className="mt-5 space-y-4">
    {reports.data.map((report) => <li className="pilot-card" key={report.id}>
      <h2 className="font-semibold">{reportOutcomes[report.outcome]}</h2>
      <p className="mt-1 text-sm text-slate-600">
        Filed <time dateTime={report.createdAt}>{new Date(report.createdAt).toLocaleString()}</time>
      </p>
      {report.decidedAt && <p className="text-sm text-slate-600">
        Decision updated <time dateTime={report.decidedAt}>{new Date(report.decidedAt).toLocaleString()}</time>
      </p>}
      <p className="mt-3 text-sm font-medium">Your report</p>
      <p className="mt-1 whitespace-pre-wrap break-words">{report.reason}</p>
    </li>)}
  </ul>;
}

function ReportForm({ id, cancel, onSent }: { id: string; cancel: () => void; onSent: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function report(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await send("/ratings/" + id + "/report", "POST", { reason });
      onSent();
    } catch (failure) {
      setError(message(failure));
      setPending(false);
    }
  }

  return <form className="mt-4 space-y-3" onSubmit={report}>
    <label className="block">Reason for reporting
      <textarea className="pilot-field mt-1" value={reason} onChange={(e) => setReason(e.target.value)} rows={3}
        minLength={5} maxLength={1000} disabled={pending} required />
    </label>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    <div className="flex gap-2">
      <button className="pilot-button" disabled={pending}>Send report</button>
      <button type="button" className="pilot-button-secondary" onClick={cancel} disabled={pending}>Cancel</button>
    </div>
  </form>;
}

export default function MyRatingsDashboard() {
  const [params] = useSearchParams();
  const state = useLocation().state as { saved?: boolean } | null;
  const [reportId, setReportId] = useState<string>();
  const [notice, setNotice] = useState("");
  const ratings = useResource<{ given: Rating[]; received: Rating[] }>("/ratings/mine");
  const currentView = ratingTabs.find(({ id }) => id === params.get("tab")) ?? ratingTabs[0];
  const tab = currentView.id;
  const given = tab === "given";
  const items = given ? ratings.data?.given : ratings.data?.received;

  useEffect(() => {
    if (tab !== "received" || !items) return;
    const unopened = items.filter((rating) => !rating.opened).map((rating) => rating.id);
    for (let offset = 0; offset < unopened.length; offset += 250) {
      void send("/ratings/received/opened", "POST", { ids: unopened.slice(offset, offset + 250) }).catch(() => {
        // Viewing feedback remains available if recording the first open fails.
      });
    }
  }, [tab, items]);

  return (
    <main className="pilot-main">
      <PageHeading title="My ratings" />
      <nav aria-label="Rating views" className="workspace-tabs">
        {ratingTabs.map(({ id, label, icon: Icon }) => (
          <Link key={id} to={id === "received" ? "/my-ratings-dashboard" : "?tab=" + id}
            className="workspace-tab" aria-current={tab === id ? "page" : undefined}
            onClick={() => { setReportId(undefined); setNotice(""); }}>
            <Icon size={17} aria-hidden="true" />{label}
          </Link>
        ))}
      </nav>
      <p className="mb-4 mt-3 text-sm text-slate-600">{currentView.description}</p>
      {(notice || (given && state?.saved)) && <p className="mt-4 text-success-800" role="status">{notice || "Rating saved."}</p>}
      {tab === "reports" ? <FiledReports /> : <>
        {ratings.error && <p className="mt-4 text-red-800" role="alert">{ratings.error}</p>}
        {!items && !ratings.error && <p className="mt-5" role="status">Loading ratings…</p>}
        {items?.length === 0 && <div className="pilot-card">
          <EmptyState icon={given ? Star : Inbox} title={given ? "No ratings given" : "No feedback received"}
            description={given ? "Find a colleague with shared work dates to leave your first rating." : "Feedback colleagues send you will appear here."}>
            {given && <Link className="pilot-button" to="/professional-search-discovery">Find colleagues</Link>}
          </EmptyState>
        </div>}
        <ul className="space-y-4 mt-5">
          {items?.map((rating) => <li key={rating.id} className="pilot-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={rating.name} photoUrl={given || !rating.anonymous ? rating.avatarUrl : undefined} />
                <div className="min-w-0"><p className="text-xs font-medium text-slate-600">{given ? "To" : "From"}</p>
                  <h2 className="break-words font-semibold">{rating.name}</h2></div>
              </div>
              <RatingStars value={rating.overall} />
            </div>
            {rating.feedback && <p className="mt-3 whitespace-pre-wrap break-words">{rating.feedback}</p>}
            {!!Object.keys(rating.categories).length && <dl className="mt-4 grid gap-x-5 gap-y-1.5 rounded-xl bg-primary-50/60 p-3 text-sm text-slate-600 lg:grid-cols-2">
              {Object.entries(rating.categories).map(([name, score]) => <div key={name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
                <dt className="break-words">{ratingCategoryLabel(name)}</dt><dd><RatingStars value={score} /></dd>
              </div>)}
            </dl>}
            {given && <>
              <p className="mt-3 text-sm text-slate-600">{rating.hidden ? "Hidden by moderation" : rating.anonymous ? "Name hidden from recipient" : "Name visible to recipient"}</p>
              {rating.canOpenProfile && !rating.hidden && <Link className="pilot-link mt-2 inline-block" to={"/professionals/" + rating.personId + "/rate"}>Edit rating</Link>}
            </>}
            {!given && rating.reportStatus === "open" && <p className="mt-3 text-sm text-slate-600">Report under review</p>}
            {!given && rating.reportStatus !== "open" && (reportId === rating.id ? (
              <ReportForm id={rating.id} cancel={() => setReportId(undefined)} onSent={() => {
                setReportId(undefined);
                setNotice("Your report was sent for review.");
                ratings.refresh();
              }} />
            ) : <button className="pilot-button-secondary mt-4" onClick={() => setReportId(rating.id)}>
              <Flag size={15} aria-hidden="true" />Report rating
            </button>)}
          </li>)}
        </ul>
      </>}
    </main>
  );
}
