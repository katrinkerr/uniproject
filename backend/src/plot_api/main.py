from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from plot_api.api.health import router as health_router
from plot_api.core.config import get_settings

from plot_api.auth import router as auth_router

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from plot_api.missions import router as missions_router

from plot_api.user_missions import router as user_missions_router

from plot_api.profile import router as profile_router

from plot_api.questionnaire import router as questionnaire_router

def create_app() -> FastAPI:
    settings = get_settings()

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Backend API for the PLOT mini-mission app.",
    )

    @application.exception_handler(RequestValidationError)
    async def validation_error(
        request: Request,
        exc: RequestValidationError
    ):
        errors = [
            {
                key: value
                for key, value in error.items()
                if key not in ("input", "ctx")
            }
            for error in exc.errors()
        ]

        return JSONResponse(
            status_code=422,
            content={"detail": errors}
        )

    # Allow the team's local development frontend to call the backend.
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(health_router)
    application.include_router(auth_router)
    application.include_router(missions_router)
    application.include_router(user_missions_router)
    application.include_router(profile_router)
    application.include_router(questionnaire_router)

    @application.get("/")
    def root():
        return {
            "message": "Welcome to PLOT API"
        }

    return application


app = create_app()
