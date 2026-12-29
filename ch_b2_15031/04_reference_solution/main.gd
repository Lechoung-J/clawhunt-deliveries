extends "res://ui/atlas.gd"

const Battle = preload("res://battle.gd")
var game
var age = 0.0
var scroll = 0
var tips = ["涌潮  6 伤害，附潮湿 2 回合。","雷击  8 伤害，引爆潮湿。","裂地  14 伤害，邻格溅射 7。"]
var labels = {"player":"我方行动","enemy":"敌方行动","won":"远征胜利","lost":"远征失败"}
var aims = []
var feedback = ""
var soundbank = {}

func _ready():
	setup()
	$Pulse.timeout.connect(next_enemy)
	for k in ["skill","attack","guard","move","end","won","lost"]: soundbank[k] = forge_sound(k)
	restart()

func restart():
	$Pulse.stop()
	$Chime.stop()
	$Chime.stream = null
	game = Battle.new()
	chosen = 0
	focus_cell = game.party[0].cell
	pointer = Vector2(-1,-1)
	help = false
	mode = "move"
	scroll = 0
	elapsed = 0.0
	age = 10.0
	feedback = ""
	update_aims()

func forge_sound(k):
	var tone = {"skill":480,"attack":126,"guard":320,"move":190,"end":216,"won":640,"lost":96}[k]
	var clip = AudioStreamWAV.new()
	clip.format = AudioStreamWAV.FORMAT_16_BITS
	clip.mix_rate = 22050
	var data = PackedByteArray()
	var count = 5100 if k!="move" else 1750
	data.resize(count*2)
	for n in count:
		var f = float(n)/count
		var v = TAU*tone*n/22050.0*(1.15-f*0.25)
		data.encode_s16(n*2,int((sin(v)+0.3*sin(2.89*v))*5400*pow(1.0-f,3)*minf(1.0,f*60)))
	clip.data = data
	return clip

func ping(k):
	if muted or DisplayServer.get_name()=="headless": return
	$Chime.stream = soundbank[k]
	$Chime.play()

func _process(delta):
	elapsed += delta
	age += delta
	$Field.queue_redraw()

func update_aims():
	aims.clear()
	if game.phase=="player" and mode in ["move","skill","attack"]:
		if mode=="move" and game.party[chosen].ap>0:
			aims = game.reachable(game.party[chosen].cell,game.skills.move.range)
		elif mode!="move":
			for f in game.living(game.foes):
				if not game.invalid(chosen,mode,f.cell): aims.append(f.cell)
	refresh()

func choose(i):
	if game.party[i].hp<=0:
		feedback = "该队员已退场"
		refresh()
		return
	chosen = i
	focus_cell = game.party[i].cell
	feedback = ""
	mode = "move"
	update_aims()

func issue(action,dest=""):
	var old_wave = game.wave
	if not game.play(chosen,action,dest):
		feedback = game.notice
		refresh()
		return
	feedback = ""
	age = 0.0
	scroll = 0
	mode = "move"
	if game.wave!=old_wave: choose(game.party.find(game.living(game.party)[0]))
	if game.phase=="enemy": $Pulse.start()
	ping(game.phase if game.phase=="won" else action)
	update_aims()

func next_enemy():
	if game.phase!="enemy": return
	game.enemy_step()
	scroll = 0
	age = 0.0
	if game.phase=="enemy":
		ping("attack" if game.fx.get("text","") else "move")
		$Pulse.start()
	elif game.phase=="lost": ping("lost")
	elif game.party[chosen].hp<=0: choose(game.party.find(game.living(game.party)[0]))
	update_aims()

func select_cell(c):
	focus_cell = c
	var u = game.at(c)
	if u and u.ally: choose(game.party.find(u))
	elif u and mode=="move":
		mode = "attack"
		feedback = "再次点目标普攻，或按 S 选技能"
		update_aims()
	else: issue(mode,c)

