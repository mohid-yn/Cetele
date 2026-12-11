#!/usr/bin/env python3
"""Generate a properly formatted PRD.docx using only the Python stdlib (zipfile).
A .docx is an OOXML package: a zip of XML parts. We hand-build the parts we need.
"""
import zipfile
from xml.sax.saxutils import escape

ACCENT = "1F7A5A"      # deep green
ACCENT_LT = "E3F0EB"   # light green (table header / shading)
MUTED = "5A6B63"
RULE = "C9D6CF"

# ---------- low-level run / paragraph builders ----------

def run(text, *, bold=False, italic=False, color=None, size=None, font=None):
    rpr = "<w:rPr>"
    if bold: rpr += "<w:b/>"
    if italic: rpr += "<w:i/>"
    if color: rpr += f'<w:color w:val="{color}"/>'
    if size: rpr += f'<w:sz w:val="{size*2}"/><w:szCs w:val="{size*2}"/>'
    if font: rpr += f'<w:rFonts w:ascii="{font}" w:hAnsi="{font}"/>'
    rpr += "</w:rPr>"
    # support inline emphasis tokens already split by caller; here text is plain
    return f'<w:r>{rpr}<w:t xml:space="preserve">{escape(text)}</w:t></w:r>'

def runs_from_segments(segments):
    """segments: list of (text, fmt-dict)."""
    return "".join(run(t, **f) for t, f in segments)

def para(content_runs, *, style=None, spacing_before=0, spacing_after=120,
         shading=None, keep=False):
    ppr = "<w:pPr>"
    if style: ppr += f'<w:pStyle w:val="{style}"/>'
    if shading: ppr += f'<w:shd w:val="clear" w:color="auto" w:fill="{shading}"/>'
    if keep: ppr += "<w:keepNext/>"
    ppr += f'<w:spacing w:before="{spacing_before}" w:after="{spacing_after}"/>'
    ppr += "</w:pPr>"
    return f"<w:p>{ppr}{content_runs}</w:p>"

def heading(text, level=1):
    style = f"Heading{level}"
    color = ACCENT
    size = 18 if level == 1 else 14
    return para(run(text, bold=True, color=color, size=size, font="Calibri"),
                style=style, spacing_before=240, spacing_after=120, keep=True)

def title(text, subtitle=None):
    out = para(run(text, bold=True, color=ACCENT, size=30, font="Calibri Light"),
               spacing_before=0, spacing_after=40)
    if subtitle:
        out += para(run(subtitle, italic=True, color=MUTED, size=12),
                    spacing_after=160)
    return out

def normal(segments, **kw):
    if isinstance(segments, str):
        segments = [(segments, {})]
    return para(runs_from_segments(segments), **kw)

def bullet(segments, level=0):
    if isinstance(segments, str):
        segments = [(segments, {})]
    ppr = ('<w:pPr><w:pStyle w:val="ListBullet"/>'
           f'<w:numPr><w:ilvl w:val="{level}"/><w:numId w:val="1"/></w:numPr>'
           '<w:spacing w:after="60"/></w:pPr>')
    return f"<w:p>{ppr}{runs_from_segments(segments)}</w:p>"

def hrule():
    return ('<w:p><w:pPr><w:pBdr>'
            f'<w:bottom w:val="single" w:sz="6" w:space="6" w:color="{RULE}"/>'
            '</w:pBdr><w:spacing w:after="160"/></w:pPr></w:p>')

# ---------- table builder ----------

def _cell(segments, *, header=False, width=None, fill=None):
    fill = fill or (ACCENT_LT if header else None)
    tcpr = "<w:tcPr>"
    if width: tcpr += f'<w:tcW w:w="{width}" w:type="dxa"/>'
    if fill: tcpr += f'<w:shd w:val="clear" w:color="auto" w:fill="{fill}"/>'
    tcpr += '<w:vAlign w:val="center"/></w:tcPr>'
    if isinstance(segments, str):
        segments = [(segments, {})]
    if header:
        segments = [(t, {**f, "bold": True, "color": ACCENT}) for t, f in segments]
    body = runs_from_segments(segments)
    ppr = '<w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr>'
    return f"<w:tc>{tcpr}<w:p>{ppr}{body}</w:p></w:tc>"

