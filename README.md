# TicketGate

I built TicketGate as a straightforward, reliable event ticketing and door check-in app using React, TypeScript, Vite, and Django REST Framework.

The goal was simple: let attendees buy tickets and get a QR code, let organizers publish events without worrying about overselling, and give door staff a fast check-in screen that actually catches duplicate scans and wrong-event tickets at the gate.

## How It Works

- **Buying tickets without overselling:** The checkout flow wraps purchases in atomic database transactions, locks the event row (`select_for_update`), and checks an `Idempotency-Key` header. If someone double-clicks "Pay" or retries on a flaky connection, they won't get double-charged or push an event past capacity.
- **Door staff check-in (two steps):** Staff pick the published event they're working at before the scanner unlocks. Every scan is checked against that event first, and every attempt—valid or not—gets saved to `CheckinLog`.
- **Flexible scanning:** You can use the live camera (`html5-qrcode`), upload/snap a photo of a QR code, or type/paste a token with a USB scanner. It also strips out extra formatting automatically (like `TICKETGATE:` prefixes or `?code=` URLs).

## What's Inside

- **Frontend (`frontend/`):** React, TypeScript, Vite, `html5-qrcode`
- **Backend (`backend/`):** Django, Django REST Framework, PostgreSQL, `qrcode`, JWT auth

## Demo Account For Doorstaff 

email: staff@example.com  password: Pass1234!

## Steps to Check the Project

```bash
git clone [https://github.com/frealem/Event-Management.git](https://github.com/frealem/Event-Management.git)
cd Event-Management
cp .env.example .env
docker compose up -d --build
docker compose exec backend python manage.py migrate
docker compose exec backend python manage.py createsuperuser


