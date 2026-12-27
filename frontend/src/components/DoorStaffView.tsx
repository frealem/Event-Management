import React, { useMemo, useRef, useState } from "react";
import { ApiError, apiRequest } from "../api/client";
import type { CheckinResponse } from "../types/api";
import { QrScanner } from "./QrScanner";

interface ScanRecord extends CheckinResponse {
  scanned_at: string;
}

type BackendCheckinPayload = Partial<CheckinResponse> & {
  allowed?: boolean;
  outcome?: string;
  reason?: string;
};

function extractToken(raw: string): string {
  const cleaned = raw.replace(/[\r\n]+/g, "").trim();
  // Support URLs or prefixed payloads like TICKETGATE:1:<token>
  const prefixMatch = cleaned.match(/^(?:TICKETGATE:\d+:)?(.+)$/i);
  const candidate = prefixMatch ? prefixMatch[1] : cleaned;
  const queryToken = candidate.match(/[?&](?:code|token)=([^&]+)/i);
  return decodeURIComponent(queryToken ? queryToken[1] : candidate).trim();
}

function normalizeVerdict(
  raw: BackendCheckinPayload,
  fallbackCode: string,
  status?: number,
  fallbackDetail?: string
): CheckinResponse {
  const result =
    raw.result ??
    (raw.allowed === true
      ? "ALLOWED"
      : raw.outcome === "ALREADY_USED" || status === 409
        ? "ALREADY_USED"
        : raw.outcome === "CANCELLED"
          ? "CANCELLED"
          : "INVALID");

  return {
    result,
    ticket_code: raw.ticket_code ?? fallbackCode,
    checked_in_at: raw.checked_in_at,
    detail: raw.detail ?? raw.reason ?? fallbackDetail,
  };
}

function playBeep(kind: "ALLOWED" | "DENIED") {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === "ALLOWED" ? "sine" : "sawtooth";
    osc.frequency.value = kind === "ALLOWED" ? 880 : 220;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (kind === "ALLOWED" ? 0.12 : 0.25));
    setTimeout(() => void ctx.close(), 350);
  } catch {
    // Ignore audio restrictions
  }
}

