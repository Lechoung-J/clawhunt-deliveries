extends "res://ui/shop.gd"

const HOTKEYS := [["Q","W","E"],["A","S","D"]]
const BUY := ["F","M"]
const BARS := [["R",28,142],["N",182,174],["T",368,167],["H",547,139],["Space",802,237],["V",1051,170],["Right",1233,179]]
var actions := {}
var page := ""
var hover := ""
var last_pulse := 0.0

func build() -> void:
	fonts()
	for bar in BARS: _add_button(bar[0],bar[1],826,bar[2],51)
	for i in 2:
		for j in 3: _add_button(HOTKEYS[i][j],45+i*446+j*134,579,129,130)
		_add_button(BUY[i],1201,444+i*66,191,51)
	_add_button("Enter",511,698,418,55)
	_add_button("Left",405,698,85,55)
	_add_button("Next",950,698,85,55)
	_sync_buttons()

func _add_button(key:String,x:int,y:int,w:int,h:int) -> void:
	var b := Button.new()
	b.name = "Key"+key
	b.position = Vector2(x,y)
	b.size = Vector2(w,h)
	b.focus_mode = Control.FOCUS_NONE
	b.modulate.a = 0.0
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	b.pressed.connect(perform.bind(key))
	b.mouse_entered.connect(_hover.bind(key))
	b.mouse_exited.connect(_hover.bind(""))
	$Overlay.add_child(b)
	actions[key] = b

func _hover(key:String) -> void:
	hover = key
	queue_redraw()

func _sync_buttons() -> void:
	for key in actions:
		var on: bool = page == "" and key not in ["Enter","Left","Next"]
		if page != "": on = key == "Enter" or (page=="T" and key in ["Left","Next"])
		actions[key].visible = on
	hover = ""
	queue_redraw()

func _input(event:InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var key := OS.get_keycode_string(event.keycode)
		if key == "Tab": key = "T"
		if key == "Escape" and page in ["T","H"]: key = "Enter"
		if key == "Right" and page == "T": key = "Next"
		if actions.has(key):
			perform(key)
			get_viewport().set_input_as_handled()

func perform(_key:String) -> void:
	pass

func animate(delta:float) -> void:
	last_pulse += delta
	if last_pulse >= 0.35:
		pulse = (pulse + 1) % 2040
		last_pulse = fmod(last_pulse,0.35)
		queue_redraw()

func button(key:String,text:String,tint:=SOFT,fg:=PAPER,sz:=19) -> void:
	var r: Rect2 = actions[key].get_rect()
	var y := r.position.y
	var x := r.position.x
	tile(x,y+4,r.size.x,r.size.y,INK)
	var fill := Color(tint).lightened(0.13).to_html(false) if hover == key else tint
	tile(x,y,r.size.x,r.size.y,fill)
	box(x+7,y+1,r.size.x-14,2,"ffffff28")
	label(x,y+r.size.y/2,text,sz,fg,true,r.size.x,1)

func plate(x:int,w:int,title:String,tag:String,tint:String) -> void:
	tile(x,388,w,348,"120f22",9)
	tile(x,382,w,348,LINE,9)
	tile(x+2,384,w-4,344,CARD,8)
	tile(x+18,398,41,31,tint,4)
	label(x+18,413,tag,20,INK,true,41,1)
	label(x+71,413,title,23,tint,true)

func header(day:int,step:int,cash:int,rep:int,profit:int) -> void:
	box(0,0,1440,900,"211e36")
	box(0,0,1440,84,INK)
	icon(3,53,40,4)
	label(94,40,"夜班烘焙坊",32,PAPER,true)
	for x in [300,608,846,1127]: box(x,22,2,40,SOFT)
	label(329,42,"第 %d / 3 夜" % day,21,GOLD,true)
	label(447,32,"%02d:%02d" % [step/6,(step%6)*10],28,PAPER,true)
	label(449,61,"第 %02d / 36 步" % step,15,FADE)
	label(642,41,"现金",19,FADE)
	label(704,40,"$%d" % cash,29,GOLD,true)
	label(877,41,"口碑",19,FADE)
	label(940,39,"%d" % rep,29,MINT,true)
	label(1016,43,"/ 84",19,FADE,true)
	label(1158,41,"净利",19,FADE)
	label(1221,39,"$%d" % profit,28,MINT if profit>=0 else CORAL,true)
	label(1331,43,"/ 107",18,FADE,true)
	shop()

func ticket(slot:int,j:int,title:String,sub:String,locked:bool) -> void:
	var key: String = HOTKEYS[slot][j]
	var p: Vector2 = actions[key].position
	var x := int(p.x)
	var y := int(p.y)
	tile(x,y+5,129,130,INK)
	tile(x,y,129,130,("fff5d8" if hover==key else "edd3ab") if not locked else "aa99a0")
	tile(x+7,y+7,25,24,"604154",3)
	label(x+7,y+19,key,15,PAPER,true,25,1)
	icon(j,x+67,y+37,3)
	label(x,y+77,title,20,"402738",true,129,1)
	label(x,y+106,sub,16,"724044" if not locked else "44354b",true,129,1)

func strip(message:String,status:String,accent:String) -> void:
	tile(28,750,1384,55,CARD)
	tile(42,761,104,33,accent,4)
	label(42,777,status,17,INK,true,104,1)
	label(165,777,message,20,PAPER)
	label(1137,777,"06:00 打烊   ·   夜租 $22",17,FADE,false,254,2)

func modal(title:String,subtitle:String,tint:String) -> void:
	box(0,0,1440,900,"100d20ce")
	tile(241,114,958,679,INK,12)
	tile(241,106,958,679,tint,12)
	tile(245,110,950,671,CARD,10)
	icon(3,302,166,4)
	label(352,159,title,31,tint,true)
	label(353,197,subtitle,18,FADE)
	box(285,225,870,2,LINE)
