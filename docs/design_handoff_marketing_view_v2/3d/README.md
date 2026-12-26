# The studio that made the home's furniture

Only needed to draw **more** pieces in the same style. The finished pictures are in `../design/pictures/`:

| Picture | What | Where each picture is on it |
|---|---|---|
| `home-pieces.webp` | 34 pieces of furniture, toys and trophies, 96 px to one unit | `where-each-piece-is.json`: x, y, width, height, then its left and top measured from its foot, in units |
| `buddy-<animal>.webp`, twelve | a buddy's movements: 12 pictures in a row, 224 × 264, 69 px to one unit | `buddy-movements.json`: first picture, how many, how many a second, in which order |
| `buddy-faces.webp`, `snacks.webp` | the faces of Settings; the six snacks and the plate | in `buddy.css` and `Buddy.dc.html` |

A buddy is about 2.6 units high.

- `kit.js`: every piece, written in three.js (`MAKE` the furniture, `CUPS` the trophies). A new piece is one more function that puts meshes into a group, its foot at 0, 0, 0.
- `rig.html`: the camera and the soft shadow, under the lights of InHub's studio (in the portal: `studio()` in `src/lib/marketing/buddy/bodies.ts`).
- `shoot.py`: takes the pictures. `pack.py`: puts all of them on one sheet. Both need Python with Playwright and Pillow, three 0.188 and InHub's repo.

*Upload 3D* does the same in the browser, from eight sides: `Home.dc.html`, from the comment *A model of one's own*.
