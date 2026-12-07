# 3D models for CineKart halls

Drop downloaded Sketchfab models here as **.glb** with EXACTLY these names. Anything missing falls back to the built-in procedural seat.

## Seats (required to look realistic)
| File | What to search on Sketchfab | Used for |
| --- | --- | --- |
| seats/standard.glb | "cinema seat", "theater chair", "movie theater seat" (folding, fabric) | Standard |
| seats/premium.glb | "cinema seat armrest cupholder", "leather theatre chair" | Premium |
| seats/recliner.glb | "cinema recliner", "luxury recliner chair" | Recliner |
| seats/couple.glb | "cinema loveseat", "two seater sofa", "theater sofa" (one model, 2 seats wide) | Couple |
| seats/wheelchair.glb | "wheelchair accessible symbol floor", or a simple wheelchair | Wheelchair bay |

## Optional props (nicer hall)
| File | Search | Used for |
| --- | --- | --- |
| props/exit-sign.glb | "exit sign" | Over the doors |
| props/wall-sconce.glb | "wall sconce", "wall light" | Side walls |
| props/projector.glb | "cinema projector" | Back wall booth |
| props/speaker.glb | "cinema speaker", "surround speaker" | Around the screen |

## Requirements (per file)
- Format: GLB (glTF Binary). Choose "glTF" in the Sketchfab download dialog, then convert if you get a .zip (drag it into https://gltf.report or https://glb.pmnd.rs).
- ONE chair per file (one seat, not a row). The couple model is one sofa.
- Under about 8,000 triangles and 5 MB each (we draw hundreds of them). If it is bigger, decimate it in Blender or gltf.report.
- Real-world scale and the front of the chair facing the -Z axis (where the screen is) are nice to have; we normalise scale and origin in code, so don't spend time on it.
- Embedded textures are fine. Avoid models with animations, cameras or lights.
- Licence: only **CC0** or **CC Attribution**. NOT "Standard" or "Editorial", they cannot be redistributed. Record every model in ATTRIBUTION.md.