def table(rows, widths=None):
    n = len(rows[0])
    widths = widths or [int(9360 / n)] * n
    grid = "<w:tblGrid>" + "".join(f'<w:gridCol w:w="{w}"/>' for w in widths) + "</w:tblGrid>"
    border = f'w:val="single" w:sz="4" w:space="0" w:color="{RULE}"'
    borders = ("<w:tblBorders>"
               f'<w:top {border}/><w:left {border}/><w:bottom {border}/>'
               f'<w:right {border}/><w:insideH {border}/><w:insideV {border}/>'
               "</w:tblBorders>")
    tblpr = ('<w:tblPr><w:tblW w:w="9360" w:type="dxa"/>'
             '<w:tblLayout w:type="fixed"/>' + borders +
             '<w:tblCellMar>'
             '<w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/>'
             '<w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/>'
             '</w:tblCellMar></w:tblPr>')
    body = ""
    for i, row in enumerate(rows):
        is_h = (i == 0)
        trpr = '<w:trPr><w:tblHeader/></w:trPr>' if is_h else ''
        cells = "".join(_cell(c, header=is_h, width=widths[j]) for j, c in enumerate(row))
        body += f"<w:tr>{trpr}{cells}</w:tr>"
    spacer = '<w:p><w:pPr><w:spacing w:after="120"/></w:pPr></w:p>'
    return f"<w:tbl>{tblpr}{grid}{body}</w:tbl>{spacer}"

# ---------- document content ----------

B = lambda t: (t, {"bold": True})
N = lambda t: (t, {})
I = lambda t: (t, {"italic": True})

body = []
A = body.append

A(title("Cetele — Product Requirements (v1)",
        "A group dhikr tracker that makes daily remembrance addictive — built around the "
        "traditional cetele (a shared tally where a group splits and completes a collective "
        "dhikr goal together)."))
A(hrule())

A(heading("1. The bet", 1))
A(normal([N("People don't quit dhikr because they don't want to — they quit because "),
          B("nothing pulls them back daily"),
          N(". Cetele combines two forces:")]))
A(table([
    ["Layer", "What it does", "Why it works"],
    [[B("Dopamine (the hook)")], "Tap counter, progress rings, streaks, live group counter, surprise milestones", "Gets people opening the app every day"],
    [[B("Accountability (the glue)")], "Real groups, visible peers, leaderboard, forgiveness", 'Stops the "streak broke → quit forever" collapse'],
], widths=[2200, 4000, 3160]))
A(normal([I("Dhikr is repetitive habit-maintenance, not skill mastery — the exact use case where "
            "gamification works. We lean in, but anchor it in real group accountability so it lasts.")],
         shading=ACCENT_LT, spacing_after=80))
A(hrule())

A(heading("2. Users & roles", 1))
A(normal("Drive-style group ownership (D26). There is no app-level admin tier. Anyone can create a group and becomes its owner; groups are private by default and visible only to people in them. An owner can share a group with others as a co-admin, and can transfer ownership. Roles are per-group (a person can be owner of one circle, co-admin of another, member of a third):"))
A(table([
    ["Role", "Scope", "Can do"],
    [[B("Member")], "one group", "Log tasks, see own streak + the group's activity, leaderboard & garden"],
    [[B("Co-admin")], "one group", "Everything a member can + edit the group's task list & targets, invite/remove members, promote members, re-share the group, and log counts on a member's behalf (attributed + audited — the in-person halaqah tally; D29)"],
    [[B("Owner")], "one group", "Everything a co-admin can + delete the group and transfer ownership (one owner per group; the creator, until transferred)"],
], widths=[1900, 1500, 5960]))
A(normal("There is no global \"see every group\" view — access is bounded entirely by ownership and sharing."))
A(normal("Succession (D27). So a single owner leaving never orphans a circle, a co-admin can claim ownership of a group whose owner is dormant (no activity >= 14 days) or gone. Forgiveness-framed, not a power grab."))
A(normal("Super-admin / “organiser” (D27, widened by D56). One out-of-band role exists for maintainability + safety: profiles.is_super_admin. Its powers are recovery (reassign a dead group's owner), moderation (act on abuse reports) and — since the programme shipped — authoring the administration's roadmap (§4). It is not a browse-all-content god view, so the privacy promise above holds; every super-admin action is written to an audit_log. The FIRST organiser is granted by hand in Supabase; after that an organiser may appoint another in the app, and stand them down. There is no self-escalation path at any point, and no in-app bootstrap — so a project with no organiser needs someone with database access, by design (hand the flag to a successor in Supabase)."))
A(hrule())

