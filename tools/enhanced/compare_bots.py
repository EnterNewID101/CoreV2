"""Compare one complete, non-respawn Core bot match per log. No network or game needed."""
import argparse
from dataclasses import dataclass, field
from pathlib import Path
import math
import statistics

@dataclass
class Match:
    config: tuple
    starts: int
    begin: float
    end: float | None = None
    reaction: list = field(default_factory=list)
    fast: int = 0
    hits: list = field(default_factory=lambda: [0,0,0])
    shots: list = field(default_factory=lambda: [0,0,0])
    fights: int = 0
    damage: float = 0.0
    attempts: int = 0
    timed_builds: dict = field(default_factory=dict)
    mistakes: list = field(default_factory=list)
    climbs: list = field(default_factory=list)
    placed: int = 0
    death: dict = field(default_factory=dict)
    kills: int = 0
    seed: int = 0
    totals: dict = field(default_factory=dict)
    doors: dict = field(default_factory=dict)
    swaps: dict = field(default_factory=dict)
    extra: dict = field(default_factory=dict)

def data(path):
    raw = path.read_bytes()
    encoding = "utf-16" if raw.startswith((b'\xff\xfe', b'\xfe\xff')) else "utf-8-sig"
    return raw.decode(encoding, errors="replace").splitlines()

def parse(lines):
    match = None
    for line in lines:
        if match and match.end is None and "BotBoxDoor " in line and " result=" in line:
            action=line.split(" result=",1)[1].strip()
            if action in ("placed","unusable","solid-fallback","opened","closed","unconfirmed","aborted","repeek"):
                match.doors[action]=match.doors.get(action,0)+1
        if match and match.end is None and "BotFollowUp bot=" in line:
            for kind in ("pump","empty"):
                if " reason="+kind+" " in line:
                    match.swaps[kind]=match.swaps.get(kind,0)+1
        if match and match.end is None:
            for marker,key in (("BotWindow bot="," result="),("BotRetake bot="," stage=")):
                if marker in line and key in line:
                    name=line.split(key,1)[1].strip()
                    match.extra[name]=match.extra.get(name,0)+1
        if match and match.end is None and "BotDuelMove bot=" in line:
            match.extra["duel"]=match.extra.get("duel",0)+1
        if "BotMetric " not in line:
            continue
        event, *pairs = line.split("BotMetric ",1)[1].split()
        d = dict(x.split("=",1) for x in pairs if "=" in x)
        def val(key):
            x = float(d[key])
            if not math.isfinite(x) or x < 0:
                raise ValueError("invalid numeric metric")
            return x
        def bit(key):
            x = int(d[key])
            if x not in (0,1):
                raise ValueError("invalid binary metric")
            return x
        if event == "start":
            if match:
                raise ValueError("More than one match. Use one match per input log.")
            fair = bit("fairHunt") if "fairHunt" in d else 0
            tier = int(d.get("tier",0))
            switches = tuple(bit(k) if k in d else 0 for k in ("combat","builds","styles","tournament","push","preEdits","followUp","fightCover","windows","retake","duel","editPlay"))
            if tier not in range(7) or (tier and not fair) or (not tier and any(switches)):
                raise ValueError("inconsistent tier or switches")
            intensity=int(d.get("intensity",0))
            if intensity not in range(4) or (intensity and not tier):
                raise ValueError("invalid intensity")
            match = Match((bit("pro"),bit("reaction"),bit("aim"),int(d["panel"]),fair,tier,*switches,intensity),int(d["bots"]),val("time"))
            match.seed=int(d.get("seed",0))
            if match.seed < 0 or match.seed > 4294967295:
                raise ValueError("invalid seed")
            if match.starts < 1:
                raise ValueError("No bots started.")
        elif match and match.end is None:
            if event == "end":
                match.end = val("time")
                for key in ("worldHunts","sightHunts","soundHunts","mats"):
                    if key in d:
                        amount = int(d[key])
                        if amount < 0:
                            raise ValueError("invalid negative match total")
                        match.totals[key] = amount
            elif event == "opening":
                match.reaction.append(val("ms"))
                match.fast += bit("fast")
            elif event == "trace":
                distance = val("cm")
                band = 0 if distance < 1000 else 1 if distance < 3500 else 2
                match.shots[band] += 1
                match.hits[band] += bit("hit")
            elif event == "fight":
                match.fights += 1
            elif event == "damage":
                match.damage += val("value")
            elif event == "build":
                match.attempts += 1
                placed = bit("placed")
                match.placed += placed
                if "time" in d:
                    time = val("time")
                    if time < match.begin:
                        raise ValueError("build before start")
                    match.timed_builds.setdefault(int(d["bot"]), []).append((time, placed))
                if "mistake" in d:
                    mistake = bit("mistake")
                    if placed and mistake:
                        raise ValueError("missed input cannot place a piece")
                    match.mistakes.append(mistake)
            elif event == "height":
                match.climbs.append(val("seconds"))
            elif event == "death":
                index = int(d["bot"])
                if index in match.death:
                    raise ValueError("Repeat death. Use a non-respawn playlist.")
                match.death[index] = val("time")
            elif event == "kill":
                match.kills += 1
    if match is None:
        raise ValueError("No BotMetric start. Check -CoreBotMetrics, controller=Core and the aircraft phase.")
    if match.end is not None and match.end <= match.begin:
        raise ValueError("Invalid end time.")
    if len(match.death)>match.starts or any(t < match.begin or (match.end is not None and t>match.end) for t in match.death.values()):
        raise ValueError("Death times or bot counts are inconsistent.")
    if match.end is not None and any(t > match.end for bot in match.timed_builds.values() for t,_ in bot):
        raise ValueError("build after match end")
    return match

