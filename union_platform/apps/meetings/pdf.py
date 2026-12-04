import io
from pathlib import Path
import arabic_reshaper
from bidi.algorithm import get_display
from django.conf import settings
from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _shape_ar(text: str) -> str:
    if not text:
        return ""
    reshaped = arabic_reshaper.reshape(str(text))
    return get_display(reshaped)


def _register_arabic_font() -> str:
    font_candidates = [
        Path(settings.BASE_DIR) / "assets" / "fonts" / "Cairo-Regular.ttf",
        Path(settings.BASE_DIR) / "assets" / "fonts" / "Amiri-Regular.ttf",
        Path("C:/Windows/Fonts/tahoma.ttf"),
        Path("C:/Windows/Fonts/arial.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    ]
    for path in font_candidates:
        if path.exists():
            font_name = "UnionArabicFont"
            if font_name not in pdfmetrics.getRegisteredFontNames():
                pdfmetrics.registerFont(TTFont(font_name, str(path)))
            return font_name
    return "Helvetica"


def generate_minutes_pdf(meeting, minutes, attendance_records) -> bytes:
    """Generate an Arabic-capable RTL PDF for meeting minutes."""
    buffer = io.BytesIO()
    font_name = _register_arabic_font()

    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=36,
        leftMargin=36,
        topMargin=36,
        bottomMargin=36,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ArabicTitle",
        parent=styles["Heading1"],
        fontName=font_name,
        fontSize=16,
        alignment=TA_RIGHT,
        textColor=colors.HexColor("#6a38bc"),
        spaceAfter=10,
    )
    heading_style = ParagraphStyle(
        "ArabicHeading",
        parent=styles["Heading2"],
        fontName=font_name,
        fontSize=12,
        alignment=TA_RIGHT,
        textColor=colors.HexColor("#086ed2"),
        spaceBefore=10,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "ArabicBody",
        parent=styles["Normal"],
        fontName=font_name,
        fontSize=10,
        leading=16,
        alignment=TA_RIGHT,
    )

    story = []
    story.append(Paragraph(_shape_ar("اتحاد الطلاب — محضر اجتماع رسمي"), title_style))
    story.append(Paragraph(_shape_ar(f"عنوان الاجتماع: {meeting.title}"), body_style))
    team_label = meeting.team.name if meeting.team else "اجتماع عام / قيادات"
    story.append(Paragraph(_shape_ar(f"التيم: {team_label} | التاريخ: {meeting.date} | الوقت: {meeting.start_time}"), body_style))
    if meeting.location:
        story.append(Paragraph(_shape_ar(f"المكان / الرابط: {meeting.location}"), body_style))
    story.append(Spacer(1, 10))

    # Attendance section
    story.append(Paragraph(_shape_ar("الحضور والغياب"), heading_style))
    if attendance_records:
        att_rows = [[_shape_ar("العضو"), _shape_ar("الحالة"), _shape_ar("ملاحظة")]]
        for rec in attendance_records:
            att_rows.append([
                _shape_ar(rec.user.full_name),
                _shape_ar(rec.get_status_display()),
                _shape_ar(rec.excuse_reason or "-"),
            ])
        table = Table(att_rows, colWidths=[180, 120, 200])
        table.setStyle(TableStyle([
            ("FONTNAME", (0, 0), (-1, -1), font_name),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#6a38bc")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
            ("ALIGN", (0, 0), (-1, -1), "RIGHT"),
        ]))
        story.append(table)
    else:
        story.append(Paragraph(_shape_ar("لم يتم تسجيل حضور بعد."), body_style))

    # Agenda
    story.append(Paragraph(_shape_ar("جدول الأعمال"), heading_style))
    for idx, item in enumerate(minutes.agenda or [], start=1):
        story.append(Paragraph(_shape_ar(f"{idx}. {item}"), body_style))
    if not minutes.agenda:
        story.append(Paragraph(_shape_ar("لا يوجد بنود مسجلة."), body_style))

    # Discussion
    story.append(Paragraph(_shape_ar("ملخص النقاش"), heading_style))
    story.append(Paragraph(_shape_ar(minutes.discussion or "لا يوجد."), body_style))

    # Decisions
    story.append(Paragraph(_shape_ar("القرارات"), heading_style))
    for idx, dec in enumerate(minutes.decisions or [], start=1):
        story.append(Paragraph(_shape_ar(f"{idx}. {dec}"), body_style))
    if not minutes.decisions:
        story.append(Paragraph(_shape_ar("لا توجد قرارات."), body_style))

    # Action items
    story.append(Paragraph(_shape_ar("التكليفات"), heading_style))
    if minutes.action_items:
        ai_rows = [[_shape_ar("المهمة"), _shape_ar("المسؤول"), _shape_ar("الموعد")]]
        for ai in minutes.action_items:
            if isinstance(ai, dict):
                ai_rows.append([
                    _shape_ar(ai.get("task", "")),
                    _shape_ar(ai.get("owner_name", ai.get("owner", ""))),
                    _shape_ar(ai.get("due_date", "")),
                ])
        ai_table = Table(ai_rows, colWidths=[240, 140, 120])
        ai_table.setStyle(TableStyle([
            ("FONTNAME", (0, 0), (-1, -1), font_name),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#086ed2")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
            ("ALIGN", (0, 0), (-1, -1), "RIGHT"),
        ]))
        story.append(ai_table)
    else:
        story.append(Paragraph(_shape_ar("لا توجد تكليفات."), body_style))

    story.append(Spacer(1, 14))
    story.append(Paragraph(_shape_ar(f"كاتب المحضر: {minutes.written_by.full_name} | الحالة: {minutes.get_status_display()}"), body_style))

    doc.build(story)
    return buffer.getvalue()
