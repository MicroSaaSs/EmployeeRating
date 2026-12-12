import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { BriefcaseBusiness, LayoutDashboard, LifeBuoy, LogOut, Settings, ShieldCheck, Star, UsersRound } from "lucide-react";
import { useAuth } from "../../providers/AuthProvider";
import { message } from "../../utils/api";
import { Avatar, Brand } from "./Workspace";

const links = [
  { to: "/dashboard-home", name: "Dashboard", icon: LayoutDashboard },
  { to: "/work-history", name: "Work history", icon: BriefcaseBusiness },
  { to: "/professional-search-discovery", name: "Colleagues", icon: UsersRound },
  { to: "/my-ratings-dashboard", name: "My ratings", icon: Star },
];

export default function Header() {
  const { session, logout } = useAuth();
  const { pathname } = useLocation();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const accountName = session?.user.name ?? "";
  const isColleaguePage = pathname.startsWith("/professionals/") || pathname === "/colleague-drafts";

  async function signOut() {
    setError("");
    setPending(true);
    try {
      await logout();
    } catch (failure) {
      setError(message(failure));
      setPending(false);
    }
  }

  return <header className="workspace-sidebar">
    <div className="workspace-identity"><Brand /></div>
    <nav aria-label="Main navigation" className="workspace-navigation">
      {links.map(({ to, name, icon: Icon }) => {
        const label = <><Icon size={19} aria-hidden="true" /><span>{name}</span></>;
        return name === "Colleagues" && isColleaguePage
          ? <Link key={to} to={to} className="workspace-nav-link" aria-current="location">{label}</Link>
          : <NavLink key={to} to={to} className="workspace-nav-link">{label}</NavLink>;
      })}
    </nav>
    <nav aria-label="Support and administration" className="workspace-utilities">
      {session?.user.role === "operator" && <>
        <NavLink to="/moderation" className="workspace-nav-link"><ShieldCheck size={18} aria-hidden="true" /><span>Moderation</span></NavLink>
        <NavLink to="/administration" className="workspace-nav-link"><Settings size={18} aria-hidden="true" /><span>Administration</span></NavLink>
      </>}
      <NavLink to="/support" className="workspace-nav-link"><LifeBuoy size={18} aria-hidden="true" /><span>Support</span></NavLink>
    </nav>
    <div className="workspace-account">
      <Avatar name={accountName} photoUrl={session?.user.avatarUrl} />
      <span className="workspace-account-name">{accountName}</span>
      <button type="button" className="workspace-signout" title="Sign out" aria-label="Sign out" onClick={signOut} disabled={pending}>
        <LogOut size={18} aria-hidden="true" />
      </button>
    </div>
    {error && <p className="workspace-sidebar-error text-sm" role="alert">{error}</p>}
  </header>;
}
