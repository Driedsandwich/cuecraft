# Doorway amber

CueCraft uses one palette. Neutral grey walls and dark timber controls keep the workspace quiet; a small amber cue marks the active door and caption. The completed result uses a dark band so its counts remain distinct from the in-room cue.

## Color roles and lightness

Hex values are the implemented CSS colors. CIELAB L* uses the D65 sRGB white point and is rounded to two decimals.

| Role | Hex | L* |
| --- | --- | ---: |
| Background | `#F4F4F4` | 96.19 |
| Surface | `#E9E9E9` | 92.35 |
| Strong surface | `#D8D8D8` | 86.34 |
| Border | `#A3A3A3` | 66.99 |
| Text | `#222222` | 13.23 |
| Muted text | `#4B4B4B` | 31.89 |
| Accent | `#FFC757` | 83.33 |
| Text on accent | `#261803` | 9.58 |
| Confirmed state | `#2D583A` | 33.65 |
| Text on confirmed state | `#FFFFFF` | 100.00 |
| Error state | `#8D3028` | 33.84 |
| Text on error state | `#FFFFFF` | 100.00 |
| Warning state | `#525521` | 34.80 |
| Text on warning state | `#FFFFFF` | 100.00 |
| Keyboard focus | `#645A4B` | 38.78 |
| Found marker | `#0E2A57` | 17.63 |
| Missed marker | `#724B86` | 38.43 |
| Not yet played marker | `#74716A` | 47.71 |
| Control | `#39342B` | 21.95 |
| Control hover | `#51483A` | 31.09 |
| Text on control | `#FCFCFC` | 98.96 |
| Completed result band | `#201D19` | 10.96 |
| Text on result band | `#FCFCFC` | 98.96 |
| Door outline | `#151515` | 6.77 |
| Light door outline | `#FFFFFF` | 100.00 |
| Cue keyline | `#151515` | 6.77 |

The six-step workspace ladder is ordered by lightness; each ΔL* is the absolute difference from the preceding row.

| Step | Hex | L* / ΔL* |
| --- | --- | ---: |
| Background | `#F4F4F4` | 96.19 / — |
| Surface | `#E9E9E9` | 92.35 / 3.84 |
| Strong surface | `#D8D8D8` | 86.34 / 6.01 |
| Border | `#A3A3A3` | 66.99 / 19.35 |
| Muted text | `#4B4B4B` | 31.89 / 35.10 |
| Text | `#222222` | 13.23 / 18.66 |
| Completed band / text | `#201D19` / `#FCFCFC` | 10.96 / 98.96 |

## Where accent appears

Amber marks the active door, its knock symbol, the caption treatment, and the cue outline. The found result uses a separate blue marker; confirmed, missed, unknown, and error states use their own colors and labels. This keeps the room cue from competing with the results.

## Reading without color

The cue includes three knock marks, an arrow, a caption, and a door outline. Results pair labels and counts with a filled circle for found, a hollow diamond for missed, and a hollow square for not yet played. Confirmed, unconfirmed, unknown, missing, and error states have distinct text labels and symbols. Keyboard focus has a thick outside outline. These shape, text, position, and outline cues retain meaning in grayscale.
