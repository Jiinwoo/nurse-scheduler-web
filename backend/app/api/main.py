from fastapi import APIRouter

from app.api.routes import (
    items,
    login,
    nurses,
    previous_shifts,
    private,
    schedules,
    shift_requests,
    users,
    utils,
)
from app.core.config import settings

api_router = APIRouter()
api_router.include_router(login.router)
api_router.include_router(users.router)
api_router.include_router(utils.router)
api_router.include_router(items.router)

api_router.include_router(nurses.router, prefix="/nurses", tags=["nurses"])
api_router.include_router(
    shift_requests.router, prefix="/shift-requests", tags=["shift-requests"]
)
api_router.include_router(
    previous_shifts.router, prefix="/previous-shifts", tags=["previous-shifts"]
)
api_router.include_router(schedules.router, prefix="/schedules", tags=["schedules"])

if settings.ENVIRONMENT == "local":
    api_router.include_router(private.router)
