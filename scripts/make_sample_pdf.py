"""Generate a two-page sample PDF used by the E2E conversion test.

Layout mirrors a typical report: big title, section headings, multi-line
paragraphs, hyphenated word across a line break, glyph bullets, nested
bullet, numbered list and a bare page-number footer.
"""
import os

from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

FONT_DIR = "/usr/share/fonts/truetype/dejavu"
REG = os.path.join(FONT_DIR, "DejaVuSans.ttf")
BOLD = os.path.join(FONT_DIR, "DejaVuSans-Bold.ttf")

pdfmetrics.registerFont(TTFont("DV", REG))
pdfmetrics.registerFont(TTFont("DVB", BOLD))

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sample.pdf")

W, H = A4
c = canvas.Canvas(OUT, pagesize=A4)

body, body_lead, small = 11, 15.5, 9

def body_line(x, y, text, font="DV", size=body):
    c.setFont(font, size)
    c.drawString(x, y, text)
    return y - body_lead

# ---------------- page 1 ----------------
c.setFont("DVB", 22)
c.drawString(56, 770, "Quarterly Report Sample")

c.setFont("DVB", 15)
c.drawString(56, 732, "1. Overview")

y = 706
for line in [
    "This sample document was produced to verify the PDF to Markdown",
    "conversion pipeline. It contains paragraphs, headings, lists and a",
    "deliberate hyphenation so every heuristic can be checked.",
]:
    y = body_line(56, y, line)

y -= 12  # paragraph gap (bigger vertical space)
for line in [
    "A second paragraph starts after a larger vertical gap and must be",
    "kept separate from the first one in the resulting Markdown.",
]:
    y = body_line(56, y, line)

y -= 16
y = body_line(56, y, "\u2022 Alpha feature")
y = body_line(56, y, "\u2022 Beta feature")
# nested bullet: same line rhythm, larger x indent
c.setFont("DV", body)
c.drawString(74, y, "\u2022 Gamma nested")
y -= body_lead

y -= 10
y = body_line(56, y, "1. Prepare the data")
y = body_line(56, y, "2. Run the pipeline")

c.setFont("DV", small)
c.drawCentredString(W / 2, 30, "1")
c.showPage()

# ---------------- page 2 ----------------
c.setFont("DVB", 15)
c.drawString(56, 770, "2. Results")

y = 744
for line in [
    "The conversion pipeline handles long words that were split by the",
    "renderer: conver-",
]:
    y = body_line(56, y, line)
# continuation of the hyphenated word on the next line (same leading)
c.setFont("DV", body)
c.drawString(56, y, "sion cleanly across the page break.")
y -= body_lead

y -= 14  # paragraph gap before the last block
y = body_line(56, y, "Everything on this page uses the regular body font size, so the")
y = body_line(56, y, "converter should not invent any headings here.")

c.setFont("DV", small)
c.drawCentredString(W / 2, 30, "2")
c.showPage()

c.save()
print("wrote", OUT)