A(heading("3. The core loop", 1))
for step in [
    "Open app → see group + own progress (rings unfilled, \"Day 12 streak\")",
    "Tap-count dhikr → ring fills → group total ticks up live",
    "Hit target → ring closes → confetti → next open ring → last ring: the day-closed card",
    "Streak +1 → climb leaderboard",
    "(later) push notification next day → repeat",
]:
    A(bullet(step))
A(hrule())

A(heading("4. Features", 1))
A(heading("v1 — ship first (\"Social v1\")", 2))
for t in [
    ("Auth", "Google OAuth + email magic link (Supabase Auth)"),
    ("Groups", "create, join via invite link/code, admins manage members"),
    ("Admin-set dhikr list", "admin defines items + daily target counts per group (e.g. Allahu Akbar ×100, Astaghfirullah ×1000)"),
    ("Per-member shares", "the circle's goal is SPLIT between its members, and an admin may ask MORE of one of them than the circle's default, per task (D61). A cetele is a shared goal divided among people and the division is not always equal: somebody who can carry 500 takes 500. Unlike a stretch goal this is an obligation — it is what \u201cdone\u201d means for that member, what their streak is judged at, and what the circle counts on them for, so the collective goal is the SUM of each carrier's share rather than target \u00d7 members. Raise-only, and a past day is always judged by the share in force THAT day, so raising somebody today can never un-keep a day they already kept. Lowering a member below the circle's number is deliberately not offered."),
    ("Personal stretch goals", "a member may raise their OWN daily bar above THEIR share, per task (D51). Raise-only: their share is the floor, so nobody can quietly owe the group less, and an admin raising the target or their share above someone's goal simply wins. It changes only what that member aims at — the ring and the celebration. Everything shared or judged (day-completion, streak, consistency, steadfastness, the garden, the circle's collective goal) still counts from their share, so aiming higher can only ever add."),
    ("One act, many circles", "a member in three circles that all ask for salawat does the dhikr ONCE; the app lets them say so, and one tap then counts in all of them (D64, refined by D66/D67). A link is the member's own claim that circle A's task and circle B's task are the same act — never inferred, never automatic. It fans out on write: tapping records the same raw number against each linked task, so each circle goes on judging its own task by its own target and its own share. The raw count travels, the completion does not — circle A asking 1 and circle B asking 500 means logging 1 makes the day in A and leaves B at 1-of-500, which is true. Clusters, not pairs (up to 10 tasks), so three circles need no chain of links; two tasks in the SAME circle can never be linked, because that would count one act twice in that circle's own total. The link is private to the member — an admin cannot declare it — and offered on each task's row in “My goals”, where every cross-circle task is listed and similar names only sort the list. Leaving a circle makes a link dormant, not deleted: nothing is counted there while you are out, the member can clear it themselves, and it revives if they rejoin."),
    ("Tap counter", "tasbih-style: tap to count, haptics + subtle sound, number animation. Today's rings count in place, so a member can move through them without opening each one; the full count screen is one tap further (D72)"),
    ("Progress rings", "Apple-Watch-style ring per item, fills toward target, closes on completion"),
    ("Live collective counter", "real-time group total (\"41,300 / 100,000 today\") via Supabase Realtime"),
    ("Streaks", "personal daily streak; \"never miss twice\" forgiveness (1 streak-freeze that re-arms after every kept day — a single missed day is always forgiven if you come back; two in a row reset)"),
    ("Group leaderboard", "rank members by consistency/completion this week"),
    ("Consistency tracker", "how steadfast each member is over time (the North Star, made visible in-app): a 14-day task-by-task grid (each task x day, green intensity = % of that day's target hit) + a headline 30-day consistency band (a calm word + %, abstracted — \"Steady · 83%\" — not a raw 7/30/90 grade; D28) + longest streak. Three views — personal (self-reflection; members can correct their own past counts in the grid), group-admin oversight (under Group -> Members; every member's recent consistency = the Steadfastness rate (D31), to spot who's slipping — tapping a member opens a per-task fortnight breakdown, each task x the last 14 days with exact count vs target, so an admin can ask about specific days; forgiveness-framed; admins may also log on the member's behalf, every proxy entry attributed and audited — D29 — plus a 'log for the group' quick action for the in-person halaqah), and group collective rollup (the group's 90-day figure, shown to all). Steadfastness recognition (admin-only, optional, backend-era; D31) ranks members by recent consistency — average daily completion % over a sliding 90-day window (a rate, never cumulative volume or tenure; partial credit per day; >=14 days to qualify) — so a group can recognise/reward its most steadfast members; eligibility is a bar (e.g. >=85%), not a single winner, private to admins (no member-facing board, no riya'), any reward happens outside the app; deliberately rejects XP / levels / cumulative points (rich-get-richer + riya'; D28). Distinct from streaks (momentum) and the leaderboard (this-week rank): the pattern over time. Derived from logs vs targets; forgiveness-framed, no FOMO."),
    ("Variable-reward milestones", "occasional surprise animation / du'a at random milestones"),
]:
    A(bullet([B(t[0] + " — "), N(t[1])]))
