extends Node2D

const GOLD = Color("ffd18a")
const IVORY = Color("fff2d6")
const MUTED = Color("bcb7ca")
const INK = Color("141625")
const EDGE = Color("51495d")
const MINT = Color("75e3d2")
const CORAL = Color("ff8776")
const ACCENTS = [MINT,Color("c7a2ff"),Color("ffad63")]
const CORNER = Vector2(396,126)
const SLOT = 108
const ACTIONS = ["move","attack","skill","guard","end"]
const KEYS = ["M","A","S","D","空格"]
const MODES = ["移动","普攻","技能","防御","结束回合"]
const BAR = [36,237,438,670,1134]
const WIDTH = [190,190,221,190,270]
const COV = {"open":"平地","high":"高掩体","low":"低掩体"}
var font = SystemFont.new()
var art = {}
var pen: CanvasItem
var chosen = 0
var mode = "move"
var focus_cell = "B5"
var pointer = Vector2(-1,-1)
var help = false
var muted = false
var elapsed = 0.0
var field_cells = []
var tiles = JSON.parse_string(FileAccess.get_file_as_string("res://data/terrain.json"))

func setup():
	font.font_names = PackedStringArray(["Heiti SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Arial Unicode MS","WenQuanYi Zen Hei"])
	for key in ["tide","arc","wall","archer","seer","hound","king","cinder","stone0","stone1","stone2","stone3","stone4","stone5"]:
		art[key] = load("res://art/%s.png"%key)
	for y in 6:
		for x in 6: field_cells.append(char(65+x)+str(y+1))
	$Field.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	$Interface/HUD.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	$Field.draw.connect(draw_field)
	$Interface/HUD.draw.connect(draw_hud)
	refresh()

func refresh():
	$Field.queue_redraw()
	$Interface/HUD.queue_redraw()

func panel(x,y,w,h,fill=INK,border=EDGE):
	var points = PackedVector2Array([Vector2(x+8,y),Vector2(x+w-8,y),Vector2(x+w,y+8),Vector2(x+w,y+h-8),Vector2(x+w-8,y+h),Vector2(x+8,y+h),Vector2(x,y+h-8),Vector2(x,y+8)])
	pen.draw_colored_polygon(points,fill)
	points.append(points[0])
	pen.draw_polyline(points,border,1.5,true)

func box(x,y,w,h,c): pen.draw_rect(Rect2(x,y,w,h),c)
func line(a,b,c,width=1): pen.draw_line(a,b,c,width,true)
func text(x,y,s,size=18,c=IVORY,width=-1,align=0):
	pen.draw_string(font,Vector2(x,y),str(s),align,width,size,c)
func center(x,y,s,size,c,w): text(x,y,s,size,c,w,HORIZONTAL_ALIGNMENT_CENTER)
func endtext(x,y,s,size,c,w): text(x,y,s,size,c,w,HORIZONTAL_ALIGNMENT_RIGHT)
func picture(id,x,y,side): pen.draw_texture_rect(art[id],Rect2(x,y,side,side),false)
func jewel(x,y,r,c):
	if r < 0.9: return
	pen.draw_colored_polygon(PackedVector2Array([Vector2(x,y-r),Vector2(x+r,y),Vector2(x,y+r),Vector2(x-r,y)]),c)
func symbol(x,y,kind,c):
	var paths = {
		"move":[[-13,0,0,-13,13,0,0,13,-13,0],[-5,0,0,-5,5,0,0,5,-5,0]],
		"attack":[[-11,11,10,-10,12,-12,10,-3,-4,9],[-11,1,-1,11]],
		"guard":[[0,-13,11,-9,10,3,6,9,0,13,-6,9,-10,3,-11,-9,0,-13],[0,-7,0,7]],
		"end":[[-11,-10,-1,0,-11,10],[1,-10,11,0,1,10]],
		"tide":[[0,-14,9,0,9,6,4,11,-4,11,-9,6,-9,0,0,-14],[-4,2,-2,6,2,7]],
		"arc":[[4,-14,-9,2,0,2,-4,14,10,-3,1,-3,4,-14]],
		"wall":[[-11,-5,-5,-12,9,2,2,8,-11,-5],[0,0,-11,12]],
		"crown":[[-13,-7,-7,0,0,-11,7,0,13,-7,10,8,-10,8,-13,-7],[-9,12,9,12]],
		"book":[[-11,-11,-2,-10,0,-7,3,-10,11,-11,11,9,3,10,0,12,-3,10,-11,9,-11,-11],[0,-7,0,12]]}
	for path in paths[kind]:
		var pts = PackedVector2Array()
		for k in range(0,path.size(),2): pts.append(Vector2(x+path[k],y+path[k+1]))
		pen.draw_polyline(pts,c,2.4,true)

