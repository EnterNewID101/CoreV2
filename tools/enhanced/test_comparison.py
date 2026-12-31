"""Synthetic telemetry unit checks only."""
from pathlib import Path
import runpy
d = runpy.run_path(str(Path(__file__).with_name('compare_bots.py')))
parse = d['parse']
rows = d['rows']
lines = """LOG BotMetric start time=100.000 bots=2 pro=1 reaction=1 aim=1 panel=10
BotMetric opening bot=1 ms=166.67 cm=999.00 category=7 fast=1
BotMetric opening bot=1 ms=200.00 cm=1000.00 category=7 fast=1
BotMetric trace bot=1 cm=999.99 hit=0
BotMetric trace bot=1 cm=1000.00 hit=1
BotMetric trace bot=1 cm=3499.00 hit=0
BotMetric trace bot=1 cm=3500.00 hit=1
BotMetric fight bot=1 victim=2
BotMetric damage bot=1 victim=2 value=80.00
BotMetric fight bot=2 victim=1
BotMetric build bot=1 placed=1
BotMetric build bot=2 placed=0
BotMetric kill bot=1
BotMetric death bot=2 time=110.000
BotMetric end time=130.000""".splitlines()
m=parse(lines)
assert m.hits==[0,1,1] and m.shots==[1,2,1]
assert m.fast==2 and m.fights==2 and m.damage==80
assert m.placed==1 and m.attempts==2
r=dict(rows(m))
assert r["Mean survival through match end, s"]=="20.0"
assert r["Kills / starting bot"]=="0.50 (1/2)"
assert r["Observed bot damage / bot fight"]=="40.0 (n=2)"
assert r["First visible shot attempt, median ms"]=="183.3"
assert "incomplete" in dict(rows(parse(lines[:-1]))).values()
assert dict(rows(parse([lines[0],lines[-1]])))["Core trace hits, <10 m"]=="n/a"
for bad in [[],lines+lines,lines[:-1]+lines[-2:],lines[:1]+["BotMetric trace bot=1 cm=nan hit=0"]]:
    try:
        parse(bad)
    except ValueError:
        continue
    raise AssertionError("invalid data accepted")
print("PASS synthetic events: shot bands, openings, damage, builds, deaths, survivors, kills, missing samples, incomplete and invalid logs")

# Effective fair-hunt selection must be a valid A/B difference, including old logs.
import subprocess
import sys
import tempfile
v2_before=lines.copy()
v2_before[0]+=" fairHunt=0"
v2_before[-1]+=" worldHunts=4 sightHunts=0 soundHunts=0 mats=30"
v2_after=lines.copy()
v2_after[0]+=" fairHunt=1"
v2_after[-1]+=" worldHunts=0 sightHunts=2 soundHunts=1 mats=20"
assert parse(lines).config==parse(v2_before).config
assert dict(rows(parse(lines)))["Materials spent on placed pieces"]=="n/a"
assert dict(rows(parse(v2_after)))["Materials spent on placed pieces"]=="20"
assert dict(rows(parse(v2_before)))["World-list hunt starts"]=="4"
assert dict(rows(parse(v2_after)))["Fair Hunt starts from sight"]=="2"
assert dict(rows(parse(v2_after)))["Fair Hunt starts from sound"]=="1"
assert dict(rows(parse(v2_after[:-1])))["Fair Hunt starts from sound"]=="incomplete"
for bad in [[lines[0]+" fairHunt=3"],[lines[0],lines[-1]+" mats=-1"]]:
    try:
        parse(bad)
    except ValueError:
        continue
    raise AssertionError("invalid hunt log accepted")
with tempfile.TemporaryDirectory() as work:
    before=Path(work)/"before.txt"
    after=Path(work)/"after.txt"
    before.write_text("\n".join(v2_before), encoding="utf-8")
    after.write_text("\r\n".join(v2_after), encoding="utf-16")
    command=[sys.executable,"-I",str(Path(__file__).with_name("compare_bots.py")),str(before)]
    p=subprocess.run(command+[str(after)],capture_output=True,text=True,check=True)
    assert "fairHunt=1" in p.stdout and "Materials spent" in p.stdout and "WARNING" not in p.stdout
    assert subprocess.run(command+[str(before)],capture_output=True).returncode!=0
    result=subprocess.run(command+[str(before),"--same-settings"],capture_output=True,text=True,check=True)
    assert "identical recorded settings" in result.stdout
    after.write_text("\n".join(v2_after).replace("worldHunts=0","worldHunts=1"),encoding="utf-8")
    p=subprocess.run(command+[str(after)],capture_output=True,text=True,check=True)
    assert "WARNING" in p.stdout
