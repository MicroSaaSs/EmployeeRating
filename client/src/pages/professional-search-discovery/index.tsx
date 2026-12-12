import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, BriefcaseBusiness, FolderOpen, Search, Star, UserPlus, UsersRound, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useResource, type Colleague } from "../../utils/api";
import ColleagueDrafts from "../ColleagueDrafts";
import { Avatar, EmptyState, PageHeading } from "../../components/ui/Workspace";
import RatePrivateDraftButton from "../../components/RatePrivateDraftButton";
import { linkedInTabUrl } from "../../utils/linkedinTabCapture";

type Directory = {
  professionals: Colleague[];
  hasWorkHistory: boolean;
  hasMore: boolean;
};

export default function ProfessionalSearchDiscovery() {
  const [params, setParams] = useSearchParams();
  const query = params.get("q") || "";
  const linkSearch = /^(?:https?:\/\/|(?:[\w-]+\.)?linkedin\.com\/)/i.test(query.trim());
  const page = Number(params.get("page") ?? "1");
  const [name, setName] = useState(query);
  const nameInput = useRef<HTMLInputElement>(null);
  const importPanel = useRef<HTMLElement>(null);
  const importHeading = useRef<HTMLHeadingElement>(null);
  const [importOpen, setImportOpen] = useState(() => params.get("add") === "1");
  const [importUrl, setImportUrl] = useState("");
  useEffect(() => {
    if (!importOpen) return;
    importHeading.current?.focus({ preventScroll: true });
    importPanel.current?.scrollIntoView({ block: "start" });
  }, [importOpen, importUrl]);
  useEffect(() => setName(query), [query]);
  const directoryQuery = new URLSearchParams({ q: query, page: String(page) });
  const result = useResource<Directory>("/professionals/search?" + directoryQuery);

  function search(event: FormEvent) {
    event.preventDefault();
    show(name.trim(), 1);
  }

  function show(term: string, nextPage: number) {
    const next = new URLSearchParams();
    if (term) next.set("q", term);
    if (nextPage > 1) next.set("page", String(nextPage));
    setParams(next);
  }

  function openImport(term: string) {
    let url = "";
    try { url = linkedInTabUrl(term); } catch { /* The import has its own profile-link field. */ }
    setImportUrl(url); setImportOpen(true);
  }

  return <main className="pilot-main">
    <PageHeading title="Find colleagues" description="Find people you’ve worked with and give them private feedback."
      actions={<>
        <Link to="/colleague-drafts#saved-drafts-heading" className="pilot-button-secondary"><FolderOpen size={17} aria-hidden="true" />Saved drafts</Link>
        <button type="button" className="pilot-button" onClick={() => openImport(name)}><UserPlus size={17} aria-hidden="true" />Add colleague</button>
      </>} />
    <form role="search" aria-label="Colleague directory" className="pilot-card" onSubmit={search}>
      <label htmlFor="colleague-name" className="block text-sm font-semibold">Name or LinkedIn profile link</label>
      <div className="directory-search-fields mt-2">
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute inset-y-0 left-3 my-auto text-slate-500" size={18} aria-hidden="true" />
          <input id="colleague-name" ref={nameInput} className="pilot-field !pl-10 !pr-12" value={name} maxLength={512}
            placeholder="Enter a name or paste a profile link"
            onChange={(event) => setName(event.target.value)} />
          {(name || query) && <button type="button" aria-label="Clear search"
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md text-slate-600 hover:bg-primary-50 hover:text-primary"
            onClick={() => { setName(""); show("", 1); nameInput.current?.focus(); }}>
            <X size={18} aria-hidden="true" />
          </button>}
        </div>
        <button className="pilot-button">Search</button>
      </div>
    </form>
    {importOpen && <section ref={importPanel} className="pilot-card mt-4 scroll-mt-5" aria-labelledby="colleague-tab-import-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="colleague-tab-import-heading" ref={importHeading} tabIndex={-1} className="text-xl font-semibold">Add a colleague</h2>
        <button type="button" className="pilot-button-secondary" onClick={() => { setImportOpen(false); nameInput.current?.focus(); }}>
          <X size={16} aria-hidden="true" /> Close form
        </button>
      </div>
      <ColleagueDrafts key={importUrl} embedded initialUrl={importUrl} />
    </section>}
    {result.data && !result.data.hasWorkHistory && <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-primary-100 bg-primary-50 p-3.5">
      <span className="workspace-icon !bg-white"><BriefcaseBusiness size={18} aria-hidden="true" /></span>
      <p className="min-w-0 flex-1 basis-40 text-sm">Add your work history so we can check who worked with you.</p>
      <Link className="workspace-back !mb-0" to="/work-history">Add work history <ArrowRight size={15} aria-hidden="true" /></Link>
    </div>}
    <section className="mt-6" aria-labelledby="directory-results">
      <h2 id="directory-results" className="text-xl font-semibold">{query ? "Search results" : "Your colleagues"}</h2>
      {query && <p className="mt-1 break-words text-sm text-slate-600">Results for “{query}”</p>}
      {result.error && <div role="alert" className="mt-3 rounded-xl border border-red-200 bg-white p-4 text-red-800">
        <p>{result.error}</p>
        <button type="button" className="pilot-button-secondary mt-2" onClick={result.refresh}>Try again</button>
      </div>}
      {!result.data && !result.error && <p role="status" className="pilot-card mt-3">Loading colleagues…</p>}
      {result.data && !result.data.professionals.length && <div className="pilot-card mt-3">
        <EmptyState icon={query ? Search : UsersRound} title={query ? "No matching colleagues" : "No colleagues to show yet"}
          description={query ? "Check the name or try their LinkedIn profile link. You can add them if they’re new to E-ProRate."
            : "Search for someone by name or LinkedIn link, or add a colleague who hasn’t joined yet."}>
          <button type="button" className="pilot-button-secondary" onClick={() => openImport(linkSearch ? query : "")}>Add a colleague</button>
          {query && <button type="button" className="pilot-button-secondary" onClick={() => {
            setName(""); show("", 1); nameInput.current?.focus();
          }}>Clear search</button>}
        </EmptyState>
      </div>}
      {!!result.data?.professionals.length && <ul className="mt-3 divide-y rounded-2xl border bg-white">
        {result.data.professionals.map((person) => {
          const path = person.privateDraft ? "/colleague-drafts#draft-" + person.id : "/professionals/" + person.id;
          const state = { directorySearch: params.toString() };
          return <li key={person.id} className="directory-person px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-start gap-3">
              <Avatar name={person.name} photoUrl={person.avatarUrl} />
              <div className="min-w-0">
                <Link className="workspace-name-link" to={path} state={state}>{person.name}</Link>
                <div className="mt-1 flex flex-wrap gap-1">
                  {person.privateDraft && <span className="workspace-tag">Your private draft</span>}
                  {person.draft && !person.privateDraft && <span className="workspace-tag">Shared draft</span>}
                  {person.eligible && <span className="workspace-tag" data-tone="positive">Shared work dates</span>}
                </div>
              </div>
            </div>
            <div className="directory-person-action">
            {person.eligible ? (person.privateDraft
              ? <RatePrivateDraftButton id={person.id} name={person.name} directorySearch={state.directorySearch} />
              : <Link className="pilot-button-secondary" to={path + "/rate"} state={state} aria-label={"Rate " + person.name}>
                <Star size={16} aria-hidden="true" />Rate
              </Link>) : <Link className="pilot-button-secondary" to={path} state={state} aria-label={"View " + person.name}>View profile</Link>}
            </div>
          </li>;
        })}
      </ul>}
      {(page > 1 || result.data?.hasMore) && <nav className="mt-4 flex flex-wrap items-center gap-3" aria-label="Directory pages">
        <button type="button" className="pilot-button-secondary" disabled={page <= 1} onClick={() => show(query, page - 1)}>Previous</button>
        <span className="text-sm text-slate-600">Page {page}</span>
        <button type="button" className="pilot-button-secondary" disabled={!result.data?.hasMore} onClick={() => show(query, page + 1)}>Next</button>
      </nav>}
    </section>
  </main>;
}
