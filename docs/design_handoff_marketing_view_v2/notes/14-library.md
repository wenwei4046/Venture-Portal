# 14 · Library

**Pictures** 14a companies · 14b one company · 14c a folder · 14d a file · 18j phone
**Design** `Library.dc.html`, `library.css` · **Portal today** `/marketing/library`: 13 fixed folder types for every subsidiary (`mkt_lib_types`), no folder in a folder, names only

Loo: Marketing's own place to save files: **company, then folder, then file**; anybody makes folders; no Minutes and no Office in it; attached to tasks; and "我要确保我的 data 全部 AI 已经是可以读得懂的".

## Company → folder → file
- **Companies** first: a picture, logo, how many files, its colour. *Recent* under them.
- **A company's page**: background, logo, colour, *Vision*, *Mission*, *Brand book*; then its folders. The words are written on the page itself.
- **Folders** are free: any name, a colour, one inside another. *Usual folders* adds in one click those most companies have. Characters, storyboards and campaigns are simply folders.
- **Files**: upload, drop, or a link (Drive, Canva). Covers or list, search through everything, several at once, drag to a folder, Undo. Deleted ones wait in *Recently deleted*.
- **New company** is for outside clients (`mkt_sub_add` as today); it is then in New Task, Calendar and Tracking. The group's own come from Venture. A company goes only while it is empty.
- A company's **colour** colours its campaigns everywhere.

## One file
A window beside it: name, folder, who and when, where it is used; *What AI reads*, Download, Share a link, Move, Delete; **Attach** when a task asked for it. A file an open task still needs is not deleted: it says which one.

**What AI reads** (✨): a picture has *what it shows* and *the words on it*, a film its *script*, a paper its *text*, a link or zip *what is inside*. Written once by an AI when the file comes in, corrected by hand. What is missing is marked, because without it an AI knows only a name. Today the connector reads names alone.

## From a task
*Add photo* or *Add file* opens this page in a window, in the folder of the task's company; what is uploaded there is filed as well. An ad on Performance opens its picture here, and the other way round.

## Data
| Today | Becomes |
|---|---|
| `mkt_lib_folders (subsidiary_id, type_id)`, one folder a type | free: `name`, `parent_id`, `color`; `type_id` optional, the unique index `mkt_lib_folders_one` goes |
| `mkt_lib_files` | plus `reads jsonb`, `url` for a link, a small preview |
| `mkt_subsidiaries.profile`, `dot` | plus background, vision, mission, brand book; the colour as `--co-*` |
| `mkt_task_files` | the same for campaigns; a field's answer points at the file |

- Files stay in R2, bucket `marketing`, their row first. Share links (`/l/<code>`), the bin's 60 days and who may open a file stay as they are.
- `mkt_lib_types` still drives the PIC's upload and the subsidiary page: change its readers in the same PR.

## Done when
- A file is found by a word that stands **on** the picture.
- 1,000 files in a folder open at once: previews of about 400 px, never the originals.
