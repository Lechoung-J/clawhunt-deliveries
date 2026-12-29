extends "res://tests/replay.gd"

func _initialize() -> void:
	call_deferred("run")

func run() -> void:
	await mount()
	var initial := snapshot()
	case_heat()
	case_matrix()
	case_stock()
	case_peak()
	case_winning()
	case_reset(initial)
	case_losses()
	case_thresholds()
	case_controls()
	print("SUITE %s checks=%d failures=%d exit=%d" % ["PASS" if failures==0 else "FAIL",checks,failures,int(failures>0)])
	quit(int(failures>0))

func heat_sample(expected:Array) -> void:
	var a = ui.game.ovens[0]
	var b = ui.game.ovens[1]
	check("A/B [zone,heat,bake] +served",expected,[a.zone,a.heat,a.bake,b.zone,b.heat,b.bake,ui.game.today.served])

func case_heat() -> void:
	section = "C1"
	keys("RQS")
	var g = ui.game
	check("two tray costs",[4,3],[g.stock(0),g.stock(1)])
	keys("EA")
	check("busy rejection atomic",[4,3,0,1],[g.stock(0),g.stock(1),g.ovens[0].job,g.ovens[1].job])
	var cold := [[0,2,3,0,4,4,0],[0,1,3,0,3,4,0],[1,0,3,0,2,4,0],[1,0,2,0,1,4,0],[1,0,1,2,0,4,0],[1,0,0,2,0,3,2],[1,0,0,2,0,2,2],[1,0,0,2,0,1,2],[1,0,0,2,0,0,5]]
	for t in cold.size():
		if t: walk(1)
		heat_sample(cold[t])
		check("no spare goods",[0,0,0],g.shelf)
	check("first receipts",[134,75],[g.cash,g.rep])
	keys("FMWD")
	var change := [[1,2,4,2,3,4,5],[1,1,4,2,2,4,5],[2,0,4,2,1,4,5],[2,0,3,3,0,4,5],[2,0,2,3,0,3,5],[2,0,1,3,0,2,5],[2,0,0,3,0,1,7],[2,0,0,3,0,0,10]]
	for t in change.size():
		if t: walk(1)
		heat_sample(change[t])
	check("wave two",[159,80,0],[g.cash,g.rep,g.line.size()])
	keys("FW")
	check("same zone no heat",[0,4],[g.ovens[0].heat,g.ovens[0].bake])
	walk(4)
	check("same zone ready",[0,2,0],g.shelf)
	keys("FQFMA")
	check("cooling 200->160 and 240->160",[1,3],[g.ovens[0].heat,g.ovens[1].heat])
	keys("R")
	walk(31)
	keys("SAQ")
	check("allow exactly step 36 only",[0,-1,10,3],[ui.game.ovens[0].job,ui.game.ovens[1].job,ui.game.stock(0),ui.game.stock(1)])
	walk(5)
	check("late leftover fee",[2,7],[ui.game.today.leftovers,ui.game.today.fees])

func case_matrix() -> void:
	section = "C1.GRID"
	# Independent expected values, including same-zone reuse and cooling.
	var expected := [[[2,3,4],[0,2,3],[1,0,2],[2,1,0]],[[3,4,5],[0,3,4],[2,0,3],[3,2,0]]]
	for slot in 2:
		var shortcuts: String = ["QWE","ASD"][slot]
		for source in 4:
			for dest in 3:
				keys("RFM")
				var o = ui.game.ovens[slot]
				if source:
					keys(shortcuts[source-1])
					walk(expected[slot][0][source-1]+[3,4,4][source-1])
				keys(shortcuts[dest])
				var preheat: int = expected[slot][source][dest]
				var bake: int = [3,4,4][dest]
				var path := "oven%d zone%d->%d" % [slot,source,dest+1]
				check(path+" load",[source,dest,preheat,bake],[o.zone,o.job,o.heat,o.bake])
				walk(preheat)
				check(path+" preheated",[dest+1,0,bake],[o.zone,o.heat,o.bake])
				walk(bake-1)
				check(path+" not yet",[dest,1],[o.job,o.bake])
				walk(1)
				check(path+" ready",[-1,0],[o.job,o.bake])

