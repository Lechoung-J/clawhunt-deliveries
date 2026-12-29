extends "res://ui/deck.gd"

const Night := preload("res://game/night.gd")
var game := Night.new()
var playing := false
var speed := 1
var elapsed := 0.0
var book_day := 1
var fx := AudioStreamPlayer.new()
var sounds: Array = []
var advances := 0

func _ready() -> void:
	build()
	add_child(fx)
	if DisplayServer.get_name() != "headless":
		for k in 2:
			var stream := AudioStreamWAV.new()
			stream.format = AudioStreamWAV.FORMAT_16_BITS
			stream.mix_rate = 22050
			var data := PackedByteArray()
			data.resize(3600)
			for n in 1800:
				var t := n / 22050.0
				var sample := sin(t*(3900+2200*k-7600*t))*exp(-65*t)*3800
				data.encode_s16(n*2,int(sample))
			stream.data = data
			sounds.append(stream)

func _pop(high:bool) -> void:
	if sounds.is_empty(): return
	fx.stream = sounds[int(high)]
	fx.play()

func restart(variant:int=0) -> void:
	game = Night.new(variant)
	playing = false
	elapsed = 0.0
	speed = 1
	page = ""
	book_day = 1
	pulse = 0
	last_pulse = 0
	advances = 0
	fx.stop()
	fx.stream = null
	if variant: game.note = "客流已变化 · 种子 %d，按 T 查三夜到店表。R 恢复标准班。" % variant
	_sync_buttons()

func perform(key:String) -> void:
	if key == "R":
		restart()
		return
	if page == "report":
		if key != "Enter": return
		if game.next_day(): page = ""
		else: restart()
	elif page != "":
		if key == "Enter" or key == page: page = ""
		elif page == "T" and key in ["Left","Next"]:
			book_day = wrapi(book_day + (1 if key=="Next" else -1),1,4)
	elif key in ["T","H"]:
		playing = false
		book_day = game.day
		page = key
	elif key == "N":
		if game.day == 1 and game.step == 0 and game.audit.is_empty() and not game.today.spent:
			restart(game.scenario+1 if game.scenario else int(game.table.variation.first_seed))
		else: game.note = "变更客流只限开局未操作时。按 R 可从标准班重开。"
	elif key == "Space": playing = not playing
	elif key == "V": speed = 5-speed
	elif key == "Right":
		playing = false
		elapsed = 0
		advance()
	elif key in BUY: _pop(game.buy(BUY.find(key)))
	else:
		for i in 2:
			if key in HOTKEYS[i]: _pop(game.load_tray(i,HOTKEYS[i].find(key)))
	_sync_buttons()

func advance() -> void:
	var served: int = game.today.served
	if not game.tick(): return
	advances += 1
	if game.today.served != served: _pop(true)
	if game.phase != "work":
		elapsed = 0.0
		playing = false
		page = "report"
		_sync_buttons()
	queue_redraw()

func _process(delta:float) -> void:
	animate(delta)
	if not playing: return
	elapsed += delta*speed
	while playing and elapsed >= game.rules.seconds:
		elapsed -= game.rules.seconds
		advance()

func _draw() -> void:
	header(game.day,game.step,game.cash,game.rep,game.profit())
	draw_lineup()
	for i in 2: draw_oven(i)
	draw_pantry()
	strip(game.note,"营业中" if playing else "已暂停",MINT if playing else GOLD)
	button("R","R   重开")
	button("N","N   变更客流",SOFT,FADE if game.step or game.day>1 else PAPER)
	button("T","T   订单簿")
	button("H","H   帮助")
	button("Space","空格    暂停" if playing else "空格    开工",CORAL if playing else MINT,INK,22)
	button("V","V   快进 ×%d" % speed,"63517a" if speed==4 else SOFT)
	button("Right","→   单步",GOLD,INK)
	if page=="T": draw_book()
	if page=="H": draw_help()
	if page=="report": draw_report()