func _input(e):
	if not game: return
	var a = ""
	var cell = ""
	if e is InputEventMouseMotion:
		pointer = e.position
		refresh()
		return
	if e is InputEventMouseButton and e.pressed:
		pointer = e.position
		if e.button_index in [MOUSE_BUTTON_WHEEL_UP,MOUSE_BUTTON_WHEEL_DOWN]:
			scroll = clampi(scroll+(1 if e.button_index==MOUSE_BUTTON_WHEEL_UP else -1),0,maxi(0,game.events.size()-7))
			refresh();return
		if e.button_index==MOUSE_BUTTON_RIGHT: a = "cancel"
		elif e.button_index==MOUSE_BUTTON_LEFT:
			a = button_at()
			cell = cell_at(pointer)
			if help: a = "help"
			elif game.phase in ["won","lost"] and hovered(567,585,306,60): a = "reset"
	elif e is InputEventKey and e.pressed and not e.echo:
		pointer = Vector2(-1,-1)
		a = {KEY_R:"reset",KEY_1:"0",KEY_2:"1",KEY_3:"2",KEY_M:"move",KEY_S:"skill",KEY_A:"attack",KEY_D:"guard",KEY_SPACE:"end",KEY_H:"help",KEY_V:"sound",KEY_ESCAPE:"cancel"}.get(e.keycode,"")
		if not help and game.phase=="player":
			if e.keycode==KEY_LEFT: step_cell(Vector2.LEFT)
			if e.keycode==KEY_RIGHT: step_cell(Vector2.RIGHT)
			if e.keycode==KEY_UP: step_cell(Vector2.UP)
			if e.keycode==KEY_DOWN: step_cell(Vector2.DOWN)
			if e.keycode==KEY_ENTER: cell = focus_cell
			if e.keycode==KEY_TAB:
				for offset in range(1,4):
					if game.party[(chosen+offset)%3].hp>0: a = str((chosen+offset)%3);break
	else: return
	if a=="reset": restart();return
	if a=="sound": muted = not muted;$Chime.stop()
	if a=="help" and game.phase=="player": help = not help;refresh();return
	if a=="cancel": help = false;feedback = "";mode = "move";update_aims();return
	if game.phase!="player" or help: refresh();return
	if a in ["0","1","2"]: choose(int(a))
	elif a in ["end","guard"]: issue(a)
	elif a in ["move","attack","skill"]:
		mode = a
		feedback = ""
		var h = game.party[chosen]
		if a=="skill" and h.cd>0: feedback = "技能冷却中 · 还需 %d 回合"%h.cd
		elif h.ap<game.cost(a): feedback = "行动力不足 · 换人或结束回合"
		update_aims()
	elif cell: select_cell(cell)
	refresh()

func state_text(u):
	var out = []
	for key in u.states:
		var st = u.states[key]
		var name = {"wet":"潮湿" if st.n==1 else "失温×2 ","shock":"感电","bolt":"雷痕"}[key]
		out.append(name+str(st.ttl)+"T")
	return " ".join(out)

func draw_actors():
	if not game: return
	for c in aims:
		var p = spot(c)
		var col = MINT if mode=="move" else CORAL
		box(p.x+3,p.y+3,102,97,Color(col,0.11))
		pen.draw_rect(Rect2(p+Vector2(4,4),Vector2(100,96)),Color(col,0.6),false,2)
		if mode=="move": jewel(p.x+54,p.y+50,6,Color(col,0.82))
	var cursor = cell_at(pointer) if cell_at(pointer) else focus_cell
	if cursor and cursor!=game.party[chosen].cell and game.phase=="player":
		pen.draw_rect(Rect2(spot(cursor)+Vector2(3,3),Vector2(102,98)),IVORY,false,2)
	for u in game.living(game.party+game.foes): token(u,u==game.party[chosen],state_text(u))
	if age<0.63 and game.fx:
		var fx = game.fx
		var a = spot(fx.from)+Vector2(54,48)
		var b = spot(fx.to)+Vector2(54,48)
		var col = MINT if fx.kind in ["潮湿","失温","移动"] else (ACCENTS[1] if fx.kind in ["雷击","感电","过载"] else GOLD)
		var k = age/0.63
		if k<0.45:
			var prev = a
			for i in range(1,13):
				var q = a.lerp(b,i/12.0)
				if i<12: q.x+=sin(35*i+int(k*8))*10
				line(prev,q,Color(col,0.45),7);line(prev,q,IVORY,2);prev = q
		for i in 12:
			var v = b+Vector2.from_angle(i*TAU/12)*(18+55*k)
			jewel(v.x,v.y,4*(1-k),col)
		if fx.text:
			var y = b.y-18-48*k
			panel(b.x-62,y-24,124,34,INK,col);center(b.x-62,y,fx.kind+" "+fx.text,18,col,124)

