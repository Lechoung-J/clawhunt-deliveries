extends SceneTree
var failed := false
var ui
func _initialize() -> void:
	call_deferred("run")

func check(tag:String,want,got) -> void:
	if want != got: failed = true
	print("%s starter %s expected=%s actual=%s" % ["PASS" if want==got else "FAIL",tag,want,got])

func key(code:Key) -> void:
	var input := InputEventKey.new()
	input.keycode = code
	input.pressed = true
	root.push_input(input,true)

func run() -> void:
	ui = load("res://main.tscn").instantiate()
	root.add_child(ui)
	await process_frame
	for path in ["View","HUD","ShopWindow","MintOven","CaramelOven","Pantry","Actions","Overlay/KeyT"]:
		check(path,true,ui.has_node(path))
	check("camera",true,ui.get_node("View").is_current())
	check("wave days",3,ui.table.nights.size())
	check("heat rows",4,ui.kitchen.ovens[1].heat.size())
	check("butter shelf life",1,int(ui.pantry.items[1].days))
	check("peak",8,int(ui.peak.queue_limit))
	key(KEY_T)
	check("book","T",ui.page)
	key(KEY_RIGHT)
	check("preview",2,ui.preview)
	key(KEY_ESCAPE)
	check("back","",ui.page)
	key(KEY_H)
	check("help","H",ui.page)
	key(KEY_R)
	check("home",1,ui.preview)
	key(KEY_Q)
	check("placeholder",true,"Q" in ui.tip)
	print("STARTER ","FAIL" if failed else "PASS")
	quit(int(failed))
