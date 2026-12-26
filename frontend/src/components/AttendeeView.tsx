// src/components/AttendeeView.tsx
import React, { useEffect, useState } from "react";
import { ApiError, apiRequest, createIdempotencyKey } from "../api/client";
import { useAuth } from "../auth/authContext";
import type { CheckoutResponse, EventItem, Ticket } from "../types/api";

export const AttendeeView: React.FC = () => {
  const { accessToken } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [simPayment, setSimPayment] = useState<"SUCCEED" | "FAIL">("SUCCEED");
  const [pendingKeys, setPendingKeys] = useState<Record<number, string>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshAll() {
    const [evList, myTickets] = await Promise.all([
      apiRequest<EventItem[]>("/events/", { token: accessToken }),
      apiRequest<Ticket[]>("/tickets/mine/", { token: accessToken }),
    ]);
    setEvents(evList.filter((e) => e.is_published));
    setTickets(myTickets);
  }

  useEffect(() => {
    refreshAll().catch((e) => setError(e.message));
  }, []);

  async function handleCheckout(eventId: number) {
    setError(null);
    setStatusMsg(null);
    const key = pendingKeys[eventId] ?? createIdempotencyKey();
    setPendingKeys((prev) => ({ ...prev, [eventId]: key }));

    try {
      const res = await apiRequest<CheckoutResponse>(`/events/${eventId}/checkout/`, {
        method: "POST",
        token: accessToken,
        idempotencyKey: key,
        body: { quantity: quantities[eventId] ?? 1, simulate_payment: simPayment },
      });
      setPendingKeys((prev) => {
        const copy = { ...prev };
        delete copy[eventId];
        return copy;
      });
      setStatusMsg(`Order #${res.order_id}: ${res.status}`);
      await refreshAll();
    } catch (err) {
      const msg = err instanceof ApiError ? `${err.status}: ${err.message}` : "Checkout failed";
      setError(`${msg} (Click Checkout again to retry with the same Idempotency-Key.)`);
    }
  }

  return (
    <section style={{ display: "grid", gap: 24 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <label>
          Payment Simulation:
          <select
            value={simPayment}
            onChange={(e) => setSimPayment(e.target.value as "SUCCEED" | "FAIL")}
            style={{ marginLeft: 8 }}
          >
            <option value="SUCCEED">SUCCEED</option>
            <option value="FAIL">FAIL</option>
          </select>
        </label>
      </div>

      {statusMsg && <p style={{ color: "#15803d" }}>{statusMsg}</p>}
      {error && <p style={{ color: "#b91c1c" }}>{error}</p>}

      <div>
        <h3>Published Events</h3>
        {events.map((ev) => {
          const remaining = Math.max(0, ev.capacity - ev.tickets_sold);
          return (
            <div key={ev.id} style={{ border: "1px solid #cbd5e1", padding: 12, marginBottom: 8 }}>
              <strong>{ev.title}</strong> — ${(ev.price_cents / 100).toFixed(2)} ({remaining} left)
              <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, remaining)}
                  value={quantities[ev.id] ?? 1}
                  onChange={(e) =>
                    setQuantities((q) => ({ ...q, [ev.id]: Number(e.target.value) }))
                  }
                  style={{ width: 70 }}
                />
                <button disabled={remaining === 0} onClick={() => handleCheckout(ev.id)}>
                  {pendingKeys[ev.id] ? "Retry Checkout" : "Checkout"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div>
        <h3>My Tickets</h3>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
            gap: 12,
          }}
        >
          {tickets.map((t) => (
            <div key={t.id} style={{ border: "1px solid #cbd5e1", padding: 12 }}>
              <div>
                <strong>Status:</strong> {t.status}
              </div>
              <div style={{ fontSize: 12, wordBreak: "break-all" }}>Code: {t.code}</div>
              {t.qr_data_url && (
                <img
                  src={t.qr_data_url}
                  alt={`QR for ${t.code}`}
                  style={{ width: 160, marginTop: 8 }}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};