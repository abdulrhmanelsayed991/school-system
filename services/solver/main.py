import os
from fastapi import FastAPI, Header, HTTPException
from solver_engine import SolveRequest, SolveResponse, solve_timetable

app = FastAPI(title="Smart School Timetable Solver (CP-SAT)", version="1.0.0")

SOLVER_API_SECRET = os.getenv("SOLVER_API_SECRET", "")


@app.get("/health")
def health():
    return {"status": "ok", "engine": "google-ortools-cp-sat"}


@app.post("/solve", response_model=SolveResponse)
def solve(
    payload: SolveRequest,
    x_solver_secret: str | None = Header(default=None),
):
    if SOLVER_API_SECRET and x_solver_secret != SOLVER_API_SECRET:
        raise HTTPException(status_code=401, detail="Unauthorized solver request")
    return solve_timetable(payload)
