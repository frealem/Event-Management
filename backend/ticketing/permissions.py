from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsOrganizer(BasePermission):
    # Route-level guard (like FastAPI Depends checking current_user.role)
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == "ORGANIZER")


class IsDoorStaff(BasePermission):
    # Only door staff can check tickets in at the entrance
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == "DOOR_STAFF")


class IsEventOwnerOrReadOnly(BasePermission):
    # Object-level guard: stops Organizer A from editing Organizer B's event
    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        return bool(
            request.user.is_authenticated
            and request.user.role == "ORGANIZER"
            and obj.organizer_id == request.user.id
        )
