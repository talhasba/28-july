# 28 July

A birthday site disguised as a perfectly ordinary "On This Day" almanac page for 28 July. Real facts, a countdown, famous birthdays. The longer you read, scroll and click, the weirder it gets: the calendar starts turning every day into the 28th, the other days of the year leave jealous comments, balloons drift in, the music box goes out of tune, the lights go down, "happy birthday" starts scrolling past in 14 languages, letters fall off the page, the other days form a conga line behind the cursor, words turn into "birthday", then the lights go out completely and everyone hides... and at the end there's a cake to blow out and a message for your friend.

Plain HTML, CSS and JavaScript. No build step, no dependencies.

## Before you send it

Open `config.js` and fill in:

- `name`: your friend's name
- `from`: your name (shown under the final message)
- `message`: the final message, one string per paragraph
- `pace`: how fast it gets weird (1 = about 5–6 minutes to the end)

Or skip the editing and add `?for=Name` to the link.

## Run it

Open `index.html` in a browser, or serve the folder:

```
python -m http.server 8728
```

To share it, upload the folder to any static host (GitHub Pages, Netlify, etc.).

## How it works

- `assets/day.js` keeps a score in `localStorage` (time on the page, scrolling, clicks) and turns it into a level from 0 to 15. Text swaps (`data-v{N}`), hidden extras (`data-min` / `data-max`) and effects key off that level. Text only changes while it's off-screen, so nothing is ever seen changing.
- `assets/sound.js` synthesises everything (music box "Happy Birthday", balloon pops, candles) with the Web Audio API. Sound starts after the first click; there's a mute button bottom-left.
- `assets/style.css` holds the normal look and every level's extra weirdness (`.w1`…`.w15`).
- After the cake, the site goes back to normal, with one balloon left on the logo.

## Shortcuts for testing

- `?level=7`: jump to a level (0–15) for this tab; `?level=off` to go back to real progress
- `?reset`: start over
- `Dayfile.skip()` in the browser console: move one level on the normal way

The wish form keeps wishes only in the browser; the reminder form is a demo and sends nothing.
