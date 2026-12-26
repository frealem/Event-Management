from django.contrib.auth import get_user_model
from rest_framework import serializers
from .models import Event, Order, Ticket
from .services import build_qr_data_url

User = get_user_model()

class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)
    class Meta:
        model = User
        fields = ["id", "email", "username", "password"]

    def create(self, validated_data):
        return User.objects.create_user(
            email=validated_data["email"],
            username=validated_data["username"],
            password=validated_data["password"],
            role=User.Role.ATTENDEE,
        )
class EventSerializer(serializers.ModelSerializer):
    tickets_remaining = serializers.SerializerMethodField()
    checked_in_count = serializers.SerializerMethodField()

    class Meta:
        model = Event
        fields = [
            "id",
            "organizer",
            "title",
            "starts_at",
            "price_cents",
            "capacity",
            "tickets_sold",
            "tickets_remaining",
            "checked_in_count",
            "status",
        ]
        read_only_fields = ["id", "organizer", "tickets_sold", "tickets_remaining", "checked_in_count"]

        def get_tickets_remaining(self, obj):
            return max(obj.capacity - obj.tickets_sold, 0)

        def get_checked_in_count(self, obj):
            return obj.tickets.filter(status=Ticket.Status.CHECKED_IN).count()

class CheckoutRequestSerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=1, max_value=20)
    simulate_payment = serializers.ChoiceField(choices=["SUCCEED", "FAIL"], default="SUCCEED")

class TicketSerializer(serializers.ModelSerializer):
    event_title = serializers.CharField(source="event.title", read_only=True)
    qr_data_url = serializers.SerializerMethodField()

    class Meta:
        model = Ticket
        fields = ["id", "event", "event_title", "code", "status", "checked_in_at", "qr_data_url"]

    def get_qr_data_url(self, obj):
        return build_qr_data_url(obj.code)

class OrderSerializer(serializers.ModelSerializer):
    tickets = TicketSerializer(many=True, read_only=True)

    class Meta:
        model = Order
        fields = ["id", "event", "quantity", "amount_cents", "payment_status", "tickets", "created_at"]


class CheckinRequestSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=128)
    event_id = serializers.UUIDField(required=False)