A(heading("The annual programme — “roadmap” (D55–D59, live)", 2))
A(normal("A halaqah's year does not fit in a daily tally. An administration publishes a programme — the booklet made live — and a circle follows it alongside its daily dhikr. The two never touch: a programme item is ticked off, it is not counted, so nothing here reaches logs, streaks, rings or the collective goal."))
for t in [
    ("A programme is levels x categories x items", "an item is a book to read, a khatm target, a surah range, a tajweed text or a lecture with a minute budget and a link to watch it — each with its own unit, target and cover image, and each either compulsory or chosen. A level requirement sets the minimum a member must total in a category to clear that level, so a level is a bar rather than a checklist."),
    ("A circle gets onto a roadmap two ways: its admins opt in from Manage, or an organiser assigns it (D72). It may follow several programmes at once", "(D58) — a yearly programme and a Ramadan one need not be two circles. Progress is keyed on the MEMBER and the ITEM, so following a second programme adds work rather than splitting what is already recorded."),
    ("Rewards are informational and out-of-app", "(D31's shape): a threshold and a wording an organiser can correct on a live programme (D60). The app never handles fulfilment."),
    ("The organiser role authors it in-app", "create a programme, add and edit items, publish, appoint another organiser. The FIRST organiser is still set by hand in Supabase; there is deliberately no in-app bootstrap."),
    ("An organiser sees who a roadmap reaches", "which circles are on it and how many members that is. Publishing is checked first, and refused for an empty roadmap, a total the items cannot reach, or a reward nobody can earn (D72)"),
    ("An organiser can build a draft with AI", "they connect Claude from Roadmaps > Build with Claude, and it creates programmes, items and rewards as unpublished drafts. A person reviews and publishes in the app. It cannot publish, change a live programme, or see members, circles or progress. A connection lasts seven days (D73)"),
    ("An organiser reads the cohort, not just their own circle", "a progress report per programme, across every circle following it."),
]:
    A(bullet([B(t[0] + " — "), N(t[1])]))
A(heading("Branches and events — camps and weekly halaqahs (D79–D87, not live)", 2))
A(normal("Camps and halaqahs belong to a place, not to one circle and not to the whole administration. Nothing here touches logging: no event is read by the count screen, rings, streaks or the collective goal."))
for t in [
    ("Branch", "a place, nested to any depth (Youth Nexus > Victoria > Melbourne > South East). A circle sits in at most one."),
    ("Joining", "a circle's admin asks from Manage > Settings; a steward of that branch approves. Being in a branch is what reveals venues."),
    ("Reach", "a member sees events in their circles' branches and every branch above them. A Melbourne camp reaches South East and North, never Queensland. No circle, or no branch: no events."),
    ("Steward", "runs a branch and everything inside it: posts events, approves circles, appoints stewards. Sees circle names and sizes, never anyone's dhikr. Organisers are stewards of every branch."),
    ("Camp", "one-off, posted by a steward. Optional capacity and reply deadline. One-tap Going / Maybe / Can't, plus a note (dietary needs). Cost, what to bring, a day-by-day schedule and a contact are their own fields (D84)."),
    ("Weekly halaqah", "a series laid out six weeks ahead, topped up daily. Each week is its own session with its own polls and questions. A host runs polls and reads questions."),
    ("Polls", "topic, food, activity. One vote each, changeable until the session starts. Results show after you vote. Nobody can see who voted for what."),
    ("Questions", "anonymous to everyone, the host included. Upvoted ones rise. Hosts mark answered or hide. Five each per session."),
    ("Who sees names", "RSVP counts: everyone in reach. RSVP names and notes: the branch's stewards only."),
    ("Today", "one 'Up next' line below the rings, only when there is a vote or an answer to give, or you are going within two days. Fetched after the screen paints."),
    ("Roadmaps (D81)", "an organiser assigns a roadmap to a branch (every circle in it and below follows, including later joiners) or to single circles. A circle admin cannot drop one its branch set."),
    ("Admin (D82, D85)", "branches work like folders: open one to see everything happening there and post inside it, so no form asks which branch. A steward of one branch lands in it. Roadmaps are added from the branch. No breadcrumbs."),
    ("Folders (D87)", "move a branch, move a circle between branches you run, archive and restore a branch. Delete or cancel a camp; delete a whole weekly halaqah."),
    ("Nav (D83)", "tab bar: Today, Group, Events, Roadmap/Admin, Profile. Progress is a section of Group. Camps lead the events list as their own section."),
]:
    A(bullet([B(t[0] + " — "), N(t[1])]))
