# Inputs are public keys in the same viewport used for real play.
extends SceneTree
const MAIN := preload("res://main.tscn")
const PLAN := [
	{0:"FFFFMMQS",8:"WD",14:"E",15:"A",21:"QS"},
	{0:"FFFFFFMMMMWA",7:"QD",11:"Q",14:"E",15:"S",21:"WD"},
	{0:"FFFFFFMMMMWA",6:"D",7:"W",11:"Q",14:"S",15:"E",20:"A",22:"E"}
]
var ui
var failures := 0
var checks := 0
var section := ""

func mount() -> void:
	ui = MAIN.instantiate()
	root.add_child(ui)
	await process_frame

func key(code:Key) -> void:
	for down in [true,false]:
		var e := InputEventKey.new()
		e.pressed = down
		e.keycode = code
		root.push_input(e,true)

func keys(seq:String) -> void:
	for letter in seq: key(OS.find_keycode_from_string(letter))

func click(x:int,y:int) -> void:
	var p := Vector2(x,y)
	var move := InputEventMouseMotion.new()
	move.position = p
	move.global_position = p
	root.push_input(move,true)
	for down in [true,false]:
		var e := InputEventMouseButton.new()
		e.position = p
		e.global_position = p
		e.button_index = MOUSE_BUTTON_LEFT
		e.pressed = down
		root.push_input(e,true)

func check(tag:String,want,got) -> void:
	checks += 1
	var ok: bool = want==got
	if not ok: failures += 1
	print("%s [%s D%d/%02d] %s expected=%s actual=%s" % ["PASS" if ok else "FAIL",section,ui.game.day,ui.game.step,tag,want,got])

func walk(n:int) -> void:
	for i in n: key(KEY_RIGHT)

func play_day(d:int,mode:="normal",trace:=false) -> void:
	for t in 36:
		var seq: String = PLAN[d-1].get(t,"")
		if mode=="late" and t>=20: seq = ""
		if mode=="overspend" and t==0: seq += "FFFFF"
		keys(seq)
		walk(1)
		if trace:
			var g = ui.game
			print("TRACE D%d/%02d input_before=%s cash=%d rep=%d profit=%d food=%s stock=%d,%d queue=%d served=%d lost=%d oven[heat,bake]=%s phase=%s" % [g.day,g.step,seq if seq else "-",g.cash,g.rep,g.profit(),g.shelf,g.stock(0),g.stock(1),g.line.size(),g.today.served,g.today.lost,[[g.ovens[0].heat,g.ovens[0].bake],[g.ovens[1].heat,g.ovens[1].bake]],g.phase])

func first_two() -> void:
	for d in [1,2]:
		play_day(d)
		key(KEY_ENTER)
