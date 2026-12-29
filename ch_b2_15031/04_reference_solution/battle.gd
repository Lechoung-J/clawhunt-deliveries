extends RefCounted

# The simulation has no clock, scene handles, or random source.
var skills = load_table("skills")
var terrain = load_table("terrain")
var reactions = load_table("reactions")
var book = load_table("waves")
var party: Array = []
var foes: Array = []
var wave := 1
var turn := 1
var phase := "player"
var cursor := 0
var kills := 0
var history: Array = []
var events: Array = []
var notice := ""
var fx: Dictionary = {}

func load_table(key):
	return JSON.parse_string(FileAccess.get_file_as_string("res://data/" + key + ".json"))

func _init():
	for hero in skills.party:
		party.append(unit(hero, hero.id, hero.cell, true))
	deploy()

func unit(stats, id, cell, ally):
	return {"id":id,"name":stats.name,"spec":stats,"cell":cell,"ally":ally,"hp":int(stats.hp),
		"ap":int(skills.ap) if ally else 0,"cd":0,"guard":false,"states":{}}

func xy(cell):
	return Vector2i(cell.unicode_at(0)-65, int(cell[1])-1)

func label(v):
	return char(65+v.x) + str(v.y+1)

func cells():
	var result = []
	for y in 6:
		for x in 6:
			result.append(label(Vector2i(x,y)))
	return result

func distance(a,b):
	var d = (xy(a)-xy(b)).abs()
	return d.x+d.y

func at(cell):
	for u in party+foes:
		if u.hp > 0 and u.cell == cell:
			return u
	return {}

func cover(cell):
	return "high" if cell in terrain.high else ("low" if cell in terrain.low else "open")

func reduction(raw, kind, ranged, guard):
	var p = terrain.ranged_percent[kind] if ranged else terrain.melee_percent
	var q = skills.guard.percent if guard else 100
	return maxi(0, floori(raw*p*q/10000.0))

func deploy():
	foes.clear()
	var w = book.waves[wave-1]
	for item in w.line:
		var pos = item[1]
		if at(pos):
			var nearest = 20
			for c in cells():
				if not at(c) and distance(c,item[1]) < nearest:
					nearest = distance(c,item[1])
					pos = c
		foes.append(unit(book.units[item[0]],item[0],pos,false))
	record("第 %d 波  ·  %s" % [wave,w.name])

func record(line, detail = {}):
	events.append({"turn":turn,"line":line,"detail":detail})
	notice = line

func living(group):
	return group.filter(func(u): return u.hp>0)

# Breadth-first traversal preserves the direction order from the map.
func reachable(start, budget):
	var costs = {start:0}
	var queue = [start]
	while queue:
		var here = queue.pop_front()
		if costs[here] >= budget:
			continue
		for dir in terrain.directions:
			var p = xy(here)+Vector2i(dir[0],dir[1])
			if p.x<0 or p.x>=6 or p.y<0 or p.y>=6:
				continue
			var c = label(p)
			if not costs.has(c) and not at(c):
				costs[c] = costs[here]+1
				queue.append(c)
	costs.erase(start)
	return costs.keys()

func cost(action):
	match action:
		"move": return int(skills.move.cost)
		"guard": return int(skills.guard.cost)
		"attack": return int(skills.attack_cost)
		_: return int(skills.skill_cost)

func invalid(i, action, dest):
	if phase != "player": return "当前无法行动"
	if action == "end": return ""
	if i<0 or i>=party.size() or party[i].hp<=0: return "请选择在场队员"
	var h = party[i]
	if action not in ["move","attack","skill","guard"]: return "未知指令"
	if action == "skill" and h.cd>0: return "技能冷却中 · 还需 %d 回合" % h.cd
	if h.ap<cost(action): return "行动力不足 · 请换人或结束回合"
	if action == "guard": return "本回合已防御" if h.guard else ""
	if dest not in cells(): return "超出战场"
	if action == "move":
		if at(dest): return "该格已有单位"
		return "" if dest in reachable(h.cell,skills.move.range) else "仅可沿空格移动 1–2 步"
	if not at(dest) or at(dest).ally: return "请选择敌方目标"
	var radius = h.spec.range if action=="attack" else h.spec.reach
	return "" if distance(h.cell,dest)<=radius else "超出射程 · 最远 %d 格" % radius

func hit(source, target, power, ranged, extra, verb):
	var tile = cover(target.cell)
	var base = reduction(power,tile,ranged,target.guard)
	var before = target.hp
	target.hp = maxi(0,before-base-extra)
	var tag = ""
	if ranged and tile != "open": tag = "高掩" if tile == "high" else "低掩"
	if target.guard: tag += "防御"
	var loss = str(base) + ("+%d" % extra if extra else "")
	var line = "%s %s%s  −%s  HP %d" % [target.name,tag,verb,loss,target.hp]
	var data = {"source":source.id,"target":target.cell,"raw":int(power),"base":base,"extra":extra,
		"before":before,"hp":target.hp,"cover":tile,"ranged":ranged,"guard":target.guard,"verb":verb}
	record(line,data)
	fx = {"from":source.cell,"to":target.cell,"text":"−"+loss,"kind":verb}
	if target.hp==0:
		target.states.clear()
		target.guard = false
		target.ap = 0
		if not target.ally: kills += 1

