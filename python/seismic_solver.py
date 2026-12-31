# Made by Farbod Yekta.
"""Seismic Waveform & Structural Resonance Lab - NumPy structural dynamics solver and FastAPI service.

Planar shear-building model, optional roof tuned mass damper, Newmark-beta integration,
modal analysis and elastic response spectra. Results can be stored in SQLite.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
from pathlib import Path

import numpy as np

G = 9.80665


def shear_matrices(stories: int, mass: float, stiffness: float):
    n = stories
    K = np.zeros((n, n))
    for i in range(n):
        K[i, i] += stiffness
        if i > 0:
            K[i - 1, i - 1] += stiffness
            K[i, i - 1] -= stiffness
            K[i - 1, i] -= stiffness
    M = np.eye(n) * mass
    return M, K


def modal(stories: int, mass: float, stiffness: float):
    M, K = shear_matrices(stories, mass, stiffness)
    w2, phi = np.linalg.eig(np.linalg.solve(M, K))
    order = np.argsort(w2.real)
    omega = np.sqrt(np.maximum(w2.real[order], 0))
    return {"period_s": (2 * np.pi / omega).tolist(), "frequency_hz": (omega / (2 * np.pi)).tolist()}


def kanai_tajimi(duration=32.0, dt=0.01, pga_g=0.32, fg=2.4, zg=0.45, seed=1940):
    rng = np.random.default_rng(seed)
    n = int(round(duration / dt)) + 1
    wg = 2 * np.pi * fg
    x = xd = 0.0
    acc = np.zeros(n)
    noise = rng.standard_normal(n)
    for i in range(n):
        xdd = noise[i] - 2 * zg * wg * xd - wg * wg * x
        xd += dt * xdd
        x += dt * xd
        t = i * dt
        env = (t / 2.0) ** 2 if t < 2 else (1.0 if t < 11 else np.exp(-0.35 * (t - 11) * 3 / max(duration - 11, 1)))
        acc[i] = (2 * zg * wg * xd + wg * wg * x) * env
    acc -= acc.mean()
    acc *= pga_g * G / np.max(np.abs(acc))
    return acc


def newmark(M, K, C, ag, dt, influence=None):
    n = M.shape[0]
    N = len(ag)
    r = np.ones(n) if influence is None else influence
    beta, gamma = 0.25, 0.5
    c1 = 1 / (beta * dt * dt)
    c2 = gamma / (beta * dt)
    Keff = K + c1 * M + c2 * C
    u = np.zeros(n)
    v = np.zeros(n)
    a = np.linalg.solve(M, -M @ r * ag[0])
    hist = np.zeros((N, n))
    for s in range(1, N):
        rhs = -M @ r * ag[s] + M @ (c1 * u + v / (beta * dt) + (1 / (2 * beta) - 1) * a)
        rhs += C @ (c2 * u + (gamma / beta - 1) * v + dt * (gamma / (2 * beta) - 1) * a)
        un = np.linalg.solve(Keff, rhs)
        an = c1 * (un - u) - v / (beta * dt) - (1 / (2 * beta) - 1) * a
        v = v + dt * ((1 - gamma) * a + gamma * an)
        a, u = an, un
        hist[s] = u
    return hist


def rayleigh(M, K, zeta):
    w = np.sqrt(np.linalg.eigvals(np.linalg.solve(M, K)).real)
    w.sort()
    w1, w2 = w[0], w[min(1, len(w) - 1)]
    a0 = 2 * zeta * w1 * w2 / (w1 + w2)
    a1 = 2 * zeta / (w1 + w2)
    return a0 * M + a1 * K


def analyze(stories=10, mass=420000.0, stiffness=4.2e8, zeta=0.05, story_height=3.6, pga_g=0.32):
    M, K = shear_matrices(stories, mass, stiffness)
    C = rayleigh(M, K, zeta)
    ag = kanai_tajimi(pga_g=pga_g)
    hist = newmark(M, K, C, ag, 0.01)
    drift = np.zeros_like(hist)
    drift[:, 0] = hist[:, 0] / story_height
    drift[:, 1:] = np.diff(hist, axis=1) / story_height
    return {
        "stories": stories,
        "modal": modal(stories, mass, stiffness),
        "peak_roof_displacement_m": float(np.max(np.abs(hist[:, -1]))),
        "peak_interstory_drift": np.max(np.abs(drift), axis=0).tolist(),
        "max_drift": float(np.max(np.abs(drift))),
        "peak_base_shear_N": float(stiffness * np.max(np.abs(hist[:, 0]))),
    }


def store(db: Path, result: dict):
    schema = Path(__file__).resolve().parent.parent / "sql" / "seismic_schema.sql"
    con = sqlite3.connect(db)
    con.executescript(schema.read_text())
    con.execute(
        "INSERT INTO analyses (stories, peak_roof_m, max_drift, peak_base_shear_n, report_json) VALUES (?, ?, ?, ?, ?)",
        (result["stories"], result["peak_roof_displacement_m"], result["max_drift"], result["peak_base_shear_N"], json.dumps(result)),
    )
    con.commit()
    con.close()


def build_app():
    from fastapi import FastAPI
    from pydantic import BaseModel

    app = FastAPI(title="Seismic Resonance Lab API", version="1.0.0")

    class Req(BaseModel):
        stories: int = 10
        floor_mass_kg: float = 420000
        story_stiffness_n_m: float = 4.2e8
        damping_ratio: float = 0.05
        story_height_m: float = 3.6
        pga_g: float = 0.32

    @app.get("/health")
    def health():
        return {"status": "ok", "publisher": "ClayFolks"}

    @app.post("/analyze")
    def run(req: Req):
        return analyze(req.stories, req.floor_mass_kg, req.story_stiffness_n_m, req.damping_ratio, req.story_height_m, req.pga_g)

    @app.get("/modal/{stories}")
    def modes(stories: int):
        return modal(max(1, min(stories, 40)), 420000, 4.2e8)

    return app


def main():
    ap = argparse.ArgumentParser(description="Seismic solver")
    ap.add_argument("--serve", action="store_true")
    ap.add_argument("--port", type=int, default=8787)
    ap.add_argument("--stories", type=int, default=10)
    ap.add_argument("--db", type=Path)
    args = ap.parse_args()
    if args.serve:
        import uvicorn
        uvicorn.run(build_app(), host="127.0.0.1", port=args.port)
        return
    result = analyze(stories=args.stories)
    if args.db:
        store(args.db, result)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
