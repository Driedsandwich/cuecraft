# Doorway amber

CueCraft uses one palette. Warm plaster and timber tones keep the workspace quiet; a small amber cue marks the active door and caption. The completed result uses a dark band so its counts remain distinct from the in-room cue.

## Color roles and lightness

Hex values are the implemented CSS colors. CIELAB L* uses the D65 sRGB white point and is rounded to two decimals.

| Role | Hex | L* |
| --- | --- | ---: |
| Background | `#F8F4EB` | 96.27 |
| Surface | `#EFE9DC` | 92.48 |
| Strong surface | `#DFD7C7` | 86.21 |
| Border | `#A9A294` | 66.83 |
| Text | `#25211C` | 13.01 |
| Muted text | `#514A3F` | 31.82 |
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
| Text on control | `#FFFCF2` | 98.94 |
| Completed result band | `#201D19` | 10.96 |
| Text on result band | `#FFFCF2` | 98.94 |
| Door outline | `#151515` | 6.77 |
| Light door outline | `#FFFFFF` | 100.00 |
| Cue keyline | `#151515` | 6.77 |

The six-step workspace ladder is ordered by lightness; each ΔL* is the absolute difference from the preceding row.

| Step | Hex | L* / ΔL* |
| --- | --- | ---: |
| Background | `#F8F4EB` | 96.27 / — |
| Surface | `#EFE9DC` | 92.48 / 3.78 |
| Strong surface | `#DFD7C7` | 86.21 / 6.27 |
| Border | `#A9A294` | 66.83 / 19.38 |
| Muted text | `#514A3F` | 31.82 / 35.01 |
| Text | `#25211C` | 13.01 / 18.81 |
| Completed band / text | `#201D19` / `#FFFCF2` | 10.96 / 98.94 |

## Where accent appears

Amber marks the active door, its knock symbol, the caption treatment, and the cue outline. The found result uses a separate blue marker; confirmed, missed, unknown, and error states use their own colors and labels. This keeps the room cue from competing with the results.

## Reading without color

The cue includes three knock marks, an arrow, a caption, and a door outline. Results pair labels and counts with a filled circle for found, a hollow diamond for missed, and a hollow square for not yet played. Confirmed, unconfirmed, unknown, missing, and error states have distinct text labels and symbols. Keyboard focus has a thick outside outline. These shape, text, position, and outline cues retain meaning in grayscale.
