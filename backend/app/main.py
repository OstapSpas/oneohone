from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import ai

app = FastAPI(title="BUD Buddy API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ai.router, prefix="/api")
# Backend routers (ticket, flight, places, route, hotels, demo) go here:
# app.include_router(flight.router, prefix="/api")


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
