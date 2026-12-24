# Performance measurements

Vite built 3,240 modules. The office map chunk was 272.59 kB gzip and charts 126.76 kB gzip on the measured build. Neither is sent by the standalone site. The pre-film public layout run measured 620 to 1,556 ms LCP on localhost and maximum CLS 0.0015. These are single samples, not field percentiles.

The wash film is pre-rendered with a separate 82,784-byte poster and preload disabled. The two streams are alternatives. MP4 is 3,632,543 bytes and WebM is 2,087,428 bytes. Both decoded to 336 frames at 24 fps. The public Worker dry run measured 175.67 KiB compressed. Measure production latency across networks, INP and sustained office workloads before setting a performance verdict.

The earlier [live layout sample](evidence/after/layout.json) recorded 1,876 to 4,920 ms LCP and a maximum CLS of 0.067. The slowest sample warrants further work. This sweep predates removal of the film toolbar. The subsequent playback check measures loops and pauses separately.
