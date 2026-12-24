"""Contact sheet of a folder of rendered stills: sheet.py folder out.png columns width"""
import glob, re, sys
from PIL import Image, ImageDraw
num = lambda p: int(re.findall(r"\d+", p.replace("\\", "/").split("/")[-1])[-1])
fs = sorted(glob.glob(sys.argv[1] + "/*.jp*g"), key=num); c = int(sys.argv[3]); W = int(sys.argv[4])
w, h = Image.open(fs[0]).size; H = round(W * h / w); im = Image.new("RGB", (c * (W + 4), -(-len(fs) // c) * (H + 4)), "#444")
for i, f in enumerate(fs):
    a = Image.open(f).convert("RGB").resize((W, H), Image.LANCZOS); ImageDraw.Draw(a).text((4, 4), str(num(f)), fill="red"); im.paste(a, ((i % c) * (W + 4), i // c * (H + 4)))
im.save(sys.argv[2])
