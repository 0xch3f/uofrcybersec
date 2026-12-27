# UofR Cybersecurity Club website

Four plain HTML pages. Nothing to install or build. Open `index.html` in a browser to see it, or upload the folder to any web host to publish it.

## Changing things

**Headshots.** Save each photo in `assets/team/` with the file name listed for that person in `assets/content.js`, for example `glen-issac.jpg`. Portrait shape (4:5) looks best, around 800 x 1000 pixels. Initials show until a photo is there.

**Events.** Open `assets/content.js` and add to `upcoming`. There is an example at the top of the file. The events page switches from "The team is cooking" to a list by itself, the home page shows the next event, and past ones drop off the day after.

**Exec team.** Names, roles and descriptions are in `assets/content.js` too.

**Everything else** is plain text in the four `.html` files.

**The words on the cylinder** are the `data-word` values in the `.html` files. They need exactly 13 letters. A space slides the wheels apart and doesn't count as a letter. An underscore is a blank wheel and does count, which is how `UOFR_CYBERSEC` fits.

## What is where

| File | What it is |
| --- | --- |
| `index.html`, `about.html`, `team.html`, `events.html` | The pages |
| `assets/content.js` | Exec team and events |
| `assets/site.css` | Colours, type and layout |
| `assets/site.js` | Scrolling, page changes, team and event lists |
| `assets/cipher.js` | The cylinder, drawn with WebGL. No libraries or 3D models |
| `assets/still.jpg` | Shown instead of the cylinder on devices without WebGL 2 |
| `assets/share.jpg` | Picture for link previews |
| `assets/icon.svg`, `icon.png`, `icon-180.png` | Tux, for browser tabs and phone home screens |
| `assets/logo.jpg` | The original club logo, not used on the pages |

## Putting it online

Upload the whole folder to GitHub Pages, Netlify, Cloudflare Pages or any other static host. Once you know the address, change `assets/share.jpg` to the full address (`https://your-site/assets/share.jpg`) in the `og:image` line of each page. Discord and LinkedIn need that to show the preview picture.

## Good to know

- The cylinder on the home page can be turned by dragging it. There is a second message on the far side.
- People who have "reduce motion" switched on get a still cylinder and the same text.
- Opened from a folder, each page loads separately. On a web host, pages swap in place and the wheels roll from one message to the next.
- The typeface is National Park, under the SIL Open Font License (`assets/fonts/LICENSE.txt`).
