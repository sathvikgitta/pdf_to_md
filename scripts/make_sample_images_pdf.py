"""Sample PDF that mixes text with raster images, used to verify that the
converter EXCLUDES images from the Markdown output while counting them.
"""
import io
import os

from PIL import Image
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

FONT_DIR = "/usr/share/fonts/truetype/dejavu"
pdfmetrics.registerFont(TTFont("DV", os.path.join(FONT_DIR, "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("DVB", os.path.join(FONT_DIR, "DejaVuSans-Bold.ttf")))

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sample_images.pdf")

# build two small PNG images in memory
img1 = Image.new("RGB", (120, 80), (79, 70, 229))
buf1 = io.BytesIO()
img1.save(buf1, format="PNG")

img2 = Image.new("RGB", (160, 90), (22, 163, 74))
buf2 = io.BytesIO()
img2.save(buf2, format="PNG")

W, H = A4
c = canvas.Canvas(OUT, pagesize=A4)

c.setFont("DVB", 20)
c.drawString(56, 780, "Image Exclusion Test")

c.setFont("DV", 11)
c.drawString(56, 752, "Text before the first image. Images must not appear in the Markdown.")

c.drawImage(ImageReader(buf1), 56, 640, width=240, height=160)
c.drawImage(ImageReader(buf2), 320, 640, width=220, height=124)

c.drawString(56, 610, "Text between images.")

c.drawImage(ImageReader(buf1), 56, 470, width=180, height=120)

c.drawString(56, 440, "Text after the last image ends the document.")

c.showPage()
c.save()
print("wrote", OUT)