func strike(h,t,action):
	var s = h.spec
	var st = t.states
	var ranged = h.id!="wall"
	var extra = 0
	var verb = "普攻"
	var raw = s.attack
	if action == "attack":
		if st.has("shock"):
			var overload = reactions["shock+attack"]
			extra = int(overload.true_damage)
			verb = overload.name
			for key in overload.clear: st.erase(key)
	else:
		raw = s.power
		verb = s.skill
		match s.kind:
			"wet":
				var layers = mini(int(reactions.wet.cap),st.get("wet",{}).get("n",0)+1)
				st.wet = {"n":layers,"ttl":int(reactions.wet.ttl)}
				verb = "潮湿" if layers==1 else reactions.wet.max_effect
			"bolt":
				st.bolt = {"n":1,"ttl":int(reactions.bolt.ttl)}
				if st.has("wet"):
					var combo = reactions["wet+bolt"]
					extra = int(combo.damage_by_stack[st.wet.n-1])
					for key in combo.clear: st.erase(key)
					st[combo.grant] = {"n":1,"ttl":int(combo.ttl)}
					verb = "感电"
			"quake":
				h.guard = true
				for foe in living(foes):
					if foe!=t and distance(foe.cell,t.cell)<=s.radius:
						hit(h,foe,s.splash,false,0,"震波")
	hit(h,t,raw,ranged,extra,verb)

func play(i, action, dest=""):
	var why = invalid(i,action,dest)
	if why:
		notice = why
		return false
	fx = {}
	history.append([i,action,dest])
	if action=="end":
		phase = "enemy"
		cursor = 0
		notice = "敌方行动"
		return true
	var h = party[i]
	h.ap -= cost(action)
	match action:
		"guard":
			h.guard = true
			record(h.name+" 防御 · 承伤减半")
		"move":
			record(h.name+"  "+h.cell+" → "+dest)
			fx = {"from":h.cell,"to":dest,"text":"","kind":"移动"}
			h.cell = dest
		_:
			if action=="skill": h.cd = int(h.spec.cd)
			strike(h,at(dest),action)
	if not living(foes):
		if wave==book.waves.size():
			phase = "won"
			record("熔冠已熄 · 远征胜利")
		else:
			wave += 1
			new_round()
			deploy()
	return true

func target_for(foe):
	var best = {}
	var rank = []
	for i in party.size():
		var h = party[i]
		if h.hp<=0: continue
		var values = {"distance":distance(foe.cell,h.cell),"hp":h.hp,"index":i}
		var candidate = []
		for k in book.priority[foe.spec.priority]: candidate.append(values[k])
		if not best or candidate<rank:
			best = h
			rank = candidate
	return best

func enemy_step():
	if phase!="enemy": return
	fx = {}
	while cursor<foes.size() and foes[cursor].hp<=0: cursor += 1
	if cursor>=foes.size():
		new_round()
		return
	var e = foes[cursor]
	cursor += 1
	var h = target_for(e)
	var best = distance(e.cell,h.cell)
	var frozen = e.states.get("wet",{}).get("n",0)>=reactions.wet.cap
	if best>e.spec.range:
		var stride = reactions.wet.move_at_cap if frozen else e.spec.stride
		var dest = e.cell
		for c in reachable(e.cell,stride):
			var dist = distance(c,h.cell)
			if dist<best:
				dest = c
				best = dist
		if dest!=e.cell:
			fx = {"from":e.cell,"to":dest,"kind":"移动","text":""}
			record(e.name+"  "+e.cell+" → "+dest)
			e.cell = dest
		else: record(e.name+(" 失温 · 无法移动" if frozen else " 受阻"))
	if best<=e.spec.range:
		var ranged = e.spec.range>1
		hit(e,h,e.spec.attack,ranged,0,"远射" if ranged else "撕咬")
	if not living(party):
		phase = "lost"
		record("小队全灭 · 远征失败")

func new_round():
	turn += 1
	phase = "player"
	cursor = 0
	for u in living(party+foes):
		if u.ally:
			u.ap = int(skills.ap)
			u.cd = maxi(0,u.cd-1)
			u.guard = false
		for key in u.states.keys():
			u.states[key].ttl -= 1
			if u.states[key].ttl<=0: u.states.erase(key)
	notice = "第 %d 回合 · 我方行动" % turn

func score():
	var hp = 0
	for h in party: hp += h.hp
	return kills*100 + hp + (maxi(0,300-10*turn) if phase=="won" else 0)

func snapshot():
	return [wave,turn,phase,cursor,kills,score(),party,foes,history,events,notice,fx].duplicate(true)
