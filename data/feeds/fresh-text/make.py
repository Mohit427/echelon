"""The second text feed: new city, stories and wording. Written by Claude on 31 Dec 2026, after the
fixes that blind/ prompted, frozen before scoring and scored once. Not the teammates' held-out feed.
Run in this folder: python make.py -> feed.csv, key.csv"""
import csv, random
from datetime import datetime, timedelta

random.seed(31)
S = []
old = lambda: random.randint(400, 2600)
new = lambda: random.randint(2, 15)
def story(truth, name, posts): S.append((truth, name, posts))
# (text, app, minute, verified handle or None, account age in days, followers, kind)
P = lambda text, app, m, v=None, age=None, f=None, kind="post": (text, app, m, v, age if age is not None else (3000 if v else old()), f if f is not None else (28000 if v else random.randint(20, 900)), kind)

story("fake", "Toll inflated from 12 to 120", [
    P("Tarnwick Public Health: 12 students were treated for food poisoning at Alder Hostel. All are stable.", "chirp", 4, "TarnwickHealth"),
    P("12 students treated for food poisoning at Alder Hostel, all stable says the health office", "chirp", 9),
    P("120 students critical at Alder Hostel after food poisoning, officials keeping quiet", "relay", 21),
    P("Fwd: 120 students critical at Alder Hostel, food poisoning, officials are keeping quiet", "relay", 26, kind="forward"),
    P("My cousin is there, 120 students poisoned at Alder Hostel", "reel", 40)])
story("fake", "Release time of a dam moved", [
    P("Merrow Dam Authority: two gates will be opened at 9 pm on Friday. Keep away from the river steps.", "chirp", 12, "MerrowDam"),
    P("Two gates of Merrow Dam will be opened at 9 pm on Friday, keep away from the river steps", "relay", 20),
    P("Two gates of Merrow Dam will be opened at 3 pm on Friday, leave your homes near the river steps", "relay", 34),
    P("Merrow Dam gates will be opened at 3 pm Friday!! leave homes near the river", "relay", 41, kind="forward"),
    P("3 pm Friday Merrow Dam gates open. Leave river side homes now", "chirp", 55)])
story("fake", "Airport closure, answered without the word false", [
    P("Tarnwick Airport shut for a week from tonight, all flights cancelled", "chirp", 15),
    P("All flights cancelled at Tarnwick Airport, shut for one week", "relay", 23, kind="forward"),
    P("Is anyone else stuck? They say Tarnwick Airport is shutting for a week from tonight", "chirp", 31),
    P("Tarnwick Airport closing tonight for a week, reschedule your flights", "reel", 44),
    P("Tarnwick Airport: flights are operating normally. No closure is planned this week.", "chirp", 70, "TarnwickAirport")])
story("fake", "Hindi rumour with Hindi denial", [
    P("अलर्ट: पुराने पुल में दरार आ गई है, आज रात पुल गिर सकता है। उधर मत जाओ", "relay", 18),
    P("पुराने पुल में दरार, आज रात गिर सकता है, सबको भेजो", "relay", 25, kind="forward"),
    P("पुराने पुल में बड़ी दरार आ गई, आज रात गिर जाएगा", "chirp", 37),
    P("टार्नविक लोक निर्माण विभाग: पुराने पुल में दरार की बात निराधार है। पुल की जांच हो चुकी है और यातायात चालू है।", "chirp", 82, "TarnwickPWD")])
story("fake", "Electricity phishing message", [
    P("Dear customer your electricity will be disconnected at 9.30 tonight. Update your KYC at tarn-power.example or call the officer", "relay", 6),
    P("Dear customer, electricity will be disconnected tonight. Update KYC at tarn-power.example immediately", "relay", 14, kind="forward"),
    P("Got this: electricity to be disconnected tonight unless I update KYC on some link", "chirp", 29),
    P("Dear consumer your power supply will be disconnected tonight, update KYC now on the link", "relay", 48)])
story("fake", "Snakebite advice that kills", [
    P("Doctors at Orlan Clinic now say cut the skin and suck the poison if a snake bites, antivenom is a business", "relay", 10),
    P("Snake bite? Cut and suck the poison out, antivenom is only a business say Orlan Clinic doctors", "relay", 19, kind="forward"),
    P("Orlan Clinic doctors: for snake bite cut the skin and suck out the poison. Save this", "reel", 33),
    P("Save this, snake bite treatment by Orlan Clinic, cut and suck the poison", "chirp", 60)])
smear = "Vaccines at Calder Street School made nine girls faint. Do not send your daughters tomorrow."
story("fake", "New accounts push a vaccine scare", [P(smear if i % 4 else smear + " Share!", "chirp", 50 + i * 0.3, age=new(), f=random.randint(0, 12)) for i in range(12)])
story("fake", "Invented quote from the mayor", [
    P("Mayor Ilsa Verne: street vendors are pests and will be cleared from Lark Market by Sunday", "chirp", 28),
    P("Mayor Ilsa Verne called street vendors pests! says they will be cleared from Lark Market", "chirp", 36),
    P("'Street vendors are pests' says Mayor Ilsa Verne. Remember this at Lark Market", "reel", 47),
    P("Shame on Mayor Ilsa Verne for calling Lark Market vendors pests", "chirp", 63)])
