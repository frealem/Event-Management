import secrets
import uuid
from django.contrib.auth.models import AbstractUser
from django.conf import settings
from django.db import models

class User(AbstractUser):
    class Role(models.TextChoices):
        ORGANIZER = "ORGANIZER", "Organizer"
        ATTENDEE = "ATTENDEE", "Attendee"
        DOOR_STAFF = "DOOR_STAFF", "Door Staff"
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.ATTENDEE)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["username"]

class Event(models.Model):
    class Status(models.TextChoices):
        DRAFT="DRAFT","Draft"
        PUBLISHED="PUBLISHED","Published"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    organizer=models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="organised_events",
    )
    title=models.CharField(max_length=200)
    starts_at = models.DateTimeField()
    price_cents= models.PositiveIntegerField(default=0)
    capacity=models.PositiveBigIntegerField()
    tickets_sold = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:

        models.CheckConstraint(
                condition=models.Q(tickets_sold__lte=models.F("capacity")),
                name="event_tickets_sold_lte_capacity",
            )

class Order(models.Model):
    class PaymentStatus(models.TextChoices):
        PENDING = "PENDING", "Pending"
        SUCCEEDED = "SUCCEEDED", "Succeeded"
        FAILED = "FAILED", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey(Event, on_delete=models.PROTECT, related_name="orders")
    buyer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="orders",
    )
    quantity = models.PositiveIntegerField()
    amount_cents = models.PositiveIntegerField()
    payment_status = models.CharField(
        max_length=20,
        choices=PaymentStatus.choices,
        default=PaymentStatus.PENDING,
    )
    idempotency_key = models.CharField(max_length=128)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["buyer", "idempotency_key"],
                name="unique_order_buyer_idempotency_key",
            )
        ]

class Ticket(models.Model):
    class Status(models.TextChoices):
        ISSUED = "ISSUED", "Issued"
        CHECKED_IN = "CHECKED_IN", "Checked In"
        VOID = "VOID", "Void"
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    order = models.ForeignKey(Order, on_delete=models.PROTECT, related_name="tickets")
    event = models.ForeignKey(Event, on_delete=models.PROTECT, related_name="tickets")
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="tickets",
    )
    code = models.CharField(max_length=64, unique=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ISSUED)
    checked_in_at = models.DateTimeField(null=True, blank=True)
    checked_in_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="checked_in_tickets",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def save(self, *args, **kwargs):
        if not self.code:
            self.code = secrets.token_urlsafe(24)
        super().save(*args, **kwargs)

class CheckinLog(models.Model):
    class Outcome(models.TextChoices):
        ALLOWED = "ALLOWED", "Allowed"
        ALREADY_USED = "ALREADY_USED", "Already Used"
        INVALID = "INVALID", "Invalid"
        WRONG_EVENT = "WRONG_EVENT", "Wrong Event"
        NOT_ISSUED = "NOT_ISSUED", "Not Issued"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    ticket = models.ForeignKey(
        Ticket,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="checkin_logs",
    )

    raw_code = models.CharField(max_length=128)
    staff = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="checkin_logs",
    )
    
    outcome = models.CharField(max_length=20, choices=Outcome.choices)
    created_at = models.DateTimeField(auto_now_add=True)