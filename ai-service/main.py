import os
import time
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST

import analyzer
from models import AnalysisResult, MetricsSnapshot

load_dotenv()

ANALYZE_REQUESTS = Counter("ai_analyze_requests_total", "Total analyze calls")
ANALYZE_LATENCY = Histogram("ai_analyze_duration_seconds", "Analyze call duration")
GEMINI_CALLS = Counter("ai_gemini_calls_total", "Actual Gemini API calls", ["status"])


@asynccontextmanager
async def lifespan(app: FastAPI):
    api_key = os.getenv("GEMINI_API_KEY", "")
    if not api_key:
        print("[ai-service] WARNING: GEMINI_API_KEY not set — running in algorithmic fallback mode")
    else:
        print(f"[ai-service] Gemini 2.5 Flash ready")
    yield


app = FastAPI(
    title="NeuroRoute AI Service",
    description="Gemini-powered traffic routing analyzer for NeuroRoute Gateway",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    start = time.time()
    response = await call_next(request)
    duration = time.time() - start
    print(f"[ai-service] {request.method} {request.url.path} → {response.status_code} ({duration*1000:.1f}ms)")
    return response


@app.get("/health")
async def health():
    api_key = os.getenv("GEMINI_API_KEY", "")
    return {
        "status": "ok",
        "model": "gemini-2.5-flash",
        "mode": "gemini" if api_key else "algorithmic_fallback",
    }


@app.post("/analyze", response_model=AnalysisResult)
async def analyze_metrics(snap: MetricsSnapshot):
    ANALYZE_REQUESTS.inc()
    with ANALYZE_LATENCY.time():
        result = await analyzer.analyze(snap)
    return result


@app.get("/metrics")
async def prometheus_metrics():
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8001, reload=False)
