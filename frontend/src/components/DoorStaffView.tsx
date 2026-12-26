import React, { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, apiRequest } from "../api/client";
import type { CheckinResponse } from "../types/api";

interface ScanRecord extends CheckinResponse {
  scanned_at: string;
}

type BackendCheckinPayload = Partial<CheckinResponse> & {
  allowed?: boolean;
  outcome?: string;
  reason?: string;
};

declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => {
      detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
    };
  }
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
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
    // Ignore audio errors on restricted devices
  }
}

export const DoorStaffView: React.FC = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const inFlightRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);

  const [code, setCode] = useState("");
  const [eventId, setEventId] = useState("");
  const [autoClearOnAllow, setAutoClearOnAllow] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [verdict, setVerdict] = useState<ScanRecord | null>(null);
  const [history, setHistory] = useState<ScanRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const cameraSupported =
    typeof window !== "undefined" &&
    typeof window.BarcodeDetector === "function" &&
    !!navigator.mediaDevices?.getUserMedia;

  async function verifyCode(rawInput: string) {
    const trimmed = rawInput.replace(/[\r\n]+/g, "").trim();
    if (!trimmed) return;

    // Prevent duplicate request if a scanner/camera emits the same code within 1.2s
    const now = Date.now();
    if (
      lastScanRef.current &&
      lastScanRef.current.code === trimmed &&
      now - lastScanRef.current.at < 1200
    ) {
      return;
    }
    if (inFlightRef.current) return;

    inFlightRef.current = true;
    lastScanRef.current = { code: trimmed, at: now };
    setLoading(true);

    try {
      const body: { code: string; event_id?: number } = { code: trimmed };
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
        ...normalizeVerdict(res, trimmed, 200),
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
          ...normalizeVerdict(payload, trimmed, err.status, err.message),
          scanned_at: new Date().toLocaleTimeString(),
        };
      } else {
        normalized = {
          result: "INVALID",
          ticket_code: trimmed,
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

  // Camera QR loop (when toggled on)
  useEffect(() => {
    if (!cameraActive || !cameraSupported || !window.BarcodeDetector) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    async function startCamera() {
      setCameraError(null);
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const detector = new window.BarcodeDetector!({ formats: ["qr_code"] });

        const tick = async () => {
          if (cancelled) return;
          const video = videoRef.current;
          if (video && video.readyState >= 2 && !inFlightRef.current) {
            try {
              const codes = await detector.detect(video);
              const first = codes[0]?.rawValue?.trim();
              if (first) {
                setCode(first);
                await verifyCode(first);
              }
            } catch {
              // Ignore transient frame decode errors
            }
          }
          rafId = requestAnimationFrame(() => void tick());
        };

        rafId = requestAnimationFrame(() => void tick());
      } catch (err) {
        setCameraError(err instanceof Error ? err.message : "Camera permission denied.");
        setCameraActive(false);
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [cameraActive, cameraSupported]);

  const stats = useMemo(() => {
    const allowed = history.filter((h) => h.result === "ALLOWED").length;
    const duplicates = history.filter((h) => h.result === "ALREADY_USED").length;
    const invalid = history.filter((h) => h.result === "INVALID" || h.result === "CANCELLED").length;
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
            USB scanners, pasted codes, and camera QR reads are deduplicated automatically.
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
          {cameraSupported && (
            <button
              type="button"
              onClick={() => setCameraActive((c) => !c)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                cameraActive
                  ? "bg-rose-600 text-white hover:bg-rose-700"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {cameraActive ? "Stop Camera" : "Use Camera QR"}
            </button>
          )}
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

      {cameraError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {cameraError}
        </div>
      )}

      {cameraActive && (
        <div className="overflow-hidden rounded-3xl border border-slate-900 bg-slate-950 p-3 shadow-md">
          <video
            ref={videoRef}
            playsInline
            muted
            className="mx-auto max-h-72 w-full rounded-2xl object-cover"
          />
          <p className="mt-2 text-center text-xs text-slate-300">
            Point camera at attendee QR code — verifies automatically on detect.
          </p>
        </div>
      )}

      {/* Session KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">Scans</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider text-emerald-700 uppercase">Allowed</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{stats.allowed}</p>
        </div>
        <div className="rounded-2xl border border-amber-100 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider text-amber-700 uppercase">Duplicates</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{stats.duplicates}</p>
        </div>
        <div className="rounded-2xl border border-rose-100 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider text-rose-700 uppercase">Denied</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{stats.invalid}</p>
        </div>
      </section>

      {/* Scanner Card */}
      <form
        onSubmit={(e) => void handleVerify(e)}
        className="space-y-4 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs"
      >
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
                  setCode(pasted);
                  void verifyCode(pasted);
                }
              }}
              placeholder="Scan QR/barcode or paste ticket token"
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