// src/components/OrganizerView.tsx
import React, { useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import { useAuth } from "../auth/authContext";
import type { EventItem } from "../types/api";

export const OrganizerView: React.FC = () => {
  const { accessToken } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [title, setTitle] = useState("");
  const [capacity, setCapacity] = useState(50);
  const [priceCents, setPriceCents] = useState(2500);
  const [startsAt, setStartsAt] = useState("2026-12-28T18:00:00Z");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadEvents() {
    const data = await apiRequest<EventItem[]>("/events/", { token: accessToken });
    setEvents(data);
  }

  useEffect(() => {
    loadEvents().catch((e) => setError(e.message));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiRequest<EventItem>("/events/", {
        method: "POST",
        token: accessToken,
        body: {
          title,
          capacity: Number(capacity),
          price_cents: Number(priceCents),
          starts_at: startsAt,
        },
      });
      setTitle("");
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create event");
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish(eventId: number) {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/events/${eventId}/publish/`, { method: "POST", token: accessToken });
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to publish");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={{ display: "grid", gap: 20 }}>
      <form onSubmit={handleCreate} style={{ display: "grid", gap: 8, maxWidth: 460 }}>
        <h3>Create Event</h3>
        <input
          placeholder="Event title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
        <input
          type="number"
          min={1}
          value={capacity}
          onChange={(e) => setCapacity(Number(e.target.value))}
          placeholder="Capacity"
        />
        <input
          type="number"
          min={0}
          value={priceCents}
          onChange={(e) => setPriceCents(Number(e.target.value))}
          placeholder="Price (cents)"
        />
        <input value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
        <button disabled={busy} type="submit">
          Create Draft
        </button>
      </form>

      {error && <p style={{ color: "#b91c1c" }}>{error}</p>}

      <div>
        <h3>Your Events</h3>
        {events.map((ev) => (
          <div key={ev.id} style={{ border: "1px solid #cbd5e1", padding: 12, marginBottom: 8 }}>
            <strong>{ev.title}</strong> — {ev.is_published ? "PUBLISHED" : "DRAFT"}
            <div>
              Sold: {ev.tickets_sold} / {ev.capacity} | Checked in: {ev.checked_in_count ?? 0}
            </div>
            {!ev.is_published && (
              <button disabled={busy} onClick={() => handlePublish(ev.id)} style={{ marginTop: 8 }}>
                Publish Event
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
};