# Urban Data Synth

A browser synthesizer that turns open **climate and air-quality data** into sound. Pick a city, patch data channels (temperature, wind, humidity, PM2.5, pressure…) to sound parameters in a routing matrix, and play the result as a timeline composition or a live ambient stream. Export what you make as an audio file.

Live demo: _deployed on Cloudflare Pages_ · No API key required — data comes from the free [Open-Meteo](https://open-meteo.com) APIs.

## Three ways to play

- **Timeline** steps through the last day and the next two, one note per hour.
- **Live** plays the weather right now. It finds the current hour in the location's own time zone, glides between this hour and the next, and refetches the forecast every 15 minutes.
- **1950→2049** plays a century of summers, one note per year, from the [Open-Meteo Climate API](https://open-meteo.com/en/docs/climate-api) (EC-Earth3P-HR, CMIP6 HighResMIP: simulated history to 2014, projection after). The *Warming* preset sends the 11-year trend of summer highs to pitch, hot days (≥30 °C) to loudness and tropical nights (≥20 °C) to brightness, so you hear the city heat up.

A caption under the display says what you're hearing at each step (time, plus the value of every routed channel).

## How it works

```
fetch (Open-Meteo) → normalize to 0..1 → mapping matrix → synth (Tone.js) → scheduler → UI
```

- **Data layer** (`src/data`) — fetches weather, air quality, and marine data, aligns every stream onto one hourly axis, and normalizes each to `0..1`. Any source is just a list of `Channel`s, so adding one is self-contained.
- **Mapping engine** (`src/engine`) — a `MappingMatrix` of `{channel → sound parameter}` routings. Pitches quantize to a musical scale so the output is never accidentally dissonant. Multiple channels on one parameter are averaged.
- **Audio** (`src/audio`) — a Tone.js `PolySynth → filter → panner → reverb` chain, plus a recorder that taps the master output for downloads.
- **Playback** (`src/engine/scheduler.ts`) — `timeline` steps through the full series; `live` re-reads the latest value on an interval. Same `Voice` stream feeds both.

## Sound parameters

| Parameter  | Effect                              |
| ---------- | ----------------------------------- |
| Pitch      | note, quantized to the chosen scale |
| Density    | note length / staccato              |
| Brightness | low-pass filter cutoff              |
| Loudness   | velocity                            |
| Pan        | stereo position                     |
| Reverb     | wet mix                             |

Each routing can be inverted (click a cell: off → on → inverted).

## Run locally

```bash
npm install
npm run dev
```

## Tests

```bash
npm test
```

## Build + deploy (Cloudflare Pages)

```bash
npm run build      # outputs to dist/
npm run deploy     # wrangler pages deploy dist --project-name=urban-data-synth
```

The deploy script needs a Cloudflare login (`npx wrangler login`) or a `CLOUDFLARE_API_TOKEN`. You can also connect the GitHub repo in the Cloudflare Pages dashboard with build command `npm run build` and output directory `dist`.

## Stack

React · TypeScript · Vite · Tone.js · d3-scale · Open-Meteo

## License

MIT
