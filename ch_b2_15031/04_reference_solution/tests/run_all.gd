extends SceneTree

const Battle = preload("res://battle.gd")
const Driver = preload("res://tests/driver.gd")
var scene
var driver
var count = 0
var failures = 0
var baseline
var checkpoints = {}

func _initialize(): call_deferred("run")

func check(step,expected,actual):
	count += 1
	var ok = expected==actual
	if not ok: failures+=1
	print("PASS " if ok else "FAIL ",step," expected=",expected," actual=",actual)

func signature():
	var timer = scene.get_node("Pulse")
	var audio = scene.get_node("Chime")
	return [scene.game.snapshot(),scene.chosen,scene.mode,scene.focus_cell,scene.help,scene.scroll,scene.feedback,scene.aims.duplicate(),
		timer.is_stopped(),timer.time_left,timer.wait_time,timer.timeout.get_connections().size(),
		scene.get_node("Field").draw.get_connections().size(),scene.get_node("Interface/HUD").draw.get_connections().size(),
		audio.playing,audio.stream==null,scene.get_child_count(),scene.tiles.duplicate(true)]

func audit_reset(step):
	var b = scene.game
	check(step+" deep snapshot",true,signature()==baseline)
	check(step+" wave/turn/phase/queue/score",[1,1,"player",0,106],[b.wave,b.turn,b.phase,b.cursor,b.score()])
	check(step+" heroes[cell,hp,ap,cd,guard,status]",[["B5",32,3,0,false,{}],["C5",28,3,0,false,{}],["E5",46,3,0,false,{}]],b.party.map(func(h):return [h.cell,h.hp,h.ap,h.cd,h.guard,h.states]))
	check(step+" foes",[["B2",30,{}],["E2",23,{}]],b.foes.map(func(h):return [h.cell,h.hp,h.states]))
	check(step+" timer stopped / seconds / signals / audio",[true,0.0,0.46,1,1,1,false,true],signature().slice(8,16))
	check(step+" inputs/effects",[[],{},0,1],[b.history,b.fx,b.kills,b.events.size()])

func command(b,s):
	var ok
	if s=="e":
		ok = b.play(0,"end")
		for k in 6:
			if b.phase!="enemy": break
			b.enemy_step()
		if b.phase=="enemy": return false
	else:
		ok = b.play(int(s[0])-1,{"s":"skill","a":"attack","m":"move","d":"guard"}[s[1]],s.substr(2))
	return ok

