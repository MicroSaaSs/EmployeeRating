import { useState } from "react";
import { FileUp, Download, Check } from "lucide-react";
import { message, send, useResource } from "../utils/api";
import { formatConnections, parseConnections, partitionConnections, validRole, type Connection, type ImportRole } from "./connections";

type BatchResult = { id: string; submitted: number; imported: number; enriched?: number; createdAt: string };
type PreparedBatch = { id: string; entries: Connection[]; result?: BatchResult };

function importSummary({ imported, enriched = 0, submitted }: BatchResult) {
  return [
    `${imported} created`,
    ...(enriched ? [`${enriched} histories added`] : []),
    `${submitted - imported - enriched} skipped`,
  ].join(", ");
}

function download(name: string, content: string, type: string) {
  const href = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

async function readExperience(file: File) {
  const { readLinkedInColleagueProfile } = await import("../utils/linkedinProfile");
  const { name, positions } = await readLinkedInColleagueProfile(file);
  if (!positions.length) throw new Error("No work history found in this PDF.");
  if (positions.length > 50) throw new Error("The PDF contains more than 50 roles.");
  return {
    name,
    history: positions.map(({ entry, endRequired, originalEnd }) => ({
      ...entry, end: endRequired ? originalEnd : entry.end || null,
    })),
  };
}

const nameKey = (name: string) => name.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

function EditExperience({ entry, busy, setBusy, update }: {
  entry: Connection; busy: boolean; setBusy: (busy: boolean) => void; update: (history: ImportRole[]) => void;
}) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function attach(file: File) {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const { name, history } = await readExperience(file);
      if (name && nameKey(name) !== nameKey(entry.name)) {
        throw new Error("The PDF shows a different name. Choose the PDF for " + entry.name + ".");
      }
      update(history);
      setNotice("Check the role details and dates. Month- and year-only dates were expanded where possible.");
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  return <details>
    <summary className="cursor-pointer text-primary-700">{entry.history.length} {entry.history.length === 1 ? "role" : "roles"} · Edit experience</summary>
    <div className="mt-4 space-y-3">
      <label className="block text-sm font-medium">LinkedIn profile PDF for {entry.name}
        <input className="pilot-field mt-1" type="file" accept=".pdf,application/pdf" disabled={busy}
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void attach(file); }} />
      </label>
      {notice && <p role="status" className="text-sm text-slate-600">{notice}</p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {entry.history.map((role, index) =>
        <fieldset key={index} disabled={busy} className="grid gap-2 rounded-lg border border-border px-3 pb-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-semibold">Role {index + 1}{validRole(role) ? "" : " · Check details"}</legend>
          {([
            ["company", "Company", "text"], ["title", "Job title", "text"],
            ["start", "Start date", "date"], ["end", "End date", "date"],
          ] as const).map(([field, label, type]) => <label key={field} className="text-sm">{label}
            <input type={type} className="pilot-field mt-1" maxLength={type === "text" ? 120 : undefined}
              value={role[field] ?? ""} max={type === "date" ? new Date().toISOString().slice(0, 10) : undefined} onChange={event => update(entry.history.map((value, row) => row === index
                ? { ...value, [field]: field === "end" ? event.target.value || null : event.target.value } : value))} />
          </label>)}
          <button className="justify-self-start text-sm underline underline-offset-2" type="button"
            onClick={() => update(entry.history.filter((_, row) => row !== index))}>Remove role</button>
        </fieldset>)}
      <button className="pilot-button-secondary" type="button" disabled={busy || entry.history.length >= 50}
        onClick={() => update([...entry.history, { company: "", title: "", start: "", end: null }])}>Add a role</button>
    </div>
  </details>;
}

