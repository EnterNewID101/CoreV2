import runpy
from pathlib import Path
read=runpy.run_path(str(Path(__file__).resolve().parent/"check_bots.py"))["summary"]
native="""Battle Royale bots: controller=Phoebe proRequested=0
BotTactics controller=Phoebe tier=5 requestedMMR=1800 standard=1 panel=1 enabled=1
Phoebe: requested bracket in example, MMR=1800 override=1
Battle Royale bots: manager activates its bots' brains: 48 of 52 behavior trees running, 1 henchmen wait for the navmesh around them
BotBrainRetry candidates=3 retried=2 running=1
Phoebe: PRIVATE_NAME plays at skill 2000, its MMR bracket's (its spawner data's was 1400)
"""
x=str(read(native))
assert "PRIVATE_NAME" not in x and "2000" in x and "1800" in x and "52" in x and "unknown" not in x
assert 'mixed' in str(read(native+"Battle Royale bots: controller=Core"))
assert 'No active' in str(read("Battle Royale bots: controller=Core"))
print("PASS synthetic diagnosis of mixed logs, inactive Core, native MMR, retry, skill and name omission")
x=str(read(native+"""BotConstruction requested push=1 preEdits=1 nativeBuilds=1
BotNativeBuild bot=PRIVATE_NAME rating=1800.0 cooldown=15.000->3.682 deviation=0.900 piece=0.500->0.234
BotNativeBuild skipped: ownedDigest=0"""))
assert 'PRIVATE_NAME' not in x and "3.682" in x and "0.234" in x and 'lacked usable' in x
x=str(read("Battle Royale bots: controller=Core\nBotBoxDoor bot=5 time=16.400 result=opened\nBotBoxDoor bot=5 time=16.800 result=closed"))
assert "'opened': 1" in x and "'closed': 1" in x
print('PASS native building samples, skip and Core peek events without names')
native_duel=native+"""BotDuel requested followUp=1 fightCover=1 nativeTracking=1 nativeRecovery=1
BotNativeTracking rating=1800.0 owned=1 lag=1 blend=0 errorScale=-1
BotNativeRecovery rating=1800.0 owned=1 tool=1 piece=2"""
s=str(read(native_duel))
assert "lag changed 1" in s and "blend changed 0, already fast 1" in s and "handled by native builds 1" in s
s=str(read("Battle Royale bots: controller=Core\nBotFollowUp bot=0 time=12.300 reason=pump oldGate=13.00 newGate=12.500\nBotDecision bot=0 time=20 action=[cover reload]"))
assert "empty = 1 / 0" in s and "sampled) = 1" in s
print('PASS controller-specific fight diagnostics')

r=str(read(native+"""
BotRoutes requested box=1 rush=1 turn=1 tunnel=1 initiate=1
BotRoute bot=exampleName time=220.3 play=3 start hit=0 sight=1 stock=8 range=2050
BotRoute bot=exampleName time=222.6 play=3 end=turn-reached stage=10 rise=720 travel=620
BotBuildPiece time=221.0 bot=exampleName piece=0 side=1 material=0 cost=10 left=70
BotRoute bot=exampleName skip hit=1 sight=0 stock=0 range=0
"""))
assert '90 starts 1, completed 1' in r and 'Paid pieces 1, materials spent 10' in r and 'exampleName' not in r and 'zero pieces affordable = 1' in r
print('PASS synthetic native routes, cost, skips and name omission')

r=str(read(native+"""
BotPressure requested duel=1 editPlay=1 rebuild=1 quickSwap=1
BotRebuild bot=exampleName time=1.0 result=covered
BotNativeDoor bot=exampleName time=1.2 result=closed
BotGear bot=exampleName time=1.2 result=equipped reason=empty
BotDuelMove bot=exampleName time=1.25 action=backstep
"""))
assert all(x in r for x in ['covered','closed','equipped','backstep']) and 'exampleName' not in r
print('PASS pressure event counts without actor identifiers')

report=str(read("""Battle Royale bots: controller=Phoebe proRequested=0
BotBuilder mode=Phoebe level=3 source=panel
BotBudget bot=PRIVATE time=29.5 reason=no-stock stock=0
BotHarvest bot=PRIVATE time=30.5 gained=22 item=wood
BotRoute bot=PRIVATE time=35.0 play=2 start hit=0 sight=1 stock=2 range=1700
BotRoute bot=PRIVATE time=37.3 play=2 end=short-reached stage=4 rise=302 travel=180"""))
assert all(key in report for key in ("3 from panel","no-stock","harvest fix = 22","Rush starts 1, completed 1")) and "PRIVATE" not in report
print("PASS earned stock, shortages, panel level and short ramp diagnosis")
