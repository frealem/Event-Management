from rest_framework import generics, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Event, Order, Ticket
from .permissions import IsDoorStaff, IsEventOwnerOrReadOnly, IsOrganizer
from .serializers import (
    CheckinRequestSerializer,
    CheckoutRequestSerializer,
    EventSerializer,
    OrderSerializer,
    RegisterSerializer,
    TicketSerializer,
)
from .services import DomainError, checkin_ticket, purchase_tickets
from rest_framework.permissions import IsAuthenticated


class RegisterView(generics.CreateAPIView):
    """Public registration for ATTENDEE and ORGANIZER accounts only."""

    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]

class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        return Response({
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": user.role,
        })
    
class EventViewSet(viewsets.ModelViewSet):
    serializer_class = EventSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and getattr(user, "role", None) == "ORGANIZER":
            return Event.objects.filter(organizer=user).order_by("-starts_at")
        return Event.objects.filter(status=Event.Status.PUBLISHED).order_by("-starts_at")

    def get_permissions(self):
        if self.action in ["list", "retrieve"]:
            return [AllowAny()]
        if self.action in ["create", "publish"]:
            return [IsOrganizer()]
        if self.action in ["update", "partial_update", "destroy"]:
            return [IsEventOwnerOrReadOnly()]
        return super().get_permissions()

    def perform_create(self, serializer):
        serializer.save(organizer=self.request.user, status=Event.Status.DRAFT)

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        event = self.get_object()
        if event.organizer_id != request.user.id:
            return Response({"detail": "Forbidden."}, status=status.HTTP_403_FORBIDDEN)
        event.status = Event.Status.PUBLISHED
        event.save(update_fields=["status"])
        return Response(EventSerializer(event).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def checkout(self, request, pk=None):
        event = self.get_object()
        serializer = CheckoutRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        idem_key = request.headers.get("Idempotency-Key")
        if not idem_key:
            return Response(
                {"detail": "Idempotency-Key header is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            order = purchase_tickets(
                buyer=request.user,
                event_id=event.id,
                quantity=serializer.validated_data["quantity"],
                idempotency_key=idem_key,
                simulate_payment=serializer.validated_data["simulate_payment"],
            )
        except DomainError as exc:
            return Response({"detail": exc.message, "code": exc.code}, status=exc.status_code)

        return Response(OrderSerializer(order).data, status=status.HTTP_201_CREATED)


class MyTicketsView(generics.ListAPIView):
    serializer_class = TicketSerializer

    def get_queryset(self):
        # Object-level scoping: users can only list their own tickets.
        return (
            Ticket.objects.filter(owner=self.request.user)
            .select_related("event")
            .order_by("-created_at")
        )


class MyOrdersView(generics.ListAPIView):
    serializer_class = OrderSerializer

    def get_queryset(self):
        return (
            Order.objects.filter(buyer=self.request.user)
            .prefetch_related("tickets")
            .order_by("-created_at")
        )


class CheckinView(APIView):
    permission_classes = [IsDoorStaff]

    def post(self, request):
        serializer = CheckinRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        result = checkin_ticket(
            staff=request.user,
            raw_code=serializer.validated_data["code"],
            expected_event_id=serializer.validated_data.get("event_id"),
        )
        payload = {
            "allowed": result.allowed,
            "outcome": result.outcome,
            "reason": result.reason,
            "ticket_id": str(result.ticket.id) if result.ticket else None,
            "checked_in_at": (
                result.ticket.checked_in_at.isoformat()
                if (result.ticket and result.ticket.checked_in_at)
                else None
            ),
        }
        http_status = status.HTTP_200_OK if result.allowed else status.HTTP_409_CONFLICT
        if result.outcome == "INVALID":
            http_status = status.HTTP_404_NOT_FOUND
        return Response(payload, status=http_status)