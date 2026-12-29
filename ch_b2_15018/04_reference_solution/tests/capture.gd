# Real graphics window required. Drive only keys and pointer events, read the rendered frame.
extends "res://tests/replay.gd"
var folder := ""
var frames := 0

func _initialize() -> void:
	call_deferred("capture")

func shot(tag:String) -> void:
	await process_frame
	await RenderingServer.frame_post_draw
	var image := root.get_texture().get_image()
	var rc := image.save_png(folder.path_join(tag+".png"))
	if rc != OK or image.get_width()<960 or image.get_height()<600: failures+=1
	frames+=1
	print("VIEW %s %dx%d png_result=%d" % [tag,image.get_width(),image.get_height(),rc])

func capture() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size()!=1 or DisplayServer.get_name()=="headless":
		print("Use a graphics window and pass -- OUTPUT_DIR")
		quit(2)
		return
	folder = args[0]
	DirAccess.make_dir_recursive_absolute(folder)
	await mount()
	await shot("01_open")
	click(107,631)
	click(682,634)
	walk(1)
	await shot("02_cold")
	walk(7)
	keys("FMWD")
	walk(2)
	await shot("03_change")
	keys("R")
	walk(36)
	await shot("04_expired")
	key(KEY_ENTER)
	keys("Q")
	await shot("05_blocked")
	keys("FMQT")
	await shot("06_fifo")
	keys("R")
	first_two()
	walk(15)
	await shot("07_peak")
	walk(1)
	await shot("08_left")
	keys("R")
	play_day(1)
	await shot("09_statement")
	key(KEY_ENTER)
	play_day(2)
	key(KEY_ENTER)
	play_day(3)
	await shot("10_win")
	keys("RRR")
	await shot("11_reset")
	keys("MMMMMMMM")
	walk(36)
	await shot("12_broke")
	keys("R")
	first_two()
	play_day(3,"late")
	await shot("13_loss")
	# Let the final click decay and the audio mixer release its playback instance.
	await create_timer(0.35).timeout
	print("CAPTURE %s frames=%d" % ["PASS" if failures==0 else "FAIL",frames])
	quit(int(failures>0))
