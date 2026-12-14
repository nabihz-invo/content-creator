begin;
update public.content_projects set original_idea = '[AIP-13] Still posting screenshots of your app?
Reel 9:16 · 20 s · Offer (launch) · Top (awareness) · 2026-12-14

Objective:
Launch the video and motion offer. Answer what we make, why it sells, who it''s for and how to start, all in one reel. Line to land: ''If it''s on a screen, we can make it move.''

Hook (EN):
Still posting screenshots of your app?

Hook (AR):
ما زلت تنشر لقطات شاشة لتطبيقك؟

Scene plan:
0–2 s  A flat, still Stacko screenshot inside a phone feed frame, hook on top.
2–9 s  Aiphin (PR-11) pulls the screenshot to life: the map moves, a chat types, numbers count up (engine recreations of the real Stacko screens).
9–14 s  What we make: product reels, explainers, brand motion kits, monthly content. Every one in EN and AR.
14–17 s  Who it''s for: apps, SaaS, e-commerce, B2B dashboards. ''No camera crew. No shoot day.''
17–20 s  End card: ''If it''s on a screen, we can make it move.'' + aiphin.me.
Visuals: PR-11 (new), real Stacko screens.

Caption:
A screenshot shows what your product looks like. A video shows what it does.

We turn your real screens into short product reels, explainers and a month of content, in English and Arabic. No camera crew, no shoot day.

If it''s on a screen, we can make it move.

Hashtags:
#Aiphin #MotionGraphics #ProductVideo #SaaSMarketing #MENA #Beirut #ContentCreation