func draw_lineup() -> void:
	for i in game.line.size():
		var guest: Dictionary = game.line[i]
		var x := 258+i*132
		cat(x,289,4,guest.id)
		tile(x-52,140,104,57,INK)
		tile(x-49,143,98,51,PAPER)
		box(x-5,193,10,9,PAPER)
		icon(guest.food,x-21,163,2)
		label(x+7,163,"%d步" % guest.left,16,INK,true)
		box(x-40,181,80,6,"ceb195")
		box(x-40,181,80.0*guest.left/guest.limit,6,"c75751" if guest.left==1 else "339d82")
	box(0,315,1440,53,INK)
	label(32,341,"等餐  %d / %d" % [game.line.size(),game.peak.queue_limit],20,GOLD,true)
	var next: Array = []
	for w in game.schedule[game.day-1]:
		if w[0]>game.step:
			next = w
			break
	box(195,328,2,26,SOFT)
	if not next.is_empty():
		label(225,341,"第 %02d 步到店" % next[0],19,PAPER,true)
		for i in 3:
			icon(i,396+i*100,341,2)
			label(424+i*100,341,"×%d" % next[i+2],20,PAPER,true)
		label(681,341,"耐心 %d 步" % next[1],18,FADE)
	else: label(225,341,"本夜顾客已全部到店",19,FADE)
	label(850,341,"已交付  %02d      离店  %02d" % [game.today.served,game.today.lost],19,MINT,true)
	label(1136,341,"标准班" if not game.scenario else "波动班  %d" % game.scenario,18,FADE,false,268,2)

func draw_oven(i:int) -> void:
	var x := 28 + i*446
	var spec: Dictionary = game.kitchen.ovens[i]
	var oven: Dictionary = game.ovens[i]
	var color := MINT if i==0 else CORAL
	plate(x,432,spec.name,"A" if i==0 else "B",color)
	label(x+230,413,"整盘  × %d" % spec.capacity,18,FADE,true,181,2)
	var busy: bool = oven.job >= 0
	machine(x+19,450,color,oven.heat>0,busy and not oven.heat,oven.job,spec.capacity)
	var state := "冷炉  ·  待命" if not oven.zone else "%d°C  ·  待命" % game.kitchen.zones[oven.zone]
	var detail := "选择下方配方投料"
	if busy:
		state = ("预热  %d 步" % oven.heat) if oven.heat else ("烘焙  %d 步" % oven.bake)
		detail = "%s  ·  %d°C" % [game.kitchen.recipes[oven.job].name,game.kitchen.zones[oven.job+1]]
	label(x+202,465,state,23,GOLD if busy else PAPER,true)
	label(x+202,503,detail,18,FADE)
	tile(x+202,534,205,12,INK,3)
	if busy:
		box(x+204,536,201.0*(oven.total-oven.heat-oven.bake)/oven.total,8,color)
	for j in 3:
		var food: Dictionary = game.kitchen.recipes[j]
		var sub := "%d°C · %d 步" % [game.kitchen.zones[j+1],game.duration(i,j)]
		if busy: sub = "本炉工作中" if oven.job!=j else "第 %02d 步出炉" % (game.step+oven.heat+oven.bake)
		ticket(i,j,food.name,sub,busy and oven.job!=j)

func draw_pantry() -> void:
	plate(920,492,"原料与现货","仓",GOLD)
	label(1160,413,"T 查看批次与配方",16,FADE,false,229,2)
	for i in 2:
		var spec: Dictionary = game.rules.items[i]
		var y := 470+i*66
		icon(i+4,966,y,3)
		label(1005,y-10,spec.name,20,PAPER,true)
		label(1070,y-11,str(game.stock(i)),23,GOLD,true)
		var due := 0
		for lot in game.batches[i]:
			if lot.last == game.day: due+=lot.qty
		label(1005,y+15,"今夜到期 %d" % due,16,CORAL if due else FADE)
		button(BUY[i],"%s   +%d  /  $%d" % [BUY[i],spec.pack,spec.cost],"594862",PAPER,19)
	box(943,579,446,2,LINE)
	for i in 3:
		var x := 945+i*150
		icon(i,x+33,617,3)
		label(x+76,617,"×%d" % game.shelf[i],24,MINT,true)
		var food: Dictionary = game.kitchen.recipes[i]
		label(x,658,"%s  $%d" % [food.name,food.price],17,PAPER,true,134,1)
		label(x,690,"粉%d  油%d / 件" % food.cost,16,FADE,false,134,1)

