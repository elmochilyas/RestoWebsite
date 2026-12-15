from pathlib import Path

import arabic_reshaper
import qrcode
from bidi.algorithm import get_display
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A6
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "artifacts" / "review-qr-card"
OUT.mkdir(parents=True, exist_ok=True)

REVIEW_URL = "https://g.page/r/CZf5QleeCpadEBM/review"
GREEN = "#82bd42"
YELLOW = "#ffd531"
ORANGE = "#f07b23"
INK = "#202218"
CREAM = "#fff8e7"
WHITE = "#ffffff"
FONT_PATH = Path(r"C:\Windows\Fonts\arial.ttf")
FONT_BOLD_PATH = Path(r"C:\Windows\Fonts\arialbd.ttf")


def arabic(text: str) -> str:
    return get_display(arabic_reshaper.reshape(text))


def pil_font(size: int, bold: bool = False):
    return ImageFont.truetype(str(FONT_BOLD_PATH if bold else FONT_PATH), size)


def report_font(name: str, size: int):
    return pdfmetrics.getFont(name), size


def build_qr():
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=16,
        border=4,
    )
    qr.add_data(REVIEW_URL)
    qr.make(fit=True)
    image = qr.make_image(fill_color=INK, back_color="white").convert("RGB")
    image.save(OUT / "_qr.png", dpi=(300, 300))

    matrix = qr.get_matrix()
    size = len(matrix)
    modules = []
    for y, row in enumerate(matrix):
        for x, dark in enumerate(row):
            if dark:
                modules.append(f"M{x} {y}h1v1h-1z")
    svg = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" shape-rendering="crispEdges">\n'
        '<rect width="100%" height="100%" fill="#ffffff"/>\n'
        f'<path fill="{INK}" d="{" ".join(modules)}"/>\n'
        f'<title>Peri Peri Grill Google review QR code</title>\n'
        '</svg>\n'
    )
    (OUT / "peri-peri-grill-review-qr.svg").write_text(svg, encoding="utf-8")
    return image


def draw_centered(draw, xy, text, font, fill, anchor="mm"):
    draw.text(xy, text, font=font, fill=fill, anchor=anchor)


