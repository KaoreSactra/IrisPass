"""Gera os ícones do app e da extensão: fechadura dentro de um anel (íris)."""
from PIL import Image, ImageDraw

S = 1024
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle((32, 32, S - 32, S - 32), radius=220, fill=(24, 26, 31, 255))
d.ellipse((182, 182, S - 182, S - 182), outline=(183, 154, 217, 255), width=72)
d.ellipse((422, 340, 602, 520), fill=(230, 231, 234, 255))
d.polygon([(476, 480), (548, 480), (586, 690), (438, 690)], fill=(230, 231, 234, 255))

def size(n):
    return img.resize((n, n), Image.LANCZOS)

img.save('build/icon.ico', sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])
size(64).save('resources/tray.png')
for n in (16, 32, 48, 128):
    size(n).save(f'extension/public/icons/{n}.png')