func spot(cell): return CORNER + Vector2(cell.unicode_at(0)-65,int(cell[1])-1)*SLOT
func cell_at(pos):
	if not Rect2(CORNER,Vector2(648,648)).has_point(pos): return ""
	var grid = Vector2i((pos-CORNER)/SLOT)
	return char(65+grid.x)+str(grid.y+1)
func step_cell(dir):
	var c = cell_at(spot(focus_cell)+Vector2(54,54)+dir*SLOT)
	if c: focus_cell = c
func hovered(x,y,w,h): return Rect2(x,y,w,h).has_point(pointer)
func button_at():
	for i in 5:
		if hovered(BAR[i],798,WIDTH[i],74): return ACTIONS[i]
	for i in 3:
		if hovered(36,181+i*136,314,125): return str(i)
	if hovered(1190,28,102,46): return "help"
	if hovered(1302,28,102,46): return "reset"
	if hovered(1080,28,100,46): return "sound"
	return ""

func draw_field():
	pen = $Field
	pen.draw_texture_rect(art.cinder,Rect2(0,0,1440,900),false)
	box(0,0,1440,900,Color("100f202e"))
	for i in 54:
		var ex = (i*197)%1440+sin(elapsed*1.4+i)*7
		var ey = 900-fmod(i*113+elapsed*(10+i%23),900)
		box(ex,ey,2,3,Color("ffac6599"))
	panel(381,112,678,678,Color("171622"),Color("ab7c55"))
	for i in 6:
		var x = CORNER.x+i*SLOT
		var y = CORNER.y+i*SLOT
		center(x,108,char(65+i),16,IVORY,108)
		center(353,y+60,str(i+1),17,IVORY,28)
	for cell in field_cells:
		var p = spot(cell)
		var n = field_cells.find(cell)
		picture("stone"+str((n*17+n/6*3+n*n*7+n%4)%6),p.x,p.y,SLOT)
		if cell in tiles.high or cell in tiles.low:
			var high = cell in tiles.high
			var col = MINT if high else Color("abc2d9")
			var h = 16 if high else 9
			for k in 3:
				var x = p.x+7+32*k
				box(x,p.y+100-h,30,h+3,Color("182535"))
				box(x+2,p.y+101-h,26,h-3,Color("365667"))
				box(x,p.y+98-h,30,4,col)
				box(x+2,p.y+100-h,21,2,Color("eff8e4"))
			for k in (2 if high else 1):
				var y = p.y+97-7*k
				line(Vector2(p.x+46,y),Vector2(p.x+54,y-4),col,3)
				line(Vector2(p.x+54,y-4),Vector2(p.x+62,y),col,3)
	for x in [381,1059]:
		for y in [112,790]:
			jewel(x,y,9,INK); jewel(x,y,6,GOLD); jewel(x,y,3,Color("ad693e"))
	draw_actors()

func draw_actors(): pass
func draw_hud(): pass

func token(u,active=false,badge=""):
	var p = spot(u.cell)
	var tint = ACCENTS[["tide","arc","wall"].find(u.id)] if u.ally else CORAL
	if active:
		box(p.x+2,p.y+1,104,101,Color("ebb65936"))
		pen.draw_rect(Rect2(p+Vector2(2,2),Vector2(104,100)),GOLD,false,3)
		for x in [p.x+3,p.x+104]:
			for y in [p.y+3,p.y+101]: jewel(x,y,5,GOLD)
	var foot = p+Vector2(54,80)
	pen.draw_set_transform(foot,0,Vector2(1,0.28))
	pen.draw_circle(Vector2.ZERO,39,Color("131121c0"))
	pen.draw_arc(Vector2.ZERO,35,0,TAU,32,tint,3,true)
	pen.draw_set_transform(Vector2.ZERO)
	var lift = round(sin(elapsed*3+p.x)*1.5) if active else 0.0
	picture(u.id,p.x+12,p.y+7+lift,84)
	box(p.x+11,p.y+4,86,9,INK);box(p.x+13,p.y+6,82*u.hp/u.spec.hp,5,tint)
	box(p.x+72,p.y+13,26,19,Color("151522e8"));center(p.x+72,p.y+28,str(u.hp),15,IVORY,26)
	if badge:
		box(p.x+4,p.y+63,100,22,Color("14152af5"));center(p.x+4,p.y+80,badge,15,MINT,100)
	if u.guard: symbol(p.x+16,p.y+65,"guard",GOLD)

