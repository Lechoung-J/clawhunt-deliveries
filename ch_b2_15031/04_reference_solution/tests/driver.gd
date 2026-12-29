extends RefCounted

# Send logical canvas coordinates to the same viewport that receives local input.
# Recording and playback never assign battle fields.
var viewport
var sequences = JSON.parse_string(FileAccess.get_file_as_string("res://data/sequences.json"))
func _init(window): viewport = window

func key(code):
	for down in [true,false]:
		var input = InputEventKey.new()
		input.keycode = code
		input.pressed = down
		viewport.push_input(input,true)

func click(x,y):
	for down in [true,false]:
		var mouse = InputEventMouseButton.new()
		mouse.button_index = MOUSE_BUTTON_LEFT
		mouse.position = Vector2(x,y)
		mouse.pressed = down
		viewport.push_input(mouse,true)

func enter(token):
	if token=="e":
		key(KEY_SPACE)
		return
	key([KEY_1,KEY_2,KEY_3][int(token[0])-1])
	key({"s":KEY_S,"d":KEY_D,"m":KEY_M,"a":KEY_A}[token[1]])
	if token.length()==4: click(450+108*(token.unicode_at(2)-65),180+108*(int(token[3])-1))