func case_stock() -> void:
	section = "C2"
	keys("R")
	var g = ui.game
	walk(35)
	check("before close",[12,5,96],[g.stock(0),g.stock(1),g.cash])
	walk(1)
	check("expiry on close",["close",[0,5],5,69,12,0],[g.phase,g.today.expired,g.today.fees,g.cash,g.stock(0),g.stock(1)])
	check("scrap entry",[1,36,"scrap",1,2,5],g.audit.back())
	key(KEY_ENTER)
	keys("Q")
	check("no use after expiry",[12,0,69,-1,1],[g.stock(0),g.stock(1),g.cash,g.ovens[0].job,g.audit.size()])
	keys("FMQ")
	check("old flour, fresh butter",[[2,0,"use",0,1,2],[2,0,"use",1,4,2]],g.audit.slice(1))
	check("lot balances",[10,6,2],[g.batches[0][0].qty,g.batches[0][1].qty,g.stock(1)])
	walk(36)
	check("D2 expiry, fees, carry",[[10,2],12,6,0,25],[g.today.expired,g.today.fees,g.stock(0),g.stock(1),g.cash])
	check("no stale lot on D3",[3,6,3],[g.batches[0][0].id,g.batches[0][0].qty,g.batches[0][0].last])
	keys("RFWS")
	walk(8)
	keys("S")
	check("FIFO splits a tray",[[1,8,"use",0,1,2],[1,8,"use",0,3,4]],ui.game.audit.slice(2))
	check("split remainder",2,ui.game.stock(0))

func case_peak() -> void:
	section = "C3.PEAK"
	keys("R")
	first_two()
	var g = ui.game
	var p = g.peak
	check("fixture",[3.0,12.0,4.0,[3.0,2.0,3.0],8.0,16.0,8.0,40.0],[p.day,p.step,p.patience,p.counts,p.queue_limit,p.idle_expiry,p.idle_departures,p.penalty_before_clamp])
	check("peak matches table",[12.0,4.0,3.0,2.0,3.0],g.schedule[2][1])
	walk(11)
	check("D3 control",[206,75,5,0],[g.cash,g.rep,g.today.lost,g.line.size()])
	for t in 4:
		walk(1)
		var patience := []
		var orders := [0,0,0]
		for guest in g.line:
			patience.append(guest.left)
			orders[guest.food]+=1
		check("eight deadlines",[4-t,4-t,4-t,4-t,4-t,4-t,4-t,4-t],patience)
		check("orders and patience alive",[[3,2,3],75,5],[orders,g.rep,g.today.lost])
	walk(1)
	check("exit at zero",[0,35,13,206],[g.line.size(),g.rep,g.today.lost,g.cash])
	check("exit feedback",true,"8 位离店" in g.note)
	walk(1)
	check("no second penalty",[35,13],[g.rep,g.today.lost])
	keys("R")
	walk(5)
	keys("Q")
	walk(5)
	check("ready on deadline loses sale",[5,45,2,96],[ui.game.today.lost,ui.game.rep,ui.game.shelf[0],ui.game.cash])

func case_winning() -> void:
	section = "C3.WIN"
	keys("R")
	var outcomes := [[169,73,90,20,0,1,3,"close"],[206,110,100,21,0,3,2,"close"],[252,156,95,22,3,1,2,"win"]]
	for d in 3:
		if d: key(KEY_ENTER)
		play_day(d+1,"normal",true)
		var g = ui.game
		check("night result",outcomes[d],[g.cash,g.profit(),g.rep,g.today.served,g.today.lost,g.today.fees,g.stock(0),g.phase])
		check("settle once",[d+1,"report",false,0.0],[g.history.size(),ui.page,ui.playing,ui.elapsed])
		keys("FQ")
		walk(1)
		check("frozen statement",[36,outcomes[d][0],d+1],[g.step,g.cash,g.history.size()])

func connections() -> Array:
	var counts := [0,0,0]
	for b in ui.actions.values():
		counts[0]+=b.pressed.get_connections().size()
		counts[1]+=b.mouse_entered.get_connections().size()
		counts[2]+=b.mouse_exited.get_connections().size()
	return counts

func snapshot() -> String:
	var g = ui.game
	return JSON.stringify([g.day,g.step,g.cash,g.rep,g.profit(),g.scenario,g.schedule,g.phase,g.note,g.batches,g.ovens,g.shelf,g.line,g.history,g.audit,g.today,g.serial,g.customer,ui.page,ui.book_day,ui.advances,ui.playing,ui.speed,ui.elapsed,ui.pulse,ui.last_pulse,ui.fx.playing,ui.fx.stream,ui.hover,connections(),ui.get_child_count(),ui.get_node("Overlay").get_child_count()])

