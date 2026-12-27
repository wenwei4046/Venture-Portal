# Round 2 — the user's answers of 27 Dec 2026, ~11:30 KL (dictated, so words are sometimes misheard)

Marketing View v2 is live whole (#1346 … #1370). The user read my 22 questions and answered. **He is awake now**: what is unclear goes to me (the integrator), I ask him.

## His words, by his own numbers (they run one behind my list from his 5 on)
> 1. 可以留着。等一下我会叫你做一个 testing … 做一个整个 full stack 的 testing，从 build template、build taskflow，到有 ongoing 的 taskflow，再到有 done 的
> 2. 可以，manager 可以把 stage 转给别人，assistant manager 也可以。manager 这边的权限跟 assistant manager 的权限是一样的，帮我记住这一点。除了 Summit Claim 那边，不对，一样，一样。
> 3. 前面的人迟到的话，就算上一个 stage 的人，这个 stage 的人就算 on time，但是他可以知道，按照整个 total task 的 timeline 来看，他自己的 stage 其实已经过时了，所以他自己要加急去 cover 前面的人。
> 4. tracking date 可以改去看最近 30 天，没有问题。留言的话，manager 也可以留言。 [asked: who may delete a comment → managers may delete too]
> 5. 有新的留言，按照现在就可以被点名、负责，还有聊过的人可以收到通知。
> 6. 可以加回来。它可以 hashtag 那个 task 或 hashtag 那个 campaign 跟 minutes。当然，它也可以不是 hashtag，可以 align stack [attach] 出来，包括 library 里面的东西都可以，还有 product，所有一切的 folder 都可以。 [asked: a task attached in the chat]
> 7. 银行户口看到后面四个字没问题。啊，sorry，看到整个号码比较好。
> 8. 可以加回来。 [asked: approve several claims at once]
> 9. 送出网购 [送出的 claim] 可以按 edit，但是 of course 它会显示曾经被 edit 过了。
> 12. 等一下我 cross check，应该没问题的，你先保留。 [the 23 Carres models]
> 13. 这个 publish 谁都可以，但是要放一个通知给 manager 和 assistant manager，让他们知道。
> 14. 宠物那边可以跳出来知道 annotation 的事情。所有 tag 到谁的话，tag 的人跟被 tag 的人，他们的宠物都要能够跳出来讲。比如今天我是 Joe Chao，被 Anthony tag 了，Anthony 的宠物会跳出来跟我讲，或者在他的 notification 那边会累积下来。
> 15. 直接改写在这边，以后所有的 product story 都透过这边写，然后串联过去 pos system 那边。我会删除掉在 pos system 那边写 product story 的 function
> 17. 全部人都可以看，不需要只有 manager 可以看。因为到时候其实我在 permission 那边也可以关掉一些人，控制谁可以看、谁不可以看。所以现在其实是变成，只要是 marketing 的人都可以看到完，除非我关掉。 [Overview, Ads, Products]
> 19. 到场的人都可以签。 [who signs minutes]
> 20. 我觉得这个 PIC 的 setting 先撇除掉。
> 21. 只有 create 跟 edit 的人都可以了，没问题。但是要记录曾经谁改过。在 minister [minutes] 那边 confirm 到完的时候，就要记录曾经谁改过。before confirm 之前改的不用记录，因为毕竟是签名 authorized 过了嘛。如果改的话，就可以看到是谁改了，没有必要再套多一次签名，但是 at least 知道是谁改的，然后及时 [几时] 改。
> 22. 因为 BIC [PIC] 暂时我没有加这个 setting，所以可以删除掉。
> 旧的 MySpace 的 cover status 和照片那边，资料全部都可以删除掉，因为没有用到了。

"Manager" always means the manager and the assistant manager: both stand on the template *Marketing · Manager* on production. Ask its cells, never a title.

## Rules of this round (beside COMMON.md, which holds)
- Your worktree `C:\Users\wenwe\Venture Portal\.claude\worktrees\mv3-<x>`, branch `feat/marketing-v3-<x>`, from origin/main as of ad87af052, packages installed, `.env.local` there. Scratch `C:\Users\wenwe\AppData\Local\Temp\claude\s\588346841296\scratchpad\a\r2-<x>`. The prototype's server is stopped; start your own on another port only while you need it (`kit/serve.mjs <folder> <port>`), and stop it.
- **Production's database machine rebooted by itself at 10:43 today. Nothing of ours hurries it**: a localhost page reads production — one page at a time, no walks over many pages, answer what repeats from memory or from the sample (`zz-sample`). Never a write.
- Other builders work beside you: tracking (late, 30 days), access (Performance for everybody), chat (attachments, # and the buddies, comments deleted by managers, old My Space data), claim, minutes, product (publishing told, the feed to the POS). Keep swaps small; a shared part goes into `frame/` additively.
- Few words on the page; red only for what somebody is late with themselves.
- A decision goes into the rules file as a dated entry with his words, what it replaced marked; DESIGN.md in place.
- Tests that hold the new rule; the SQL suite; `npm run ai:pages`; the guards. Then the PR (not merged) and a short report. A fresh reviewer reads it, I land it.
- The connector (`src/lib/mcp`) and the phone (the same pages in the app's frame, `components/mkt-app`) follow in the same PR.

## His second answer (27 Dec, afternoon)
> 1. 第 10 个保留给 Finance 那边自己去调。 [no revenue account on a product]
> 2. 第 11 个不需要加“跳过这个月”的按钮，如果没有的话，就按 cancel 吧。所以 product 要能够支持那种 recurring 的 on live powder [ongoing products].
> 3. product 本身要多一个 tab，显示它已经卖了什么 product。recurring 的话，要能显示它这个月卖了什么 product，同时也能显示 on recurring 的正在走什么 product。还可以选择 stop 掉那个 product，或者 cancel 掉正在卖着的 product。到时如果要加回去，再卖，再按加多一次罢了。
> 4. 第 16 个不用紧，没有问题，保留。 5. 第 18 个 OK，没问题。 6. 其他都没问题。，做完先。

## His third message (27 Dec, 17:12), on the product part — verbatim
> 提醒 product 那部分：Marketing View 送去 2990 POS 的不只是 story，spec 等产品资料（spec、story、category）也要送过去，POS 以 Marketing View 这边为准，不要两边各写一份。
> 价钱、combo、哪个尺寸和 compartment 有卖，还是由 POS（Modular）决定，Marketing View 不要改这些。
> 先看有没有别的 session 已经在做 Marketing View → POS 这条线。有的话不要重复做，没有的话就由这里做完。
[Looked 17:15: nobody else does it. So both halves are ours: the portal's feed (PR P) and the POS's side (a PR in wenwei4046/2990s, by the same builder). No price typed for 2990 in Marketing View any more; no price in the feed.]

## His fourth message (17:43): a manager presses for a colleague — whole in `help.md` beside this.

## His fifth message (27 Dec, 17:47): the list of his live test, 16:45–17:17 — verbatim
> Marketing View live 测试清单（27 Dec 16:45–17:17），接着「帮按」那个功能一起改。标「推测」的请先查证。你 round 2 已经改好的就跳过。
>
> 先改：
> 1. 选人名单：没有 login 的人写 "No login"，现在只写 "Free"。Task 没有按钮时写原因。
> 2. Billing 12 月显示 RM 0，但 Finance 已手动开了约 RM62,119 的 Marketing Service invoice（2990、Carres、The Conts、Dream Crafter）。同公司同月已有 invoice 就显示，Submit 前提醒。旧 invoice 怎样算，先问 Finance。
> 3. Jonas 的 left_on 是 30 Nov，还可以分 task，Tracking 也算他。mkt_roster() 只看 status，要看 left_on；旧 task 的名字保留。
>
> Bug：
> 4. Library 新 folder 点不开，要 reload。推测：临时 id new-… 没换成真的（useLibrary makeFolder、Library.tsx thingOf）。
> 5. Meta busy 时 Social Media 从 55,892 掉到 15,246，还显示红色 ↓47%。缺 platform 就写明，不显示升跌 %。
> 6. 从 Billing 开 task 可以换公司，要锁住。
> 7. Recurring 写 every Monday，列的却是星期五（开 run 的日子）。Opens 和 due 都写。
> 8. 人名 NI Ker、Yee RU、Wei EN 大小写错。
> 9. 选公司：CMI 已停还在；The Cont 改 The Conts；Ohana 要不要出现先问。
> 10. Builder › Workflow 选人后、Social Media 回 Overview 时各冻住一次，原因不明，先查不要乱改。
>
> 容易误会：
> 11. 没人完成过 stage 时，Tracking 写 "–"，不要 0%。
> 12. Task page 要有 bill 的 link，已有的 task 也能连去 bill line。
> 13. Start the tasks 只有 icon，加字；开出来的 task 名太长。
> 14. Campaign：Carres 的 24 个 product 选不到；+ Task 会列别家公司的 task；自己打字要提示按 Enter。
> 15. Working Buddy 盖住右下角的字。
> 16. Principal 看 Marketing view 时 menu 没有 Claim；Work List 没有「+」。
>
> 查一查：
> 17. 一个人 20 分钟有 492 个 _rsc request。推测：MktMenu 的 Link 没有 prefetch={false}。
>
> TEST Claude 开头的资料先留着，下一轮测试还要用。
[Never delete a row whose name begins with "TEST Claude" on production. Production's database stood still 17:02:45–17:04:26, inside his test: his 10 may be that.]

## His sixth message (27 Dec, ~18:00), my three questions — verbatim
> 1. 开放 [a manager may approve for an approver too, also what they handed in themselves for its person]
> 2. no need [Ohana is not offered when choosing a company]
> 3. leave it first [how Finance's old December invoices count: nothing for now; they are only shown, and Submit warns]