A(heading("Shared khatms (D89, built, not yet released)", 2))
A(normal("The traditional split khatm (for someone who passed away, for Ramadan, for a recovery) as a link to pass round."))
for t in [
    ("Anyone can start one", "members from the Khatms tab, people with no account from the public /khatm page with a nickname. A campaign has a title, an optional dedication or dua and an optional target date, and holds one or more khatms (1–30 at the start, up to 100 as people join)."),
    ("The link opens without an account", "at /k/<code>, outside the app shell. Anyone picks an open juz and claims it with a name. A member claims under their own name."),
    ("Each person marks their juz read", "the page shows who holds what, how many are read, and each khatm completing."),
    ("For other people (D93)", "anyone with the link can give an open juz to a typed name (no account needed), and mark any juz read or unread. Whoever gave a juz can take it back from that browser."),
    ("The creator runs it", "add or remove an unclaimed khatm, free a juz someone can't read, close claims, delete. A guest creator can do this only from the browser they started it on."),
    ("Finding it again", "a member's khatms are in the Khatms tab; a guest's are listed 'on this device' at /khatm."),
    ("Claims never expire", "the target date is shown, not enforced."),
]:
    A(bullet([B(t[0] + " — "), N(t[1])]))
A(heading("v1.1 — fast-follow", 2))
A(bullet([B("Push notifications — "), N("daily nudges via Web Push + service worker (VAPID keys), sent from a Vercel cron / Supabase Edge Function. Works on Android & desktop; iOS only on 16.4+ as an installed PWA")]))
A(bullet([B("Email reminders — "), N("reliable fallback (Supabase/Resend) for users who don't install or are on older iOS")]))
A(bullet([B("Custom daily reminders (D30, reshaped by D62) — "), N("each member writes their own reminders: a name they choose and a time they pick, as many as they want, not a fixed prayer anchor — flexibility over rigid habit-stacking. A reminder belongs to the member, not to a task or a circle, so someone in three circles has as many reminders as they decided to have rather than one per task. It is a clock, not a judge: it fires at its time whether or not the member has already finished. The in-app timing UI ships now; delivery rides the Web Push / email above. Prayer-time quick-fill presets can layer on later as an optional shortcut.")]))
A(heading("v2 — retention deepening (research-backed)", 2))
A(normal([N("From research/03-feature-recommendations.md (links the motivation science in research/02 to the competitive gaps in research/01). Top priority is to promote two already-scoped items: variable-reward milestones (v1) and reminders + habit-stacking (v1.1).")]))
for t in [
    ("Group garden (collective living artefact)", "a shared garden per circle that grows as the group completes its rings and goes calmly dormant (never shaming) when activity drops. The emotional/identity layer Cetele lacks — built on the group, not a solo avatar, so it reinforces accountability; jannah/garden imagery suits a worship app. Optional personal “your corner” plant. Levers: ownership + relatedness; precedent: Finch / Forest."),
    ("One-tap peer reactions", "send a quick dua, mashaAllah, heart or on-fire when a peer closes their rings. Near-zero-effort relatedness spark. Precedent: Strava kudos. These four are real emoji — the sole exception to the app’s “no emoji in the UI” rule, because here the glyph is the message rather than a mark standing in for one (D68)."),
    ("Fresh-start re-engagement", "re-invite lapsed members on temporal landmarks (Hijri new month, Ramadan, week start) with a clean-slate framing. Lever: fresh-start effect."),
    ("Achievement badges", "streak landmarks (7 / 30 / 100 days) + monthly awards; earned and escalating, never saturating. Precedent: Apple Fitness awards."),
    ("Endowed-progress onboarding", "new members/groups start visibly “part-way” so day one feels like momentum, not a cold start. Lever: endowed-progress effect."),
    ("Winnable sub-group / pair goals", "shared goals for two friends or a sub-group instead of one whole-group ranking, keeping competition winnable and intrinsic."),
]:
    A(bullet([B(t[0] + " — "), N(t[1])]))