def build_png_card(qr_image: Image.Image):
    width, height = 1800, 2550
    card = Image.new("RGB", (width, height), CREAM)
    draw = ImageDraw.Draw(card)
    draw.rounded_rectangle((36, 36, width - 36, height - 36), radius=52, outline=GREEN, width=12)
    draw.rectangle((36, 36, width - 36, 390), fill=GREEN)
    draw.text((110, 112), "PERI PERI", font=pil_font(112, True), fill=YELLOW)
    draw.text((116, 246), "GRILL", font=pil_font(68, True), fill=INK)
    draw.rounded_rectangle((1160, 122, 1622, 315), radius=34, fill=YELLOW)
    draw_centered(draw, (1391, 218), "AGADIR BAY", pil_font(45, True), INK)

    draw_centered(draw, (width // 2, 500), "Share your experience", pil_font(82, True), INK)
    draw_centered(draw, (width // 2, 610), "Partagez votre expérience", pil_font(58, True), ORANGE)
    draw_centered(draw, (width // 2, 725), arabic("شاركنا تجربتك"), pil_font(66, True), INK)
    draw_centered(draw, (width // 2, 850), "Scan to leave an honest Google review", pil_font(42), INK)

    qr_size = 980
    qr = qr_image.resize((qr_size, qr_size), Image.Resampling.NEAREST)
    qr_left = (width - qr_size) // 2
    qr_top = 940
    draw.rounded_rectangle((qr_left - 34, qr_top - 34, qr_left + qr_size + 34, qr_top + qr_size + 34), radius=30, fill=WHITE, outline=ORANGE, width=8)
    card.paste(qr, (qr_left, qr_top))

    draw_centered(draw, (width // 2, 2075), "Votre avis sincère nous aide à progresser.", pil_font(43, True), INK)
    draw_centered(draw, (width // 2, 2165), "Your genuine feedback helps us improve.", pil_font(39), INK)
    draw_centered(draw, (width // 2, 2255), arabic("رأيكم الصادق يساعدنا على التطور"), pil_font(42), INK)
    draw_centered(draw, (width // 2, 2390), "Thank you · Merci · شكراً", pil_font(48, True), ORANGE)
    card.save(OUT / "peri-peri-grill-review-card.png", dpi=(300, 300))


def build_pdf():
    pdfmetrics.registerFont(TTFont("Arial", str(FONT_PATH)))
    pdfmetrics.registerFont(TTFont("Arial-Bold", str(FONT_BOLD_PATH)))
    page_w, page_h = A6
    path = OUT / "peri-peri-grill-review-card.pdf"
    canvas = Canvas(str(path), pagesize=A6)
    canvas.setTitle("Peri Peri Grill - Google Review Card")
    canvas.setAuthor("Peri Peri Grill - Agadir Bay")
    canvas.setFillColor(HexColor(CREAM))
    canvas.rect(0, 0, page_w, page_h, fill=1, stroke=0)
    canvas.setFillColor(HexColor(GREEN))
    canvas.roundRect(8, 8, page_w - 16, page_h - 16, 16, fill=0, stroke=1)
    canvas.setFillColor(HexColor(GREEN))
    canvas.roundRect(8, page_h - 112, page_w - 16, 104, 14, fill=1, stroke=0)
    canvas.setFont("Arial-Bold", 30)
    canvas.setFillColor(HexColor(YELLOW))
    canvas.drawString(24, page_h - 54, "PERI PERI")
    canvas.setFont("Arial-Bold", 18)
    canvas.setFillColor(HexColor(INK))
    canvas.drawString(26, page_h - 84, "GRILL")
    canvas.setFont("Arial-Bold", 11)
    canvas.setFillColor(HexColor(INK))
    canvas.drawRightString(page_w - 24, page_h - 39, "AGADIR BAY")

    canvas.setFillColor(HexColor(INK))
    canvas.setFont("Arial-Bold", 21)
    canvas.drawCentredString(page_w / 2, page_h - 126, "Share your experience")
    canvas.setFillColor(HexColor(ORANGE))
    canvas.setFont("Arial-Bold", 14)
    canvas.drawCentredString(page_w / 2, page_h - 144, "Partagez votre expérience")
    canvas.setFillColor(HexColor(INK))
    canvas.setFont("Arial-Bold", 17)
    canvas.drawCentredString(page_w / 2, page_h - 162, arabic("شاركنا تجربتك"))

    qr_path = OUT / "_qr.png"
    qr = Image.open(qr_path)
    qr_crop = qr.crop((0, 0, qr.width, qr.height))
    qr_file = OUT / "_qr-for-pdf.png"
    qr_crop.save(qr_file)
    qr_size = 145
    x = (page_w - qr_size) / 2
    y = 103
    canvas.setFillColor(white)
    canvas.roundRect(x - 8, y - 8, qr_size + 16, qr_size + 16, 10, fill=1, stroke=0)
    canvas.drawImage(ImageReader(str(qr_file)), x, y, qr_size, qr_size, preserveAspectRatio=True, mask="auto")
    canvas.setFillColor(HexColor(INK))
    canvas.setFont("Arial-Bold", 10)
    canvas.drawCentredString(page_w / 2, 85, "Votre avis sincère nous aide à progresser.")
    canvas.setFont("Arial", 9)
    canvas.drawCentredString(page_w / 2, 67, "Your genuine feedback helps us improve.")
    canvas.setFont("Arial", 11)
    canvas.drawCentredString(page_w / 2, 49, arabic("رأيكم الصادق يساعدنا على التطور"))
    canvas.setFillColor(HexColor(ORANGE))
    canvas.setFont("Arial-Bold", 11)
    canvas.drawCentredString(page_w / 2, 29, "Thank you · Merci · شكراً")
    canvas.save()
    qr_file.unlink(missing_ok=True)
    (OUT / "_qr.png").unlink(missing_ok=True)


if __name__ == "__main__":
    qr_image = build_qr()
    build_png_card(qr_image)
    build_pdf()
    print(f"Created review card files in {OUT}")
