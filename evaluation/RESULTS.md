# CueCraft evaluation

On November 26, 2026, CueCraft ran CLAP on 35 previously unevaluated Kenney effects from four CC0 packs. Each clip's SHA-256 differs from all 39 clips in the November 20 run. The protocol records both sets of hashes, the pre-inference labels, the candidate text and thresholds. The labels come from the asset names or pack groupings. For example, Interface Sounds groups represented here include click, select and toggle.

- The [protocol](protocol.json) was frozen at 15:15:40 JST. Its digest is in [protocol.sha256](protocol.sha256).
- Inference started at 15:18:04 JST and ended at 15:18:20 JST. [Results and per-clip scores](results.json)
- Node v26.13.0 ran the q8 Xenova CLAP ONNX revision `c28f2883575e590e04d3146ff0713c2448d691ba` on an Intel N100 CPU. Mean decode plus classification time was 389 ms per clip after a 2.71 s load and warm-up with model files already on disk.

## Ranking and abstention

Top-1 and top-3 are ranking accuracy across all 35 files, including any classified as unknown. Accepted top-1 is accuracy on the subset that passed the threshold. There were ten candidate labels. Seven labels have clips in this evaluation.

| Condition | Top 1 | Top 3 | Unknown | Accepted top 1 | Metal accepted as UI click |
| --- | ---: | ---: | ---: | ---: | ---: |
| Default, minimum confidence 0.20 | 21/35 (60.0%) | 32/35 (91.4%) | 1/35 (2.9%) | 20/34 (58.8%) | 7/8 |
| Same cutoff + 0.05 metal/click margin | 21/35 (60.0%) | 32/35 (91.4%) | 2/35 (5.7%) | 20/33 (60.6%) | 6/8 |

| Expected category | Count | Top 1 | Top 3 | Unknown, default | Unknown, margin |
| --- | ---: | ---: | ---: | ---: | ---: |
| Footsteps | 5 | 2 | 5 | 0 | 0 |
| Door movement | 5 | 2 | 2 | 0 | 0 |
| UI click | 4 | 3 | 4 | 1 | 1 |
| Laser | 5 | 5 | 5 | 0 | 0 |
| Explosion | 3 | 3 | 3 | 0 | 0 |
| Metal impact | 8 | 1 | 8 | 0 | 1 |
| Spaceship engine | 5 | 5 | 5 | 0 | 0 |

The margin rule returns unknown when the top two results are `ui_click` and `metal_impact` in either order and their cosine scores differ by less than 0.05. It caught `impactMetal_medium_001.ogg`, which scored 0.256 for UI click and 0.239 for metal impact. It left six metal-to-click errors, so the experiment is available through the classifier and API settings and is disabled by default.

The recordings come from a single asset maker and include related variants. The evaluation has no out-of-category clips. Its unknown rate describes abstention within the tested categories. The 2026-11-20 result used a different dataset and the original float32 Python model. This measurement uses the shipped quantized ONNX classifier.

Reproduce the benchmark with `npm run evaluate -- /absolute/path/to/results.json`. The script verifies the protocol and audio hashes before inference.
