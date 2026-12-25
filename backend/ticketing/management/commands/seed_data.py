from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

User = get_user_model()


class Command(BaseCommand):
    help = "Create sample Organizer, Attendee, and Door Staff accounts safely"

    def handle(self, *args, **options):
        demo_users = [
            ("organizer@example.com", "organizer_demo", "Pass1234!", "ORGANIZER"),
            ("attendee@example.com", "attendee_demo", "Pass1234!", "ATTENDEE"),
            ("staff@example.com", "staff_demo", "Pass1234!", "DOOR_STAFF"),
        ]

        for email, username, password, role in demo_users:
            # get_or_create makes re-running safe (idempotent)
            user, created = User.objects.get_or_create(
                email=email,
                defaults={"username": username, "role": role},
            )
            if created:
                user.set_password(password) # Hash password; never store plain text
                user.save()

        self.stdout.write(self.style.SUCCESS("Demo accounts ready."))
