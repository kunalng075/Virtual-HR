# Virtual HR + ATS Platform

A Virtual HR and Applicant Tracking System web application built with **FastAPI**, **React**, and **SQLite**.

## Features

- **Role-Based Authentication, Validation & Password Reset:** Sign in or register as an **Employer** or **Virtual HR** user with strict email validation, strong password policy + confirmation, live strength feedback, and a single-use verification-code password reset flow.
- **Accessible Notifications & Confirmation States:** Unified top-center glassmorphism toast feedback (`aria-live`), inline field validation, skeleton loaders, instructional empty states, and confirmation modals before destructive actions.
- **Employer Workspace:** Create, edit, and delete HR tasks (`Pending`, `In Progress`, `Completed`), search/filter/sort tasks, click summary counters to filter, and monitor Virtual HR task updates and interview sessions live via WebSockets + Auto-refresh fallback.
- **Virtual HR Workspace:** Manage assigned tasks with status updates and progress notes, maintain the candidate directory (create, search, edit, delete), and schedule or manage candidate interviews (`Voice`, `Video`, `Chat`).
- **Inbuilt Interview Room:** Real-time persisted SQLite Session Chat, interview status and schedule editing, and session notes, with live Voice and Video calling controls marked as **Coming soon**.
- **Profile & Theme:** Manage user details and password from `/profile`, and switch between Light and Dark themes from any page.

## Default Starter Accounts

On an empty database, FastAPI initializes these two starter accounts (you can also register additional Employer or Virtual HR accounts from the **Create Account** tab):

| Role | Email | Password |
| --- | --- | --- |
| Employer | `employer@virtualhr.io` | `Employer@123` |
| Virtual HR | `hr@virtualhr.io` | `VirtualHR@123` |

## Local Setup

### Backend (FastAPI + SQLite)

```bash
python -m venv backend/.venv
backend/.venv/Scripts/Activate.ps1   # macOS/Linux: source backend/.venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.app.main:app --reload --port 8000
```

### Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

### Single-Server Production Preview

```bash
cd frontend && npm install && npm run build && cd ..
uvicorn backend.app.main:app --host 0.0.0.0 --port 8000
```

### Tests

```bash
pytest backend/tests
```

## Deployment (Render / Railway)

- **Unified build & start:**
  - Build: `npm --prefix frontend install && npm --prefix frontend run build && pip install -r backend/requirements.txt`
  - Start: `uvicorn backend.app.main:app --host 0.0.0.0 --port $PORT`
- **Split services:** Set `VITE_API_BASE_URL=<backend-url>` for the frontend and `CORS_ORIGINS=<frontend-url>` for the backend.
- **Environment & SQLite Persistence:** Set `JWT_SECRET_KEY` in production. Point `DATABASE_PATH` to a mounted volume (e.g., `/data/virtualhr.db`) for persistent storage across restarts.
