"""Summarize one Core server log without printing player names, network details or file contents."""
import re,sys
from pathlib import Path
def summary(text):
    def values(pattern):
        return re.findall(pattern,text)
    def latest(pattern):
        rows=values(pattern)
        return rows[-1] if rows else "unknown"
    paths=set(values(r'Battle Royale bots: controller=(Core|Phoebe)\b'))
    if len(paths)!=1:
        return ["Controller unknown or mixed. Use one whole server log from the rebuilt server."]
    actual=paths.pop()
    out=["Controller = "+actual]
    from collections import Counter
    builder=values(r"BotBuilder mode=(Core|Phoebe) level=([0-3]) source=(panel|launch)")
    if builder:
        out.append("Intensity = "+builder[-1][1]+" from "+builder[-1][2])
        amounts=values(r"BotHarvest bot=\S+ time=[0-9.]+ gained=(\d+)")
        budget=values(r"BotBudget bot=\S+ time=[0-9.]+ reason=(no-stock|low-stock)")
        if amounts:out.append("Materials credited by harvest fix = "+str(sum(map(int,amounts))))
        if budget:out.append("Budget samples = "+str(dict(Counter(budget))))
    pressure=values(r"BotPressure requested duel=(\d) editPlay=(\d) rebuild=(\d) quickSwap=(\d)")
    if pressure or builder:
        if pressure:out.append("Requested duel, edit play, recovery, quick swap = "+str(pressure[-1]))
        for tag,field,label,allowed in [
            ("BotDuelMove","action","Duel moves",{"sidestep","backstep","back-angle","press-angle"}),
            ("BotBoxDoor","result","Core doors",{"opened","closed","repeek","placed","aborted","unconfirmed"}),
            ("BotNativeDoor","result","Native doors",{"placed","opened","closed","blocked","unconfirmed","cancelled","invalid","lost-reach","unavailable"}),
            ("BotRebuild","result","Recovery",{"cover-queued","released","covered","partial"}),
            ("BotGear","result","Weapon swaps",{"equipped","unconfirmed"})]:
            rows=values(r"\b"+tag+r" bot=[^\r\n]*? "+field+r"=([a-z-]+)")
            if rows:
                out.append(label+" = "+str(dict(Counter(x for x in rows if x in allowed))))
    requests=values(r'BotConstruction requested push=(\d) preEdits=(\d) nativeBuilds=(\d)')
    if requests:
        out.append("Requested push, pre-edits, native builds = "+str(requests[-1]))
    flags=values(r'BotDuel requested followUp=(\d) fightCover=(\d) nativeTracking=(\d) nativeRecovery=(\d)')
    if flags:
        out.append("Requested follow-up, fight cover, native tracking, native recovery = "+str(flags[-1]))
    plus=values(r'BotConstructionPlus requested windows=(\d) retake=(\d) nativeDefense=(\d)')
    if plus:
        out.append("Requested windows, retake, native defense = "+str(plus[-1]))
    if actual=='Phoebe':
        routes=values(r'BotRoutes requested box=(\d) rush=(\d) turn=(\d) tunnel=(\d) initiate=(\d)')
        if routes:
            out.append("Requested box, rush, turn, tunnel, initiative = "+str(routes[-1]))
            out.append("Watcher sample (damage field, initiative) = "+str(latest(r'BotRoutes bound damageField=(\d) initiative=(\d)')))
            out.append("Damage function ready = "+str(latest(r'BotBox ready=(\d)')))
        defense=values(r'BotNativeDefense owned=(\d) pair=(-?\d) piece=(-?\d)')
        if defense:
            out.append(f"Native defense samples = {len(defense)}, cooldown reduced {sum(p=='1' for _,p,t in defense)}, piece delay reduced {sum(t=='1' for _,p,t in defense)}")
        starts=values(r'BotRoute [^\r\n]*? play=([1234]) start ')
        ends=values(r'BotRoute [^\r\n]*? play=([1234]) end=([a-z-]+)')
        if routes or starts or ends:
            for k,(title,goal) in enumerate([('Box','cover-ready'),('Rush','top-reached'),('90','turn-reached'),('Tunnel','tunnel-reached')],1):
                results=[r for mode,r in ends if mode==str(k)]
                out.append(f"{title} starts {starts.count(str(k))}, completed {results.count(goal)+(results.count('short-reached') if k==2 else 0)}, end records {len(results)}")
            from collections import Counter
            out.append("Route outcomes = "+str(dict(Counter(r for _,r in ends))))
            costs=values(r'BotBuildPiece [^\r\n]*? piece=([0-3]) [^\r\n]*? cost=(\d+)')
            out.append(f"Paid pieces {len(costs)}, materials spent {sum(int(v) for _,v in costs)}" if costs else "No paid pieces logged. Check metrics and materials.")
            out.append("Sampled skips with zero pieces affordable = "+str(len(values(r'BotRoute [^\r\n]*? skip [^\r\n]*? stock=0 '))))
            if not starts:
                out.append("No starts recorded. Check new DLL, switches, standard playlist, pawn binding, sight and inventory.")
    if actual=='Core':
        from collections import Counter
        if plus:
            out.append("Window events = "+str(dict(Counter(values(r'BotWindow bot=\d+ time=[\d.]+ result=([a-z-]+)')))))
            out.append("Retake queues = "+str(dict(Counter(values(r'BotRetake bot=\d+ time=[\d.]+ stage=([a-z-]+)')))))
        swaps=values(r'BotFollowUp bot=\d+ time=[\d.]+ reason=(pump|empty)\b')
        plans=values(r'BotDecision [^\r\n]*?action=\[(cover reload|cut exposed angle)\]')
        if flags or swaps or plans:
            out.append(f"Recorded swaps after pump / empty = {swaps.count('pump')} / {swaps.count('empty')}")
            out.append("Cover decision lines (sampled) = "+str(len(plans)))
        doors=values(r'BotBoxDoor bot=\d+ time=[\d.]+ result=([a-z-]+)')
        if doors or requests:
            out.append("Door events = "+str({k:doors.count(k) for k in sorted(set(doors))} if doors else "no records"))
            out.append("Pre-edits and door interactions are separate from live edits.")
        out.append("Tier and seed = "+str(latest(r'BotTactics controller=Core tier=(\d+) seed=(\d+)')))
        out.append("Logged profiles with grid plans = "+str(len(values(r"BotProfile [^\r\n]*gridPlans=1"))))
        out.append("Recorded opening attempts = "+str(len(values(r'\bBotMetric opening '))))
        if not values(r'BotTactics controller=Core'):
            out.append("No active Core profile recorded. Check aircraft phase, standard playlist, count, opt-outs and tier.")
        out.append("A zero log count can mean logging was disabled.")
    else:
        tracking=values(r'BotNativeTracking rating=[\d.]+ owned=([01]) lag=(-?\d) blend=(-?\d) errorScale=(-?\d)')
        recovery=values(r'BotNativeRecovery rating=[\d.]+ owned=([01]) tool=(-?\d) piece=(-?\d)')
        if flags or tracking or recovery:
            for title,samples,names in (("Tracking",tracking,["lag","blend","error scale"]),("Recovery",recovery,["tool","piece"])):
                if not samples:
                    out.append(title+" = no samples")
                    continue
                out.append(f"{title} samples = {len(samples)}, owned objects = {sum(x[0]=='1' for x in samples)}")
                for pos,name in enumerate(names,1):
                    states=[x[pos] for x in samples]
                    out.append(f"  {name} changed {states.count('1')}, already fast {states.count('0')}, unavailable {states.count('-1')}, handled by native builds {states.count('2')}")
        out.append("Requested tier, MMR, standard, panel, enabled = "+str(latest(r'BotTactics controller=Phoebe tier=(\d+) requestedMMR=(\d+) standard=(\d+) panel=(\d+) enabled=(\d+)')))
        out.append("Bracket write readback (MMR, enabled) = "+str(latest(r'Phoebe: requested bracket in [^\r\n]*?MMR=(\d+) override=(\d+)')))
        if values(r'set outside Core'):
            out.append("An existing external MMR override was detected.")
        if values(r"Phoebe: no (?:row for tier|MMR brackets)"):
            out.append("A native rating lookup failed. Check the build's mutator and MMRSpawnSpec.")
        if values(r"its assignment's \(match.option.averageMMR"):
            out.append("Saw regular averageMMR assignment.")
        out.append("Manager start counts (running, all, waiting NPCs) = "+str(latest(r"activates its bots' brains: (\d+) of (\d+) behavior trees running, (\d+) henchmen")))
        out.append("Warmup retry (candidates, retried, running) = "+str(latest(r'BotBrainRetry candidates=(\d+) retried=(\d+) running=(\d+)')))
        out.append("Sampled native skill readbacks = "+str(values(r'plays at skill (\d+),')[:10]))
        samples=values(r'BotNativeBuild bot=[^\r\n]*? rating=[\d.]+ cooldown=([\d.]+)->([\d.]+) deviation=[\d.]+ piece=([\d.]+)->([\d.]+)')
        if samples or requests or "BotNativeBuild skipped" in text:
            out.append("Native samples (cooldown old/new, piece delay old/new) = "+str(samples[:3] or "no records"))
            if "BotNativeBuild skipped" in text:
                out.append("At least one bot lacked usable per-bot building data.")
        out.append("Manager counts include NPCs. A running tree does not prove navigation or combat.")
    out.append("Scored bot construction log entries = "+str(len(values(r'\bBotBuild time='))))
    out.append("Unknown means no matching record. Compare one match at a time.")
    return out
if __name__=='__main__':
    if len(sys.argv)!=2:sys.exit('Usage: py -3 -I Check-Bots.py "path to server log"')
    raw=Path(sys.argv[1]).read_bytes()
    print(*summary(raw.decode('utf-16' if raw.startswith((b'\xff\xfe',b'\xfe\xff')) else 'utf-8-sig',errors='replace')),sep='\n')
