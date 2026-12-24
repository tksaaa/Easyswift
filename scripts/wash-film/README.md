# Wash film source

The static site only serves the encoded movies and a still. Rendering needs a WebGL 2 browser with floating-point blending, Playwright, and an FFmpeg build with libx264 and libvpx-vp9. The original render used Edge on Windows with ANGLE Vulkan. Set FILM_BROWSER to msedge and ANGLE to vulkan for that configuration. Run from the repository root. Use --sample for the fully covered car.

```sh
node scripts/wash-film/render.mjs
ffmpeg -framerate 24 -start_number 12 -i test-results/wash-film/es%04d.png -filter_complex "[0:v]format=yuv420p,hqdn3d=8:5:12:8,scale=1120:532:flags=lanczos,split[m][v]" -map "[m]" -c:v libx264 -threads 4 -crf 22 -maxrate 2200k -bufsize 3100k -g 48 -preset fast -movflags +faststart test-results/wash-film/wash.mp4 -map "[v]" -c:v libvpx-vp9 -b:v 1050k -maxrate 1400k -bufsize 2200k -crf 33 -deadline realtime -cpu-used 5 -row-mt 1 -threads 4 -g 48 test-results/wash-film/wash.webm
```

The first frame is at 0.5 seconds of scene time. The poster uses frame 52. Review the 14-second result and the chapter timings in the site renderer before replacing assets. The renderer uses the unchanged Arabic logo in the project. No other vehicle models or third-party animation frames are required.
