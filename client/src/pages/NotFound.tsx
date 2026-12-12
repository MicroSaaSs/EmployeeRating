import { ArrowRight, SearchX } from "lucide-react";
import { Link } from "react-router-dom";
import { Brand } from "../components/ui/Workspace";

export default function NotFound() {
  return <div className="mx-auto max-w-6xl px-4 py-5 sm:px-8">
    <header><Brand to="/" /></header>
    <main className="pilot-card mx-auto mt-12 max-w-lg text-center">
      <span className="workspace-icon"><SearchX size={22} aria-hidden="true" /></span>
      <h1 className="pilot-title mt-3">Page not found</h1>
      <p className="mt-2 text-slate-600">Check the address or return to your dashboard.</p>
      <Link className="pilot-button mt-5" to="/dashboard-home">Go to dashboard <ArrowRight size={17} aria-hidden="true" /></Link>
    </main>
  </div>;
}