func cases():
	var b = Battle.new()
	var target = b.foes[0]
	command(b,"1sB2")
	check("C1.01 wet",[24,{"wet":{"n":1,"ttl":2}},1,1],[target.hp,target.states,b.party[0].ap,b.party[0].cd])
	command(b,"2sB2")
	var hit = b.events.back().detail
	check("C1.02 shock",[8,12,4,{"shock":{"n":1,"ttl":2}},1,2],[hit.base,hit.extra,target.hp,target.states,b.party[1].ap,b.party[1].cd])
	check("C1.02 CD rejects repeated cast",false,b.play(1,"skill","B2"))
	command(b,"e")
	check("C1.03 tick",[1,1,3],[target.states.shock.ttl,b.party[1].cd,b.party[1].ap])
	check("C1.03 CD even with full AP",false,b.play(1,"skill","B2"))
	command(b,"e")
	check("C1.04 expiration",[{},0],[target.states,b.party[1].cd])
	b = Battle.new();command(b,"2sB2")
	check("C1.dry bolt",[22,0,{"bolt":{"n":1,"ttl":1}}],[b.foes[0].hp,b.events.back().detail.extra,b.foes[0].states])
	command(b,"1sB2")
	check("C1.reverse no bonus",[16,0],[b.foes[0].hp,b.events.back().detail.extra])
	command(b,"e")
	check("C1.bolt expires",{"wet":{"n":1,"ttl":1}},b.foes[0].states)
	b = Battle.new();command(b,"1sB2");command(b,"2sE2")
	check("C1.split targets",[24,15,0],[b.foes[0].hp,b.foes[1].hp,b.events.back().detail.extra])
	b = Battle.new()
	for s in ["1sB2","e","1sB2","e","1sB2"]: command(b,s)
	check("C1.cap and refresh",{"wet":{"n":2,"ttl":2}},b.foes[0].states)
	command(b,"2sB2")
	check("C1.cap combo and no negative HP",[16,0,{}],[b.events.back().detail.extra,b.foes[0].hp,b.foes[0].states])
	# Arrange a mobile target just outside melee reach for the immobilization boundary.
	b = Battle.new();b.foes[1].cell = "D2"
	for s in ["1sD2","e"]: command(b,s)
	var at_turn_two = b.foes[1].cell
	command(b,"1s"+at_turn_two);command(b,"e")
	check("C1.freeze movement only",[at_turn_two,2,1],[b.foes[1].cell,b.foes[1].states.wet.n,b.foes[1].states.wet.ttl])
	check("C1.freeze event observed",true,b.events.any(func(v):return "无法移动" in v.line))
	b = Battle.new();command(b,"e")
	var first = b.events[1].detail
	check("C2.01 B5 high raw/actual/HP",[12,6,26],[first.raw,first.base,b.party[0].hp])
	check("C2.01 AI order and movement",["B5","E4",36],[first.target,b.foes[1].cell,b.party[2].hp])
	for row in [[12,"open",true,false,12],[12,"low",true,false,9],[12,"high",true,false,6],[12,"high",true,true,3],[11,"low",true,true,4],[12,"high",false,false,12],[1,"high",true,false,0],[0,"low",true,true,0],[-8,"high",true,true,0]]:
		check("C2.boundary "+str(row.slice(0,4)),row[4],b.reduction(row[0],row[1],row[2],row[3]))
	b = Battle.new();command(b,"1d")
	check("C2.guard twice",false,b.play(0,"guard"))
	command(b,"e")
	check("C2.guard result/reset",[29,false,3],[b.party[0].hp,b.party[0].guard,b.party[0].ap])
	b = Battle.new()
	for invalid in [[0,"move","C5"],[0,"move","B1"],[0,"move","Z0"],[0,"attack","B5"],[2,"attack","E2"],[1,"skill","F6"],[4,"guard",""],[0,"pass",""]]:
		check("rules.reject "+str(invalid),false,b.play.callv(invalid))
	check("rules.illegal has no cost",[3,3,3,0,0],[b.party[0].ap,b.party[1].ap,b.party[2].ap,b.history.size(),b.party[1].cd])
	check("rules.occupied blocks shortest path",false,"D5" in b.reachable("B5",2))
	command(b,"1sB2");check("rules.AP",false,b.play(0,"attack","B2"))
	b = Battle.new();b.party[0].cell="D1";b.wave=2;b.deploy()
	check("rules.contested spawn",["C1","A2","F2"],b.foes.map(func(f):return f.cell))
	b = Battle.new();b.foes[0].cell="D3";b.foes[1].cell="E3"
	command(b,"3sE3")
	check("rules.quake and guard",[23,9,true],[b.foes[0].hp,b.foes[1].hp,b.party[2].guard])

