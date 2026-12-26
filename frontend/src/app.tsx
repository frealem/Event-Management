import React, { useState } from "react";
import { AuthProvider, useAuth } from "./auth/authContext";
import { LandingPage } from "./components/LandingPage";
import { AuthForm } from "./components/AuthForm";
import { OrganizerView } from "./components/OrganizerView";
import { AttendeeView } from "./components/AttendeeView";
import { DoorStaffView } from "./components/DoorStaffView";

const Shell: React.FC = () => {
  const { user, logout } = useAuth();
  const [authView, setAuthView] = useState<{
    open: boolean;
    mode: "login" | "signup";
    role: "ATTENDEE" | "ORGANIZER";
  }>({ open: false, mode: "login", role: "ATTENDEE" });

  function openAuth(mode: "login" | "signup", presetRole: "ATTENDEE" | "ORGANIZER" = "ATTENDEE") {
    setAuthView({ open: true, mode, role: presetRole });
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5">
          <button
            type="button"
            onClick={() => setAuthView((prev) => ({ ...prev, open: false }))}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="rounded-lg bg-indigo-600 px-2.5 py-1 text-sm font-bold text-white">
              TG
            </span>
            <span className="text-base font-bold tracking-tight text-slate-900">TicketGate</span>
          </button>

          {user ? (
            <div className="flex items-center gap-3">
              <div className="hidden text-right sm:block">
                <div className="text-xs font-semibold text-slate-900">{user.email}</div>
                <span className="inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700">
                  {user.role.replace("_", " ")}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  logout();
                  setAuthView({ open: false, mode: "login", role: "ATTENDEE" });
                }}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
              >
                Logout
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openAuth("login")}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => openAuth("signup", "ATTENDEE")}
                className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 transition"
              >
                Sign Up
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        {!user ? (
          authView.open ? (
            <AuthForm
              initialMode={authView.mode}
              initialRole={authView.role}
              onBack={() => setAuthView((prev) => ({ ...prev, open: false }))}
              onSuccess={() => setAuthView((prev) => ({ ...prev, open: false }))}
            />
          ) : (
            <LandingPage onOpenAuth={openAuth} />
          )
        ) : user.role === "ORGANIZER" ? (
          <OrganizerView />
        ) : user.role === "DOOR_STAFF" ? (
          <DoorStaffView />
        ) : (
          <AttendeeView />
        )}
      </main>
    </div>
  );
};

export const App: React.FC = () => (
  <AuthProvider>
    <Shell />
  </AuthProvider>
);

export default App;