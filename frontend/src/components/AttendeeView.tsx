import { useEffect, useState } from "react";
import { apiRequest, createIdempotencyKey } from "../api/client";
import type { CheckoutResponse, EventItem, Ticket } from "../types/api";

export function AttendeeView() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [simulatePayment, setSimulatePayment] = useState<"SUCCEED" | "FAIL">("SUCCEED");
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(true);
  const [busyEventId, setBusyEventId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    const errors: string[] = [];

    try {
      const evData = await apiRequest<EventItem[]>("/events/", { auth: false });
      setEvents(evData.filter((ev) => ev.is_published));
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "Failed to load events.");
    }

    try {
      const tData = await apiRequest<Ticket[]>("/tickets/mine/", { auth: true });
      setTickets(tData);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "Failed to load ticket wallet.");
    } finally {
      if (errors.length) setError(errors.join(" • "));
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleCheckout(eventId: number) {
    setBusyEventId(eventId);
    setError(null);
    setNotice(null);
    const qty = quantities[eventId] ?? 1;

    try {
      const res = await apiRequest<CheckoutResponse>(`/events/${eventId}/checkout/`, {
        method: "POST",
        auth: true,
        idempotencyKey: createIdempotencyKey(),
        body: {
          quantity: qty,
          simulate_payment: simulatePayment,
        },
      });
      setNotice(
        res.detail ??
          `Order #${res.order_id} (${res.status}) — issued ${res.tickets.length} ticket(s).`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed.");
    } finally {
      setBusyEventId(null);
    }
  }

  const readyTickets = tickets.filter((t) => t.status === "ISSUED").length;

  return (
    <div className="space-y-8">
      {/* KPI Strip */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Published Events
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{events.length}</p>
          <p className="mt-1 text-xs text-slate-500">Live & open for booking</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Wallet Tickets
          </p>
          <p className="mt-2 text-3xl font-bold text-indigo-600">{tickets.length}</p>
          <p className="mt-1 text-xs text-emerald-600">{readyTickets} ISSUED for door scan</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Used Tickets
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {tickets.filter((t) => t.status === "USED").length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Verified at entrance</p>
        </div>
      </section>

      {/* Checkout Sandbox */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/80 via-white to-slate-50 p-5 shadow-xs sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
            Checkout Sandbox
          </span>
          <p className="mt-1.5 text-sm text-slate-600">
            Toggle simulated payment outcome to confirm failed charges never leak capacity.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label
            htmlFor="sim-payment"
            className="text-xs font-semibold tracking-wide text-slate-600 uppercase"
          >
            Simulate Payment
          </label>
          <select
            id="sim-payment"
            value={simulatePayment}
            onChange={(e) => setSimulatePayment(e.target.value as "SUCCEED" | "FAIL")}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
          >
            <option value="SUCCEED">SUCCEED</option>
            <option value="FAIL">FAIL</option>
          </select>
        </div>
      </section>

      {/* Alerts */}
      {error && (
        <div className="flex items-start justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="shrink-0 font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {/* Published Events */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight text-slate-900">Published Events</h2>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
              />
            ))}
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No published events available right now.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {events.map((ev) => {
              const remaining = Math.max(0, ev.capacity - ev.tickets_sold);
              const soldOut = remaining <= 0;
              const qty = quantities[ev.id] ?? 1;

              return (
                <article
                  key={ev.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition hover:border-indigo-200 hover:shadow-md"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-base font-bold text-slate-900">{ev.title}</h3>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          soldOut
                            ? "bg-rose-100 text-rose-700"
                            : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        {soldOut ? "Sold Out" : `${remaining} left`}
                      </span>
                    </div>
                    <p className="mt-3 text-xs text-slate-500">
                      Starts: {new Date(ev.starts_at).toLocaleString()}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <div className="text-sm font-bold text-slate-900">
                      ${(ev.price_cents / 100).toFixed(2)}{" "}
                      <span className="text-xs font-normal text-slate-500">/ ticket</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, remaining)}
                        value={qty}
                        disabled={soldOut}
                        onChange={(e) =>
                          setQuantities((prev) => ({
                            ...prev,
                            [ev.id]: Math.max(1, Number(e.target.value) || 1),
                          }))
                        }
                        className="w-16 rounded-xl border border-slate-300 px-2.5 py-1.5 text-center text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={soldOut || busyEventId === ev.id}
                        onClick={() => void handleCheckout(ev.id)}
                        className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        {busyEventId === ev.id ? "Processing..." : "Buy Tickets"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Ticket Wallet */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold tracking-tight text-slate-900">Ticket Wallet</h2>
        {tickets.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No tickets yet. Buy tickets from a published event above.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tickets.map((t) => {
              const badgeClass =
                t.status === "ISSUED"
                  ? "bg-emerald-100 text-emerald-700"
                  : t.status === "USED"
                    ? "bg-slate-100 text-slate-600"
                    : "bg-rose-100 text-rose-700";

              return (
                <div
                  key={t.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-xs text-slate-500">{t.code}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}>
                      {t.status}
                    </span>
                  </div>
                  {t.event_title && (
                    <p className="mt-2 text-sm font-semibold text-slate-800">{t.event_title}</p>
                  )}
                  {t.qr_data_url && (
                    <img
                      src={t.qr_data_url}
                      alt={`QR code for ${t.code}`}
                      className="mx-auto mt-4 h-36 w-36 rounded-xl border border-slate-100 bg-white p-2"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}