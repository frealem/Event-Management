import base64
import io
from dataclasses import dataclass
import qrcode
from django.db import IntegrityError, transaction
from django.utils import timezone
from .models import CheckinLog, Event, Order, Ticket

class DomainError(Exception):
    def __init__(self, message: str, code: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code

@dataclass
class CheckinResult:
    allowed: bool
    outcome: str
    reason: str
    ticket: Ticket | None = None

def build_qr_data_url(ticket_code: str) -> str:
    img = qrcode.make(ticket_code)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"

@transaction.atomic
def purchase_tickets(
    *,
    buyer,
    event_id,
    quantity: int,
    idempotency_key: str,
    simulate_payment: str = "SUCCEED",
) -> Order:
    if quantity < 1:
        raise DomainError("Quantity must be at least 1.", code="INVALID_QUANTITY")

    existing = Order.objects.filter(buyer=buyer, idempotency_key=idempotency_key).first()
    if existing:
        return existing

    event = Event.objects.select_for_update().filter(id=event_id).first()
    if not event:
        raise DomainError("Event not found.", code="EVENT_NOT_FOUND", status_code=404)
    if event.status != Event.Status.PUBLISHED:
        raise DomainError("Event is not published.", code="EVENT_NOT_PUBLISHED")

    remaining = event.capacity - event.tickets_sold
    if quantity > remaining:
        raise DomainError(
            f"Only {remaining} ticket(s) remaining.",
            code="SOLD_OUT",
            status_code=409,
        )

    amount_cents = event.price_cents * quantity
    try:
        order = Order.objects.create(
            event=event,
            buyer=buyer,
            quantity=quantity,
            amount_cents=amount_cents,
            payment_status=Order.PaymentStatus.PENDING,
            idempotency_key=idempotency_key,
        )

    except IntegrityError:
        return Order.objects.get(buyer=buyer, idempotency_key=idempotency_key)

    if simulate_payment == "FAIL":
        order.payment_status = Order.PaymentStatus.FAILED
        order.save(update_fields=["payment_status"])
        return order

    event.tickets_sold += quantity
    event.save(update_fields=["tickets_sold"])

    order.payment_status = Order.PaymentStatus.SUCCEEDED
    order.save(update_fields=["payment_status"])

    tickets = [
        Ticket(order=order, event=event, owner=buyer)
        for _ in range(quantity)
    ]

    import secrets
    for t in tickets:
        t.code = secrets.token_urlsafe(24)
    Ticket.objects.bulk_create(tickets)

    return order

@transaction.atomic
def checkin_ticket(*, staff, raw_code: str, expected_event_id=None) -> CheckinResult:
    code = (raw_code or "").strip()
    if not code:
        CheckinLog.objects.create(
            ticket=None,
            raw_code=code,
            staff=staff,
            outcome=CheckinLog.Outcome.INVALID,
        )
        return CheckinResult(False, CheckinLog.Outcome.INVALID, "Ticket code is required.")

    ticket = (
        Ticket.objects.select_for_update()
        .select_related("event", "owner", "checked_in_by")
        .filter(code=code)
        .first()
    )

    if not ticket:
        CheckinLog.objects.create(
            ticket=None,
            raw_code=code,
            staff=staff,
            outcome=CheckinLog.Outcome.INVALID,
        )
        return CheckinResult(False, CheckinLog.Outcome.INVALID, "Ticket code does not exist.")

    if expected_event_id and str(ticket.event_id) != str(expected_event_id):
        CheckinLog.objects.create(
            ticket=ticket,
            raw_code=code,
            staff=staff,
            outcome=CheckinLog.Outcome.WRONG_EVENT,
        )
        return CheckinResult(
            False,
            CheckinLog.Outcome.WRONG_EVENT,
            f"Ticket belongs to '{ticket.event.title}', not this entrance.",
            ticket=ticket,
        )

    if ticket.status == Ticket.Status.CHECKED_IN:
        CheckinLog.objects.create(
            ticket=ticket,
            raw_code=code,
            staff=staff,
            outcome=CheckinLog.Outcome.ALREADY_USED,
        )
        used_at = ticket.checked_in_at.isoformat() if ticket.checked_in_at else "earlier"
        return CheckinResult(
            False,
            CheckinLog.Outcome.ALREADY_USED,
            f"Ticket already used at {used_at}.",
            ticket=ticket,
        )

    if ticket.status != Ticket.Status.ISSUED:
        CheckinLog.objects.create(
            ticket=ticket,
            raw_code=code,
            staff=staff,
            outcome=CheckinLog.Outcome.NOT_ISSUED,
        )
        return CheckinResult(
            False,
            CheckinLog.Outcome.NOT_ISSUED,
            f"Ticket status is {ticket.status}.",
            ticket=ticket,
        )

    ticket.status = Ticket.Status.CHECKED_IN
    ticket.checked_in_at = timezone.now()
    ticket.checked_in_by = staff
    ticket.save(update_fields=["status", "checked_in_at", "checked_in_by"])

    CheckinLog.objects.create(
        ticket=ticket,
        raw_code=code,
        staff=staff,
        outcome=CheckinLog.Outcome.ALLOWED,
    )
    return CheckinResult(True, CheckinLog.Outcome.ALLOWED, "Entry granted.", ticket=ticket)