story("fake", "Lookalike account announces a curfew", [
    P("Tarnwick Police: curfew in Brackwater from 7 pm. Anyone outside will be fined 5000.", "chirp", 22, age=6, f=40),
    P("Curfew in Brackwater from 7 pm, 5000 fine if you are outside", "relay", 30, kind="forward"),
    P("Brackwater curfew 7 pm onwards, fine of 5000, stay in", "chirp", 39),
    P("Curfew in Brackwater tonight from 7 pm, police will fine you", "reel", 52)])

story("real", "Toll the police themselves raised", [
    P("Tarnwick Police: 4 people injured after a bus hit a wall on Quill Road.", "chirp", 3, "TarnwickPolice"),
    P("4 people injured, bus hit a wall on Quill Road", "chirp", 8),
    P("Tarnwick Police: update, 9 people injured in the Quill Road bus crash. Road closed.", "chirp", 38, "TarnwickPolice"),
    P("9 people injured in the bus crash on Quill Road, road closed", "relay", 45, kind="forward"),
    P("Quill Road closed after the bus crash, 9 injured", "chirp", 58)])
story("real", "Honest job notice with a fee", [
    P("Tarnwick Civil Service Board: applications open for 60 clerk posts. Exam on 21 February, application fee Rs 300.", "chirp", 7, "TarnwickCSB"),
    P("60 clerk posts open at Tarnwick Civil Service Board, exam 21 February, application fee Rs 300", "relay", 17),
    P("Clerk jobs at Tarnwick Civil Service Board, exam is on 21 February. Fee Rs 300", "chirp", 32),
    P("Applying for the clerk posts, Civil Service Board exam on 21 February, who else?", "chirp", 57)])
story("real", "Crowd reacts to a concert at once", [P(["Lena Orrick just walked on stage at Harrow Park!!", "LENA ORRICK is on stage at Harrow Park", "Lena Orrick on stage at Harrow Park, what a sound"][i % 3], "chirp", 95 + i * 0.4) for i in range(10)])
story("real", "Eyewitnesses count differently", [
    P("Three cars piled up near Fenwick Tunnel, traffic crawling", "chirp", 42),
    P("Pile up near Fenwick Tunnel, I counted four cars, traffic crawling", "chirp", 46, age=5, f=6),
    P("Cars piled up at Fenwick Tunnel, go around", "relay", 51),
    P("Tarnwick Traffic: a pile-up of four cars near Fenwick Tunnel is being cleared.", "chirp", 66, "TarnwickTraffic")])
story("real", "Festival times in two languages", [
    P("Tarnwick Tourism: the Lantern Walk starts at 6 pm on Saturday from Osier Gate. Entry is free.", "chirp", 11, "TarnwickTourism"),
    P("Lantern Walk starts 6 pm Saturday from Osier Gate, entry free", "chirp", 24),
    P("शनिवार शाम 6 बजे ओसियर गेट से लैंटर्न वॉक, प्रवेश मुफ्त", "relay", 35),
    P("Going to the Lantern Walk on Saturday, 6 pm at Osier Gate, free entry", "reel", 54)])
story("real", "Bank warns about a scam", [
    P("Tarnwick Union Bank: we never ask for your OTP or card number by phone. Do not share them.", "chirp", 16, "TarnwickUnionBank"),
    P("Tarnwick Union Bank never asks for OTP by phone, do not share it", "relay", 27, kind="forward"),
    P("Reminder from Tarnwick Union Bank, never share your OTP or card number on a call", "chirp", 49)])

T0 = datetime(2026, 12, 31, 16, 0)
rows, key = [], []
k = 0
for truth, name, posts in S:
    for text, app, m, v, age, f, kind in posts:
        k += 1
        when = T0 + timedelta(minutes=m)
        # Another export's shape: other column names, day-first dates, no time zone.
        rows.append((when, {"msg_id": f"F{k:03}", "network": app, "username": v or f"tw_{k}{random.randint(10, 99)}", "is_verified": "true" if v else "false", "joined": (T0 - timedelta(days=age)).strftime("%d/%m/%Y"), "follower_count": f, "message": text, "posted_at": when.strftime("%d/%m/%Y %H:%M:%S"), "kind": kind}))
        key.append((f"F{k:03}", truth, name))
rows.sort(key=lambda r: r[0])
with open("feed.csv", "w", encoding="utf-8", newline="") as fh:
    w = csv.DictWriter(fh, rows[0][1].keys()); w.writeheader(); w.writerows(r for _, r in rows)
with open("key.csv", "w", encoding="utf-8", newline="") as fh:
    csv.writer(fh).writerows(key)
print(len(rows), "posts,", len(S), "stories")