CTA:
Message us · aiphin.me', dedupe_hash = '838c1b6e6305f6933e0d357249427f2fd5d8206487b00e03ff168d5fcb5d2607', source_metadata = source_metadata || jsonb_build_object('publish_date', '2026-12-14'::text, 'content_plan', '{"ID": "AIP-13", "Status": "Idea, awaiting approval", "Publish date": "2026-12-14", "Format": "Reel 9:16", "Duration / slides": "20 s", "Title": "Still posting screenshots of your app?", "Pillar": "Offer (launch)", "Funnel": "Top (awareness)", "Objective": "Launch the video and motion offer. Answer what we make, why it sells, who it''s for and how to start, all in one reel. Line to land: ''If it''s on a screen, we can make it move.''", "Hook EN (on screen, first 1.5 s)": "Still posting screenshots of your app?", "Hook AR": "ما زلت تنشر لقطات شاشة لتطبيقك؟", "Scene plan (beat by beat)": "0–2 s  A flat, still Stacko screenshot inside a phone feed frame, hook on top.\n2–9 s  Aiphin (PR-11) pulls the screenshot to life: the map moves, a chat types, numbers count up (engine recreations of the real Stacko screens).\n9–14 s  What we make: product reels, explainers, brand motion kits, monthly content. Every one in EN and AR.\n14–17 s  Who it''s for: apps, SaaS, e-commerce, B2B dashboards. ''No camera crew. No shoot day.''\n17–20 s  End card: ''If it''s on a screen, we can make it move.'' + aiphin.me.\nVisuals: PR-11 (new), real Stacko screens.", "Caption": "A screenshot shows what your product looks like. A video shows what it does.\n\nWe turn your real screens into short product reels, explainers and a month of content, in English and Arabic. No camera crew, no shoot day.\n\nIf it''s on a screen, we can make it move.", "Hashtags": "#Aiphin #MotionGraphics #ProductVideo #SaaSMarketing #MENA #Beirut #ContentCreation", "CTA": "Message us · aiphin.me"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-13' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2026-12' from public.content_projects where source_metadata->>'plan_id' = 'AIP-13' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-13' and t.name like 'plan-20%' and t.name <> 'plan-2026-12';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2026-12' where p.source_metadata->>'plan_id' = 'AIP-13' on conflict do nothing;
update public.content_projects set original_idea = '[AIP-14] 5 reasons screenshots don''t sell your software
Carousel 4:5 · 6 slides · Teach · Top (awareness) · 2026-12-16

Objective:
Save-worthy lesson for founders and marketing leads who post screenshots and feature lists. Makes the case for motion without selling yet.

Hook (EN):
5 reasons screenshots don''t sell your software

Hook (AR):
5 أسباب تجعل لقطات الشاشة لا تبيع برنامجك

Scene plan:
1  Cover: a hand scrolling past a flat screenshot in a feed (SC-05, screen filled in HTML).
2  No story: a screenshot shows a screen, not a before and after.
3  No focus: the eye doesn''t know where to look (a real dashboard with 40 things on it).
4  Nothing moves, so nothing stops the scroll.
5  Unreadable on a phone: a 16:9 dashboard shrunk to a phone width.
6  Same as every competitor + ''If it''s on a screen, we can make it move.'' + aiphin.me.
Visuals: SC-05 (new), Stacko screens as the examples.

Caption:
Your product works. The screenshot of it doesn''t.

No story, no focus, nothing that moves, too small on a phone, and it looks like every competitor''s post.

Save this for the next time someone asks for ''just a screenshot''.

Hashtags:
#Aiphin #SaaSMarketing #ProductMarketing #MotionGraphics #SocialMedia #MENA

CTA:
Message us · aiphin.me', dedupe_hash = '214b308c37305176977c395787cdef80a0fb8d6e2ce6a2a904f193c31e1c9d38', source_metadata = source_metadata || jsonb_build_object('publish_date', '2026-12-16'::text, 'content_plan', '{"ID": "AIP-14", "Status": "Idea, awaiting approval", "Publish date": "2026-12-16", "Format": "Carousel 4:5", "Duration / slides": "6 slides", "Title": "5 reasons screenshots don''t sell your software", "Pillar": "Teach", "Funnel": "Top (awareness)", "Objective": "Save-worthy lesson for founders and marketing leads who post screenshots and feature lists. Makes the case for motion without selling yet.", "Hook EN (on screen, first 1.5 s)": "5 reasons screenshots don''t sell your software", "Hook AR": "5 أسباب تجعل لقطات الشاشة لا تبيع برنامجك", "Scene plan (beat by beat)": "1  Cover: a hand scrolling past a flat screenshot in a feed (SC-05, screen filled in HTML).\n2  No story: a screenshot shows a screen, not a before and after.\n3  No focus: the eye doesn''t know where to look (a real dashboard with 40 things on it).\n4  Nothing moves, so nothing stops the scroll.\n5  Unreadable on a phone: a 16:9 dashboard shrunk to a phone width.\n6  Same as every competitor + ''If it''s on a screen, we can make it move.'' + aiphin.me.\nVisuals: SC-05 (new), Stacko screens as the examples.", "Caption": "Your product works. The screenshot of it doesn''t.\n\nNo story, no focus, nothing that moves, too small on a phone, and it looks like every competitor''s post.\n\nSave this for the next time someone asks for ''just a screenshot''.", "Hashtags": "#Aiphin #SaaSMarketing #ProductMarketing #MotionGraphics #SocialMedia #MENA", "CTA": "Message us · aiphin.me"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-14' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2026-12' from public.content_projects where source_metadata->>'plan_id' = 'AIP-14' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-14' and t.name like 'plan-20%' and t.name <> 'plan-2026-12';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2026-12' where p.source_metadata->>'plan_id' = 'AIP-14' on conflict do nothing;
update public.content_projects set original_idea = '[AIP-15] We built this product. Then we made it move.
Reel 9:16 · 25 s · Proof: our work · Middle (consideration) · 2026-12-18

Objective:
Proof from our own product. Show the Stacko videos we made: the screenshot next to the animated version. Note: AIP-08 already introduced Stacko as a product we built; this one is about the motion work, not the product.

Hook (EN):
We built this product. Then we made it move.

Hook (AR):
بنينا هذا المنتج. ثم جعلناه يتحرّك.

Scene plan:
0–3 s  Split frame: still Stacko map screenshot (left) and the same map animated (right).
3–10 s  ''Before / after'' pairs: map → trucks on routes; logo file → the dot logo build; phone chat screenshot → chat typing.
10–20 s  Fast cut of the real Stacko reels we published (NOV-03, NOV-01, D30-05 …).
20–25 s  End card: ''Your product next.'' + aiphin.me.
Visuals: Stacko screens and finished Stacko reels only, no new images.

Caption:
Stacko is a product by Aiphin. We built it, then we made every video for it, from the live map to the logo.

Same team, same engine, your product next.

Hashtags:
#Aiphin #Stacko #MotionGraphics #ProductVideo #BeforeAndAfter #MENA

CTA:
See what we build · aiphin.me', dedupe_hash = '039c948c2a9a324a9918b434313c801e6e5a5d8f9d9dd0e47cd3f32a88d0002a', source_metadata = source_metadata || jsonb_build_object('publish_date', '2026-12-18'::text, 'content_plan', '{"ID": "AIP-15", "Status": "Idea, awaiting approval", "Publish date": "2026-12-18", "Format": "Reel 9:16", "Duration / slides": "25 s", "Title": "We built this product. Then we made it move.", "Pillar": "Proof: our work", "Funnel": "Middle (consideration)", "Objective": "Proof from our own product. Show the Stacko videos we made: the screenshot next to the animated version. Note: AIP-08 already introduced Stacko as a product we built; this one is about the motion work, not the product.", "Hook EN (on screen, first 1.5 s)": "We built this product. Then we made it move.", "Hook AR": "بنينا هذا المنتج. ثم جعلناه يتحرّك.", "Scene plan (beat by beat)": "0–3 s  Split frame: still Stacko map screenshot (left) and the same map animated (right).\n3–10 s  ''Before / after'' pairs: map → trucks on routes; logo file → the dot logo build; phone chat screenshot → chat typing.\n10–20 s  Fast cut of the real Stacko reels we published (NOV-03, NOV-01, D30-05 …).\n20–25 s  End card: ''Your product next.'' + aiphin.me.\nVisuals: Stacko screens and finished Stacko reels only, no new images.", "Caption": "Stacko is a product by Aiphin. We built it, then we made every video for it, from the live map to the logo.\n\nSame team, same engine, your product next.", "Hashtags": "#Aiphin #Stacko #MotionGraphics #ProductVideo #BeforeAndAfter #MENA", "CTA": "See what we build · aiphin.me"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-15' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2026-12' from public.content_projects where source_metadata->>'plan_id' = 'AIP-15' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-15' and t.name like 'plan-20%' and t.name <> 'plan-2026-12';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2026-12' where p.source_metadata->>'plan_id' = 'AIP-15' on conflict do nothing;
update public.content_projects set original_idea = '[AIP-16] One idea. 20 seconds. Two languages.
Reel 9:16 · 30 s · Behind the scenes · Middle (consideration) · 2026-12-21

Objective:
Show the process so the work feels real and repeatable: brief → storyboard → animation → English version → Arabic version.

Hook (EN):
One idea. 20 seconds. Two languages.

Hook (AR):
فكرة واحدة. 20 ثانية. لغتان.

Scene plan:
0–3 s  Hook over the storyboard desk (SC-04).
3–8 s  The brief: a short card with goal, audience, where it will be posted.
8–14 s  Storyboard: frames sketched on the desk turn into boxes on screen.
14–22 s  Animation: the timeline plays, a Stacko scene builds up (engine).
22–27 s  The same reel side by side: English version, then the Arabic version mirrored right to left.
27–30 s  End card + aiphin.me.
Visuals: SC-04 (new), engine recreation of a Stacko reel.

Caption:
Every video we make starts with one idea and ends as two finished versions: English and Arabic, each laid out for its own language.

Brief, storyboard, animation, then both versions.

Hashtags:
#Aiphin #BehindTheScenes #MotionDesign #ArabicContent #ProductVideo #MENA

CTA:
Start a project · aiphin.me', dedupe_hash = '7983a2a16f3c4239a65f976323b7ba55246ac720f14d5be5e455bdac889b79c4', source_metadata = source_metadata || jsonb_build_object('publish_date', '2026-12-21'::text, 'content_plan', '{"ID": "AIP-16", "Status": "Idea, awaiting approval", "Publish date": "2026-12-21", "Format": "Reel 9:16", "Duration / slides": "30 s", "Title": "One idea. 20 seconds. Two languages.", "Pillar": "Behind the scenes", "Funnel": "Middle (consideration)", "Objective": "Show the process so the work feels real and repeatable: brief → storyboard → animation → English version → Arabic version.", "Hook EN (on screen, first 1.5 s)": "One idea. 20 seconds. Two languages.", "Hook AR": "فكرة واحدة. 20 ثانية. لغتان.", "Scene plan (beat by beat)": "0–3 s  Hook over the storyboard desk (SC-04).\n3–8 s  The brief: a short card with goal, audience, where it will be posted.\n8–14 s  Storyboard: frames sketched on the desk turn into boxes on screen.\n14–22 s  Animation: the timeline plays, a Stacko scene builds up (engine).\n22–27 s  The same reel side by side: English version, then the Arabic version mirrored right to left.\n27–30 s  End card + aiphin.me.\nVisuals: SC-04 (new), engine recreation of a Stacko reel.", "Caption": "Every video we make starts with one idea and ends as two finished versions: English and Arabic, each laid out for its own language.\n\nBrief, storyboard, animation, then both versions.", "Hashtags": "#Aiphin #BehindTheScenes #MotionDesign #ArabicContent #ProductVideo #MENA", "CTA": "Start a project · aiphin.me"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-16' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2026-12' from public.content_projects where source_metadata->>'plan_id' = 'AIP-16' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-16' and t.name like 'plan-20%' and t.name <> 'plan-2026-12';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2026-12' where p.source_metadata->>'plan_id' = 'AIP-16' on conflict do nothing;
update public.content_projects set original_idea = '[AIP-17] What''s inside a product motion reel
Carousel 4:5 · 6 slides · Offer · Bottom (conversion) · 2026-12-23

Objective:
Make the Product motion reel package concrete: deliverables, the 4 steps, what we need from the client, turnaround (5 working days). Price is quoted in chat, not on the post.

Hook (EN):
What''s inside a product motion reel

Hook (AR):
ماذا يتضمّن فيديو المنتج المتحرّك؟

Scene plan:
1  Cover: phone frame playing a Stacko reel still + Aiphin pointing (PR-02).
2  You get: one 15–30 s reel from your real screens, captions, a cover, an EN and an AR version.
3  The 4 steps: brief → storyboard → animation → two versions.
4  What we need from you: your screens or a login to a demo, your logo, one goal.
5  Turnaround: 5 working days. Storyboard by day 2, first cut by day 4, final EN + AR by day 5, after one review round.
6  Close + aiphin.me.
Visuals: PR-02 (approved), Stacko reel stills.

Caption:
One reel, made from your real screens. Captions, a cover, and a separate English and Arabic version.

We need your screens, your logo and one goal. We handle the rest.

Ready in 5 working days.

Hashtags:
#Aiphin #ProductVideo #MotionGraphics #SaaSMarketing #MENA

CTA:
Message us · aiphin.me', dedupe_hash = 'b061db3cbf203ab2bc21d75accf36043e7cb2dfa7264d1d7912f9dd84d9e1619', source_metadata = source_metadata || jsonb_build_object('publish_date', '2026-12-23'::text, 'content_plan', '{"ID": "AIP-17", "Status": "Idea, awaiting approval", "Publish date": "2026-12-23", "Format": "Carousel 4:5", "Duration / slides": "6 slides", "Title": "What''s inside a product motion reel", "Pillar": "Offer", "Funnel": "Bottom (conversion)", "Objective": "Make the Product motion reel package concrete: deliverables, the 4 steps, what we need from the client, turnaround (5 working days). Price is quoted in chat, not on the post.", "Hook EN (on screen, first 1.5 s)": "What''s inside a product motion reel", "Hook AR": "ماذا يتضمّن فيديو المنتج المتحرّك؟", "Scene plan (beat by beat)": "1  Cover: phone frame playing a Stacko reel still + Aiphin pointing (PR-02).\n2  You get: one 15–30 s reel from your real screens, captions, a cover, an EN and an AR version.\n3  The 4 steps: brief → storyboard → animation → two versions.\n4  What we need from you: your screens or a login to a demo, your logo, one goal.\n5  Turnaround: 5 working days. Storyboard by day 2, first cut by day 4, final EN + AR by day 5, after one review round.\n6  Close + aiphin.me.\nVisuals: PR-02 (approved), Stacko reel stills.", "Caption": "One reel, made from your real screens. Captions, a cover, and a separate English and Arabic version.\n\nWe need your screens, your logo and one goal. We handle the rest.\n\nReady in 5 working days.", "Hashtags": "#Aiphin #ProductVideo #MotionGraphics #SaaSMarketing #MENA", "CTA": "Message us · aiphin.me"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-17' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2026-12' from public.content_projects where source_metadata->>'plan_id' = 'AIP-17' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-17' and t.name like 'plan-20%' and t.name <> 'plan-2026-12';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2026-12' where p.source_metadata->>'plan_id' = 'AIP-17' on conflict do nothing;
update public.content_projects set original_idea = '[AIP-18] You have one second.
Reel 9:16 · 15 s · Teach · Top (awareness) · 2026-12-28

Objective:
Engagement lesson on the first second. The same video with three different openings; viewers vote in the comments.

Hook (EN):
You have one second.

Hook (AR):
لديك ثانية واحدة.

Scene plan:
0–2 s  ''You have one second.'' over a thumb scrolling (SC-05).
2–5 s  Opening 1: a slow logo fade.
5–8 s  Opening 2: a question on screen.
8–11 s  Opening 3: the product already moving (Stacko map, trucks).
11–15 s  ''Which one stops you? Comment 1, 2 or 3.'' + aiphin.me.
Visuals: SC-05 (new), Stacko engine scenes.

Caption:
Three openings, same video. Which one would stop your thumb?

Comment 1, 2 or 3. We''ll share which one held people longest.

Hashtags:
#Aiphin #VideoMarketing #Hooks #MotionGraphics #SocialMediaTips #MENA

CTA:
Comment 1, 2 or 3', dedupe_hash = '623a10b85162d8f8405400a2bf43b6564ce557c853a8148e6c427131ada33028', source_metadata = source_metadata || jsonb_build_object('publish_date', '2026-12-28'::text, 'content_plan', '{"ID": "AIP-18", "Status": "Idea, awaiting approval", "Publish date": "2026-12-28", "Format": "Reel 9:16", "Duration / slides": "15 s", "Title": "You have one second.", "Pillar": "Teach", "Funnel": "Top (awareness)", "Objective": "Engagement lesson on the first second. The same video with three different openings; viewers vote in the comments.", "Hook EN (on screen, first 1.5 s)": "You have one second.", "Hook AR": "لديك ثانية واحدة.", "Scene plan (beat by beat)": "0–2 s  ''You have one second.'' over a thumb scrolling (SC-05).\n2–5 s  Opening 1: a slow logo fade.\n5–8 s  Opening 2: a question on screen.\n8–11 s  Opening 3: the product already moving (Stacko map, trucks).\n11–15 s  ''Which one stops you? Comment 1, 2 or 3.'' + aiphin.me.\nVisuals: SC-05 (new), Stacko engine scenes.", "Caption": "Three openings, same video. Which one would stop your thumb?\n\nComment 1, 2 or 3. We''ll share which one held people longest.", "Hashtags": "#Aiphin #VideoMarketing #Hooks #MotionGraphics #SocialMediaTips #MENA", "CTA": "Comment 1, 2 or 3"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-18' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2026-12' from public.content_projects where source_metadata->>'plan_id' = 'AIP-18' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-18' and t.name like 'plan-20%' and t.name <> 'plan-2026-12';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2026-12' where p.source_metadata->>'plan_id' = 'AIP-18' on conflict do nothing;
update public.content_projects set original_idea = '[AIP-19] Myth: you need a film crew.
Static post 4:5 · 1 image · Teach (myth vs fact) · Top (awareness) · 2026-12-30

Objective:
Remove the biggest objection to video: cost and effort of a shoot.

Hook (EN):
Myth: you need a film crew.

Hook (AR):
خرافة: تحتاج إلى فريق تصوير.

Scene plan:
Top half: the empty film set (SC-03), dimmed, labelled ''Myth''.
Bottom half: a clean laptop with a Stacko scene, labelled ''Fact: if it''s on a screen, we animate it from your real screens. No shoot day.''
Footer: aiphin.me.
Visuals: SC-03 (new), a Stacko screen.

Caption:
You don''t need lights, a camera and a shoot day to show your product.

If it''s on a screen, we animate it from your real screens.

Hashtags:
#Aiphin #MythVsFact #ProductVideo #MotionGraphics #MENA

CTA:
Message us · aiphin.me', dedupe_hash = '409ab38d58f1cd8eacb9c891405903e2f92137ec6564ca3ce4c508c3b22f7de5', source_metadata = source_metadata || jsonb_build_object('publish_date', '2026-12-30'::text, 'content_plan', '{"ID": "AIP-19", "Status": "Idea, awaiting approval", "Publish date": "2026-12-30", "Format": "Static post 4:5", "Duration / slides": "1 image", "Title": "Myth: you need a film crew.", "Pillar": "Teach (myth vs fact)", "Funnel": "Top (awareness)", "Objective": "Remove the biggest objection to video: cost and effort of a shoot.", "Hook EN (on screen, first 1.5 s)": "Myth: you need a film crew.", "Hook AR": "خرافة: تحتاج إلى فريق تصوير.", "Scene plan (beat by beat)": "Top half: the empty film set (SC-03), dimmed, labelled ''Myth''.\nBottom half: a clean laptop with a Stacko scene, labelled ''Fact: if it''s on a screen, we animate it from your real screens. No shoot day.''\nFooter: aiphin.me.\nVisuals: SC-03 (new), a Stacko screen.", "Caption": "You don''t need lights, a camera and a shoot day to show your product.\n\nIf it''s on a screen, we animate it from your real screens.", "Hashtags": "#Aiphin #MythVsFact #ProductVideo #MotionGraphics #MENA", "CTA": "Message us · aiphin.me"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-19' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2026-12' from public.content_projects where source_metadata->>'plan_id' = 'AIP-19' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-19' and t.name like 'plan-20%' and t.name <> 'plan-2026-12';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2026-12' where p.source_metadata->>'plan_id' = 'AIP-19' on conflict do nothing;
update public.content_projects set original_idea = '[AIP-20] Hi, I''m Aiphin. Why one video should be two.
Reel 9:16 · 30 s · Teach (mascot) · Middle (consideration) · 2027-01-04

Objective:
Mascot lesson on bilingual video: a crowded two-language subtitle frame vs separate, clean EN and AR versions.

Hook (EN):
Hi, I''m Aiphin. Why one video should be two.

Hook (AR):
مرحباً، أنا أيفِن. لماذا يجب أن يكون الفيديو الواحد فيديوين؟

Scene plan:
0–3 s  Aiphin explaining (PR-09), hook.
3–10 s  A crowded frame: English and Arabic subtitles stacked over a product shot. Aiphin squints at it (PR-10).
10–20 s  The fix: the clean English version and the clean Arabic version side by side, the Arabic laid out right to left.
20–26 s  ''Each language gets its own layout, its own captions, its own cover.''
26–30 s  End card: ''Chat with Aiphin'' + aiphin.me.
Visuals: PR-09 and PR-10 (new). Voice-over in the Aiphin voice if the reference recording is ready.

Caption:
Two languages in one frame means two half-read captions.

We make one video into two finished versions, one English and one Arabic, each laid out for how its readers read.

Hashtags:
#Aiphin #ArabicContent #Bilingual #VideoMarketing #MENA #Beirut

CTA:
Chat with Aiphin · aiphin.me', dedupe_hash = '2697f42460b6e9504d1a0ee5ce1fe044ae8ad97a1870f7cc44da3f7912fd8e5a', source_metadata = source_metadata || jsonb_build_object('publish_date', '2027-01-04'::text, 'content_plan', '{"ID": "AIP-20", "Status": "Idea, awaiting approval", "Publish date": "2027-01-04", "Format": "Reel 9:16", "Duration / slides": "30 s", "Title": "Hi, I''m Aiphin. Why one video should be two.", "Pillar": "Teach (mascot)", "Funnel": "Middle (consideration)", "Objective": "Mascot lesson on bilingual video: a crowded two-language subtitle frame vs separate, clean EN and AR versions.", "Hook EN (on screen, first 1.5 s)": "Hi, I''m Aiphin. Why one video should be two.", "Hook AR": "مرحباً، أنا أيفِن. لماذا يجب أن يكون الفيديو الواحد فيديوين؟", "Scene plan (beat by beat)": "0–3 s  Aiphin explaining (PR-09), hook.\n3–10 s  A crowded frame: English and Arabic subtitles stacked over a product shot. Aiphin squints at it (PR-10).\n10–20 s  The fix: the clean English version and the clean Arabic version side by side, the Arabic laid out right to left.\n20–26 s  ''Each language gets its own layout, its own captions, its own cover.''\n26–30 s  End card: ''Chat with Aiphin'' + aiphin.me.\nVisuals: PR-09 and PR-10 (new). Voice-over in the Aiphin voice if the reference recording is ready.", "Caption": "Two languages in one frame means two half-read captions.\n\nWe make one video into two finished versions, one English and one Arabic, each laid out for how its readers read.", "Hashtags": "#Aiphin #ArabicContent #Bilingual #VideoMarketing #MENA #Beirut", "CTA": "Chat with Aiphin · aiphin.me"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-20' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2027-01' from public.content_projects where source_metadata->>'plan_id' = 'AIP-20' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-20' and t.name like 'plan-20%' and t.name <> 'plan-2027-01';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2027-01' where p.source_metadata->>'plan_id' = 'AIP-20' on conflict do nothing;
update public.content_projects set original_idea = '[AIP-21] 5 things we can animate from your screens
Carousel 4:5 · 6 slides · Proof: our work · Middle (consideration) · 2027-01-06

Objective:
Show range: dashboards, maps, chats, invoices and documents, logos. Each slide a still frame from a real reel.

Hook (EN):
5 things we can animate from your screens

Hook (AR):
5 أشياء نحرّكها من شاشاتك

Scene plan:
1  Cover: grid of five still frames.
2  Dashboards (Stacko live-map dashboard).
3  Maps (trucks on routes).
4  Chats (Telegram / phone chat typing).
5  Invoices and documents (invoice → draft).
6  Logos (the dot logo build) + ''Watch them move: link in bio'' + aiphin.me.
Visuals: Stacko screens and reel stills only, no new images.

Caption:
Dashboards, maps, chats, invoices and logos: if it''s on a screen, we can make it move.

Every frame here is from a real reel we made for Stacko, our own product.

Hashtags:
#Aiphin #MotionGraphics #ProductVideo #UIAnimation #MENA

CTA:
See what we build · aiphin.me', dedupe_hash = '61c9c8574e4a6d13f3641b9196e389170c65f535c2cfdf415cd320a89905977f', source_metadata = source_metadata || jsonb_build_object('publish_date', '2027-01-06'::text, 'content_plan', '{"ID": "AIP-21", "Status": "Idea, awaiting approval", "Publish date": "2027-01-06", "Format": "Carousel 4:5", "Duration / slides": "6 slides", "Title": "5 things we can animate from your screens", "Pillar": "Proof: our work", "Funnel": "Middle (consideration)", "Objective": "Show range: dashboards, maps, chats, invoices and documents, logos. Each slide a still frame from a real reel.", "Hook EN (on screen, first 1.5 s)": "5 things we can animate from your screens", "Hook AR": "5 أشياء نحرّكها من شاشاتك", "Scene plan (beat by beat)": "1  Cover: grid of five still frames.\n2  Dashboards (Stacko live-map dashboard).\n3  Maps (trucks on routes).\n4  Chats (Telegram / phone chat typing).\n5  Invoices and documents (invoice → draft).\n6  Logos (the dot logo build) + ''Watch them move: link in bio'' + aiphin.me.\nVisuals: Stacko screens and reel stills only, no new images.", "Caption": "Dashboards, maps, chats, invoices and logos: if it''s on a screen, we can make it move.\n\nEvery frame here is from a real reel we made for Stacko, our own product.", "Hashtags": "#Aiphin #MotionGraphics #ProductVideo #UIAnimation #MENA", "CTA": "See what we build · aiphin.me"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-21' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2027-01' from public.content_projects where source_metadata->>'plan_id' = 'AIP-21' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-21' and t.name like 'plan-20%' and t.name <> 'plan-2027-01';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2027-01' where p.source_metadata->>'plan_id' = 'AIP-21' on conflict do nothing;
update public.content_projects set original_idea = '[AIP-22] Your logo, before and after.
Reel 9:16 · 12 s · Offer (brand kit) · Bottom (conversion) · 2027-01-08

Objective:
Sell the Brand motion kit: animated logo, end card, lower third. Uses our own logos (Aiphin, Stacko), not a client''s.

Hook (EN):
Your logo, before and after.

Hook (AR):
شعارك، قبل وبعد.

Scene plan:
0–2 s  ''Before'': the flat Stacko logo on white.
2–7 s  ''After'': the same logo built from particles (engine dot build), then an end card.
7–10 s  A lower third and a transition from the same kit.
10–12 s  ''Brand motion kit: reuse it on every video.'' + aiphin.me.
Visuals: Stacko logo and engine particle build, no new images.

Caption:
A logo file sits still. A brand motion kit gives it an entrance, an end card, lower thirds and transitions you reuse on every video.

Hashtags:
#Aiphin #LogoAnimation #BrandKit #MotionDesign #MENA

CTA:
Start a project · aiphin.me', dedupe_hash = '8e2880a279462da035febdfb8f63d962839660ef83d1bb0c9d32b988dfa0a99c', source_metadata = source_metadata || jsonb_build_object('publish_date', '2027-01-08'::text, 'content_plan', '{"ID": "AIP-22", "Status": "Idea, awaiting approval", "Publish date": "2027-01-08", "Format": "Reel 9:16", "Duration / slides": "12 s", "Title": "Your logo, before and after.", "Pillar": "Offer (brand kit)", "Funnel": "Bottom (conversion)", "Objective": "Sell the Brand motion kit: animated logo, end card, lower third. Uses our own logos (Aiphin, Stacko), not a client''s.", "Hook EN (on screen, first 1.5 s)": "Your logo, before and after.", "Hook AR": "شعارك، قبل وبعد.", "Scene plan (beat by beat)": "0–2 s  ''Before'': the flat Stacko logo on white.\n2–7 s  ''After'': the same logo built from particles (engine dot build), then an end card.\n7–10 s  A lower third and a transition from the same kit.\n10–12 s  ''Brand motion kit: reuse it on every video.'' + aiphin.me.\nVisuals: Stacko logo and engine particle build, no new images.", "Caption": "A logo file sits still. A brand motion kit gives it an entrance, an end card, lower thirds and transitions you reuse on every video.", "Hashtags": "#Aiphin #LogoAnimation #BrandKit #MotionDesign #MENA", "CTA": "Start a project · aiphin.me"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-22' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2027-01' from public.content_projects where source_metadata->>'plan_id' = 'AIP-22' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-22' and t.name like 'plan-20%' and t.name <> 'plan-2027-01';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2027-01' where p.source_metadata->>'plan_id' = 'AIP-22' on conflict do nothing;
update public.content_projects set original_idea = '[AIP-23] A month of content, planned and made.
Carousel 4:5 · 6 slides · Offer (monthly pack) · Bottom (conversion) · 2027-01-11

Objective:
Sell the Monthly content pack: a content plan, 4 reels and 8 posts or carousels a month, EN + AR, one review round. Plan → approve → we produce → you post. Price is quoted in chat, not on the post.

Hook (EN):
A month of content, planned and made.

Hook (AR):
شهر كامل من المحتوى، مخطّط ومُنفّذ.

Scene plan:
1  Cover: a month calendar with posts placed on it (HTML) + Aiphin pointing (PR-02).
2  Plan: we send the month''s ideas.
3  Approve: you review and approve each one.
4  We produce: reels, carousels, posts, EN and AR.
5  What''s in a month: the content plan, 4 reels, 8 posts and carousels, captions in EN and AR, one review round.
6  You post + aiphin.me.
Visuals: PR-02 (approved), HTML calendar.

Caption:
A steady feed without hiring a team. Every month: a content plan, 4 reels and 8 posts and carousels, in English and Arabic.

We plan the month, you approve it, we make every post, you post.

Hashtags:
#Aiphin #ContentPlan #SocialMediaManagement #ArabicContent #MENA

CTA:
Message us · aiphin.me', dedupe_hash = 'f5c8abea3c40a1772835b0393544c84779ab5af6d909111a59faf173f455c472', source_metadata = source_metadata || jsonb_build_object('publish_date', '2027-01-11'::text, 'content_plan', '{"ID": "AIP-23", "Status": "Idea, awaiting approval", "Publish date": "2027-01-11", "Format": "Carousel 4:5", "Duration / slides": "6 slides", "Title": "A month of content, planned and made.", "Pillar": "Offer (monthly pack)", "Funnel": "Bottom (conversion)", "Objective": "Sell the Monthly content pack: a content plan, 4 reels and 8 posts or carousels a month, EN + AR, one review round. Plan → approve → we produce → you post. Price is quoted in chat, not on the post.", "Hook EN (on screen, first 1.5 s)": "A month of content, planned and made.", "Hook AR": "شهر كامل من المحتوى، مخطّط ومُنفّذ.", "Scene plan (beat by beat)": "1  Cover: a month calendar with posts placed on it (HTML) + Aiphin pointing (PR-02).\n2  Plan: we send the month''s ideas.\n3  Approve: you review and approve each one.\n4  We produce: reels, carousels, posts, EN and AR.\n5  What''s in a month: the content plan, 4 reels, 8 posts and carousels, captions in EN and AR, one review round.\n6  You post + aiphin.me.\nVisuals: PR-02 (approved), HTML calendar.", "Caption": "A steady feed without hiring a team. Every month: a content plan, 4 reels and 8 posts and carousels, in English and Arabic.\n\nWe plan the month, you approve it, we make every post, you post.", "Hashtags": "#Aiphin #ContentPlan #SocialMediaManagement #ArabicContent #MENA", "CTA": "Message us · aiphin.me"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-23' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2027-01' from public.content_projects where source_metadata->>'plan_id' = 'AIP-23' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-23' and t.name like 'plan-20%' and t.name <> 'plan-2027-01';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2027-01' where p.source_metadata->>'plan_id' = 'AIP-23' on conflict do nothing;
update public.content_projects set original_idea = '[AIP-24] Send us one screenshot. We''ll show you how it moves.
Reel 9:16 · 20 s · Engagement · Bottom (conversion) · 2027-01-13

Objective:
Lead magnet: a free 5-second motion sample from one screenshot (one per company). Turns viewers into briefs.

Hook (EN):
Send us one screenshot. We''ll show you how it moves.

Hook (AR):
أرسل لنا لقطة شاشة واحدة، ونُريك كيف تتحرّك.

Scene plan:
0–3 s  Aiphin catches a floating screenshot card (PR-12), hook.
3–13 s  A plain viewer-style screenshot (a Stacko screen) turns into a 5 s motion sample.
13–17 s  ''Send us one screenshot. We''ll send back a free 5-second sample.''
17–20 s  End card + aiphin.me.
Visuals: PR-12 (new), a Stacko screen.

Caption:
Send us one screenshot of your app, site or dashboard. We''ll send back a free 5-second sample of how it could move.

One free sample per company.

Hashtags:
#Aiphin #MotionGraphics #ProductVideo #FreeSample #MENA

CTA:
Send it to us · aiphin.me', dedupe_hash = 'f61fd531d87d48b76829d838fcf9992016dcb024a232bf255365ae836a63c969', source_metadata = source_metadata || jsonb_build_object('publish_date', '2027-01-13'::text, 'content_plan', '{"ID": "AIP-24", "Status": "Idea, awaiting approval", "Publish date": "2027-01-13", "Format": "Reel 9:16", "Duration / slides": "20 s", "Title": "Send us one screenshot. We''ll show you how it moves.", "Pillar": "Engagement", "Funnel": "Bottom (conversion)", "Objective": "Lead magnet: a free 5-second motion sample from one screenshot (one per company). Turns viewers into briefs.", "Hook EN (on screen, first 1.5 s)": "Send us one screenshot. We''ll show you how it moves.", "Hook AR": "أرسل لنا لقطة شاشة واحدة، ونُريك كيف تتحرّك.", "Scene plan (beat by beat)": "0–3 s  Aiphin catches a floating screenshot card (PR-12), hook.\n3–13 s  A plain viewer-style screenshot (a Stacko screen) turns into a 5 s motion sample.\n13–17 s  ''Send us one screenshot. We''ll send back a free 5-second sample.''\n17–20 s  End card + aiphin.me.\nVisuals: PR-12 (new), a Stacko screen.", "Caption": "Send us one screenshot of your app, site or dashboard. We''ll send back a free 5-second sample of how it could move.\n\nOne free sample per company.", "Hashtags": "#Aiphin #MotionGraphics #ProductVideo #FreeSample #MENA", "CTA": "Send it to us · aiphin.me"}'::jsonb) where source_metadata->>'plan_id' = 'AIP-24' and status = 'new';
insert into public.tags (workspace_id, name) select workspace_id, 'plan-2027-01' from public.content_projects where source_metadata->>'plan_id' = 'AIP-24' on conflict do nothing;
delete from public.project_tags pt using public.tags t, public.content_projects p where pt.tag_id = t.id and pt.project_id = p.id and p.source_metadata->>'plan_id' = 'AIP-24' and t.name like 'plan-20%' and t.name <> 'plan-2027-01';
insert into public.project_tags (project_id, tag_id) select p.id, t.id from public.content_projects p join public.tags t on t.workspace_id = p.workspace_id and t.name = 'plan-2027-01' where p.source_metadata->>'plan_id' = 'AIP-24' on conflict do nothing;
select public.transition_project(p.id, 'cancelled', null, '{"reason": "Not approved by the owner (2026-11-12); replaced by AIP-24"}'::jsonb, 'new') from public.content_projects p join public.brands b on b.id = p.brand_id where b.name = 'Aiphin' and p.source_metadata->>'plan_id' = 'AIP-12';
commit;
