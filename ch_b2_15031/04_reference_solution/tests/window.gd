extends SceneTree

# Black-box capture. No battle object, node readback, forced turns or test overlay.
const Driver = preload("res://tests/driver.gd")
var controls
var folder
var failed = false
func _initialize(): call_deferred("record")

func capture(tag):
	await process_frame
	await RenderingServer.frame_post_draw
	var image = root.get_texture().get_image()
	if not image or image.is_empty():
		print("FAIL blank viewport ",tag);failed = true;return
	var result = image.save_png(folder.path_join(tag+".png"))
	print("FRAME ",tag," size=",image.get_size()," save=",result)
	if result!=OK: failed = true

func record():
	var args = OS.get_cmdline_user_args()
	if DisplayServer.get_name()=="headless" or args.size()!=1:
		print("Window and one destination directory required");quit(2);return
	folder = args[0]
	if DirAccess.make_dir_recursive_absolute(folder)!=OK: quit(2);return
	print("DISPLAY ",DisplayServer.get_name()," renderer=",RenderingServer.get_current_rendering_method())
	root.add_child(load("res://main.tscn").instantiate())
	controls = Driver.new(root)
	await create_timer(0.65).timeout
	await capture("01_deployment")
	# Drive the first two casts with pointer only, including hero and command selection.
	controls.click(130,234);controls.click(510,832);controls.click(558,288)
	await create_timer(0.69).timeout
	await capture("02_wet")
	controls.click(130,343);controls.click(510,832);controls.click(558,288)
	await create_timer(0.22).timeout
	await capture("03_shock")
	Engine.time_scale = 3.0
	for route in ["relay","focus"]:
		var seq = controls.sequences[route]
		for k in range(2 if route=="relay" else 0,seq.size()):
			var token = seq[k]
			controls.enter(token)
			print("INPUT ",route,"/",k+1," ",token)
			await create_timer(2.6 if token=="e" else 0.27).timeout
			if route=="relay" and k==31: await capture("04_frost")
			if route=="focus" and k==0: await capture("06_high_cover")
		await create_timer(0.9).timeout
		await capture("05_victory" if route=="relay" else "07_defeat")
		controls.key(KEY_R)
		await process_frame
	for n in 3:
		controls.enter("1sB2");controls.enter("e");controls.key(KEY_R)
	await create_timer(2.2).timeout
	await capture("08_restart")
	Engine.time_scale = 1.0
	print("WINDOW ","FAIL" if failed else "PASS")
	quit(1 if failed else 0)
