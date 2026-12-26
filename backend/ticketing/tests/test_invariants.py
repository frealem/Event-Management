from django.contrib.auth import get_user_model
from django.test import TransactionTestCase
from django.utils import timezone
from rest_framework.test import APIClient
from ticketing.models import Event, Ticket
from ticketing.services import DomainError, checkin_ticket, purchase_tickets

User = get_user_model()


class TicketingInvariantTests(TransactionTestCase):
    def setUp(self):
        self.organizer = User.objects.create_user(
            email="org@test.com", username="org", password="Password123!", role="ORGANIZER"
        )
        self.other_org = User.objects.create_user(
            email="org2@test.com", username="org2", password="Password123!", role="ORGANIZER"
        )
        self.buyer = User.objects.create_user(
            email="buyer@test.com", username="buyer", password="Password123!", role="ATTENDEE"
        )
        self.staff = User.objects.create_user(
            email="staff@test.com", username="staff", password="Password123!", role="DOOR_STAFF"
        )
        self.event = Event.objects.create(
            organizer=self.organizer,
            title="Adama Tech Summit",
            starts_at=timezone.now(),
            price_cents=5000,
            capacity=2,
            status=Event.Status.PUBLISHED,
        )

    def test_rule1_never_oversells_and_failed_payment_keeps_inventory(self):
        # Failed payment must not consume capacity
        failed_order = purchase_tickets(
            buyer=self.buyer,
            event_id=self.event.id,
            quantity=2,
            idempotency_key="idem-fail-1",
            simulate_payment="FAIL",
        )
        self.assertEqual(failed_order.payment_status, "FAILED")
        self.event.refresh_from_db()
        self.assertEqual(self.event.tickets_sold, 0)

        # Valid purchase fills all 2 seats
        ok_order = purchase_tickets(
            buyer=self.buyer,
            event_id=self.event.id,
            quantity=2,
            idempotency_key="idem-ok-1",
            simulate_payment="SUCCEED",
        )
        self.assertEqual(ok_order.tickets.count(), 2)

        # Third ticket must be rejected
        with self.assertRaises(DomainError) as ctx:
            purchase_tickets(
                buyer=self.buyer,
                event_id=self.event.id,
                quantity=1,
                idempotency_key="idem-ok-2",
                simulate_payment="SUCCEED",
            )
        self.assertEqual(ctx.exception.code, "SOLD_OUT")

    def test_rule2_ticket_allows_entry_only_once(self):
        order = purchase_tickets(
            buyer=self.buyer,
            event_id=self.event.id,
            quantity=1,
            idempotency_key="idem-entry-1",
        )
        ticket = order.tickets.first()

        first = checkin_ticket(staff=self.staff, raw_code=ticket.code)
        second = checkin_ticket(staff=self.staff, raw_code=ticket.code)

        self.assertTrue(first.allowed)
        self.assertEqual(first.outcome, "ALLOWED")
        self.assertFalse(second.allowed)
        self.assertEqual(second.outcome, "ALREADY_USED")

    def test_rule3_rbac_blocks_unauthorized_actions(self):
        client = APIClient()
        client.force_authenticate(user=self.buyer)

        # Attendee cannot publish an event
        res = client.post(f"/api/events/{self.event.id}/publish/")
        self.assertEqual(res.status_code, 403)

        # Attendee cannot check in tickets
        ticket = Ticket.objects.create(
            order=purchase_tickets(buyer=self.buyer, event_id=self.event.id, quantity=1, idempotency_key="idem-rbac").order
            if False else __import__("ticketing.models", fromlist=["Order"]).Order.objects.create(
                event=self.event, buyer=self.buyer, quantity=1, amount_cents=5000, payment_status="SUCCEEDED", idempotency_key="idem-rbac"
            ),
            event=self.event,
            owner=self.buyer,
        )
        res_checkin = client.post("/api/checkin/", {"code": ticket.code}, format="json")
        self.assertEqual(res_checkin.status_code, 403)

        # Other organizer cannot publish self.event
        client.force_authenticate(user=self.other_org)
        res_other = client.post(f"/api/events/{self.event.id}/publish/")
        self.assertEqual(res_other.status_code, 403)