export default function ConnectionImports() {
  const history = useResource<BatchResult[]>("/admin/connection-imports");
  const [entries, setEntries] = useState<Connection[]>([]);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [excluded, setExcluded] = useState(new Set<string>());
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pdfProgress, setPdfProgress] = useState("");
  const [batches, setBatches] = useState<PreparedBatch[]>([]);
  const [includeWithoutHistory, setIncludeWithoutHistory] = useState(false);
  const selected = entries.filter(entry => !excluded.has(entry.linkedinProfileUrl) && (includeWithoutHistory || entry.history.length > 0));
  const historiesPresent = entries.some(entry => entry.history.length);

  const invalid = selected.filter(entry => entry.history.length > 50 || entry.history.some(role => !validRole(role))).length;
  const matches = entries.filter(entry => (entry.name + " " + entry.company).toLowerCase().includes(search.trim().toLowerCase()));
  const batch = batches.find(item => !item.result);

  async function load(file: File) {
    setError("");
    setBusy(true);
    try {
      if (file.size > 10_000_000) throw new Error("Choose a CSV under 10 MB.");
      const parsed = parseConnections(await file.text());
      setEntries(parsed.entries);
      setIncludeWithoutHistory(false);
      setPdfProgress("");
      setSkipped(parsed.skipped);
      setExcluded(new Set());
      setSearch("");
      setPage(0);
      setBatches([]);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  async function attachPdfs(files: File[]) {
    setBusy(true);
    setError("");
    const byName = new Map<string, Connection[]>();
    const attached = new Map<string, ImportRole[]>();
    const unmatched: string[] = [];
    for (const entry of entries) {
      const name = nameKey(entry.name);
      const matches = byName.get(name) ?? [];
      matches.push(entry);
      byName.set(name, matches);
    }
    let processed = 0;
    try {
      for (const file of files) {
        setPdfProgress(`Reading PDF ${++processed} of ${files.length}…`);
        try {
          const { name, history } = await readExperience(file);
          const matches = byName.get(nameKey(name));
          const entry = matches?.length === 1 ? matches[0] : undefined;
          if (!entry || entry.history.length || attached.has(entry.linkedinProfileUrl)) {
            unmatched.push(file.name);
            continue;
          }
          attached.set(entry.linkedinProfileUrl, history);
        } catch {
          unmatched.push(file.name);
        }
      }
      setEntries(current => current.map(entry => ({
        ...entry, history: attached.get(entry.linkedinProfileUrl) ?? entry.history,
      })));
      setPdfProgress(`${attached.size} ${attached.size === 1 ? "PDF matched" : "PDFs matched"}. Check the extracted roles and dates before preparing the import.`);
      if (unmatched.length) setError(`${unmatched.length} skipped: ${unmatched.slice(0, 5).join(", ")}${unmatched.length > 5 ? ", …" : ""}. Attach these individually if needed.`);
    } finally {
      setBusy(false);
    }
  }

  function prepare() {
    setError("");
    try {
      setBatches(partitionConnections(selected).map(entries => ({ id: crypto.randomUUID(), entries })));
    } catch (failure) {
      setError(message(failure));
    }
  }

  async function upload(next: PreparedBatch) {
    setBusy(true);
    setError("");
    try {
      const result = await send<BatchResult>("/admin/connection-imports/" + next.id, "PUT", { entries: next.entries });
      setBatches(current => current.map(item => item.id === next.id ? { ...item, result } : item));
      history.refresh();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  return <div className="mt-6 space-y-5">
    <section className="pilot-card space-y-4">
      <div><h2 className="text-xl font-semibold">Import LinkedIn connections</h2>
        <p className="mt-1 text-sm text-slate-600">Connections.csv lists a company and title for each connection. Upload saved profile PDFs to add roles with employment dates. <a className="pilot-link" href="https://www.linkedin.com/help/learning/answer/a566336/" target="_blank" rel="noreferrer">Get your LinkedIn Connections export</a>.</p>
      </div>
      <label className="block text-sm font-medium">Connections CSV
        <input type="file" accept=".csv,text/csv" className="pilot-field mt-1" disabled={busy || Boolean(batches.length)}
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void load(file); }} />
      </label>
      {skipped.length > 0 && <p role="status" className="text-sm text-slate-600">{skipped.length} skipped CSV {skipped.length === 1 ? "record" : "records"} ({skipped.slice(0, 10).join(", ")}{skipped.length > 10 ? ", …" : ""}). Check profile links and required fields.</p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {entries.length > 0 && !batches.length && <>
        <label className="block text-sm font-medium">Saved profile PDFs <span className="font-normal text-slate-600">Optional</span>
          <input type="file" multiple accept=".pdf,application/pdf" className="pilot-field mt-1" disabled={busy}
            onChange={event => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length) void attachPdfs(files);
            }} />
        </label>
        <p className="text-sm text-slate-600">PDFs are paired by name when there is one matching connection. Attach a PDF to an individual profile to choose the match yourself.</p>
        {pdfProgress && <p role="status" className="text-sm font-medium">{pdfProgress}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold">{selected.length} of {entries.length} profiles in this import</p>
          <label className="text-sm">Filter profiles
            <input value={search} className="pilot-field ml-2 w-auto" type="search" disabled={busy} onChange={event => { setSearch(event.target.value); setPage(0); }} />
          </label>
        </div>
        <ul className="divide-y divide-border rounded-xl border border-border px-4">
          {matches.slice(page * 10, page * 10 + 10).map(entry => <li key={entry.linkedinProfileUrl} className="space-y-2 py-4">
            <label className="flex items-start gap-3 font-semibold">
              <input className="mt-1.5" type="checkbox" checked={!excluded.has(entry.linkedinProfileUrl)} disabled={busy}
                onChange={event => setExcluded(current => {
                  const next = new Set(current);
                  if (event.target.checked) next.delete(entry.linkedinProfileUrl); else next.add(entry.linkedinProfileUrl);
                  return next;
                })} />
              <span>{entry.name}{(entry.title || entry.company) && <span className="block text-sm font-normal text-slate-600">{[entry.title, entry.company].filter(Boolean).join(" · ")}</span>}</span>
            </label>
            <a href={entry.linkedinProfileUrl} target="_blank" rel="noreferrer" className="pilot-link text-sm">Open profile</a>
            <EditExperience entry={entry} busy={busy} setBusy={setBusy} update={history => {
              setEntries(current => current.map(item => item.linkedinProfileUrl === entry.linkedinProfileUrl ? { ...item, history } : item));
            }} />
          </li>)}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">{matches.length ? `${page * 10 + 1}–${Math.min(matches.length, (page + 1) * 10)} of ${matches.length}` : "No matching profiles"}</p>
          <div className="flex gap-2">
            <button className="pilot-button-secondary" disabled={busy || page === 0} onClick={() => setPage(page - 1)}>Previous</button>
            <button className="pilot-button-secondary" disabled={busy || (page + 1) * 10 >= matches.length} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </div>
        <label className="flex items-start gap-2.5 text-sm">
          <input className="mt-1" type="checkbox" checked={includeWithoutHistory} disabled={busy}
            onChange={event => setIncludeWithoutHistory(event.target.checked)} />
          Include profiles without dated work history
        </label>
        {!historiesPresent && !includeWithoutHistory && <p className="text-sm text-slate-600" role="status">
          Upload profile PDFs or add roles to prepare a work history import.
        </p>}
        {invalid > 0 && <p className="text-sm text-red-800" role="status">Check the work history for {invalid} selected {invalid === 1 ? "profile" : "profiles"}.</p>}
        <button className="pilot-button" disabled={!selected.length || busy || invalid > 0} onClick={prepare}>Prepare import</button>
      </>}
      {batches.length > 0 && <div className="space-y-3 border-t border-border pt-4">
        <h3 className="font-semibold">{selected.length} selected profiles · {batches.length} {batches.length === 1 ? "batch" : "batches"}</h3>
        <p className="text-sm text-slate-600">This saves private drafts and adds dated roles to your existing drafts with empty work history. Existing dated roles are kept.</p>
        <ul className="space-y-1 text-sm" aria-live="polite">
          {batches.map(({ id, entries, result }, index) => <li key={id} className="flex items-center gap-2">
            {result && <Check size={16} aria-hidden="true" />}
            Batch {index + 1} · {entries.length} profiles{result ? ` · ${importSummary(result)}` : ""}
          </li>)}
        </ul>
        <div className="flex flex-wrap gap-2">
          {batch && <button className="pilot-button" disabled={busy} onClick={() => void upload(batch)}>
            <FileUp size={18} aria-hidden="true" /> {busy ? "Importing…" : `Import batch ${batches.indexOf(batch) + 1}`}
          </button>}
          <button className="pilot-button-secondary" disabled={busy}
            onClick={() => download("linkedin-profile-import.csv", formatConnections(selected), "text/csv;charset=utf-8")}>
            <Download size={18} aria-hidden="true" /> Download CSV
          </button>
          <button className="pilot-button-secondary" disabled={busy}
            onClick={() => download("linkedin-profile-import.json", JSON.stringify({ batches: batches.map(({ id, entries }) => ({ id, entries })) }, null, 2), "application/json")}>
            Download migration file
          </button>
          <button className="pilot-button-secondary" disabled={busy} onClick={() => { setBatches([]); setError(""); }}>Back to selection</button>
        </div>
      </div>}
    </section>
    <section className="pilot-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Recent imports</h2>
        <button className="pilot-button-secondary" onClick={history.refresh}>Refresh</button>
      </div>
      {history.error && <p role="alert" className="mt-3 text-red-800">{history.error}</p>}
      {!history.data && !history.error && <p role="status" className="mt-3 text-slate-600">Loading imports…</p>}
      {history.data?.length === 0 && <p className="mt-3 text-slate-600">No imports yet.</p>}
      {Boolean(history.data?.length) && <ul className="mt-2 divide-y divide-border">
        {history.data?.map(item => <li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={item.id}>
          <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
          <span>{importSummary(item)}</span>
        </li>)}
      </ul>}
    </section>
  </div>;
}
