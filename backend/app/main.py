"""
AI Study Planner v2 — FastAPI Main Application

Includes:
  - Student-facing API (auth, profile, subjects, study plans, exports, notifications)
  - Super Admin Platform API (/api/v1/admin/*)

Super Admin Platform modules:
  universities, campuses, study_programs, academic_tracks, semesters,
  teaching_units, courses, prerequisites, validation_rules, imports,
  dashboard, audit, exports, search, roles, settings
"""
from pathlib import Path
"""
Main entry point for the FastAPI application.
Handles UTF-8 encoding for Windows console compatibility.
"""
import sys
import io

# Force UTF-8 encoding for stdout/stderr on Windows to handle French characters
# This prevents UnicodeEncodeError when logging messages with accents (é, è, à, ç, etc.)
if sys.platform == "win32":
    try:
        sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
        sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8', errors='replace')
    except AttributeError:
        # In case stdout/stderr don't have .buffer (e.g., in some IDEs)
        pass

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from app.core.config import settings
from app.core.database import engine, Base
import app.models  # Ensure models registered
from app.api.v1 import api_router
from app.services.background_jobs import background_jobs

# ---------------------------------------------------------------------------
# OpenAPI tags — order controls rendering in /api/docs
# ---------------------------------------------------------------------------
OPENAPI_TAGS = [
    # Student-facing
    {"name": "auth",            "description": "User authentication — login, register, refresh token"},
    {"name": "profile",         "description": "Student profile management"},
    {"name": "subjects",        "description": "Course/subject management for students"},
    {"name": "availabilities",  "description": "Student availability time-blocks"},
    {"name": "constraints",     "description": "Student study constraints"},
    {"name": "study-plans",     "description": "AI-generated personalised study plan management"},
    {"name": "exports",         "description": "Student study-plan exports (PDF / iCal)"},
    {"name": "notifications",   "description": "In-app notifications"},

    # Super Admin Platform
    {"name": "admin",           "description": "🔐 Super Admin Platform — requires admin role"},
    {"name": "universities",    "description": "University CRUD (Super Admin / University Admin)"},
    {"name": "campuses",        "description": "Campus CRUD scoped to a university"},
    {"name": "programs",        "description": "Study programme CRUD"},
    {"name": "tracks",          "description": "Academic track CRUD and ECTS hierarchy validation"},
    {"name": "semesters",       "description": "Semester CRUD"},
    {"name": "teaching-units",  "description": "Teaching unit CRUD"},
    {"name": "courses",         "description": "Course CRUD and batch operations"},
    {"name": "prerequisites",   "description": "Course prerequisite relationships (with circular-dependency detection)"},
    {"name": "validation-rules","description": "Track validation rules (ECTS rules)"},
    {"name": "imports",         "description": "Bulk Excel import — upload → validate → preview → execute → rollback"},
    {"name": "dashboard",       "description": "Aggregate statistics, activity feed, and system health checks"},
    {"name": "audit",           "description": "Audit log queries and exports (Super Admin only)"},
    {"name": "exports",         "description": "Curriculum exports (Excel / PDF) and JSON reports"},
    {"name": "search",          "description": "Global cross-entity search with relevance scoring"},
    {"name": "roles",           "description": "Role assignment management (Super Admin only)"},
    {"name": "settings",        "description": "System configuration settings (Super Admin only)"},
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application lifespan manager.

    Startup:
      - Creates all missing DB tables (including class_schedules)
      - Creates the uploads/imports directory used by the bulk import router
      - Starts background jobs (study plan cleanup, notification dispatch)

    Shutdown:
      - Gracefully stops background jobs
    """
    # Create missing database tables
    Base.metadata.create_all(bind=engine)

    # Ensure newly added columns exist in existing tables (auto-migration)
    try:
        from sqlalchemy import text
        with engine.begin() as conn:
            conn.execute(text("""
                ALTER TABLE class_schedules 
                ADD COLUMN IF NOT EXISTS group_name VARCHAR(50) DEFAULT NULL,
                ADD COLUMN IF NOT EXISTS is_fixed BOOLEAN DEFAULT TRUE;
            """))
            conn.execute(text("""
                ALTER TABLE student_course_enrollments 
                ADD COLUMN IF NOT EXISTS selected_cm_slot_id INTEGER REFERENCES class_schedules(id) ON DELETE SET NULL,
                ADD COLUMN IF NOT EXISTS selected_td_slot_id INTEGER REFERENCES class_schedules(id) ON DELETE SET NULL,
                ADD COLUMN IF NOT EXISTS selected_tp_slot_id INTEGER REFERENCES class_schedules(id) ON DELETE SET NULL;
            """))
            # Normalize legacy/localized session_type values (German/English Excel imports) into CM/TD/TP/EXAM
            conn.execute(text("""
                UPDATE class_schedules SET session_type = 'CM'
                WHERE UPPER(TRIM(session_type)) IN ('VL', 'VORLESUNG', 'LECTURE', 'COURS', 'COURS MAGISTRAL', 'SEMINAR', 'V');
                UPDATE class_schedules SET session_type = 'TD'
                WHERE UPPER(TRIM(session_type)) IN ('ÜB', 'UEB', 'ÜBUNG', 'UEBUNG', 'EXERCISE', 'EXERCICE', 'TUTORIAL', 'TUTORIUM', 'REPETITORIUM', 'U', 'Ü');
                UPDATE class_schedules SET session_type = 'TP'
                WHERE UPPER(TRIM(session_type)) IN ('PR', 'PRAKTIKUM', 'PRACTICAL', 'LAB', 'LABOR', 'LABORATORY', 'TRAVAUX PRATIQUES', 'P');
                UPDATE class_schedules SET session_type = 'EXAM'
                WHERE UPPER(TRIM(session_type)) IN ('EXAMEN', 'PRÜFUNG', 'PRUEFUNG', 'KLAUSUR');
            """))
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning(f"Auto-migration error on startup: {e}")

    # Ensure upload directory exists
    upload_dir = Path("uploads") / "imports"
    upload_dir.mkdir(parents=True, exist_ok=True)

    # Start background jobs
    await background_jobs.start()

    yield

    # Stop background jobs
    await background_jobs.stop()


# ---------------------------------------------------------------------------
# Application
# ---------------------------------------------------------------------------
app = FastAPI(
    title="AI Study Planner API",
    description=(
        "**AI Study Planner v2** — Intelligent personalised weekly study schedule generator "
        "for German university students.\n\n"
        "### Super Admin Platform\n"
        "All endpoints under `/api/v1/admin/` are restricted to authenticated admin users. "
        "Three RBAC roles are supported:\n"
        "- **super_admin** — full access to all universities and configuration\n"
        "- **university_admin** — scoped to one or more universities\n"
        "- **program_coordinator** — scoped to one or more study programmes\n\n"
        "Authenticate via `POST /api/v1/auth/login` and pass the `access_token` as a "
        "`Bearer` token in the `Authorization` header."
    ),
    version="2.0.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_tags=OPENAPI_TAGS,
    lifespan=lifespan,
)

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Routers
# Admin router is mounted inside api_router at /api/v1/admin (via v1/__init__.py)
# ---------------------------------------------------------------------------
app.include_router(api_router, prefix="/api/v1")


# ---------------------------------------------------------------------------
# Root endpoints
# ---------------------------------------------------------------------------
@app.get("/", tags=["root"], include_in_schema=False)
async def root():
    """Welcome / liveness probe."""
    return {
        "message": "AI Study Planner API v2",
        "version": "2.0.0",
        "docs": "/api/docs",
        "admin_platform": "/api/v1/admin",
    }


@app.get("/health", tags=["root"], include_in_schema=False)
async def health_check():
    """Kubernetes / load-balancer health probe."""
    return {"status": "healthy", "version": "2.0.0"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
