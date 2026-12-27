import { Html5Qrcode } from "html5-qrcode";
import { useEffect, useRef, useState } from "react";

interface QrScannerProps {
  onScan: (decodedText: string) => void;
  paused?: boolean;
}

export function QrScanner({ onScan, paused = false }: QrScannerProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const pausedRef = useRef(paused);
  const onScanRef = useRef(onScan);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(false);

  pausedRef.current = paused;
  onScanRef.current = onScan;

  useEffect(() => {
    return () => {
      const s = scannerRef.current;
      if (s?.isScanning) {
        void s
          .stop()
          .then(() => s.clear())
          .catch(() => {});
      }
    };
  }, []);

  async function startCamera() {
    setError(null);
    try {
      const scanner = new Html5Qrcode("tg-qr-reader");
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          if (pausedRef.current) return;
          onScanRef.current(decodedText.trim());
        },
        () => {
          // Ignore per-frame empty detections
        }
      );
      setActive(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start camera.");
      setActive(false);
    }
  }

  async function stopCamera() {
    const s = scannerRef.current;
    if (s?.isScanning) {
      await s
        .stop()
        .then(() => s.clear())
        .catch(() => {});
    }
    setActive(false);
  }

  async function handleFileScan(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const scanner = scannerRef.current ?? new Html5Qrcode("tg-qr-reader");
      scannerRef.current = scanner;
      const decoded = await scanner.scanFile(file, true);
      if (decoded.trim()) {
        onScanRef.current(decoded.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No QR code found in image.");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {!active ? (
          <button
            type="button"
            onClick={() => void startCamera()}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-600"
          >
            Start Camera Scanner
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void stopCamera()}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700"
          >
            Stop Camera
          </button>
        )}

        <label className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
          Upload QR Photo
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              void handleFileScan(file);
            }}
          />
        </label>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      <div
        id="tg-qr-reader"
        className={`overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 ${
          active ? "min-h-[240px]" : "hidden"
        }`}
      />
    </div>
  );
}