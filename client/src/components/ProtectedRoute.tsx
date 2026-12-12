import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useEffect, useRef } from "react";
import { useAuth } from "../providers/AuthProvider";
import Header from "./ui/Header";

function WorkspaceLayout() {
  const { pathname, hash } = useLocation();
  const content = useRef<HTMLDivElement>(null);
  const previousPath = useRef(pathname);

  useEffect(() => {
    const changed = previousPath.current !== pathname;
    previousPath.current = pathname;
    if (changed && !hash) content.current?.focus({ preventScroll: true });
  }, [pathname, hash]);

  return <div className="workspace-shell">
    <a href="#workspace-content" className="workspace-skip" onClick={event => {
      event.preventDefault();
      content.current?.focus();
    }}>Skip to content</a>
    <Header />
    <div id="workspace-content" ref={content} className="workspace-content" tabIndex={-1}><Outlet /></div>
  </div>;
}

export default function ProtectedRoute() {
  const { session, isLoading, error } = useAuth();

  if (isLoading) return <p className="pilot-main" role="status">Checking your session…</p>;
  if (error) return <p className="pilot-main" role="alert">Could not check your session. Refresh to try again.</p>;
  if (!session) return <Navigate to="/login-register" replace />;
  return <WorkspaceLayout />;
}
