import uuid
from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    # Role enum: same idea as a TypeScript union type for user roles
    class Role(models.TextChoices):
        ORGANIZER = "ORGANIZER", "Organizer"
        ATTENDEE = "ATTENDEE", "Attendee"
        DOOR_STAFF = "DOOR_STAFF", "Door Staff"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False) # UUID avoids guessing IDs
    email = models.EmailField(unique=True) # Unique at DB level so duplicate accounts can't slip in
    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.ATTENDEE, # Least-privilege default when someone registers
    )

    USERNAME_FIELD = "email" # Log in with email instead of username
    REQUIRED_FIELDS = ["username"]