func replay(route):
	var b = Battle.new()
	var c = Battle.new()
	var steps = driver.sequences[route]
	var trace = []
	for k in steps.size():
		var s = steps[k]
		var tag = "C3.%s.%02d %s"%[route,k+1,s]
		var before = b.events.size()
		check(tag,true,command(b,s))
		command(c,s)
		check(tag+" deterministic",true,b.snapshot()==c.snapshot())
		var actors = []
		var occupied = []
		for u in b.party+b.foes:
			actors.append([u.cell,u.hp,u.ap,u.cd,u.states])
			if u.hp>0 and (u.cell in occupied or u.cell not in b.cells()): check(tag+" collision",false,true)
			if u.hp>0: occupied.append(u.cell)
		print("TRACE ",tag," wave=",b.wave," turn=",b.turn," phase=",b.phase," score=",b.score()," [cell,hp,ap,cd,status]=",actors," log=",b.events.slice(before).map(func(v):return v.line))
		trace.append([b.wave,b.turn,b.phase,b.score(),actors.duplicate(true),b.events.duplicate(true)])
		if route=="relay":
			match k+1:
				8: check("C3.overload",[5,0],[b.events.back().detail.extra,b.foes[0].hp])
				9: check("C3.wave2",[2,3,2],[b.wave,b.turn,b.kills])
				24: check("C3.wave3",[3,6,5],[b.wave,b.turn,b.kills])
				32: check("C3.wet refresh",[58,2,2],[b.foes[0].hp,b.foes[0].states.wet.n,b.foes[0].states.wet.ttl])
				33: check("C3.shock on high",[38,4,16],[b.foes[0].hp,b.events.back().detail.base,b.events.back().detail.extra])
				43: check("C3.overload on high",[22,11,5,{}],[b.foes[0].hp,b.events.back().detail.base,b.events.back().detail.extra,b.foes[0].states])
		elif k==6: check("C3.focus low ranged",9,b.events.filter(func(v):return v.detail.get("target")=="C5" and v.detail.ranged).back().detail.base)
	checkpoints[route] = trace
	var expected = ["won",3,10,8,1018,[6,1,11]] if route=="relay" else ["lost",1,7,0,0,[0,0,0]]
	check("C3."+route+" settlement",expected,[b.phase,b.wave,b.turn,b.kills,b.score(),b.party.map(func(h):return h.hp)])
	check("C3."+route+" terminal locked",false,b.play(0,"end"))

func through_scene(route):
	var tokens = driver.sequences[route]
	for k in tokens.size():
		driver.enter(tokens[k])
		var b = scene.game
		if tokens[k]=="e":
			for n in 180:
				if b.phase!="enemy": break
				await process_frame
		var actors = (b.party+b.foes).map(func(u):return [u.cell,u.hp,u.ap,u.cd,u.states])
		var now = [b.wave,b.turn,b.phase,b.score(),actors,b.events]
		check("UI.%s.%02d %s"%[route,k+1,tokens[k]],true,now==checkpoints[route][k])
		if now!=checkpoints[route][k]:
			print("mismatch expected=",checkpoints[route][k].slice(0,5)," actual=",now.slice(0,5));break
	driver.key(KEY_R)
	audit_reset("R after "+route)

func run():
	scene = load("res://main.tscn").instantiate()
	root.add_child(scene)
	driver = Driver.new(root)
	await process_frame
	baseline = signature()
	cases()
	replay("relay")
	replay("focus")
	# Accelerate engine time only. Pulse still runs through its real timeout signal.
	Engine.time_scale = 16.0
	await through_scene("relay")
	await through_scene("focus")
	for i in 3:
		driver.enter("1sB2");driver.enter("2sB2");driver.enter("3mE3");driver.enter("e")
		check("R%d active queue"%(i+1),["enemy",false,2,"E3"],[scene.game.phase,scene.get_node("Pulse").is_stopped(),scene.game.party[1].cd,scene.game.party[2].cell])
		driver.key(KEY_SPACE)
		check("R%d input locked"%(i+1),4,scene.game.history.size())
		driver.key(KEY_R)
		audit_reset("R%d immediate"%(i+1))
	await create_timer(2.0).timeout
	audit_reset("R3 delayed")
	for i in 3: driver.key(KEY_R);check("R burst %d"%(i+1),true,baseline==signature())
	driver.click(130,343);driver.click(510,832);driver.click(558,288)
	check("UI.mouse only",[1,22],[scene.chosen,scene.game.foes[0].hp]);driver.key(KEY_R)
	for key in [KEY_S,KEY_UP,KEY_UP,KEY_UP,KEY_ENTER]: driver.key(key)
	check("UI.keyboard only",[24,1],[scene.game.foes[0].hp,scene.game.party[0].ap]);driver.key(KEY_R)
	Engine.time_scale = 1.0
	print("SUITE ","PASS" if failures==0 else "FAIL"," assertions=",count," failures=",failures," exit=",0 if failures==0 else 1)
	quit(0 if failures==0 else 1)
