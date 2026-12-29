# One integer tick is ten shop minutes. No engine timers or wall-clock reads here.
extends RefCounted

var kitchen: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/ovens.json"))
var rules: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/pantry.json"))
var table: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/arrivals.json"))
var peak: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/peak.json"))
var day := 1
var step := 0
var cash := 0
var rep := 0
var scenario := 0
var phase := "work"
var note := "先按 Q 和 S 投料，空格开工。看预告备货，顾客到店自动取餐。"
var schedule: Array = []
var batches := [[], []]
var ovens: Array = []
var shelf := [0, 0, 0]
var line: Array = []
var history: Array = []
var audit: Array = []
var today: Dictionary
var serial := 0
var customer := 0

func _init(seed_id := 0) -> void:
	scenario = seed_id
	cash = int(rules.opening)
	rep = int(rules.reputation)
	schedule = table.nights.duplicate(true)
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_id
	for night in schedule:
		var end := 0
		for wave in night:
			if seed_id:
				var delta := int(table.variation.jitter)
				wave[0] = maxi(end, int(wave[0]) + rng.randi_range(-delta, delta))
			end = int(wave[0] + wave[1])
	for i in 2:
		_add(i, int(rules.items[i].initial))
	_begin()

func _begin() -> void:
	step = 0
	phase = "work"
	ovens = []
	for i in 2:
		ovens.append({"zone":0, "job":-1, "heat":0, "bake":0, "total":0})
	today = {"day":day,"start":cash,"sales":0,"spent":0,"served":0,"lost":0,
		"expired":[0,0],"leftovers":0,"fees":0,"used":[0,0],"net":0}

func next_day() -> bool:
	if phase != "close": return false
	day += 1
	_begin()
	note = "新一夜 · 烤炉已冷却，先查订单簿，再安排第一批。"
	return true

func _add(item: int, qty: int) -> void:
	serial += 1
	batches[item].append({"id":serial,"qty":qty,"last":day + int(rules.items[item].days) - 1})

func stock(item: int) -> int:
	var total := 0
	for lot in batches[item]: total += int(lot.qty)
	return total

func buy(item: int) -> bool:
	if phase != "work" or item not in [0,1]: return false
	var spec: Dictionary = rules.items[item]
	if cash < int(spec.cost):
		note = "现金不足 · 采购需要 $%d，不能赊账。" % spec.cost
		return false
	cash -= int(spec.cost)
	today.spent += int(spec.cost)
	_add(item, int(spec.pack))
	note = "%s +%d   ·   新批 #%02d 已入库，最晚第 %d 夜使用。" % [spec.name,spec.pack,serial,batches[item].back().last]
	return true

func _take(item: int, qty: int) -> void:
	while qty > 0:
		var lot: Dictionary = batches[item].front()
		var count := mini(qty, lot.qty)
		audit.append([day,step,"use",item,lot.id,count])
		lot.qty -= count
		qty -= count
		today.used[item] += count
		if lot.qty == 0: batches[item].pop_front()

func duration(slot: int, recipe: int) -> int:
	return int(kitchen.ovens[slot].heat[ovens[slot].zone][recipe+1]) + int(kitchen.recipes[recipe].bake)

func load_tray(slot: int, recipe: int) -> bool:
	if phase != "work" or slot not in [0,1] or recipe not in [0,1,2]: return false
	var oven: Dictionary = ovens[slot]
	var spec: Dictionary = kitchen.ovens[slot]
	var food: Dictionary = kitchen.recipes[recipe]
	if oven.job >= 0:
		note = "%s 正在工作，出炉后才能换单。" % spec.name
		return false
	var ticks := duration(slot,recipe)
	if step + ticks > rules.steps:
		note = "打烊前来不及出炉 · 本次未扣料。"
		return false
	for i in 2:
		var missing := int(food.cost[i] * spec.capacity) - stock(i)
		if missing > 0:
			note = "%s 还差 %d 份%s · 请在右侧采购。" % [spec.name,missing,rules.items[i].name]
			return false
	for i in 2: _take(i,int(food.cost[i] * spec.capacity))
	oven.job = recipe
	oven.heat = ticks - int(food.bake)
	oven.bake = int(food.bake)
	oven.total = ticks
	note = "%s 装盘 · %s ×%d，预计第 %02d 步出炉。" % [spec.name,food.name,spec.capacity,step+ticks]
	return true

func _fire(slot: int, events: Array) -> void:
	var oven: Dictionary = ovens[slot]
	if oven.job < 0: return
	if oven.heat > 0:
		oven.heat -= 1
		if oven.heat == 0: oven.zone = oven.job + 1
		return
	oven.bake -= 1
	if oven.bake == 0:
		var n := int(kitchen.ovens[slot].capacity)
		shelf[oven.job] += n
		events.append("%s出炉 ×%d" % [kitchen.recipes[oven.job].name,n])
		oven.job = -1
		oven.total = 0

func _depart() -> void:
	today.lost += 1
	rep = maxi(rep - int(rules.leave),0)

func _window(events: Array) -> void:
	# Only existing guests age. The deadline is exclusive, even at oven completion.
	var before: int = today.lost
	var waiting: Array = []
	for guest in line:
		guest.left -= 1
		if guest.left == 0: _depart()
		else: waiting.append(guest)
	line = waiting
	for wave in schedule[day-1]:
		if wave[0] != step: continue
		events.append("%d 位到店" % int(wave[2]+wave[3]+wave[4]))
		for food in 3:
			for j in int(wave[food+2]):
				customer += 1
				line.append({"id":customer,"food":food,"left":int(wave[1]),"limit":int(wave[1])})
	var income := 0
	waiting = []
	for guest in line:
		if shelf[guest.food] == 0:
			if step == rules.steps: _depart()
			else: waiting.append(guest)
			continue
		shelf[guest.food] -= 1
		income += int(kitchen.recipes[guest.food].price)
		rep = mini(100,rep + int(rules.serve))
		today.served += 1
	line = waiting
	cash += income
	today.sales += income
	if income: events.append("交付 +$%d" % income)
	if today.lost > before: events.append("%d 位离店 · 口碑每位 -%d" % [today.lost-before,rules.leave])

func tick() -> bool:
	if phase != "work": return false
	step += 1
	var events: Array = []
	for slot in 2: _fire(slot,events)
	_window(events)
	if events.size(): note = "   /   ".join(events)
	if step == rules.steps: _close()
	return true

func profit() -> int:
	return cash - int(rules.opening)

func _close() -> void:
	for i in 2:
		while not batches[i].is_empty() and batches[i].front().last <= day:
			var lot: Dictionary = batches[i].pop_front()
			today.expired[i] += lot.qty
			audit.append([day,step,"scrap",i,lot.id,lot.qty])
			today.fees += int(rules.expired_fee * lot.qty)
	for qty in shelf: today.leftovers += qty
	shelf = [0,0,0]
	today.fees += int(today.leftovers * rules.leftover_fee)
	cash -= int(rules.rent) + int(today.fees)
	today.net = cash - int(today.start)
	today.balance = cash
	today.rep = rep
	history.append(today.duplicate(true))
	if cash < 0: phase = "broke"
	elif day < rules.days: phase = "close"
	elif profit() >= rules.profit_goal and rep >= rules.rep_goal: phase = "win"
	else: phase = "loss"