print("PASS synthetic Fair Hunt A/B logs: UTF-8/16, same-setting refusal, legacy logs, missing totals, anomalous counts and invalid flags")

for key in ("combat","builds","styles","tournament"):
    baseline=v2_after.copy()
    baseline[0]+=" tier=5 seed=42 "+key+"=0"
    variant=baseline.copy()
    variant[0]=variant[0].replace(key+"=0",key+"=1")
    changed=variant.copy()
    changed[0]=changed[0].replace("seed=42","seed=22")
    assert parse(baseline).config!=parse(variant).config
    assert parse(variant).config==parse(changed).config and parse(changed).seed==22
for invalid in (" tier=7"," tier=3 combat=3"," builds=1"," tier=5 seed=-2"):
    try:
        parse([v2_after[0]+invalid])
    except ValueError:
        continue
    raise AssertionError("invalid profile accepted")
print("PASS tier, combat, builds, style and tournament comparison settings, seed-only equivalence and invalid inputs")

builds = [lines[0],
    "BotMetric build bot=1 placed=1 time=102.000 mistake=0 material=0 cost=10",
    "BotMetric build bot=2 placed=1 time=102.001 mistake=0 material=0 cost=10",
    "BotMetric build bot=1 placed=0 time=102.450 mistake=1 material=0 cost=0",
    "BotMetric build bot=1 placed=1 time=102.999 mistake=0 material=0 cost=10",
    "BotMetric build bot=1 placed=0 time=103.000 mistake=0 material=0 cost=0",
    "BotMetric height bot=1 seconds=2.5 rise=333.3",
    "BotMetric height bot=2 seconds=1.5 rise=638.2", lines[-1]]
r = dict(rows(parse(builds)))
assert r["Peak attempts in 1 s by one bot"]=="3"
assert r["Peak placements in 1 s by one bot"]=="2"
assert r["Missed build inputs"]=="20.0% (1/5)"
assert r["Attack ramp ascent, median s"]=="2.000 (n=2)"
assert dict(rows(parse(lines)))["Peak attempts in 1 s by one bot"]=="n/a"
assert dict(rows(parse(builds[:2]+lines[1:])))["Missed build inputs"]=="n/a"
for invalid in ("time=99.0 mistake=0","time=133 mistake=0","time=102 mistake=1","time=101 mistake=2"):
    try:
        parse([lines[0],"BotMetric build bot=1 placed=1 "+invalid,lines[-1]])
    except ValueError:
        continue
    raise AssertionError("invalid build event accepted")
print("PASS synthetic sliding one-second per-bot peaks, missed inputs, ascent samples and legacy builds")
flags=lines[0]+" fairHunt=1 tier=5 builds=1"
m=parse([flags+" push=1 preEdits=1","BotBoxDoor bot=1 time=100.5 result=placed","BotBoxDoor bot=1 time=100.8 result=opened",lines[-1]])
assert m.config!=parse([flags,lines[-1]]).config
assert dict(rows(m))["Box door opened"]=="1" and dict(rows(m))["Box door closed"]=="0"
print("PASS construction flag differences and distinct pre-edit, open and close counters")
before=parse([flags,lines[-1]])
after=parse([flags+" followUp=1 fightCover=1","BotFollowUp bot=3 time=110.0 reason=empty oldGate=111.3 newGate=110.3",lines[-1]])
assert before.config!=after.config and dict(rows(after))['Backup swaps after empty']=='1' and dict(rows(after))['Box door placed']=='n/a'
print("PASS follow-up swaps, independent fight options and disabled door metrics")

w=parse([flags+" windows=1 retake=1","BotWindow bot=1 time=100.4 result=peek","BotRetake bot=1 time=101.0 stage=second-queued",lines[-1]])
assert w.config!=before.config and dict(rows(w))["Window peek"]=="1" and dict(rows(w))["Retake second-queued"]=="1"
print("PASS independent retake and window metrics")

p=parse([flags+" duel=1 editPlay=1","BotDuelMove bot=1 time=100.1 action=sidestep","BotBoxDoor bot=1 time=100.4 result=repeek",lines[-1]])
assert p.config!=before.config and dict(rows(p))['Duel movements']=='1' and dict(rows(p))['Box door repeek']=='1'
print('PASS pressure metric switches and repeat peek count')

assert parse([flags+" intensity=3",lines[-1]]).config != parse([flags+" intensity=2",lines[-1]]).config
assert before.config==parse([flags+" intensity=0",lines[-1]]).config
print("PASS saved intensity comparison including old logs")
