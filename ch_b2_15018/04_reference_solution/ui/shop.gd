# Original pixel scenery. The scene uses a three-pixel grid, sprites have their own scale.
extends Control

const INK := "19172d"
const PAPER := "fff1d2"
const GOLD := "ffcd73"
const MINT := "82e0c3"
const CORAL := "ff977b"
const FADE := "bab7d4"
const CARD := "302d4a"
const SOFT := "47425f"
const LINE := "554c6c"
const GLYPHS := [
	[".....ooo...ooo.....","...ooyyyoooyyyoo...","..oyyywwyyywwyyyo..",".oywyawwyywwaawyyo.","oywyaayyyyyaayyawyo","oyyaaoayyyyaoaayayo","oayaaaoaaaaoaaaayao","oaao..ooooooo..oaao",".oo.............oo."],
	["...oooo...oooo...",".ooywwyoooywwyoo.","oywwwwyyyywwwwyyo","oywwwwwwwwwwwwyao","oyywwwwwwwwwwyyao",".oywwwwwwwwwwyao.",".oywwwwwwwwwwyao.",".oywwwwwwwwwwyao.",".oyywwwwwwwwyyao.",".oayyyyyyyyyyaao.","..ooooooooooooo.."],
	["......ooooooo......","....ooyyyyyyyoo....","...oyywwywwywwyo...","..oyyaaayaaayaayo..",".oyyaayaaayaaayayo.","oyyaayaaayaaayaayyo","oyyyyyyyyyyyyyyyyao","oayyyyyyyyyyyyyyaao",".oaaaaaaaaaaaaaaao.","..ooooooooooooooo.."],
	["......ooo.....","....ooyyyo....","...oyyaao.....","..oyyao.......",".oyyao........",".oyyao.....w..",".oyyyo....www.",".oyyyyo....w..","..oyyyyo....oo","..oyywwyooooyo","...oyyyyyyyyo.","....ooyyyooo..","......ooo....."],
	["...ooooooo...","...oywwyyo...","....oyyyo....","...owwwwwwo..","..owwwwwwwwo.",".owwwwwwwwwwo",".owwyyyyyywwo",".owwyawyaywwo",".owwyyayyywwo",".owwwwywwwwoo",".owwwwwwwwwyo",".oyyyyyyyyyyo","..oooooooooo."],
	["......oooooo....","....oowwwwwwoo..","..oowwwwwwwwwyo.",".owwwwwwwwwyyao.",".oywwwwwwyyaayo.",".oayyyyyyaaayyo.",".oyyaaaayyyyaao.","..oayyyyyyaaoo..","...ooaaaaooo....",".....oooo......."]
]
var face := SystemFont.new()
var strong := SystemFont.new()
var pulse := 0

func fonts() -> void:
	for f in [face,strong]:
		f.font_names = PackedStringArray(["Heiti SC","PingFang SC","Noto Sans CJK SC","Microsoft YaHei","Arial"])
		f.antialiasing = TextServer.FONT_ANTIALIASING_GRAY
	strong.font_weight = 700

func box(x:float,y:float,w:float,h:float,col:String) -> void:
	draw_rect(Rect2(x,y,w,h),Color(col))

func tile(x:float,y:float,w:float,h:float,col:String,r:=6) -> void:
	box(x+r,y,w-2*r,h,col)
	box(x,y+r,w,h-2*r,col)
	if r > 3:
		box(x+3,y+3,w-6,h-6,col)

func label(x:float, y:float, value:String, sz:=20, color:=PAPER, bold:=false, width:float=0, align:=0) -> void:
	var font := strong if bold else face
	var a := HORIZONTAL_ALIGNMENT_LEFT
	if align == 1: a = HORIZONTAL_ALIGNMENT_CENTER
	if align == 2: a = HORIZONTAL_ALIGNMENT_RIGHT
	var baseline := roundf(y + (font.get_ascent(sz)-font.get_descent(sz))/2.0)
	draw_string(font, Vector2(x,baseline),value,a,width if width else -1.0,sz,Color(color))

func icon(id:int,cx:float,cy:float,s:float) -> void:
	var grid: Array = GLYPHS[id]
	var x := roundf(cx-grid[0].length()*s/2)
	var y := roundf(cy-grid.size()*s/2)
	var palette := {"o":"432138","y":"ffb343","w":"fff4c4","a":"c65c2f"}
	if id == 2: palette = {"o":"401e30","y":"de803b","w":"ffdc8c","a":"873f32"}
	if id == 3 or id == 5: palette.y = "ffda69"
	if id == 4: palette.y = "db9c65"
	for row in grid.size():
		var chars: String = grid[row]
		for j in chars.length():
			if chars[j] != ".": box(x+j*s,y+row*s,s,s,palette[chars[j]])

