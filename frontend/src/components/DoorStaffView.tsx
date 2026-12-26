// src/components/DoorStaffView.tsx
import React, { useState } from "react";
import { ApiError, apiRequest } from "../api/client";
import { useAuth } from "../auth/authContext";
import type { CheckinResponse } from "../types/api";

export const DoorStaffView: React.FC = () => {
  const { accessToken } = useAuth();
  const [code, setCode] = useState("");
  const [verdict, setVerdict] = useState<CheckinResponse | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) return;
    setLoading(true);
    try {
      const res = await apiRequest<CheckinResponse>("/checkin/", {
        method: "POST",
        token: accessToken,
        body: { code: trimmed },
      });
      setVerdict(res);
    } catch (err) {
      if (err instanceof ApiError) {
        const payload = (err.payload ?? {}) as Partial<CheckinResponse>;
        setVerdict({
          result: payload.result ?? (err.status === 409 ? "ALREADY_USED" : "INVALID"),
          ticket_code: trimmed,
          detail: err.message,
        });
      } else {
        setVerdict({ result: "INVALID", ticket_code: trimmed, detail: "Network error" });
      }
    } finally {
      setLoading(false);
    }
  }

  const allowed = verdict?.result === "ALLOWED";

  return (
    <section style={{ maxWidth: 480, display: "grid", gap: 16 }}>
      <form onSubmit={handleVerify} style={{ display: "flex", gap: 8 }}>
        <input
          placeholder="Scan or paste ticket code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          style={{ flex: 1, padding: 8 }}
          autoFocus
        />
        <button type="submit" disabled={loading}>
          {loading ? "Checking..." : "Verify Entry"}
        </button>
      </form>

      {verdict && (
        <div
          style={{
            padding: 16,
            borderRadius: 6,
            background: allowed ? "#dcfce7" : "#fee2e2",
            color: allowed ? "#14532d" : "#7f1d1d",
            border: `1px solid ${allowed ? "#16a34a" : "#dc2626"}`,
          }}
        >
          <div style={{ fontSize: 20, fontWeight: 700 }}>{verdict.result}</div>
          <div>Ticket: {verdict.ticket_code}</div>
          {verdict.detail && <div>{verdict.detail}</div>}
        </div>
      )}
    </section>
  );
};