func draw_book() -> void:
	modal("订单簿    /    第 %d 夜" % book_day,"左右键翻页   ·   每位顾客带走一件   ·   耐心归零前交付",GOLD)
	for j in 5: label(290+j*172,259,["到店步","耐心","盐可颂","山形吐司","黑麦包"][j],18,FADE,true,160,1)
	for i in 4:
		var wave: Array = game.schedule[book_day-1][i]
		var y := 304+46*i
		tile(290,y-20,860,40,SOFT if i%2==0 else "3b3655",4)
		for j in 5: label(290+j*172,y,"%02d" % wave[j],21,PAPER,true,160,1)
	label(296,506,"当前库存    /    从左到右先用旧批次，按最后可用夜合并",19,GOLD,true)
	for i in 2:
		var groups := {}
		for lot in game.batches[i]: groups[lot.last] = groups.get(lot.last,0)+lot.qty
		var parts := PackedStringArray()
		for d in groups: parts.append("%d 份至第 %d 夜" % [groups[d],d])
		var summary := "无库存" if parts.is_empty() else "     /     ".join(parts)
		label(297,553+i*43,"%s     %s" % [game.rules.items[i].name,summary],19,PAPER)
	label(297,651,"每件用料    可颂 1 粉 1 油    /    吐司 2 粉    /    黑麦 2 粉 1 油    ·    按整盘扣料",18,MINT)
	button("Left","←")
	button("Next","→")
	button("Enter","Enter    返回排程",GOLD,INK)

func draw_help() -> void:
	modal("夜班手册","三夜打烊后净利至少 $107，口碑至少 84。任一夜结账后现金为负则破产。",MINT)
	var lines := [
		["01   排程","空格暂停或开工，→ 走一步，V 切换四倍速。每夜共 36 步。"],
		["02   看单","T 翻看三夜客流。首波可试 Q 和 S。现货按到店顺序自动交付。"],
		["03   烤炉","A 炉按 Q W E，B 炉按 A S D。卡片步数已包括换温和烘焙。"],
		["04   采购","F 补面粉，M 补黄油。粉保留两夜，油仅一夜，过期每份扣 $1。"],
		["05   口碑","每交付一件 +1，耐心归零先离店 -5。出炉压在离店步会晚一步。"],
		["06   日结","每晚租金 $22，余货每件扣 $2。净利等于现金减去开局 $96。"],
		["07   重开","R 清空重开。开局按 N 变更到店步数，重复按可轮换随机种子。"]]
	for i in lines.size():
		label(292,267+i*60,lines[i][0],19,GOLD,true)
		label(443,267+i*60,lines[i][1],18,PAPER)
	button("Enter","Enter    返回排程",MINT,INK)

func draw_report() -> void:
	var d := game.today
	var c := MINT if game.phase in ["win","close"] else CORAL
	var title: String = {"win":"三夜达标 · 烘焙坊获胜","loss":"三夜结束 · 未达标","close":"打烊 · 本夜结账","broke":"现金为负 · 破产"}[game.phase]
	modal(title,"第 %d 夜  06:00     /     已交付 %d     /     离店 %d     /     累计结账 %d 夜" % [game.day,d.served,d.lost,game.history.size()],c)
	var lines := [["销售收入","+$%d" % d.sales],["采购支出","-$%d" % d.spent],["夜租","-$%d" % game.rules.rent],["损耗费   ·   报废面粉 %d，黄油 %d，余货 %d" % [d.expired[0],d.expired[1],d.leftovers],"-$%d" % d.fees],["本夜净利","$%d" % d.net]]
	for i in 5:
		var y := 266 + i*51
		label(300,y,lines[i][0],20,FADE if i<4 else PAPER,i==4)
		label(916,y,lines[i][1],23,GOLD if i==4 else PAPER,true,224,2)
	box(288,513,862,2,LINE)
	for i in 3:
		var x := 298+i*284
		label(x,557,["结余现金","累计净利","当前口碑"][i],19,FADE,true)
		label(x,612,["$%d" % game.cash,"$%d / 107" % game.profit(),"%d / 84" % game.rep][i],30,c,true)
	label(298,660,"库存结转    面粉 %d   /   黄油 %d        ·        R 随时从第一夜重开" % [game.stock(0),game.stock(1)],17,FADE)
	button("Enter","Enter    下一夜" if game.phase=="close" else "Enter    重新开店",c,INK,21)
