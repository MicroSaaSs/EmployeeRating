import { LifeBuoy } from "lucide-react";
import { EmptyState, PageHeading } from "../components/ui/Workspace";
import { useRef, useState, type FormEvent } from "react";
import { message, send, useResource } from "../utils/api";

type SupportRequest = {
  id: string;
  message: string;
  createdAt: string;
  reply: string | null;
  repliedAt: string | null;
  accountId?: string;
  accountName?: string;
};

function SupportMessageForm({ label, button, onSend }: {
  label: string;
  button: string;
  onSend: (value: string, id: string) => Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submission = useRef<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !value.trim()) return;
    setPending(true);
    setError("");
    try {
      const id = submission.current ??= crypto.randomUUID();
      await onSend(value.trim(), id);
      setValue("");
      submission.current = null;
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  return <form onSubmit={submit} className="space-y-3">
    <label className="block text-sm font-medium">{label}
      <textarea className="pilot-field mt-1" rows={4} required maxLength={3000} value={value}
        disabled={pending} onChange={event => { setValue(event.target.value); submission.current = null; }} />
    </label>
    {error && <p className="text-sm text-red-800" role="alert">{error}</p>}
    <button className="pilot-button" disabled={pending || !value.trim()}>{pending ? "Sending…" : button}</button>
  </form>;
}

export function SupportRequests({ operator = false }: { operator?: boolean }) {
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState("");
  const path = operator ? "/pilot/support-requests" : "/support/requests";
  const result = useResource<{ requests: SupportRequest[]; hasMore: boolean }>(path + "?page=" + page);

  return <>
    {!operator && <div className="pilot-card">
      <SupportMessageForm label="How can we help?" button="Send message" onSend={async (value, id) => {
        await send(path + "/" + id, "PUT", { message: value });
        setNotice("Message sent. Replies will appear below.");
        setPage(1);
        result.refresh();
      }} />
    </div>}
    <section className="mt-6" aria-labelledby="support-requests-heading">
      <h2 id="support-requests-heading" className="text-xl font-semibold">{operator ? "Support requests" : "Your messages"}</h2>
      {notice && <p className="mt-2 text-success-800" role="status">{notice}</p>}
      {!result.data && !result.error && <p className="mt-3" role="status">Loading requests…</p>}
      {result.error && <div className="mt-3 flex flex-wrap items-center gap-3">
        <p className="text-red-800" role="alert">{result.error}</p>
        <button className="pilot-button-secondary" type="button" onClick={result.refresh}>Try again</button>
      </div>}
      {result.data?.requests.length === 0 && <div className="pilot-card mt-3">
        <EmptyState icon={LifeBuoy} title={page > 1 ? "No messages on this page" : "No support messages yet"} />
      </div>}
      <ul className="mt-3 space-y-3">
        {result.data?.requests.map(request => <li key={request.id} className="pilot-card">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            {operator && <span className="font-semibold">{request.accountName}</span>}
            <time className="text-slate-600" dateTime={request.createdAt}>{new Date(request.createdAt).toLocaleString()}</time>
            <span className="workspace-tag" data-tone={request.reply ? "positive" : undefined}>{request.reply ? "Replied" : "Awaiting reply"}</span>
          </div>
          {operator && <p className="mt-1 break-all text-xs text-slate-600">Account ID <code>{request.accountId}</code></p>}
          <p className="mt-3 whitespace-pre-wrap break-words">{request.message}</p>
          {request.reply ? <div className="mt-4 space-y-2 border-t border-border pt-3">
            <h3 className="text-sm font-semibold">Support reply</h3>
            <p className="whitespace-pre-wrap break-words">{request.reply}</p>
          </div> : operator && <div className="mt-4 border-t border-border pt-3">
            <SupportMessageForm label="Reply" button="Send reply" onSend={async value => {
              await send(path + "/" + request.id + "/reply", "PUT", { reply: value });
              setNotice("Reply sent.");
              result.refresh();
            }} />
          </div>}
        </li>)}
      </ul>
      {(page > 1 || result.data?.hasMore) && <nav className="mt-4 flex items-center gap-3" aria-label="Support request pages">
        <button type="button" className="pilot-button-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page}</span>
        <button type="button" className="pilot-button-secondary" disabled={!result.data?.hasMore} onClick={() => setPage(page + 1)}>Next</button>
      </nav>}
    </section>
  </>;
}

export default function Support() {
  return <main className="pilot-main max-w-3xl">
    <PageHeading title="Contact support" description="Send a message to the E-ProRate team. You can read replies here." />
    <SupportRequests />
  </main>;
}
