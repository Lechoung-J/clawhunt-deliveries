# Layout prototype only. The numbers below are static samples from the data sheets.
extends "res://ui/deck.gd"
var kitchen: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/ovens.json"))
var pantry: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/pantry.json"))
var table: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/arrivals.json"))
var peak: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/peak.json"))
var preview := 1
var tip := "起始工程 · T 浏览到店表，H 查看说明。经营操作为待开发占位。"

func _ready() -> void:
	build()

func _process(delta:float) -> void:
	animate(delta)

func perform(key:String) -> void:
	if key == "R":
		preview = 1
		page = ""
		tip = "已返回首屏。T 浏览订单，H 查看说明。"
	elif page == "":
		if key in ["T","H"]: page = key
		else: tip = "按键 %s 已映射，等待接入经营逻辑。" % key
	elif key == "Enter" or key == page: page = ""
	elif page == "T" and key in ["Left","Next"]:
		preview = wrapi(preview+(1 if key=="Next" else -1),1,4)
	_sync_buttons()

func _draw() -> void:
	header(1,0,pantry.opening,pantry.reputation,0)
	box(0,315,1440,53,INK)
	label(30,341,"橱窗预览    /    顾客上限 %d     ·     仅提供布局与导航" % peak.queue_limit,20,GOLD,true)
	for i in 2:
		var x := 28+i*446
		var tint := MINT if i==0 else CORAL
		var spec: Dictionary = kitchen.ovens[i]
		plate(x,432,spec.name,"A" if i==0 else "B",tint)
		machine(x+19,450,tint,false,false,0,spec.capacity)
		label(x+202,471,"整盘 × %d" % spec.capacity,22,PAPER,true)
		label(x+202,519,"尚未接入烤炉",18,FADE)
		for j in 3: ticket(i,j,kitchen.recipes[j].name,"配方预览",true)
	plate(920,492,"原料与现货","仓",GOLD)
	for i in 2:
		icon(i+4,965,468+i*66,3)
		label(1003,469+i*66,"%s   %d" % [pantry.items[i].name,pantry.items[i].initial],20,PAPER)
		button(BUY[i],BUY[i]+"   采购占位")
	for j in 3:
		icon(j,1013+j*150,619,3)
		label(943+j*150,675,kitchen.recipes[j].name,19,FADE,false,140,1)
	strip(tip,"原型",GOLD)
	for i in BARS.size(): button(BARS[i][0],["R   返回","N   客流","T   订单簿","H   帮助","空格   开工","V   快进","→   单步"][i])
	if page == "T":
		modal("原始到店表   /   第 %d 夜" % preview,"左右键切换夜次",GOLD)
		for j in 5: label(291+j*170,278,["步号","耐心","盐可颂","山形吐司","黑麦包"][j],20,FADE,true,155,1)
		for i in 4:
			for j in 5: label(291+j*170,347+i*71,str(int(table.nights[preview-1][i][j])),23,PAPER,true,155,1)
		button("Left","←")
		button("Next","→")
	elif page == "H":
		modal("起始工程","只读参数预览与基础导航",MINT)
		label(304,322,"T 打开订单簿，左右键翻页。Enter 或 Esc 返回，R 回到首页。",22)
		label(304,396,"配方、采购、时间控制等按钮会显示按键名称，尚未改变经营状态。",21)
	if page != "": button("Enter","Enter    返回",GOLD,INK)
