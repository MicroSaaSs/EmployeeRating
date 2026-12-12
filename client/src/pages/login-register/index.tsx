import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, BriefcaseBusiness, Linkedin, LockKeyhole, UsersRound } from "lucide-react";
import { Brand } from "../../components/ui/Workspace";
import { useAuth } from "../../providers/AuthProvider";
import { message, send, supportEmail } from "../../utils/api";

function PublicHeader() {
  return <header className="mx-auto flex max-w-6xl items-center px-5 py-5 sm:px-8"><Brand to="/" /></header>;
}

export default function LoginRegister() {
  const { session } = useAuth();
  const location = useLocation();
  const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
  const callbackError = new URLSearchParams(location.search).get("error");
  const callbackMessage = callbackError === "suspended"
    ? "Your E-ProRate account is suspended."
    : callbackError === "invite" ? "This invitation could not be applied. You can still continue with LinkedIn."
    : "Sign-in could not be completed. Please try again.";
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function signIn() {
    setPending(true);
    setError("");
    try {
      const { url } = await send<{ url: string }>("/auth/linkedin/start", "POST", invite ? { invite } : {});
      window.location.assign(url);
    } catch (failure) {
      setError(message(failure));
      setPending(false);
    }
  }

  return (
    <div className="min-h-screen">
      <PublicHeader />
      <main className="mx-auto grid max-w-6xl items-center gap-5 px-4 pb-12 pt-4 sm:px-8 sm:pt-9 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="workspace-hero !p-6 sm:!p-9 lg:!p-10" aria-labelledby="welcome-title">
          <h1 id="welcome-title" className="max-w-xl text-4xl font-bold leading-tight tracking-tight lg:text-5xl">Private feedback from people you worked with</h1>
          <ul className="mt-6 grid max-w-md gap-3 border-t border-white/25 pt-5 text-sm sm:text-base">
            {[
              { icon: BriefcaseBusiness, label: "Add or import your work history." },
              { icon: UsersRound, label: "Find colleagues with shared work dates." },
              { icon: LockKeyhole, label: "Give feedback privately, with your name or anonymously." },
            ].map(({ icon: Icon, label }) => <li key={label} className="flex items-start gap-3 text-primary-50">
              <Icon size={19} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{label}</span>
            </li>)}
          </ul>
        </section>
        <section className="pilot-card sm:!p-7" aria-labelledby="login-title">
          <h2 id="login-title" className="text-2xl font-bold tracking-tight">{invite ? "Accept your invitation" : session ? "Welcome back" : "Sign in or create an account"}</h2>
          <p className="mt-2 text-sm text-slate-600">
            {invite ? "Continue with LinkedIn to link this invitation to your account."
              : session ? "Your E-ProRate account is ready to use." : "Use your LinkedIn account to get started."}
          </p>
          {session && !invite ? (
            <Link className="pilot-button mt-5 w-full" to="/dashboard-home">Open your dashboard <ArrowRight size={17} aria-hidden="true" /></Link>
          ) : (
            <button type="button" className="pilot-button mt-5 w-full" disabled={pending} onClick={signIn}>
              <Linkedin aria-hidden="true" size={18} /> {pending ? "Opening LinkedIn…" : "Continue with LinkedIn"}
            </button>
          )}
          {invite && <Link className="pilot-link mt-3 inline-block text-sm" to="/login-register">Continue without invitation</Link>}
          {(error || callbackError) && <p role="alert" className="mt-3 text-sm text-red-800">
            {error || callbackMessage}
          </p>}
          <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t pt-4 text-sm">
            <Link className="pilot-link" to="/terms">Community rules</Link>
            <Link className="pilot-link" to="/privacy">Privacy notice</Link>
          </div>
        </section>
      </main>
    </div>
  );
}

export function PilotPolicy({ privacy = false }: { privacy?: boolean }) {
  const { session } = useAuth();
  return <><PublicHeader /><main className="pilot-main max-w-3xl">
    <h1 className="pilot-title">{privacy ? "Privacy notice" : "Community rules"}</h1>
    <div className="pilot-card mt-6 space-y-4 leading-relaxed">
      {privacy ? <>
        <p>We use your LinkedIn account identifier to sign you in. We use your display name and profile photo, when LinkedIn provides one, in your account and where your name appears to colleagues. If you accept an invitation, we record that it was used by your account. E-ProRate uses the work dates you save to find colleagues who worked at the same company at the same time. Those colleagues can find your profile and give you private feedback. Your saved employment dates stay private.</p>
        <p>Members can add and update a shared draft using a public LinkedIn profile link. Signed-in members can find shared drafts and view their draft roles. Your previously saved private drafts are searchable only by you. You can leave feedback from a private draft when your work dates overlap.</p>
        <p>Ratings are private to the author and recipient. Feedback for a shared draft becomes available to the colleague who verifies ownership. Anonymous mode hides your name from the recipient. Authorized administrators can review reported feedback, authorship, and the recorded date overlap.</p>
        <p>Administrators can see aggregate activity, including how often received ratings are opened and how long report decisions take.</p>
        <p>Support messages are linked to your account so administrators can respond. {session
          ? <Link className="pilot-link" to="/support">Contact support</Link>
          : "Contact E-ProRate support"} to request access to or removal of your account data.</p>
      </> : <>
        <p>Enter work history accurately. Use public professional information for shared drafts. Keep ratings relevant to your time working together and base feedback on your own experience.</p>
        <p>Use the report action for harassment, impersonation, or sensitive personal information. An operator can hide a rating while handling a report.</p>
        <p>Administrators can suspend accounts. Contact E-ProRate support if you believe your account was suspended in error.</p>
      </>}
      {supportEmail && <p>For support, email <a className="pilot-link" href={"mailto:" + supportEmail}>{supportEmail}</a>.</p>}
      <Link className="pilot-link" to="/">Back to E-ProRate</Link>
    </div>
  </main></>;
}