func case_reset(initial:String) -> void:
	section = "C3.RESET"
	for run in 3:
		if run:
			keys("MS")
			walk(5)
			keys("V")
			key(KEY_SPACE)
			ui._process(0.125)
			check("dirty run",[5,5,4,0.5,true],[ui.game.step,ui.game.line.size(),ui.speed,ui.elapsed,ui.playing])
		key(KEY_R)
		var g = ui.game
		check("R%d funds,queue,steps,elapsed,rate,clock" % (run+1),[96,0,0,0.0,1,false],[g.cash,g.line.size(),ui.advances,ui.elapsed,ui.speed,ui.playing])
		check("R%d active Timer nodes" % (run+1),0,ui.find_children("*","Timer",true,false).size())
		check("R%d signals" % (run+1),[18,18,18],connections())
		check("R%d identical to fresh scene" % (run+1),true,snapshot()==initial)
		click(1288,470)
		check("exactly one click",[84,18],[g.cash,g.stock(0)])
	keys("RRR")
	check("three consecutive keys",true,snapshot()==initial)

func case_losses() -> void:
	section = "C3.LOSS"
	for mode in ["late","overspend"]:
		keys("R")
		first_two()
		play_day(3,mode)
		var g = ui.game
		check(mode,[108,65,"loss"] if mode=="late" else [96,95,"loss"],[g.profit(),g.rep,g.phase])
	keys("RMMMMMMMMM")
	check("credit blocked",[0,37,96],[ui.game.cash,ui.game.stock(1),ui.game.today.spent])
	walk(36)
	check("bankruptcy",["broke",-59,37,1],[ui.game.phase,ui.game.cash,ui.game.today.fees,ui.game.day])
	keys("R")
	for i in 3:
		if i: key(KEY_ENTER)
		walk(36)
	check("idle path",[13,-83,0,"loss"],[ui.game.cash,ui.game.profit(),ui.game.rep,ui.game.phase])

func case_thresholds() -> void:
	section = "C3.LIMIT"
	# Four independently reachable end points, driven entirely by shop keys.
	var paths := [
		{0:"FFFFFFMMMMWAFM",6:"D",11:"Q",14:"S",15:"E",20:"A",22:"E",25:"S"},
		{0:"FFFFFFMMMMWAFFM",6:"D",7:"W",11:"Q",14:"A",15:"E",20:"A",22:"E"},
		{0:"FFFFFFMMMMWA",6:"D",7:"W",11:"Q",14:"S",16:"E",20:"A"},
		{0:"FFFFFFMMMMWA",7:"DW",12:"Q",16:"S",17:"E",25:"E"}
	]
	var results := [[106,90,"loss"],[107,90,"win"],[132,83,"loss"],[132,84,"win"]]
	for i in paths.size():
		keys("R")
		first_two()
		for t in 36:
			keys(paths[i].get(t,""))
			walk(1)
		check("threshold %d" % (i+1),results[i],[ui.game.profit(),ui.game.rep,ui.game.phase])

func case_controls() -> void:
	section = "INPUT"
	keys("RN")
	var first = ui.game.schedule.duplicate(true)
	check("jitter applied",true,first!=ui.game.table.nights)
	keys("RN")
	check("same seed",true,first==ui.game.schedule)
	keys("R")
	click(110,635)
	check("pointer loads A",[0,2],[ui.game.ovens[0].job,ui.game.ovens[0].heat])
	key(KEY_SPACE)
	ui._process(1.5)
	check("normal 1.5s",1,ui.game.step)
	keys("V")
	ui._process(1.5)
	check("fast 1.5s",5,ui.game.step)
	keys("T")
	ui._process(3.0)
	key(KEY_RIGHT)
	check("modal pauses",[5,2,false],[ui.game.step,ui.book_day,ui.playing])
	key(KEY_ESCAPE)
	keys("S")
	check("paused planning",[5,1],[ui.game.step,ui.game.ovens[1].job])
	key(KEY_SPACE)
	ui._process(30.0)
	check("catch-up stops at close",[36,1,"report",0.0],[ui.game.step,ui.game.day,ui.page,ui.elapsed])
	key(KEY_R)