func draw_hud():
	pen = $Interface/HUD
	if not game: return
	masthead(game.wave,game.turn,game.book.waves[game.wave-1].name,labels[game.phase])
	panel(36,126,314,45);text(53,156,"远征小队",20,GOLD);endtext(178,155,"存活  %d / 3"%game.living(game.party).size(),16,MUTED,152)
	for i in 3: hero_card(i,game.party[i])
	var h = game.party[chosen]
	panel(36,591,314,183);symbol(68,621,h.id,ACCENTS[chosen]);text(95,629,h.spec.skill,22,IVORY)
	endtext(165,628,"冷却 %d 回合"%h.spec.cd,16,MUTED,166)
	text(55,663,tips[chosen],17,ACCENTS[chosen])
	text(55,693,["叠至两层让敌人失温，无法移动。","感电后普攻可过载，追加 5 点。","同时获得防御，近战无视掩体。"][chosen],16,IVORY)
	box(54,708,272,1,EDGE)
	var c = cell_at(pointer) if cell_at(pointer) else focus_cell
	text(55,735,c+"  "+COV[game.cover(c)]+"   ·   普攻 "+str(int(h.spec.attack))+" 点",16,MUTED)
	var msg = {"move":"点击亮格移动 · A 攻击 / S 技能","skill":"选红框敌人施放 · 右键取消","attack":"选红框敌人普攻 · 右键取消"}[mode]
	if not aims: msg = "无可用目标 · 换人或切换行动"
	if c in aims and mode!="move":
		var base = game.reduction(h.spec.power if mode=="skill" else h.spec.attack,game.cover(c),h.id!="wall",false)
		msg = "基础伤害 %d · 另算元素连携"%base
	text(55,761,feedback if feedback else msg,16,CORAL if feedback else GOLD)
	enemies()
	journal()
	toolbar(h,game.phase!="player")
	if help: manual()
	if game.phase in ["won","lost"]: summary()

func enemies():
	panel(1090,126,314,328)
	text(1108,159,"敌方意图",20,CORAL);endtext(1224,158,"行动顺序 ↓",15,MUTED,162)
	for i in game.foes.size():
		var f = game.foes[i]
		var y = 172+i*90
		box(1107,y,279,1,EDGE)
		picture(f.id,1098,y+8,69)
		text(1168,y+27,f.name,18,IVORY if f.hp else MUTED)
		endtext(1248,y+27,"%s   %d/%d"%[f.cell,f.hp,f.spec.hp],16,CORAL if f.hp else MUTED,138)
		box(1168,y+36,218,4,EDGE);box(1168,y+36,218*f.hp/f.spec.hp,4,CORAL)
		var target = game.target_for(f)
		if not f.hp or not target:
			text(1168,y+68,"已击退" if not f.hp else "战斗结束",16,MUTED);continue
		var verb = "近战" if f.spec.range==1 else "远程"
		text(1168,y+61,"→ %s   %s %d · %d 格"%[target.name,verb,f.spec.attack,f.spec.range],16,MUTED)
		var status = state_text(f)
		text(1168,y+82,status if status else ("优先残血" if f.spec.priority=="weak" else "优先最近"),15,MINT if status else Color("aaa0b5"))
	if game.foes.size()<3:
		text(1110,391,"连携提示",17,GOLD)
		text(1110,421,"先涌潮，后雷击，追加 12 点。",16,IVORY)

