import { useEffect, useMemo, useState, type FormEvent } from "react";
import { apiRequest } from "../api/client";
import type { EventItem } from "../types/api";

type StatusFilter = "ALL" | "PUBLISHED" | "DRAFT";

export function OrganizerView() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [filter, setFilter] = useState<StatusFilter>("ALL");

  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("2026-12-28T18:00");
  const [priceDollars, setPriceDollars] = useState("25.00");
  const [capacity, setCapacity] = useState("100");

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [publishingId, setPublishingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadEvents() {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<EventItem[]>("/events/", { auth: true });
      setEvents(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load events.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadEvents();
  }, []);

  async function handleCreateEvent(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setNotice(null);

    const parsedDollars = Number.parseFloat(priceDollars);
    const priceCents = Number.isFinite(parsedDollars) ? Math.max(0, Math.round(parsedDollars * 100)) : 0;
    const parsedCapacity = Math.max(1, Number.parseInt(capacity, 10) || 1);

    try {
      const created = await apiRequest<EventItem>("/events/", {
        method: "POST",
        auth: true,
        body: {
          title: title.trim(),
          starts_at: new Date(startsAt).toISOString(),
          price_cents: priceCents,
          capacity: parsedCapacity,
        },
      });
      setTitle("");
      setNotice(`Draft "${created.title}" created. Publish it when you're ready to open sales.`);
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create event.");
    } finally {
      setCreating(false);
    }
  }

  async function handlePublish(eventId: number) {
    setPublishingId(eventId);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiRequest<EventItem>(`/events/${eventId}/publish/`, {
        method: "POST",
        auth: true,
      });
      setNotice(`"${updated.title}" is now live and PUBLISHED.`);
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to publish event.");
    } finally {
      setPublishingId(null);
    }
  }

  const metrics = useMemo(() => {
    const totalEvents = events.length;
    const publishedCount = events.filter((ev) => ev.is_published).length;
    const ticketsSold = events.reduce((sum, ev) => sum + ev.tickets_sold, 0);
    const checkedIn = events.reduce((sum, ev) => sum + (ev.checked_in_count ?? 0), 0);
    const grossCents = events.reduce((sum, ev) => sum + ev.tickets_sold * ev.price_cents, 0);
    return { totalEvents, publishedCount, ticketsSold, checkedIn, grossCents };
  }, [events]);

  const visibleEvents = useMemo(() => {
    if (filter === "PUBLISHED") return events.filter((ev) => ev.is_published);
    if (filter === "DRAFT") return events.filter((ev) => !ev.is_published);
    return events;
  }, [events, filter]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200">
            Organizer Studio
          </span>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Events & Box Office
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Create drafts, publish ticket sales, and track live sell-through and door check-ins.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadEvents()}
          className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
        >
          Refresh Events
        </button>
      </div>

      {/* KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Events</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{metrics.totalEvents}</p>
          <p className="mt-1 text-xs text-slate-500">{metrics.publishedCount} published</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Tickets Sold
          </p>
          <p className="mt-2 text-3xl font-bold text-indigo-600">{metrics.ticketsSold}</p>
          <p className="mt-1 text-xs text-slate-500">Confirmed orders</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Checked In
          </p>
          <p className="mt-2 text-3xl font-bold text-emerald-600">{metrics.checkedIn}</p>
          <p className="mt-1 text-xs text-slate-500">Verified at gate</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Gross Sales
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            ${(metrics.grossCents / 100).toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Based on price_cents</p>
        </div>
      </section>

      {/* Create Event Card */}
      <section className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-7">
        <div className="mb-5 flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Create New Event</h2>
            <p className="text-xs text-slate-500">
              New events start as <span className="font-semibold text-amber-700">DRAFT</span> until
              published.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleCreateEvent(e)} className="grid gap-4 md:grid-cols-12">
          <div className="md:col-span-5">
            <label
              htmlFor="ev-title"
              className="block text-xs font-semibold tracking-wide text-slate-600 uppercase"
            >
              Event Title
            </label>
            <input
              id="ev-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Addis Developer Summit"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="ev-starts"
              className="block text-xs font-semibold tracking-wide text-slate-600 uppercase"
            >
              Starts At
            </label>
            <input
              id="ev-starts"
              type="datetime-local"
              required
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="ev-price"
              className="block text-xs font-semibold tracking-wide text-slate-600 uppercase"
            >
              Price (USD)
            </label>
            <input
              id="ev-price"
              type="number"
              min="0"
              step="0.01"
              required
              value={priceDollars}
              onChange={(e) => setPriceDollars(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="ev-cap"
              className="block text-xs font-semibold tracking-wide text-slate-600 uppercase"
            >
              Capacity
            </label>
            <input
              id="ev-cap"
              type="number"
              min="1"
              required
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1 md:col-span-12">
            <span className="text-xs text-slate-500">
              Converted automatically to{" "}
              <span className="font-mono font-semibold text-slate-700">
                {Math.max(0, Math.round((Number.parseFloat(priceDollars) || 0) * 100))} cents
              </span>
            </span>
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {creating ? "Creating Draft..." : "Create Draft Event"}
            </button>
          </div>
        </form>
      </section>

      {/* Banners */}
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {/* Events List */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">Your Events</h2>
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
            {(["ALL", "PUBLISHED", "DRAFT"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  filter === tab
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : visibleEvents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No events match the <span className="font-semibold">{filter}</span> filter.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {visibleEvents.map((ev) => {
              const pct = ev.capacity > 0 ? Math.min(100, (ev.tickets_sold / ev.capacity) * 100) : 0;
              return (
                <article
                  key={ev.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition hover:border-indigo-200 hover:shadow-md"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">{ev.title}</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {new Date(ev.starts_at).toLocaleString()}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          ev.is_published
                            ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                            : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                        }`}
                      >
                        {ev.is_published ? "PUBLISHED" : "DRAFT"}
                      </span>
                    </div>

                    <div className="mt-5 space-y-2">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                        <span>
                          Capacity: <strong className="text-slate-900">{ev.tickets_sold}</strong> /{" "}
                          {ev.capacity} sold
                        </span>
                        <span>${(ev.price_cents / 100).toFixed(2)}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all ${
                            ev.is_published ? "bg-indigo-600" : "bg-amber-400"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
                    <span>Checked in: {ev.checked_in_count ?? 0}</span>
                    {!ev.is_published ? (
                      <button
                        type="button"
                        disabled={publishingId === ev.id}
                        onClick={() => void handlePublish(ev.id)}
                        className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-600 disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        {publishingId === ev.id ? "Publishing..." : "Publish Event"}
                      </button>
                    ) : (
                      <span className="font-semibold text-emerald-700">Live in Storefront</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}