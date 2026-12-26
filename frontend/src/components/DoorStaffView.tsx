import React, { useState } from "react";
import { ApiError, apiRequest } from "../api/client";
import type { CheckinResponse } from "../types/api";

export const DoorStaffView: React.FC = () => {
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
        auth: true,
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
    <div className="mx-auto max-w-xl space-y-6">
      <form onSubmit={handleVerify} className="flex gap-2">
        <input
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Scan or paste ticket token"
          className="flex-1 border border-black bg-white px-3 py-2.5 font-mono text-sm focus:outline-2 focus:outline-black"
        />
        <button
          type="submit"
          disabled={loading}
          className="border border-black bg-black px-5 py-2.5 text-sm font-semibold text-white hover:bg-white hover:text-black disabled:opacity-50 transition-colors"
        >
          {loading ? "Verifying..." : "Verify"}
        </button>
      </form>

      {verdict && (
        <div
          className={`border-2 p-6 ${
            allowed
              ? "border-black bg-black text-white"
              : "border-black bg-neutral-100 text-black"
          }`}
        >
          <div className="text-xs font-bold uppercase tracking-widest opacity-80">
            Gate Verdict
          </div>
          <div className="mt-1 text-3xl font-black tracking-tight">{verdict.result}</div>
          <div className="mt-2 break-all font-mono text-xs">{verdict.ticket_code}</div>
          {verdict.detail && <div className="mt-2 text-sm">{verdict.detail}</div>}
        </div>
      )}
    </div>
  );
};