extends SceneTree
func _initialize(): call_deferred("test")
func verify(tag,expected,actual):
	print(tag," expected=",expected," actual=",actual)
	if expected!=actual: failures+=1
var failures = 0
func test():
	var scene = load("res://main.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	for path in ["Field","Interface/HUD","Camera2D","Pulse","Chime"]: verify(path,true,scene.has_node(path))
	for key in [KEY_3,KEY_LEFT,KEY_SPACE,KEY_S]:
		var input = InputEventKey.new();input.pressed = true;input.keycode = key
		root.push_input(input,true)
	verify("navigation",[2,"D5",2,"skill"],[scene.chosen,scene.focus_cell,scene.wave,scene.mode])
	verify("no damage",[32,28,46],scene.party.map(func(h):return h.hp))
	verify("no combat timer",true,scene.get_node("Pulse").is_stopped())
	verify("no simulator",false,FileAccess.file_exists("res://battle.gd"))
	print("STARTER ","PASS" if failures==0 else "FAIL")
	quit(0 if failures==0 else 1)