func px(x:int,y:int,w:int,h:int,c:String) -> void:
	box(x*3,84+y*3,w*3,h*3,c)

func sky() -> void:
	for i in 12:
		px(0,i*6,480,6,Color("242350").lerp(Color("d37990"),i/11.0).to_html(false))
	for i in 61:
		var x := 60+(i*137)%364
		var y := 4+(i*i*3+i*7)%34
		px(x,y,1,1,"fff4cf" if i%4 else "9f87c4")
		if (i+pulse/3)%11 == 0:
			px(x-1,y,3,1,"ffdcac")
			px(x,y-1,1,3,"fff8bd")
	for i in 8:
		var x := 40+i*52
		var y := 24+(i*29)%16
		px(x,y,22,1,"906495")
		px(x+7,y-1,21,1,"906495")
		px(x+9,y-2,9,1,"906495")
	for k in 2:
		for i in 28:
			var x := i*18 - k*8
			var y := 35 + (i*37+i*i*3+k*7)%15 + k*11
			var col := ["5b497d","342f58"][k] as String
			px(x,y,18,75-y,col)
			px(x+3,y-6,3,6,col)
			if i%3:
				for j in 8: px(x+j,y-j-1,18-j*2,1,col)
			else: px(x-1,y-1,20,2,col)
			for a in 3:
				for b in 3:
					var c := "ffb775" if (a+b*i+i+k)%4 == 0 else ("927093" if k==0 else "554575")
					px(x+3+a*5,y+3+b*6,2,3,c)
	for x in [125,219,315,401]:
		px(x,0,4,73,"2a203e")
		px(x+3,0,1,73,"77516a")
	px(0,63,480,3,"2c2442")
	px(0,63,480,1,"91556c")
	# A stepped luminous crescent, cut out by the night sky.
	for y in range(-10,11):
		var reach := floori(sqrt(106-y*y))
		var other := 6 - floori(sqrt(maxi(0,102-(y+4)*(y+4)))) if absi(y+4)<=10 else 14
		var w := mini(reach+1,other)+reach
		if w>0: px(284-reach,24+y,w,1,"ffedab")

func pendant(x:int,h:int) -> void:
	px(x,0,2,h,"2d2035")
	px(x-2,h,6,3,"714050")
	for i in 7:
		px(x-3-i,h+3+i,8+i*2,1,"2a203a")
		px(x-2-i,h+3+i,6+i*2,1,"cd6651")
		px(x-1-i,h+3+i,2,1,"ffb25d")
	px(x-10,h+10,22,2,"70364a")
	px(x-8,h+11,18,2,"ffca69")
	px(x-4,h+13,10,2,"fff194")
	px(x-2,h+15,6,1,"ffb766")
	for i in 8: px(x-8-i,h+13+i*2,18+i*2,2,"ffe18e0d")

func shop() -> void:
	sky()
	for x in [0,407]:
		px(x,0,73,71,"502b42")
		for i in 9:
			for j in 4: px(x+1+(i%2)*3+j*17,i*8,16,7,"69374a" if (i+j)%3 else "733f4d")
		for y in [30,53]:
			px(x,y,73,5,"301e36")
			px(x,y,73,2,"bd674a")
			px(x+3,y+2,65,1,"814144")
	for x in [69,404]:
		px(x,0,7,70,"301e36")
		px(x+2,0,3,70,"884451")
		px(x+5,0,1,70,"d27952")
	for x in [5,23,43,418,438,457]:
		var y: int = 29 - x%4
		px(x,y-10,13,11,"372039")
		px(x+1,y-9,11,9,"e79c60" if x%3 else "88beb1")
		px(x+2,y-8,2,6,"fff2ae")
		px(x+3,y-12,7,3,"ac5650")
		px(x+5,y-6,6,3,"fff0be")
	for i in 3:
		icon(i,34+i*59,84+46*3,3)
		icon(2-i,1260+i*62,84+46*3,3)
	for x in [89,173,358,389]: pendant(x,11 if x==173 or x==389 else 16)
	# Wood counter and the striped edge of the canopy.
	px(0,66,480,15,"281d36")
	px(0,68,480,4,"e6985d")
	px(0,69,480,1,"ffcd77")
	px(0,72,480,2,"8b4550")
	px(0,74,480,5,"ca684d")
	for i in 30:
		var x := i*16
		var cloth := "ff9264" if i%2 else "ffe4ac"
		var shade := "b54c50" if i%2 else "ce805b"
		px(x,0,16,9,"352240")
		px(x+2,8,12,3,"352240")
		px(x,0,16,7,shade)
		px(x+2,7,12,3,shade)
		px(x+1,0,14,6,cloth)
		px(x+3,6,10,2,cloth)
		px(x+2,0,2,5,"fff2b869")
	cat(132,287,5,0,true)
	for i in 3: icon(i,28+i*50,294-i%2*4,3)
	for i in 3:
		var x := 1282+i*51
		for j in 3:
			tile(x-10+j*6,234+j*6,25,48,"52273b",6)
			tile(x-7+j*6,237+j*6,19,44,"e98a40",6)
			for k in 3: box(x-3+j*6,242+j*6+k*9,10,4,"ffda7c")
		tile(x-17,275,50,21,"633040",6)
		box(x-14,278,44,12,"b66043")
		box(x-14,278,44,3,"fabb69")

