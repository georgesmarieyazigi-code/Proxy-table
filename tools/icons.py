# makes the app icons and the link-preview image (assets/) — run once: python3 tools/icons.py
from PIL import Image, ImageDraw, ImageFont
BG, GOLD, CREAM, FELT = (11, 18, 16), (201, 162, 39), (236, 230, 212), (24, 52, 40)
SERIF = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
SANS = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
def cards(d, cx, cy, h):
    w = int(h * 0.72)
    for ang, dx, col in ((-16, -0.2, FELT), (16, 0.2, FELT), (0, 0, None)):
        card = Image.new('RGBA', (w + 8, h + 8), (0, 0, 0, 0)); cd = ImageDraw.Draw(card)
        cd.rounded_rectangle([4, 4, w + 4, h + 4], radius=int(h * 0.07), fill=CREAM if col is None else col, outline=GOLD, width=max(3, h // 40))
        if col is None:
            f = ImageFont.truetype(SERIF, int(h * 0.34)); t = 'PT'; bb = cd.textbbox((0, 0), t, font=f)
            cd.text(((w + 8 - (bb[2] - bb[0])) / 2 - bb[0], (h + 8 - (bb[3] - bb[1])) / 2 - bb[1]), t, font=f, fill=BG)
        card = card.rotate(ang, resample=Image.BICUBIC, expand=True)
        d.paste(card, (int(cx + dx * h - card.width / 2), int(cy - card.height / 2)), card)
for size in (192, 512):
    im = Image.new('RGBA', (size, size), BG + (255,)); cards(im, size / 2, size / 2, int(size * 0.56)); im.convert('RGB').save(f'assets/icon-{size}.png')
im = Image.new('RGBA', (180, 180), BG + (255,)); cards(im, 90, 90, 100); im.convert('RGB').save('assets/apple-touch-icon.png')
og = Image.new('RGBA', (1200, 630), BG + (255,)); d = ImageDraw.Draw(og)
for y in range(630): d.line([(0, y), (1200, y)], fill=(11 + y // 40, 18 + y // 25, 16 + y // 35))
cards(og, 1035, 320, 260)
d.text((80, 190), 'Proxy Table', font=ImageFont.truetype(SERIF, 92), fill=GOLD)
d.text((84, 312), 'Playtest Commander decks with friends', font=ImageFont.truetype(SANS, 34), fill=CREAM)
d.text((84, 358), 'before you buy the cards — in your browser.', font=ImageFont.truetype(SANS, 34), fill=CREAM)
d.text((84, 470), 'Bots · real card art · rules engine', font=ImageFont.truetype(SANS, 30), fill=(170, 190, 175))
og.convert('RGB').save('assets/og.png', optimize=True)
print('ok')
