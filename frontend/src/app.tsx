// src/App.tsx
import React, { useState } from "react";
import { AuthProvider, useAuth } from "./auth/authContext";
import { LoginForm } from "./components/LoginForm";
import { OrganizerView } from "./components/OrganizerView";
import { AttendeeView } from "./components/AttendeeView";
import { DoorStaffView } from "./components/DoorStaffView";
import type { UserRole } from "./types/api";

const Shell: React.FC = () => {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState<UserRole | null>(null);

  if (!user) return <LoginForm />;

  const activeTab: UserRole = tab ?? user.role;

  return (
    <main
      style={{
        maxWidth: 960,
        margin: "24px auto",
        padding: "0 16px",
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <div>
          <strong>Event Ticketing</strong> — {user.email} ({user.role})
        </div>
        <button onClick={logout}>Sign Out</button>
      </header>

      <nav style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {(["ATTENDEE", "ORGANIZER", "DOOR_STAFF"] as UserRole[]).map((role) => (
          <button
            key={role}
            onClick={() => setTab(role)}
            style={{ fontWeight: activeTab === role ? 700 : 400 }}
          >
            {role.replace("_", " ")}
          </button>
        ))}
      </nav>

      {activeTab === "ORGANIZER" && <OrganizerView />}
      {activeTab === "ATTENDEE" && <AttendeeView />}
      {activeTab === "DOOR_STAFF" && <DoorStaffView />}
    </main>
  );
};

export const App: React.FC = () => (
  <AuthProvider>
    <Shell />
  </AuthProvider>
);

export default App;