func cat(x:int,base:int,s:int,id:int,chef:=false) -> void:
	var fur: String = ["fff0ca","e7955d","8fb1c5","e8afb3","c78a79","dac5a2"][id%6]
	var coat: String = [MINT,CORAL,"a88acb","89c4ee",GOLD][id%5]
	var y := base-20*s
	var dark := "37223a"
	tile(x-s*9,y+s*10,18*s,10*s,dark,s*2)
	tile(x-s*8,y+s*11,16*s,9*s,coat,s*2)
	for offset in [-9,3]:
		box(x+offset*s,y,6*s,8*s,dark)
		box(x+(offset+1)*s,y+s,4*s,5*s,fur)
		box(x+(offset+2)*s,y+s*2,2*s,3*s,"ed927d")
	tile(x-10*s,y+4*s,20*s,12*s,dark,2*s)
	tile(x-9*s,y+5*s,18*s,10*s,fur,2*s)
	for offset in [-5,4]:
		box(x+offset*s,y+8*s,s,s if pulse%17==10 else 2*s,dark)
		box(x+(offset-1)*s,y+11*s,3*s,s,"f58a79")
	box(x-s,y+10*s,2*s,s,dark)
	box(x-s*2,y+12*s,s*4,s,dark)
	for offset in [-7,4]:
		tile(x+offset*s,base-3*s,4*s,4*s,dark,s)
		box(x+(offset+1)*s,base-s*2,2*s,s*2,fur)
	if chef:
		for i in 2:
			var c := dark if i==0 else "fff6dd"
			for off in [-6,0,6]:
				tile(x+(off-5+i)*s,y+(-7+i-absi(off)/-3)*s,(10-i*2)*s,(9-i*2)*s,c,s*2)
			box(x+(-7+i)*s,y-s,(14-i*2)*s,(6-i)*s,c)
		box(x-6*s,y+2*s,12*s,s,"eeb791")

func machine(x:int,y:int,tint:String,hot:bool,baking:bool,food:int,n:int) -> void:
	tile(x,y+5,158,103,INK,9)
	tile(x+3,y,152,100,tint,9)
	box(x+12,y+3,134,3,"ffffff78")
	tile(x+12,y+12,134,20,INK,3)
	for i in 3:
		tile(x+19+i*14,y+19,8,7,[CORAL,GOLD,MINT][i] if hot or baking else SOFT,2)
	for i in 2:
		tile(x+102+i*22,y+15,14,14,"c39787",3)
		tile(x+102+i*22,y+14,14,12,PAPER,3)
		box(x+108+i*22,y+15,3,6,INK)
	tile(x+12,y+39,134,53,INK,4)
	box(x+16,y+43,126,45,"934442" if baking else ("623041" if hot else "3c344e"))
	box(x+26,y+47,106,4,(GOLD if pulse%2 else CORAL) if hot or baking else LINE)
	box(x+19,y+80,120,4,"a26a5f" if not baking else GOLD)
	if baking:
		for i in n: icon(food,x+79+(i*2-n+1)*20,y+67,2)
	elif hot:
		for j in 3:
			for k in 5: box(x+48+j*28+(k+pulse)%2*4,y+56+k*4,4,4,GOLD)
	else:
		for j in 2:
			for k in 4: box(x+34+j*14+k*4,y+72-k*4,5,4,"675677")