def build_peaks(m):
    # Count events in a sliding one-second window per bot, never across bots.
    if m.attempts == 0 or sum(map(len, m.timed_builds.values())) != m.attempts:
        return "n/a", "n/a"
    attempts = placements = 0
    for events in m.timed_builds.values():
        left = in_window = 0
        ordered = sorted(events)
        for right, (time, placed) in enumerate(ordered):
            in_window += placed
            while time - ordered[left][0] >= 1.0 - 1e-7:
                in_window -= ordered[left][1]
                left += 1
            attempts = max(attempts, right - left + 1)
            placements = max(placements, in_window)
    return str(attempts), str(placements)

def rows(m):
    def rate(h,n):
        return f"{100*h/n:.1f}% ({h}/{n})" if n else "n/a"
    yield "Bots at start", str(m.starts)
    for key,label in (("worldHunts","World-list hunt starts"),("sightHunts","Fair Hunt starts from sight"),
                      ("soundHunts","Fair Hunt starts from sound"),("mats","Materials spent on placed pieces")):
        yield label, str(m.totals.get(key,"n/a")) if m.end is not None else "incomplete"
    yield "Openings using Pro timing",rate(m.fast,len(m.reaction))
    yield "First visible shot attempt, median ms", f"{statistics.median(m.reaction):.1f}" if m.reaction else "n/a"
    yield "First visible shot attempt, mean ms", f"{statistics.mean(m.reaction):.1f}" if m.reaction else "n/a"
    for i,label in enumerate(("<10 m","10 to <35 m","35 m and up")):
        yield "Core trace hits, "+label,rate(m.hits[i],m.shots[i])
    yield "Observed bot damage / bot fight",f"{m.damage/m.fights:.1f} (n={m.fights})" if m.fights else "n/a"
    yield "Queued pieces placed",rate(m.placed,m.attempts)
    attempts, placed = build_peaks(m)
    yield "Peak attempts in 1 s by one bot", attempts
    yield "Peak placements in 1 s by one bot", placed
    yield "Missed build inputs", rate(sum(m.mistakes), len(m.mistakes)) if len(m.mistakes)==m.attempts else "n/a"
    yield "Attack ramp ascent, median s", f"{statistics.median(m.climbs):.3f} (n={len(m.climbs)})" if m.climbs else "n/a"
    yield "Edits, successes, resets", "n/a (no edit path)"
    for action in ("placed","unusable","solid-fallback","opened","closed","unconfirmed","aborted","repeek"):
        yield "Box door "+action, str(m.doors.get(action,0)) if m.config[11] or m.doors else "n/a"
    for kind in ("pump","empty"):
        yield "Backup swaps after "+kind, str(m.swaps.get(kind,0)) if m.config[12] or m.swaps else "n/a"
    for action in ("placed","unusable","solid-fallback","door-fallback","peek","repeek","withdraw","covered","exposed","first-queued","second-queued"):
        turn=action.endswith("-queued")
        yield ("Retake " if turn else "Window ")+action, str(m.extra.get(action,0)) if m.config[15 if turn else 14] or action in m.extra else "n/a"
    yield "Duel movements", str(m.extra.get("duel",0)) if m.config[16] or "duel" in m.extra else "n/a"
    yield "Bots eliminated",rate(len(m.death),m.starts)
    if m.end is None:
        yield "Mean survival through match end, s","incomplete"
        yield "Kills / starting bot","incomplete"
    else:
        # Survivors count up to the end of the recorded match, without inventing a time of death.
        total = sum(t-m.begin for t in m.death.values()) + (m.starts-len(m.death))*(m.end-m.begin)
        yield "Mean survival through match end, s",f"{total/m.starts:.1f}"
        yield "Kills / starting bot",f"{m.kills/m.starts:.2f} ({m.kills}/{m.starts})"

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("before",type=Path)
    p.add_argument("after",type=Path)
    p.add_argument("--same-settings", action="store_true", help="Allow a comparison across patch revisions with identical recorded settings")
    args=p.parse_args()
    try:
        a,b=[parse(data(f)) for f in (args.before,args.after)]
    except (OSError, KeyError, ValueError, UnicodeError) as exc:
        p.error(str(exc))
    if a.config==b.config and not args.same_settings:
        p.error("Both runs have the same effective settings.")
    if a.config==b.config:
        print("Caution: identical recorded settings. Confirm the patch or tuning changed.")
    if a.seed and b.seed and a.seed!=b.seed:
        print("Caution: different tactics seeds.")
    if a.starts!=b.starts or a.config[3]!=b.config[3]:
        print("Caution: different bot counts or panel levels.")
    if a.end is None or b.end is None:
        print("Partial sample. No complete-match claims for logs missing BotMetric end.")
    for label,m in (("Before",a),("After",b)):
        print(label, "pro=%d reactionSwitch=%d aimSwitch=%d panel=%d fairHunt=%d tier=%d combat=%d builds=%d styles=%d tournament=%d push=%d preEdits=%d followUp=%d fightCover=%d windows=%d retake=%d duel=%d editPlay=%d intensity=%d"%m.config,"seed=",m.seed)
        if m.config[4] and m.totals.get("worldHunts",0):
            print("WARNING: unexpected world-list hunts with Fair Hunt enabled.")
    print(f"{'Measure':40} {'Before':>20} {'After':>20}")
    for (label,base),(_,pro) in zip(rows(a),rows(b)):
        print(f"{label:40} {base:>20} {pro:>20}")
    print("Openings count attempts. Hits cover Core small-arm traces only. Damage is estimated from bot-victim health and shield changes.")

if __name__=="__main__":
    main()
