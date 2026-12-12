import { useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, UsersRound } from "lucide-react";
import { Link } from "react-router-dom";

export function Brand({ to = "/dashboard-home" }: { to?: string }) {
  return <Link to={to} className="workspace-brand">
    <span className="workspace-brand-icon"><UsersRound size={19} aria-hidden="true" /></span>
    <span>E-ProRate</span>
  </Link>;
}

export function PageHeading({ title, description, actions, leading }: {
  title: string; description?: string; actions?: ReactNode; leading?: ReactNode;
}) {
  return <header className="page-heading">
    <div className="page-heading-content">
      {leading}
      <div className="min-w-0">
        <h1 className="pilot-title">{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
    </div>
    {actions && <div className="page-actions">{actions}</div>}
  </header>;
}

export function EmptyState({ icon: Icon, title, description, children }: {
  icon: LucideIcon; title: string; description?: string; children?: ReactNode;
}) {
  return <div className="workspace-empty">
    <span className="workspace-icon"><Icon size={22} aria-hidden="true" /></span>
    <h2 className="text-lg font-semibold">{title}</h2>
    {description && <p className="text-sm text-slate-600">{description}</p>}
    {children && <div className="flex flex-wrap justify-center gap-2">{children}</div>}
  </div>;
}

export function Avatar({ name, photoUrl, large = false }: { name: string; photoUrl?: string | null; large?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase();
  return <span className="workspace-avatar" data-size={large ? "large" : undefined} aria-hidden="true">
    {initials || "?"}
    {photoUrl && photoUrl !== failedUrl && <img key={photoUrl} src={photoUrl} alt="" loading="lazy" decoding="async"
      referrerPolicy="no-referrer" onError={() => setFailedUrl(photoUrl)} />}
  </span>;
}

export function BackLink({ to, children, state }: { to: string; children: ReactNode; state?: unknown }) {
  return <Link className="workspace-back" to={to} state={state}><ArrowLeft size={16} aria-hidden="true" />{children}</Link>;
}
