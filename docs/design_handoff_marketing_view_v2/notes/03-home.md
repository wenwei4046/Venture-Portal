# 03 · My Space › Home: the buddies' house, and Upload 3D

**Pictures** 03a room · 03b decorate · 03c, 03d upload 3D · 03e visit · 03f park · 03g trophies · 03h evening · 03i drawing · 18c phone
**Design** `Home.dc.html`, `home.css`; `design/pictures/home-pieces.webp`, `buddy-*.webp`; `3d/` to make more · **Portal today** the room, lobby, visit, trophies and chat tiles (`RoomTile`, `LobbyTile`, `VisitSpace`, `ChatTile`)

Loo, 26 Dec: "真正的 MySpace", where the pets are: feed them, see the trophies, go to other people's homes, make it one's own, "更加多的娱乐性", with a small chat on the right; and "就他们自己也可以 upload 他的 3D 模型".

## What one can do
- **Faces in the bar**: my home, the Park (a tree, everybody's buddies together), then each colleague's home. My buddies come along on a visit.
- **Room**: wall, floor, window with the sky; click the lamp: evening, they go to sleep. A home without a lamp has no evening.
- **Buddies** walk with depth and round the furniture, sit, nap in the bed or the tent, climb and slide, dance to the record player, chase the ball. Picked up they hang from the hand and sit down where they are let go. Now and then a colleague's buddy drops in.
- **Snacks**: the plate is the Working Buddy's own, `mkt_buddy()` (note 04). Click drops one, or drag it to one of them.
- **Trophies** on the shelf, counted from the stages one finished: On time 3 (by the due day) · First try 3 (approved with no changes) · Team player 3 (in somebody else's task) · Early bird 3 (a day early) · Reel maker 2 (videos) · Big ideas 2 (copy and scripts). Not reached yet: pale. The shelf opens the list with the count. By quarter, as the trophies today.
- **Picture frame**: my own drawing (colours, three brushes, undo, clear) hangs in it; colleagues can look.
- **Arcade**: a small catching game. **Camera**: they pose, the photo goes to the chat. Plants are watered.
- **Decorate** (my own home only): Furniture, Wall, Colours; drag, turn, colour, put away; arrow keys move a piece.
- **Team chat**, 280 px at the right, folds: what is typed, my buddy says out loud; stickers are its movements. On a phone: a sheet.

## Upload 3D
First tile of Decorate › Furniture. GLB, GLTF (one file), OBJ, STL, up to 60 MB.
1. It opens in a small studio: turn it by hand, *Tip over* for models that lie on their side, a name, Small / Medium / Large.
2. *Put in my room*: it is **photographed from eight sides** in the light of the other pieces. From then on the room uses those pictures; a click turns it once around, and it can be turned, resized, put away and deleted like any piece.
3. Refused in plain words: FBX, a GLTF with loose files, Draco compression, more than 60 MB.

**So a visitor never loads the model.** Keep the sheet of eight pictures (WebP, a few hundred KB) as what the room draws, and the model file only for its owner. The portal already has `three`: use its loaders instead of the prototype's own reader, and Draco files may then work too.

## Data
| | |
|---|---|
| Room, colours, pieces | `mkt_spaces.room`, new shape (`sample-data/homes.json`) |
| Buddies, plate | `mkt_spaces.buddy`, `fed` as today (`mkt_buddy`, `mkt_buddy_save`) |
| Somebody's home, the Park | `mkt_space_of(staff)`, `mkt_lobby()` as today, with the new room |
| Team chat | `mkt_chat`, thread `lobby`: `mkt_chat_thread`, `mkt_chat_send` as today |
| Trophies | count from `mkt_stages`; today's (`mkt_pet()`) count finished projects, another thing |
| Drawing, photos, model, its sheet | bucket `marketing`, under `space/<uuid>/` |
| Models, likes | new: `mkt_home_models`, `mkt_home_likes` (note 19) |

Draw the buddies here from the picture sheets, not with the 3D engine: the Park has everybody at once, and a sheet costs 0.5 to 0.8 MB once. The corner keeps the engine.

## Done when
- A colleague sees my room, my drawing and my own model, on another computer.
- No sound before a click; nothing moves for less motion; the loop stops when the page is hidden.
- Deleting a model asks once more, and takes it out of the room and the bucket.
