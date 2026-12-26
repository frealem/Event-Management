import React, { useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import type { EventItem } from "../types/api";

interface LandingPageProps {
  onOpenAuth: (mode: "login" | "signup", presetRole?: "ATTENDEE" | "ORGANIZER") => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenAuth }) => {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<EventItem[]>("/events/", { auth: false })
      .then((list) => setEvents(list.filter((e) => e.is_published)))
      .catch(() => setEvents([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-16 pb-16">
      {/* Hero */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-6 py-16 text-white shadow-xl sm:px-12">
        <span className="inline-flex items-center rounded-full bg-indigo-500/20 px-3 py-1 text-xs font-semibold text-indigo-200 ring-1 ring-indigo-400/30">
          Fast · Secure · QR-Verified
        </span>
        <h1 className="mt-4 max-w-2xl text-4xl font-extrabold tracking-tight sm:text-5xl">
          Discover events, book tickets, and breeze through the door.
        </h1>
        <p className="mt-4 max-w-xl text-base text-slate-300">
          Built for organizers, attendees, and door teams—with instant QR ticket delivery and
          real-time single-entry verification.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onOpenAuth("signup", "ATTENDEE")}
            className="rounded-xl bg-indigo-500 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-400 transition"
          >
            Get Tickets (Attendee)
          </button>
          <button
            type="button"
            onClick={() => onOpenAuth("signup", "ORGANIZER")}
            className="rounded-xl border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur hover:bg-white/20 transition"
          >
            Host an Event (Organizer)
          </button>
        </div>
      </section>

      {/* Role Cards */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-indigo-600">
            Organizers
          </div>
          <h3 className="mt-2 text-lg font-bold text-slate-900">Launch & track live</h3>
          <p className="mt-1 text-sm text-slate-600">
            Create and publish events, set ticket price and quantity, and monitor sales and
            check-ins in real time.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-600">
            Attendees
          </div>
          <h3 className="mt-2 text-lg font-bold text-slate-900">Buy & carry QR tickets</h3>
          <p className="mt-1 text-sm text-slate-600">
            Register in seconds, browse published events, buy tickets safely, and access your
            unique QR codes anytime.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Door Staff
          </div>
          <h3 className="mt-2 text-lg font-bold text-slate-900">Instant gate verdicts</h3>
          <p className="mt-1 text-sm text-slate-600">
            Scan or type a ticket code to see immediately whether entry is allowed—and the exact
            reason if refused.
          </p>
        </div>
      </section>

      {/* Published Events Preview */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Upcoming Events</h2>
            <p className="text-sm text-slate-500">
              Sign in or create an attendee account to purchase tickets.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading published events...
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            No published events yet. Create an organizer account to publish the first event!
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((ev) => {
              const remaining = Math.max(0, ev.capacity - ev.tickets_sold);
              return (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-slate-900">{ev.title}</h3>
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-indigo-700">
                        ${(ev.price_cents / 100).toFixed(2)}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-slate-500">
                      {remaining} left of {ev.capacity}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenAuth("login")}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 text-xs font-semibold text-slate-800 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition"
                  >
                    Sign in to buy tickets
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};