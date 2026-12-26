from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import CheckinView, EventViewSet, MyOrdersView, MyTicketsView, RegisterView,MeView

router = DefaultRouter()
router.register(r"events", EventViewSet, basename="event")

urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="register"),
    path("auth/me/", MeView.as_view(), name="auth-me"),
    path("tickets/mine/", MyTicketsView.as_view(), name="my-tickets"),
    path("orders/mine/", MyOrdersView.as_view(), name="my-orders"),
    path("checkin/", CheckinView.as_view(), name="checkin"),
    path("", include(router.urls)),
]