func journal():
	panel(1090,467,314,307)
	text(1108,501,"战斗纪要",20,GOLD);endtext(1230,500,"得分 %04d"%game.score(),16,IVORY,154)
	box(1108,514,277,1,EDGE)
	var stop = game.events.size()-scroll
	var first = maxi(0,stop-7)
	for k in range(first,stop):
		var entry = game.events[k]
		var col = IVORY
		if entry.detail:
			if entry.detail.extra: col = GOLD
			elif entry.detail.source in game.book.units: col = CORAL
			else: col = MINT
		var y = 543+(k-first)*29
		text(1106,y,"%02d"%entry.turn,14,Color("9b92a9"))
		text(1134,y,entry.line,15,col)
	if stop<=3 and not scroll:
		box(1109,627,273,1,EDGE)
		jewel(1120,653,6,GOLD)
		text(1138,659,"守住灰桥  ·  击退三波敌人",17,GOLD)
		text(1109,694,"各队员可交替行动，AP 独立。",16,IVORY)
		text(1109,719,"结束回合后，敌人依次行动。",16,IVORY)
	text(1109,753,"滚轮查阅   ·   %d / %d"%[stop,game.events.size()],15,MUTED)

func manual():
	box(0,0,1440,900,Color("0d0e1abe"));panel(332,122,776,656,INK,GOLD)
	symbol(389,176,"book",GOLD);text(423,187,"灰桥远征手册",32,GOLD)
	var lines = ["消灭三波敌人，守住灰桥。全队倒下即失败。","1 / 2 / 3 或点队员切换，每人 3 AP，可交替行动。","M 选亮格移动，A 普攻，S 技能，D 立即防御。","方向键定位，回车确认。空格结束回合，右键取消选择。","移动沿空格走 1–2 步。射程按横纵格数之和计算。","高掩体保留 50% 远伤，低掩保留 75%，防御再减半。","汐弥涌潮叠两层会限制移动。朔羽雷击消耗潮湿，","追加 12 / 16 真伤并感电 2 回合。普攻消耗感电再加 5。","赫岩裂地震伤目标四邻的敌人，同时保护自己。","换波立即回满 AP，生命保留。技能冷却每回合减 1。","右侧意图按当前站位预测，敌人行动时会重新选人。"]
	for i in lines.size(): text(383,239+41*i,lines[i],20,IVORY if i%3 else MINT)
	center(332,738,"H 或点击继续    ·    R 重新远征",19,GOLD,776)

func summary():
	var won = game.phase=="won"
	var col = GOLD if won else CORAL
	box(0,0,1440,900,Color("0c0c18ae"));panel(412,194,616,514,INK,col)
	panel(423,205,594,492,Color("1f1d30"),EDGE)
	jewel(720,263,38,col.darkened(0.5));jewel(720,263,33,INK);symbol(720,263,"crown" if won else "guard",col)
	center(412,352,labels[game.phase],43,col,616)
	center(412,397,"熔冠坠地，灰桥的灯又亮了。" if won else "火种熄灭。让掩体替你挡下第一轮箭雨。",20,IVORY,616)
	center(412,454,"波次  %d / 3      回合  %02d      击退  %d"%[game.wave,game.turn,game.kills],22,MUTED,616)
	center(412,498,"   ·   ".join(game.party.map(func(h):return h.name+" HP "+str(h.hp))),18,MUTED,616)
	center(412,552,"远征得分   %04d"%game.score(),31,col,616)
	panel(567,585,306,60,col,col);center(567,624,"再度出发    [ R ]",22,INK,306)