A(heading("Later / maybe", 2))
A(bullet("Weekly group goals · history/stats charts · Ramadan mode · audio dhikr · levels/XP · avatar & theme customisation"))
A(normal([I("Multiple groups per user shipped and is now load-bearing rather than a maybe: a member switches circles from Today, carries a separate share and stretch goal in each, and links one act across them (§4). A streak still spans ALL of a member's circles.")],
         spacing_before=60))
A(hrule())

A(heading("5. Retention mechanics (where each lever lives)", 1))
A(table([
    ["Lever", "Source", "Implementation"],
    ["Completion drive", "dopamine", "Progress rings + confetti"],
    ["Variable reward", "dopamine", "Surprise milestone reveals"],
    ["Social proof", "accountability", "Live group counter + leaderboard"],
    ["Identity", "durable", "\"You're someone who does dhikr daily\" framing"],
    ["Steadfastness", "durable", "Consistency tracker — 14-day grid + 30-day band (personal/admin) + 90-day group rollup"],
    ["Forgiveness", "durable", "Never-miss-twice + streak freeze"],
    ["Real accountability", "durable", "Visible group peers (the cetele itself)"],
    ["Trigger", "dopamine", "(v1.1) Daily reminders — member-named, member-timed, as many as they want (D30/D62)"],
    ["Ownership", "durable", "(v2) Group garden — a collective artefact that grows with the group"],
    ["Peer encouragement", "accountability", "(v2) One-tap reactions on a peer's completion — dua, mashaAllah, heart, on fire"],
    ["Re-engagement", "durable", "(v2) Fresh-start prompts (Hijri new month, Ramadan, week start)"],
    ["Recognition", "accountability", "(admin-only, backend-era) Steadfastness view — recent-consistency rate (sliding 90-day avg), for an optional out-of-app reward (D31)"],
], widths=[2600, 2200, 4560]))
A(hrule())