func masthead(wave,turn,title,phase):
	panel(33,16,317,68,Color("161523dd"),Color("926547"))
	jewel(70,50,27,Color("7a4434"));jewel(70,50,23,INK);symbol(70,50,"crown",GOLD)
	text(111,51,"灰 烬 编 年 史",29,IVORY);text(113,73,"A S H   C H R O N I C L E",13,GOLD)
	panel(414,17,612,64,Color("151422ed"),Color("875b4e"))
	for i in 3:
		var x = 450+38*i
		if i<2: box(x,48,38,2,EDGE)
		jewel(x,49,14,GOLD if i+1<=wave else EDGE)
		jewel(x,49,11,INK);center(x-10,54,str(i+1),14,GOLD if i+1<=wave else MUTED,20)
	text(556,56,title,21,IVORY);box(702,31,1,35,EDGE)
	text(726,56,"回合 %02d"%turn,20,GOLD)
	panel(836,29,170,40,Color("1b3238"),Color("456365"));center(836,56,phase,18,MINT,170)
	for i in 3:
		var x = 1080+110*i
		var over = hovered(x,28,102,46)
		panel(x,28,102,46,INK,GOLD if over else EDGE)
		center(x,57,[("静音  V" if muted else "音效  V"),"手册  H","重开  R"][i],17,GOLD if over else IVORY,102)

func hero_card(i,h):
	var y = 181+i*136
	var col = ACCENTS[i] if h.hp else MUTED
	var active = i==chosen
	panel(36,y,314,125,Color("282637") if active else Color("191a2b"),GOLD if active else (col if hovered(36,y,314,125) else EDGE))
	box(37,y+12,4,101,col if h.hp else EDGE)
	jewel(92,y+61,48,col.darkened(0.7))
	picture(h.id,43,y+13,100)
	box(46,y+6,22,22,INK);center(46,y+23,str(i+1),15,GOLD,22)
	text(148,y+31,h.name,22,IVORY);endtext(188,y+30,h.spec.role,15,col,143)
	text(148,y+55,"HP  %d / %d"%[h.hp,h.spec.hp],16,IVORY);endtext(265,y+55,h.cell if h.hp else "倒下",15,MUTED,66)
	box(148,y+63,183,6,EDGE);box(148,y+63,183*h.hp/h.spec.hp,6,col)
	text(148,y+91,"AP",15,MUTED)
	for k in 3: jewel(184+k*19,y+85,7,GOLD if k<h.ap else EDGE)
	endtext(222,y+91,"防御中" if h.guard else ("冷却 %d"%h.cd if h.cd else ""),15,GOLD,109)
	text(148,y+114,h.spec.skill+"   ·   "+("就绪" if not h.cd else "CD %d"%h.cd) if h.hp else "本次远征退场",15,col)

func toolbar(h,disabled=false):
	for i in 5:
		var x = BAR[i];var w = WIDTH[i]
		var active = ACTIONS[i]==mode and i!=4
		var over = hovered(x,798,w,74)
		var fill = Color("f8bf72") if i==4 else (Color("363141") if active or over else Color("191a29"))
		if disabled: fill = Color("282735")
		var c = INK if i==4 and not disabled else (GOLD if active or over else IVORY)
		panel(x,798,w,74,fill,GOLD if active or over else EDGE)
		symbol(x+29,835,h.id if i==2 else ACTIONS[i],c)
		text(x+54,843 if i==4 else 831,h.spec.skill if i==2 else MODES[i],22,c)
		if i!=4:
			text(x+54,855,["1 AP · 2 格","2 AP · %d 格"%h.spec.range,"2 AP · %d 格"%h.spec.reach,"1 AP · 减半"][i],15,MUTED)
		endtext(x+w-62,843 if i==4 else 830,KEYS[i],16,c,46)
	center(868,829,"双纹高掩 −50%",16,MINT,257)
	center(868,854,"单纹低掩 −25%",16,MUTED,257)
