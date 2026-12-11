import cairocffi as cairo, math, os, sys
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
def rrect(c, x, y, w, h, r):
    c.new_sub_path(); c.arc(x+w-r, y+r, r, -math.pi/2, 0); c.arc(x+w-r, y+h-r, r, 0, math.pi/2); c.arc(x+r, y+h-r, r, math.pi/2, math.pi); c.arc(x+r, y+r, r, math.pi, 3*math.pi/2); c.close_path()
def glyph(c, s, cx, cy, white=False):
    # تقويم: جسم + حلقتان + شبكة 3x2 مع خلية مميزة + جرس صغير
    w = s*0.56; h = s*0.50; x = cx-w/2; y = cy-h/2+s*0.03
    c.set_source_rgba(1,1,1,1)
    rrect(c, x, y, w, h, s*0.07); c.fill()
    if not white:
        c.set_source_rgb(0x99/255, 0xf6/255, 0xe4/255); rrect(c, x, y, w, h*0.26, s*0.07); c.fill(); c.rectangle(x, y+h*0.13, w, h*0.13); c.fill()
    else:
        c.set_operator(cairo.OPERATOR_CLEAR); c.rectangle(x+s*0.035, y+h*0.30, w-s*0.07, h-h*0.30-s*0.035); c.fill(); c.set_operator(cairo.OPERATOR_OVER); c.set_source_rgba(1,1,1,1)
    for i in (0.3, 0.7):
        rrect(c, x+w*i-s*0.025, y-s*0.06, s*0.05, s*0.12, s*0.025); c.set_source_rgba(1,1,1,1) if white else c.set_source_rgb(0x0f/255,0x4c/255,0x45/255); c.fill()
    gx, gy, gw, gh = x+w*0.12, y+h*0.38, w*0.76, h*0.52
    cw, ch = gw/3, gh/2
    for r in range(2):
        for q in range(3):
            hi = (r == 0 and q == 1)
            if white: c.set_source_rgba(1,1,1,1)
            else: c.set_source_rgb(0x0f/255,0x76/255,0x6e/255) if hi else c.set_source_rgb(0xcb/255,0xd5/255,0xe1/255)
            rrect(c, gx+q*cw+cw*0.12, gy+r*ch+ch*0.14, cw*0.76, ch*0.72, s*0.018); c.fill()
def icon(size, path, pad=0.0, round_=False, bg=True):
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size); c = cairo.Context(surf)
    if bg:
        g = cairo.LinearGradient(0, 0, size, size); g.add_color_stop_rgb(0, 0x14/255, 0xb8/255, 0xa6/255); g.add_color_stop_rgb(0.55, 0x0f/255, 0x76/255, 0x6e/255); g.add_color_stop_rgb(1, 0x1e/255, 0x3a/255, 0x8a/255)
        c.set_source(g)
        if round_: c.arc(size/2, size/2, size/2, 0, 2*math.pi); c.fill()
        elif pad == 0: rrect(c, 0, 0, size, size, size*0.22); c.fill()
        else: c.rectangle(0, 0, size, size); c.fill()
    s = size*(1-2*pad)
    glyph(c, s, size/2, size/2)
    surf.write_to_png(path)
def mono(size, path):
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size); c = cairo.Context(surf)
    glyph(c, size*1.25, size/2, size/2, white=True); surf.write_to_png(path)
def fg(size, path):
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size); c = cairo.Context(surf)
    glyph(c, size*0.62, size/2, size/2); surf.write_to_png(path)
icon(192, f'{OUT}/icon-192.png'); icon(512, f'{OUT}/icon-512.png'); icon(180, f'{OUT}/icon-180.png', pad=0.0)
icon(512, f'{OUT}/icon-maskable.png', pad=0.12)
if len(sys.argv) > 2:
    res = sys.argv[2]
    for d, n in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
        os.makedirs(f'{res}/mipmap-{d}', exist_ok=True)
        icon(n, f'{res}/mipmap-{d}/ic_launcher.png'); icon(n, f'{res}/mipmap-{d}/ic_launcher_round.png', round_=True)
        fg(int(n*108/48), f'{res}/mipmap-{d}/ic_launcher_foreground.png')
    for d, n in [('mdpi', 24), ('hdpi', 36), ('xhdpi', 48), ('xxhdpi', 72), ('xxxhdpi', 96)]:
        os.makedirs(f'{res}/drawable-{d}', exist_ok=True); mono(n, f'{res}/drawable-{d}/ic_stat_ssp.png')
    sizes = {'land-hdpi': (800, 480), 'land-mdpi': (480, 320), 'land-xhdpi': (1280, 720), 'land-xxhdpi': (1600, 960), 'land-xxxhdpi': (1920, 1280),
             'port-hdpi': (480, 800), 'port-mdpi': (320, 480), 'port-xhdpi': (720, 1280), 'port-xxhdpi': (960, 1600), 'port-xxxhdpi': (1280, 1920), '': (480, 320)}
    for k, (w, h) in sizes.items():
        d = f'{res}/drawable-{k}' if k else f'{res}/drawable'
        os.makedirs(d, exist_ok=True)
        surf = cairo.ImageSurface(cairo.FORMAT_RGB24, w, h); c = cairo.Context(surf)
        g = cairo.LinearGradient(0, 0, w, h); g.add_color_stop_rgb(0, 0x14/255, 0xb8/255, 0xa6/255); g.add_color_stop_rgb(0.55, 0x0f/255, 0x76/255, 0x6e/255); g.add_color_stop_rgb(1, 0x1e/255, 0x3a/255, 0x8a/255)
        c.set_source(g); c.paint()
        s = min(w, h) * 0.42
        glyph(c, s, w/2, h/2)
        surf.write_to_png(f'{d}/splash.png')
