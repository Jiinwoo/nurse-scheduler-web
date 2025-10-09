# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a FastAPI-based nurse scheduling system backend that generates optimized nurse shift schedules using constraint programming (Google OR-Tools). The system manages nurses, shift requests, previous shift history, and generates monthly schedules based on complex constraints including experience levels, roles, and team compositions.

## Key Commands

### Development
```bash
# Install dependencies (from backend/ directory)
uv sync

# Activate virtual environment
source .venv/bin/activate

# Run development server (inside Docker container)
docker compose watch

# Run server locally (without Docker)
fastapi dev app/main.py
```

### Testing
```bash
# Run all tests with coverage
bash ./scripts/test.sh

# Run tests in running Docker container
docker compose exec backend bash scripts/tests-start.sh

# Run tests with specific pytest flags (e.g., stop on first error)
docker compose exec backend bash scripts/tests-start.sh -x
```

### Code Quality
```bash
# Format code (auto-fix)
bash ./scripts/format.sh

# Lint code (check only)
bash ./scripts/lint.sh

# Type checking, linting, and format checking
bash ./scripts/lint.sh
```

### Database Migrations (Alembic)
```bash
# Create a new migration (inside Docker container)
docker compose exec backend bash
alembic revision --autogenerate -m "Description of changes"

# Apply migrations
alembic upgrade head
```

## Architecture

### Core Application Structure

- **app/main.py**: FastAPI application entry point with CORS and Sentry configuration
- **app/models.py**: SQLModel database models and Pydantic schemas for all entities
- **app/api/**: API layer with route handlers organized by resource
  - **app/api/main.py**: Central API router that includes all sub-routers
  - **app/api/routes/**: Individual route modules (nurses, schedules, shift_requests, etc.)
  - **app/api/deps.py**: Dependency injection utilities (DB sessions, current user)
- **app/core/**: Core configuration and database setup
  - **app/core/config.py**: Settings management using pydantic-settings
  - **app/core/db.py**: Database engine and session management
- **app/crud.py**: Generic CRUD operations for database entities
- **app/nurse_crud/**: Specialized CRUD operations for nurse scheduling domain
- **app/services/**: Business logic layer

### Nurse Scheduling Engine

The scheduling system is the most complex part of this codebase:

- **app/services/scheduler_engine.py**: Core constraint programming solver using Google OR-Tools CP-SAT
  - `NurseScheduler` class implements the scheduling algorithm
  - Uses CP-SAT solver to find optimal schedules given complex constraints
  - Supports generating multiple schedule solutions

- **app/services/scheduler_service.py**: Service layer that bridges API and scheduler engine
  - Fetches data from database (nurses, shift requests, previous shifts)
  - Converts database models to scheduler-compatible objects
  - Persists generated schedules back to database

- **app/services/data_converters.py**: Converts between database models and scheduler domain models

### Key Scheduling Constraints

The scheduler implements complex constraints including:
- Minimum/maximum days off per nurse
- Experience-based shift composition (senior/mid-level/junior ratios)
- Role-based requirements (charge/acting/training_charge)
- Night shift patterns (2-3 consecutive nights only)
- 2-day rest period after night shifts
- Maximum 5 consecutive working days
- Evening shift followed by day shift prohibition
- Training charge nurses cannot work evening shifts
- Training charge nurses cannot work same shift simultaneously
- Cross-month boundary handling for consecutive shift rules

### Database Models (app/models.py)

**User Management:**
- `User`: Authentication and user management

**Nurse Scheduling Domain:**
- `Nurse`: Nurse profiles with experience, team, role, and night shift capability
- `ShiftRequest`: Nurses' preferred shift requests for specific dates
- `PreviousShift`: Historical shift data used for cross-month constraint checking
- `Schedule`: Monthly schedule metadata (year, month, holidays, status)
- `ScheduleAssignment`: Individual shift assignments linking nurses to schedules

**Enums:**
- `ShiftType`: DAY, EVENING, NIGHT, OFF
- `RoleType`: CHARGE, ACTING, TRAINING_CHARGE
- `ScheduleStatus`: DRAFT, APPROVED, PUBLISHED

## API Structure

All API routes are prefixed with `/api/v1` (defined in `app.core.config.settings.API_V1_STR`).

**Main route groups:**
- `/nurses`: Nurse CRUD operations
- `/shift-requests`: Shift request management
- `/previous-shifts`: Historical shift data management
- `/schedules`: Schedule generation and retrieval
- `/users`: User management
- `/login`: Authentication endpoints
- `/items`: Example resource (can be removed if not needed)

## Development Workflow

### Using Docker Compose
The recommended development workflow uses Docker Compose with volume mounting for live code reload:
- Start stack: `docker compose watch`
- Code changes are automatically synced to container
- FastAPI auto-reloads on code changes
- Database (PostgreSQL) runs in a separate container

### Local Development Without Docker
You can run the backend locally:
1. Ensure PostgreSQL is accessible
2. Update `.env` file with local database connection
3. Activate venv: `source .venv/bin/activate`
4. Run: `fastapi dev app/main.py`

### VS Code Integration
- Debugger configurations are already set up
- Python tests can be run through the VS Code Python tests tab
- Virtual environment: `backend/.venv/bin/python`

## Important Notes

### Configuration
- Settings are managed via `.env` file in parent directory (`../env`)
- Environment variables are loaded via `pydantic-settings`
- Key settings: `POSTGRES_*`, `SECRET_KEY`, `FIRST_SUPERUSER`, `ENVIRONMENT`

### Database
- Uses SQLModel (SQLAlchemy + Pydantic) for ORM
- PostgreSQL database with psycopg driver
- Alembic for migrations (in `app/alembic/`)
- Database connection string is auto-generated in `Settings.SQLALCHEMY_DATABASE_URI`

### Authentication
- JWT-based authentication
- Token expiry: 8 days (configurable via `ACCESS_TOKEN_EXPIRE_MINUTES`)
- Password hashing with bcrypt via passlib

### Code Quality Tools
- **Ruff**: Linting and formatting (replaces Black, isort, flake8)
- **MyPy**: Strict type checking
- **Pre-commit**: Automated checks before commits (install with `uv run pre-commit install`)
- **Coverage**: Test coverage reporting (output in `htmlcov/index.html`)

### Testing
- Tests are in `tests/` directory
- Uses pytest with FastAPI test client
- Test database is automatically created and torn down
- Fixtures defined in `tests/conftest.py`

## Common Patterns

### Adding a New Model
1. Define model in `app/models.py` (SQLModel for table, Pydantic for schemas)
2. Create migration: `alembic revision --autogenerate -m "Add model"`
3. Apply migration: `alembic upgrade head`
4. Add CRUD operations in `app/crud.py` or specialized module
5. Create API routes in `app/api/routes/`
6. Register router in `app/api/main.py`

### Working with the Scheduler
The scheduler engine requires:
- List of `Nurse` objects (from `scheduler_engine.Nurse`, not DB model)
- Year and month for schedule generation
- Holiday configuration (minimum days off + additional allowed days)
- Optional: Previous month's shifts for cross-boundary constraints
- Optional: Shift requests for preference matching
- Optional: Reduced acting dates (e.g., during holidays)

Use `scheduler_service.py` to orchestrate end-to-end schedule generation.

## Dependencies

Key Python packages:
- **fastapi**: Web framework
- **sqlmodel**: ORM and validation
- **alembic**: Database migrations
- **ortools**: Constraint programming solver for scheduling
- **pydantic-settings**: Configuration management
- **passlib[bcrypt]**: Password hashing
- **pyjwt**: JWT tokens
- **psycopg**: PostgreSQL driver