A(heading("6. Data model (sketch)", 1))
for t in [
    ("profiles", "id, name, avatar_url, timezone (each member's day closes at their own midnight — D34), mirroring auth.users (Supabase Auth). No app-level admin flag; one out-of-band is_super_admin (D27/D56 — the first granted only in Supabase, thereafter organiser-to-organiser in-app; recovery + moderation + authoring the programme)."),
    ("groups", "id, name, created_by = the owner (authoritative; updated on transfer / succession). No group-level invite code — joining goes through invites only (D35)"),
    ("memberships", "user_id, group_id, role (owner | admin | member); exactly one owner row per group"),
    ("invites", "id, group_id, email (optional — locks the invite to a verified sign-in email, enforced without sending anything), role (admin | member), code (DB-generated) — shareable link/code invites (/join/<code>; admin shares the link themselves; accept → a membership). Open invites (no email) are reusable until revoked — one link serves a whole halaqah; email-locked invites are single-use, deleted on accept (D35). Email delivery of invites = later nice-to-have (needs Resend + a domain)"),
    ("tasks", "id, group_id, label, subtitle, target_count, sort_order, frequency_days (a cycle: daily, or every N days)"),
    ("task_assignments", "id, task_id, user_id, assigned_at/unassigned_at — which members carry a task, as INTERVALS. A task with no assignment rows is everyone's; unassigning closes a row rather than deleting it, so a past day still knows who owed it."),
    ("task_config_versions", "id, task_id, target_count, frequency_days, effective_from/effective_to — the task's target and cycle OVER TIME. A past day is judged by the configuration that day had, so an admin raising a target today can never un-keep a day already kept."),
    ("member_task_shares", "task_id, user_id, target_count, effective_from/to — what the circle asks of ONE MEMBER for one task, over time (D61). One row per interval, never deleted: a change closes one and opens the next, so private.obligations judges a past day by the share in force that day. Readable by the whole circle (the split is not a secret — the collective goal is its sum), written only through set_member_task_share (admin-only). Applied everywhere as greatest(share, tasks.target_count), so a later circle-wide raise still wins."),
    ("member_task_goals", "user_id, task_id, target_count — a member's optional RAISED bar for one task (D51). Private to its owner (own-row RLS: not peers, not admins), written only through set_task_goal, and applied everywhere as greatest(their share, override) so it can never lower what the circle asked. Read by the member's own rings; deliberately NOT by day-completion, the rollup, or any collective figure — nor, since D62, by the reminder dispatcher, which no longer knows about tasks at all."),
    ("member_task_links", "user_id, task_id, cluster_id — the member's claim that tasks in DIFFERENT circles are one act (D64). A cluster, not a pair: every task sharing a cluster_id is the same act, up to 10. Private to its owner (own-row RLS — an admin cannot link on your behalf), written only through link_tasks / unlink_task, which refuse two tasks in one circle. Counting fans out on write (a second logs row per linked task, the same raw delta), so no reader anywhere else changes. The row survives leaving a circle — the fan-out simply skips a circle you are no longer in."),
    ("logs", "id, user_id, task_id, count, date, logged_by (nullable — the admin who logged it on the member's behalf; null = self; D29)"),
    ("reminders", "user_id, label, time (HH:MM), enabled — the member's OWN reminders (D62): a name they wrote and a time they picked, capped at 20 per account. Points at no task and belongs to no circle, so it survives leaving one and needs no membership to exist. Private to its owner (own-row RLS), written only through set_reminder; last_sent_on is the dispatcher's alone, so no client can re-arm a send."),
    ("streaks", "user_id, current, longest, freezes_left, last_active"),
    ("daily_completion (rollup)", "user_id, group_id, date, completion% — one small row per member per day, kept 90 days; powers the 30-day band, the 90-day rollup, and the steadfastness metric (D31). Lets raw logs be pruned at 14 days (amends D28)"),
    ("reactions", "id, from_user_id, to_user_id, group_id, kind, date — one-tap peer encouragement (§4 v2), one per sender/receiver/kind/day."),
    ("badges / badge_awards", "the catalogue (glyph, label, kind, threshold, window) and what each member has EARNED (user_id, group_id, badge_id, earned_on). Append-only and granted to nobody for INSERT: an earned badge is permanent, never re-derived from a live window and never revoked on a dip."),
    ("roadmaps / roadmap_items / roadmap_level_requirements / roadmap_rewards", "the programme (§4): a named year with a window and a published flag; its items (level, category, title, source, url, unit, target, compulsory, cover image); the minimum total a level asks for in a category; and the reward wording at each threshold."),
    ("group_roadmaps", "group_id, roadmap_id — which circles follow which programmes. A ROW, not a column, so a circle can follow several at once (D58) and next year's enrolment need not destroy this year's."),
    ("roadmap_progress", "user_id, item_id, done — keyed on the MEMBER and the ITEM, never on the circle, so following a second programme adds work rather than partitioning what is recorded. Survives leaving a circle, like a link does."),
    ("push_subscriptions", "user_id, endpoint, keys (for Web Push; see §4 v1.1)"),
    ("reports", "id, reporter_id, group_id/target, reason, status (D27 moderation queue)"),
    ("audit_log", "id, actor_id, action, target, at — every super-admin action is recorded (D27)"),
]:
    A(bullet([B(t[0] + " — "), N(t[1])]))
A(normal([I("Row-Level Security on every table (D26 ownership): a row is visible only to people in that group (owner / co-admin / member); writes to group config require owner or admin; delete group and transfer ownership require owner. Succession (D27): a co-admin may claim ownership when the owner is dormant (no activity >= 14 days) or gone. Super-admin (D27): the only path that bypasses ownership — limited to recovery (reassign a dead group's owner) + moderation; no read access to group content; every action audited.")],
         spacing_before=60))