export const DoorStaffView: React.FC = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  const inFlightRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);

  const [code, setCode] = useState("");
  const [eventId, setEventId] = useState("");
  const [autoClearOnAllow, setAutoClearOnAllow] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [verdict, setVerdict] = useState<ScanRecord | null>(null);
  const [history, setHistory] = useState<ScanRecord[]>([]);
  const [loading, setLoading] = useState(false);

  async function verifyCode(rawInput: string) {
    const token = extractToken(rawInput);
    if (!token) return;

    const now = Date.now();
    if (
      lastScanRef.current &&
      lastScanRef.current.code === token &&
      now - lastScanRef.current.at < 1500
    ) {
      return;
    }
    if (inFlightRef.current) return;

    inFlightRef.current = true;
    lastScanRef.current = { code: token, at: now };
    setCode(token);
    setLoading(true);

    try {
      const body: { code: string; event_id?: number } = { code: token };
      if (eventId.trim()) {
        const parsed = Number.parseInt(eventId.trim(), 10);
        if (Number.isFinite(parsed)) body.event_id = parsed;
      }

      const res = await apiRequest<BackendCheckinPayload>("/checkin/", {
        method: "POST",
        auth: true,
        body,
      });

      const normalized: ScanRecord = {
        ...normalizeVerdict(res, token, 200),
        scanned_at: new Date().toLocaleTimeString(),
      };
      setVerdict(normalized);
      setHistory((prev) => [normalized, ...prev.slice(0, 24)]);
      if (soundEnabled) playBeep(normalized.result === "ALLOWED" ? "ALLOWED" : "DENIED");
      if (autoClearOnAllow && normalized.result === "ALLOWED") {
        setCode("");
      }
    } catch (err) {
      let normalized: ScanRecord;
      if (err instanceof ApiError) {
        const payload = (err.payload ?? {}) as BackendCheckinPayload;
        normalized = {
          ...normalizeVerdict(payload, token, err.status, err.message),
          scanned_at: new Date().toLocaleTimeString(),
        };
      } else {
        normalized = {
          result: "INVALID",
          ticket_code: token,
          detail: "Network error — could not reach gate server.",
          scanned_at: new Date().toLocaleTimeString(),
        };
      }
      setVerdict(normalized);
      setHistory((prev) => [normalized, ...prev.slice(0, 24)]);
      if (soundEnabled) playBeep("DENIED");
    } finally {
      inFlightRef.current = false;
      setLoading(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    await verifyCode(code);
  }

  const stats = useMemo(() => {
    const allowed = history.filter((h) => h.result === "ALLOWED").length;
    const duplicates = history.filter((h) => h.result === "ALREADY_USED").length;
    const invalid = history.filter(
      (h) => h.result === "INVALID" || h.result === "CANCELLED"
    ).length;
    return { total: history.length, allowed, duplicates, invalid };
  }, [history]);

  const verdictTheme =
    verdict?.result === "ALLOWED"
      ? {
          box: "border-emerald-300 bg-emerald-50 text-emerald-950",
          badge: "bg-emerald-600 text-white",
          label: "Entry Granted",
        }
      : verdict?.result === "ALREADY_USED"
        ? {
            box: "border-amber-300 bg-amber-50 text-amber-950",
            badge: "bg-amber-500 text-white",
            label: "Duplicate Scan Blocked",
          }
        : {
            box: "border-rose-300 bg-rose-50 text-rose-950",
            badge: "bg-rose-600 text-white",
            label: "Entry Denied",
          };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
            Door Operations
          </span>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Gate Scanner & Check-In
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Scan QR codes with your phone/webcam camera, upload a photo, or use a USB scanner.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Sound: {soundEnabled ? "On" : "Off"}
          </button>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                setVerdict(null);
                inputRef.current?.focus();
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              Clear Log
            </button>
          )}
        </div>
      </div>

      {/* Session KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">Scans</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider text-emerald-700 uppercase">
            Allowed
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{stats.allowed}</p>
        </div>
        <div className="rounded-2xl border border-amber-100 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider text-amber-700 uppercase">
            Duplicates
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{stats.duplicates}</p>
        </div>
        <div className="rounded-2xl border border-rose-100 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider text-rose-700 uppercase">
            Denied
          </p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{stats.invalid}</p>
        </div>
      </section>

      {/* Camera QR + Manual Input */}
      <section className="space-y-5 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs">
        <QrScanner paused={loading} onScan={(decoded) => void verifyCode(decoded)} />

        <form onSubmit={(e) => void handleVerify(e)} className="space-y-4 border-t border-slate-100 pt-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-3">
              <label
                htmlFor="ticket-code"
                className="block text-xs font-semibold tracking-wide text-slate-600 uppercase"
              >
                Ticket Token / Code
              </label>
              <input
                ref={inputRef}
                id="ticket-code"
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData("text").trim();
                  if (pasted) {
                    e.preventDefault();
                    void verifyCode(pasted);
                  }
                }}
                placeholder="USB scanner input or paste token"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 font-mono text-sm text-slate-900 transition focus:border-indigo-600 focus:bg-white focus:ring-2 focus:ring-indigo-600/15 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="event-id"
                className="block text-xs font-semibold tracking-wide text-slate-600 uppercase"
              >
                Event ID
              </label>
              <input
                id="event-id"
                value={eventId}
                onChange={(e) => setEventId(e.target.value)}
                placeholder="Optional"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 text-sm text-slate-900 transition focus:border-indigo-600 focus:bg-white focus:ring-2 focus:ring-indigo-600/15 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={autoClearOnAllow}
                onChange={(e) => setAutoClearOnAllow(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
              />
              Clear input automatically after ALLOWED scan
            </label>

            <button
              type="submit"
              disabled={loading || !code.trim()}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {loading ? "Verifying ticket..." : "Verify & Check In"}
            </button>
          </div>
        </form>
      </section>

      {/* Gate Verdict Banner */}
      {verdict && (
        <section className={`rounded-3xl border-2 p-6 shadow-xs ${verdictTheme.box}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-widest uppercase opacity-75">
              Gate Verdict • {verdictTheme.label}
            </span>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${verdictTheme.badge}`}>
              {verdict.result}
            </span>
          </div>

          <div className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
            {verdict.result}
          </div>

          <div className="mt-3 inline-block max-w-full rounded-lg bg-white/70 px-3 py-1.5 font-mono text-xs break-all text-slate-800">
            {verdict.ticket_code}
          </div>

          {verdict.detail && <p className="mt-3 text-sm font-medium">{verdict.detail}</p>}

          {verdict.checked_in_at && (
            <p className="mt-2 text-xs opacity-80">
              Checked in at: {new Date(verdict.checked_in_at).toLocaleString()}
            </p>
          )}
        </section>
      )}

      {/* Recent Scan Log */}
      {history.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              Recent Scans ({history.length})
            </h2>
          </div>
          <ul className="divide-y divide-slate-100">
            {history.map((item, idx) => {
              const pill =
                item.result === "ALLOWED"
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : item.result === "ALREADY_USED"
                    ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                    : "bg-rose-50 text-rose-700 ring-1 ring-rose-200";
              return (
                <li
                  key={`${item.ticket_code}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-xs font-medium text-slate-800">
                      {item.ticket_code}
                    </p>
                    <p className="text-[11px] text-slate-400">{item.scanned_at}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${pill}`}>
                    {item.result}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
};