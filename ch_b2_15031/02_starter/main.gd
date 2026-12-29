extends "res://ui/atlas.gd"

var party = []
var foes = []
var wave = 1
var book = JSON.parse_string(FileAccess.get_file_as_string("res://data/waves.json"))

func _ready():
	var sheet = JSON.parse_string(FileAccess.get_file_as_string("res://data/skills.json"))
	for h in sheet.party: party.append(preview(h,h.id,h.cell,true))
	preview_wave(1)
	setup()

func preview(spec,id,cell,ally):
	return {"id":id,"spec":spec,"name":spec.name,"cell":cell,"ally":ally,"hp":int(spec.hp),"guard":false,"ap":3,"cd":0}

func preview_wave(n):
	wave = n
	foes.clear()
	for item in book.waves[n-1].line:
		foes.append(preview(book.units[item[0]],item[0],item[1],false))
	refresh()

func draw_actors():
	for h in foes+party: token(h,h==party[chosen])
	pen.draw_rect(Rect2(spot(focus_cell)+Vector2(5,5),Vector2(98,95)),IVORY,false,2)

func draw_hud():
	pen = $Interface/HUD
	masthead(wave,1,book.waves[wave-1].name,"布局预览")
	panel(36,126,314,45);text(56,156,"远征小队    /    预览",19,GOLD)
	for i in 3: hero_card(i,party[i])
	panel(36,591,314,183);text(56,625,"选格  "+focus_cell,20,GOLD)
	text(56,665,"1 / 2 / 3  选择角色",18);text(56,702,"方向键或鼠标选格",18);text(56,739,"空格  切换波次预览",18)
	panel(1090,126,314,648);text(1110,163,"敌方编队",20,CORAL)
	for i in foes.size():
		var f = foes[i];var y = 185+90*i
		picture(f.id,1104,y,75);text(1190,y+32,f.name+"   "+f.cell);text(1190,y+60,"HP  %d"%f.hp,16,MUTED)
	text(1110,512,"开发起点",21,GOLD)
	for i in 5: text(1110,552+36*i,["本场景仅展示初始布局。","操作栏可切换选择。","攻击与状态待开发。","按 H 查看导航说明。","按 R 返回初始预览。"][i],17)
	toolbar(party[chosen],true)
	if help:
		panel(435,350,570,190,INK,GOLD);center(435,402,"导航预览",26,GOLD,570)
		center(435,452,"数字选人 · 方向键选格 · 空格换波 · R 复位",19,IVORY,570)
		center(435,494,"H 或点击关闭",17,MUTED,570)

func _input(e):
	var a = ""
	if e is InputEventMouseMotion:
		pointer = e.position
		refresh()
	if e is InputEventMouseButton and e.pressed and e.button_index==MOUSE_BUTTON_LEFT:
		pointer = e.position
		if help: help = false;refresh();return
		a = button_at()
		var cell = cell_at(pointer)
		if cell: focus_cell = cell
	if e is InputEventKey and e.pressed and not e.echo:
		a = {KEY_1:"0",KEY_2:"1",KEY_3:"2",KEY_R:"reset",KEY_SPACE:"end",KEY_H:"help",KEY_V:"sound",KEY_A:"attack",KEY_S:"skill",KEY_M:"move",KEY_D:"guard"}.get(e.keycode,"")
		if e.keycode==KEY_LEFT: step_cell(Vector2.LEFT)
		if e.keycode==KEY_RIGHT: step_cell(Vector2.RIGHT)
		if e.keycode==KEY_UP: step_cell(Vector2.UP)
		if e.keycode==KEY_DOWN: step_cell(Vector2.DOWN)
	if a in ["0","1","2"]: chosen = int(a);focus_cell = party[chosen].cell
	if a=="reset": chosen = 0;focus_cell = "B5";help = false;mode = "move";preview_wave(1)
	elif a=="help": help = not help
	elif a=="sound": muted = not muted
	elif a=="end": preview_wave(wave%3+1)
	elif a in ACTIONS: mode = a
	refresh()