A(normal([B("Consistency tracker"), N(" is derived from logs (count per user / item / date) vs each item's target_count: a day's completion % = closed rings ÷ total tasks; the 30-day band (personal/admin) = % of the last 30 days fully completed, the 90-day rollup aggregates across members (the North Star). 7-day and personal 90-day windows were dropped (D28). Admin proxy-logging (D29) writes logs.logged_by, each proxy edit backed by an audit_log row. The admin per-task fortnight breakdown (§4) is a bounded logs range scan (one member x group tasks x last 14 days).")],
         spacing_before=60))
A(normal([B("Retention split (D31, amends D28). "), N("Two layers, so longitudinal views are cheap without hoarding raw counts. Raw logs -> 14 days: exact per-task counts feeding only short-window reads (today's live counter + rings, the 7-day leaderboard, the 14-day editable grid incl. D29 proxy-edits / self-correct), so raw retention = the editable-grid window and corrections only reach back 14 days. daily_completion rollup -> 90 days: one row per member per day (completion%), written nightly before raw logs are pruned, read by everything longitudinal (30-day band, 90-day group rollup, streaks/badges/garden, steadfastness). steadfastness = AVG(completion%) over a member's last 90 rollup rows — a rate, never a stored cumulative score (D31). The rollup goes back 3x longer than raw logs yet stores fewer rows (1/day vs one per task/day), so it stays cheap and flat.")],
         spacing_before=60))
A(hrule())

A(heading("7. Tech stack", 1))
A(table([
    ["Concern", "Choice"],
    ["Framework", [B("Next.js (App Router) + React + TypeScript")]],
    ["UI", "Tailwind + shadcn/ui"],
    ["Backend / DB / Auth / Realtime", [B("Supabase"), N(" (Postgres, Auth, Realtime)")]],
    ["Hosting", [B("Vercel")]],
    ["Delivery", [B("Installable PWA"), N(" (no app store — works on any phone via browser)")]],
    ["Tracking", [B("Linear"), N(" (team CET)")]],
], widths=[3400, 5960]))
A(hrule())

A(heading("8. Explicitly out of scope (v1)", 1))
A(normal("Native iOS/Android apps · payments · multiple languages · in-app messaging/chat · "
         "web-only desktop-first design (we are mobile-first)."))
A(hrule())

A(heading("9. Success = retention, not signups", 1))
A(table([
    ["Metric", "Target"],
    [[B("D7 retention")], "members active 7 days after joining"],
    [[B("Daily completion rate")], "% of members closing all rings"],
    [[B("Streak survival")], "% keeping a 14-day+ streak"],
    [[B("Group liveness")], "groups with daily collective activity"],
], widths=[3400, 5960]))
A(normal([B("North star: "), N("70%+ consistency across a group over 90 days — showing up, not perfection.")],
         shading=ACCENT_LT, spacing_before=40))
A(normal([N("The consistency tracker (§4) is the in-app surface for these metrics — what's measured for success is also what members and admins see, so the product and the goal stay aligned.")],
         spacing_before=40))

document_body = "".join(body)

# ---------- package parts ----------

DOCUMENT = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>{document_body}
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>
<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
</w:sectPr></w:body></w:document>'''

STYLES = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr>
<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
<w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>
</w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/>
<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>
<w:pPr><w:outlineLvl w:val="0"/></w:pPr>
<w:rPr><w:b/><w:color w:val="{ACCENT}"/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/>
<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>
<w:pPr><w:outlineLvl w:val="1"/></w:pPr>
<w:rPr><w:b/><w:color w:val="{ACCENT}"/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/>
<w:basedOn w:val="Normal"/></w:style>
</w:styles>'''

NUMBERING = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:abstractNum w:abstractNumId="0">
<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="&#8226;"/>
<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="360"/></w:pPr>
<w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol" w:hint="default"/></w:rPr></w:lvl>
<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="&#9702;"/>
<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>
</w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
</w:numbering>'''

CONTENT_TYPES = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>'''

RELS = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>'''

DOC_RELS = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
</Relationships>'''

import os
out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "PRD.docx")
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", CONTENT_TYPES)
    z.writestr("_rels/.rels", RELS)
    z.writestr("word/document.xml", DOCUMENT)
    z.writestr("word/styles.xml", STYLES)
    z.writestr("word/numbering.xml", NUMBERING)
    z.writestr("word/_rels/document.xml.rels", DOC_RELS)
print("wrote", out)
