# Seismic Waveform & Structural Resonance Lab

Real-time multi-story structural dynamics and earthquake response simulator with tuned mass damper, response spectra, inter-story drift and mode shapes.

**Browser app:** https://clayfolks.github.io/seismic-resonance-lab/

**Pro:** $4.99 one-time, lifetime license.

## Languages and tech stack

| Component | Languages & Technologies |
| --- | --- |
| Browser studio (PWA) | TypeScript, HTML5 Canvas, CSS3, JavaScript |
| Dynamics solver & REST API | Python 3, NumPy, FastAPI (python/seismic_solver.py) |
| Analysis archive | SQL / SQLite (sql/seismic_schema.sql), JSON |

## Features

- Animated 3-20 story shear-building frame driven by El Centro, Kobe and Northridge-type synthetic accelerograms or a 0.2-5 Hz harmonic sweep, with PGA scaling.
- Building controls: stories, story stiffness, floor mass, story height and inherent damping.
- Roof tuned mass damper with mass-ratio, damping and tuning sliders, stroke readout and roof-reduction comparison.
- Live ground-acceleration and roof-displacement histories, peak inter-story drift profile with performance limits, and 5%-damped response spectrum with modal periods.
- Modal analysis: periods, frequencies, modal mass ratios and animated mode shapes.

### Pro

- Kobe 1995 and Northridge 1994 records.
- Higher-mode table and higher-mode spectrum markers.
- JSON and CSV engineering report export.

## Activation

Click **Unlock Pro**, paste your CF-SRL-... license key or a ClayFolks All-Access Pass key, and click **Activate**.

## Running locally and testing

```bash
python3 -m http.server 8000 --directory web

# NumPy solver (prints JSON)
python3 python/seismic_solver.py --stories 10 --db python/out/seismic.db

# FastAPI service
python3 python/seismic_solver.py --serve --port 8787
# GET /modal/10, POST /analyze

# Rebuild the browser app from TypeScript
npm run build

# Tests
npm test
```

Publish the contents of the web/ directory to GitHub Pages. Do not commit the local license key files in store/.

## License

MIT - Copyright (c) 2026 ClayFolks.
