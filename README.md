# Handbell Hero

A play-along game for an 8-bell handbell set (C/1 D/2 E/3 F/4 G/5 A/6 B/7 C/8).
Notes fall toward the bells and the microphone checks each one was rung by the right bell —
solo, co-op, or head-to-head with up to 8 players around one microphone.

## Run

```zsh
./serve.sh          # dev: http://localhost:8000 (no build step)
./docker-run.sh     # container: tests run during the build, serves http://localhost:8080
npm test            # unit tests (Node 24+; `mise install` sets up the toolchain)
```

The microphone only works on `https://` or `localhost`.

## Playing

1. **Title screen** — press Start (or Enter) to go to Setup. The theme plays once the browser allows sound (first click or key).
2. **Setup**
   - *Microphone*: enable it and stay quiet for 2 seconds while it measures the room.
   - *Players & bells*: 1–8 players. With 2 or more, choose **Co-op** or **Versus** here. Deal the bells to neighbours (C-D, E-F…) or alternating, then tap the grid
     to move any bell to any player, or to nobody. Bells nobody holds are rung by the computer or skipped.
   - *Sample the bells*: ring each bell in play 3 times. These samples are the baseline the game matches against,
     so it can tell C/1 from C/8 and ignore overtones. Saved in the browser.
3. **Play** — pick a song, then:
   - **Co-op**: one team score and a shared streak.
   - **Versus**: each player scores their own bells; misses and wrong bells cost the owner of that bell. Highest score wins.
   - By default the song keeps going: ring on time for Perfect or Good; a missed note costs 100 points and a
     wrong bell 50 (scores never drop below zero). Tick **Wait for each bell** to have the song stop at every note
     until its player rings it instead (wrong bells still cost points).

Keys `1`–`8` or tapping a lane simulate a bell. The ⚙︎ icon (top right) opens the mic test: levels, the live spectrum and detection settings.

## Songs

Warm-Up Scale, Jingle Bells, Joy to the World, Twinkle Twinkle Little Star, Ode to Joy, Mary Had a Little Lamb,
Row Row Row Your Boat and Hot Cross Buns. All stay within the eight bells (one octave of C, no sharps or flats).

## Theme music

The title screen plays `assets/hand_bell_hero_final.mp3` on a loop, and the logo shimmers and pulses to its beat
(an analyser on the music drives CSS variables). If the file is missing, a synthesized loop in `src/theme.js` plays instead.

## Layout

```
index.html            page shell (all screens)
assets/               title music (hand_bell_hero_final.mp3)
src/main.js           navigation, splash, frame loop
src/bells.js          bell set + pitch helpers                 ┐
src/songs.js          song library ([bell, beats] pairs)       │ pure modules,
src/detect.js         spectrum → bell identification           │ unit-tested in Node
src/players.js        players and bell assignment              │ (test/*.test.js)
src/engine.js         timing, hits, co-op/versus scoring       ┘
src/audio.js          microphone, strike detection, bell synth
src/store.js          settings + bell samples (localStorage)
src/theme.js          title music (mp3 or placeholder synth)
src/ui/*.js           setup, play, mic test, canvas renderer
Dockerfile, nginx.conf  test stage → nginx static image (mic Permissions-Policy + CSP);
                      src/ and assets/ are served from v/<content-hash>/ (cached forever),
                      index.html revalidates
```

To add a song, append to `SONGS` in `src/songs.js`; the tests check every note is a bell 1–8 with a positive length.

## How detection works

A strike is a sharp jump in loudness above the measured room noise. The spectrum just after the strike minus the
spectrum just before it is folded into semitone bins, so bells that are still ringing don't confuse the next one.
That fingerprint is compared (cosine similarity) against the samples of the bells in play; without samples, the
strongest pitch (crediting the octave and 12th partials) is mapped to a note name. Bells the computer rings are
ignored by the mic for a moment so the speakers don't count as a strike.

## Hosting under a sub-path

The image is a self-contained static site and every URL in it is relative, so it can be served at the root of a
domain or under a sub-path behind a reverse proxy, for example:

```nginx
location = /handbell { return 301 $scheme://$host/handbell/; }
location /handbell/ {
    rewrite ^/handbell/(.*) /$1 break;
    proxy_pass http://handbellhero:80;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

The container runs nginx as the non-root `nginx` user on port 80 (Docker lets unprivileged processes bind low
ports inside a container). Base images are pinned by digest and Dependabot proposes updates.

The page must be served over HTTPS for the microphone to work. The container sends
`Permissions-Policy: microphone=(self)`; make sure the proxy doesn't replace it with a stricter policy.

How the game was built, how it learns each bell, and the automation pipeline: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
