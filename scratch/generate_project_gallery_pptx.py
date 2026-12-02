import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

PROJECT_DIR = r"c:\Users\Lenovo\OneDrive\Desktop\ALL MY PROJECTS\ParkShark"
PPTX_PATH = os.path.join(PROJECT_DIR, "ParkShark_Project_Presentation.pptx")

SWO_LOGO = os.path.join(PROJECT_DIR, "scratch", "assets", "swo_logo.png")
VIT_LOGO = os.path.join(PROJECT_DIR, "scratch", "assets", "vit_bhopal_logo.png")
PARKSHARK_ICON = os.path.join(
    PROJECT_DIR, "AEl0wwzRqWIYWHjt-grok-workspace", "public", "parkshark-icon.png"
)
ARCH_DIAGRAM = os.path.join(PROJECT_DIR, "scratch", "assets", "arch_diagram.png")
WORKFLOW_DIAGRAM = os.path.join(PROJECT_DIR, "scratch", "assets", "workflow_diagram.png")

SHOT_LOGIN = os.path.join(PROJECT_DIR, "scratch", "assets", "screenshots", "shot_login.png")
SHOT_CAMPUS = os.path.join(PROJECT_DIR, "scratch", "assets", "screenshots", "shot_campus_3d.png")
SHOT_NAV = os.path.join(PROJECT_DIR, "scratch", "assets", "screenshots", "shot_navigation.png")
SHOT_LOCK = os.path.join(PROJECT_DIR, "scratch", "assets", "screenshots", "shot_lock.png")
SHOT_ADMIN = os.path.join(PROJECT_DIR, "scratch", "assets", "screenshots", "shot_admin.png")
SHOT_QRCODES = os.path.join(PROJECT_DIR, "scratch", "assets", "screenshots", "shot_qrcodes.png")

# Theme Colors
BG_DARK = RGBColor(8, 18, 38)          # #081226
HEADER_BG = RGBColor(14, 10, 39)       # #0E0A27 (matches cropped logos seamlessly)
CARD_BG = RGBColor(15, 30, 58)         # #0F1E3A
CARD_ALT = RGBColor(19, 39, 74)        # #13274A
CARD_BORDER = RGBColor(38, 68, 114)    # #264472
CYAN = RGBColor(0, 194, 203)           # #00C2CB
SKY = RGBColor(56, 189, 248)           # #38BDF8
EMERALD = RGBColor(16, 185, 129)       # #10B981
AMBER = RGBColor(245, 158, 11)         # #F59E0B
ROSE = RGBColor(244, 63, 94)           # #F43F5E
PURPLE = RGBColor(168, 85, 247)        # #A855F7
WHITE = RGBColor(255, 255, 255)
SLATE = RGBColor(203, 213, 225)        # #CBD5E1
MUTED = RGBColor(148, 163, 184)        # #94A3B8

FONT = "Segoe UI"


def add_rect(slide, x, y, w, h, fill_rgb, border_rgb=None, border_pt=1.0, rounded=False):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    shp = slide.shapes.add_shape(shape_type, Inches(x), Inches(y), Inches(w), Inches(h))
    if rounded:
        try:
            shp.adjustments[0] = 0.04
        except Exception:
            pass
    shp.fill.solid()
    shp.fill.fore_color.rgb = fill_rgb
    if border_rgb is not None:
        shp.line.color.rgb = border_rgb
        shp.line.width = Pt(border_pt)
    else:
        shp.line.fill.background()
    return shp


def add_text(
    slide,
    x,
    y,
    w,
    h,
    text,
    size=12,
    bold=False,
    color=WHITE,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    font_name=FONT,
):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = valign
    tf.margin_left = Inches(0.04)
    tf.margin_right = Inches(0.04)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    p = tf.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    run.font.name = font_name
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color
    return tb


def add_bullets(
    slide,
    x,
    y,
    w,
    h,
    items,
    size=11.5,
    space_after=6,
    bullet_color=CYAN,
):
    """items: list of (bold_prefix, rest_text) or plain strings."""
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.04)
    tf.margin_right = Inches(0.04)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)

    for idx, item in enumerate(items):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(space_after)
        p.line_spacing = 1.15

        r_bul = p.add_run()
        r_bul.text = "▸ "
        r_bul.font.name = FONT
        r_bul.font.size = Pt(size)
        r_bul.font.bold = True
        r_bul.font.color.rgb = bullet_color

        if isinstance(item, tuple):
            prefix, rest = item
            r1 = p.add_run()
            r1.text = prefix + " "
            r1.font.name = FONT
            r1.font.size = Pt(size)
            r1.font.bold = True
            r1.font.color.rgb = WHITE

            r2 = p.add_run()
            r2.text = rest
            r2.font.name = FONT
            r2.font.size = Pt(size)
            r2.font.color.rgb = SLATE
        else:
            r1 = p.add_run()
            r1.text = item
            r1.font.name = FONT
            r1.font.size = Pt(size)
            r1.font.color.rgb = SLATE
    return tb


def add_chrome(slide, slide_num, slide_tag="", slide_title=""):
    """Mandatory consistent header on every slide + clean footer + optional section title."""
    # Canvas background
    add_rect(slide, 0, 0, 13.333, 7.5, BG_DARK)

    # Mandatory Header Band (#0E0A27 matching both logos)
    add_rect(slide, 0, 0, 13.333, 0.82, HEADER_BG)
    add_rect(slide, 0, 0.82, 13.333, 0.03, CYAN)

    # Top-Left: Student Welfare Office Logo (310x108 -> aspect ~2.87)
    slide.shapes.add_picture(SWO_LOGO, Inches(0.32), Inches(0.09), height=Inches(0.64))

    # Top-Centre: "The Project Gallery"
    add_text(
        slide,
        3.6,
        0.08,
        6.133,
        0.66,
        "The Project Gallery",
        size=19,
        bold=True,
        color=WHITE,
        align=PP_ALIGN.CENTER,
        valign=MSO_ANCHOR.MIDDLE,
    )

    # Top-Right: VIT Bhopal University Logo (297x130 -> aspect ~2.28)
    vit_h = 0.66
    vit_w = vit_h * (297.0 / 130.0)
    slide.shapes.add_picture(
        VIT_LOGO, Inches(13.333 - 0.32 - vit_w), Inches(0.08), height=Inches(vit_h)
    )

    # Slide Title & Tag (slides 2..7)
    if slide_title:
        add_text(slide, 0.55, 0.96, 12.2, 0.25, slide_tag.upper(), size=10, bold=True, color=CYAN)
        add_text(slide, 0.55, 1.18, 12.2, 0.44, slide_title, size=22, bold=True, color=WHITE)

    # Subtle Consistent Footer
    add_rect(slide, 0, 7.16, 13.333, 0.34, RGBColor(6, 14, 30))
    add_text(
        slide,
        0.55,
        7.19,
        8.5,
        0.26,
        "ParkShark — Smart Bicycle Parking & 3D Campus Navigation  |  VIT Bhopal University",
        size=9,
        color=MUTED,
        valign=MSO_ANCHOR.MIDDLE,
    )
    add_text(
        slide,
        11.2,
        7.19,
        1.58,
        0.26,
        f"Slide {slide_num} / 7",
        size=9.5,
        bold=True,
        color=CYAN,
        align=PP_ALIGN.RIGHT,
        valign=MSO_ANCHOR.MIDDLE,
    )


def build_slide_1(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_chrome(slide, 1)

    # Left decorative accent strip
    add_rect(slide, 0.55, 1.28, 12.23, 3.35, CARD_BG, CARD_BORDER, 1.5, rounded=True)
    add_rect(slide, 0.55, 1.28, 0.10, 3.35, CYAN)

    # ParkShark Logo badge on Left inside hero card
    slide.shapes.add_picture(PARKSHARK_ICON, Inches(0.95), Inches(1.62), width=Inches(2.35), height=Inches(2.35))

    # Project Title & Tagline
    add_text(slide, 3.60, 1.50, 8.8, 0.30, "SOFTWARE PROJECT PRESENTATION", size=11, bold=True, color=CYAN)
    add_text(slide, 3.60, 1.82, 8.8, 0.72, "ParkShark", size=44, bold=True, color=WHITE)
    add_text(
        slide,
        3.60,
        2.58,
        8.8,
        0.75,
        "Smart Campus Bicycle Parking Management & 3D Digital Twin Navigation Platform for VIT Bhopal University",
        size=16,
        bold=False,
        color=SLATE,
    )

    # Capability Pills
    pills = [
        ("3D Digital Twin (1:1 Scale)", SKY),
        ("Cryptographic QR Locking", EMERALD),
        ("Sub-100ms Cloud Sync", AMBER),
        ("1,000+ Student Whitelist", PURPLE),
    ]
    px = 3.60
    for txt, col in pills:
        pw = 2.08
        add_rect(slide, px, 3.58, pw, 0.44, CARD_ALT, col, 1.2, rounded=True)
        add_text(slide, px, 3.58, pw, 0.44, txt, size=9.5, bold=True, color=WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        px += pw + 0.16

    # Bottom Metadata Row (4 clean cards covering every Slide 1 requirement)
    cards = [
        ("PRESENTATION MODE", "SOLO Presentation", "Individual Project Developer & Presenter", SKY),
        ("MEMBER NAME", "Tanishka Sahu", "Full-Stack & 3D Graphics Architect", CYAN),
        ("REGISTRATION NO.", "25BCE10056", "VIT Bhopal University Student ID", EMERALD),
        ("DEPARTMENT & CATEGORY", "B.Tech CSE (Core)", "Category: Software", AMBER),
    ]
    cw = 2.91
    gap = 0.20
    cx = 0.55
    for label, main_val, sub_val, col in cards:
        add_rect(slide, cx, 4.92, cw, 1.85, CARD_BG, CARD_BORDER, 1.2, rounded=True)
        add_rect(slide, cx, 4.92, cw, 0.08, col)
        add_text(slide, cx + 0.18, 5.14, cw - 0.36, 0.25, label, size=9.5, bold=True, color=col)
        add_text(slide, cx + 0.18, 5.46, cw - 0.36, 0.55, main_val, size=17, bold=True, color=WHITE)
        add_text(slide, cx + 0.18, 6.08, cw - 0.36, 0.45, sub_val, size=10.5, color=MUTED)
        cx += cw + gap


def build_slide_2(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_chrome(slide, 2, "Problem Statement & Proposed Idea", "Solving Last-Mile Bicycle Parking Bottlenecks at VIT Bhopal")

    # Left: Problem Definition & 4 Gap Cards
    add_rect(slide, 0.55, 1.72, 7.25, 1.25, CARD_BG, SKY, 1.2, rounded=True)
    add_text(slide, 0.78, 1.84, 6.8, 0.26, "THE PROBLEM AT VIT BHOPAL UNIVERSITY", size=11, bold=True, color=SKY)
    add_text(
        slide,
        0.78,
        2.12,
        6.8,
        0.78,
        "Across our 250+ acre campus, thousands of students cycle daily between hostels and Academic Blocks (AB 1, AB 2, AB 3). During the 8:30 AM lecture rush, unorganized cycle racks cause delays, walkway hazards, and misplacement.",
        size=11.5,
        color=SLATE,
    )

    gaps = [
        ("1. Blind Rack Hunting", "Students waste 10-15 mins circling full blocks looking for open slots before class.", ROSE),
        ("2. Walkway & Exit Hazards", "Overflow cycles parked haphazardly block ramps, pathways, and fire escape routes.", AMBER),
        ("3. Theft & Lost Locations", "Standard padlocks lack ownership audit trails; students forget where bikes were parked.", PURPLE),
        ("4. Zero Admin Visibility", "Security teams lack real-time rack occupancy metrics, fault reports, or overstay logs.", SKY),
    ]
    for i, (gt, gd, gc) in enumerate(gaps):
        col_idx = i % 2
        row_idx = i // 2
        gx = 0.55 + col_idx * 3.70
        gy = 3.16 + row_idx * 1.85
        add_rect(slide, gx, gy, 3.55, 1.68, CARD_BG, CARD_BORDER, 1.2, rounded=True)
        add_rect(slide, gx, gy, 0.08, 1.68, gc)
        add_text(slide, gx + 0.22, gy + 0.18, 3.15, 0.30, gt, size=13, bold=True, color=gc)
        add_text(slide, gx + 0.22, gy + 0.54, 3.15, 1.00, gd, size=11, color=SLATE)

    # Right: Proposed Idea + Target Audience
    add_rect(slide, 8.05, 1.72, 4.73, 2.55, CARD_BG, EMERALD, 1.5, rounded=True)
    add_text(slide, 8.28, 1.88, 4.3, 0.28, "PROPOSED IDEA & CONCEPT", size=11.5, bold=True, color=EMERALD)
    add_bullets(
        slide,
        8.28,
        2.22,
        4.3,
        1.95,
        [
            ("3D Campus Digital Twin:", "Interactive 1:1 WebGL model of AB 1, AB 2, AB 3 & 150 stands with live slot availability."),
            ("Station-Bound QR Locking:", "Scan cryptographic stand QR placards and lock with a salted 4-digit PIN—zero bike batteries needed."),
            ("Guided Navigation:", "Turn-by-turn ground path ribbon directs students straight to the nearest vacant rack."),
        ],
        size=11,
        space_after=7,
        bullet_color=EMERALD,
    )

    add_rect(slide, 8.05, 4.46, 4.73, 2.24, CARD_BG, CYAN, 1.5, rounded=True)
    add_text(slide, 8.28, 4.62, 4.3, 0.28, "TARGET AUDIENCE & INTENDED USERS", size=11.5, bold=True, color=CYAN)
    add_bullets(
        slide,
        8.28,
        4.96,
        4.3,
        1.65,
        [
            ("15,000+ Campus Students:", "Daily commuters checking live racks, locking cycles, and receiving 10-min expiry alerts."),
            ("Campus Security & Staff:", "Monitoring 3D heatmaps, force-releasing abandoned bikes, and resolving tickets."),
            ("University Transport Admin:", "Data-driven planning for new racks at high-demand blocks."),
        ],
        size=10.8,
        space_after=6,
        bullet_color=CYAN,
    )


def build_slide_3(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_chrome(slide, 3, "Proposed Solution & Key Features", "End-to-End Smart Parking Experience & Unique Value")

    # Top: 6-step Workflow Diagram
    add_rect(slide, 0.55, 1.68, 12.23, 2.28, CARD_BG, CARD_BORDER, 1.2, rounded=True)
    add_text(slide, 0.78, 1.76, 11.8, 0.24, "6-STEP END-TO-END SMART PARKING WORKFLOW", size=10, bold=True, color=CYAN)
    slide.shapes.add_picture(WORKFLOW_DIAGRAM, Inches(0.75), Inches(2.03), width=Inches(11.83))

    # Bottom Row: 3 Columns (Core Features, USPs, Real-World Applications)
    # Col 1: Core Features
    add_rect(slide, 0.55, 4.12, 4.55, 2.82, CARD_BG, SKY, 1.2, rounded=True)
    add_text(slide, 0.75, 4.24, 4.15, 0.28, "CORE FEATURES & FUNCTIONALITY", size=11.5, bold=True, color=SKY)
    add_bullets(
        slide,
        0.75,
        4.58,
        4.15,
        2.28,
        [
            ("Live 3D Rack Telemetry:", "Color-coded status across 150 stands (Green: Free, Red: Locked, Amber: Maintenance)."),
            ("3D Waypoint Pathfinding:", "Shortest path calculation + walking pace ETA & < 2m arrival check-in."),
            ("QR + PIN Vault:", "Signed QR scan, live countdown timer & 10-min expiry warnings."),
            ("Role-Gated Admin Suite:", "3D occupancy heatmap, force-release, CSV whitelist & QR placard printer."),
        ],
        size=10.3,
        space_after=5,
        bullet_color=SKY,
    )

    # Col 2: Unique Selling Points (USPs)
    add_rect(slide, 5.28, 4.12, 3.85, 2.82, CARD_BG, EMERALD, 1.2, rounded=True)
    add_text(slide, 5.48, 4.24, 3.45, 0.28, "UNIQUE SELLING POINTS (USPs)", size=11.5, bold=True, color=EMERALD)
    add_bullets(
        slide,
        5.48,
        4.58,
        3.45,
        2.28,
        [
            ("Zero Bike Hardware Cost:", "Cryptographic stand-side QR eliminates fragile GPS/battery locks on cycles."),
            ("Race-Condition Safe:", "Firestore runTransaction() blocks millisecond double-bookings."),
            ("60 FPS Mobile Optimization:", "Low-Graphics toggle + PWA offline support for dead Wi-Fi zones."),
            ("Built-In Grievance Loop:", "In-app fault ticketing links students directly to facility staff."),
        ],
        size=10.3,
        space_after=5,
        bullet_color=EMERALD,
    )

    # Col 3: Real-World Applications
    add_rect(slide, 9.31, 4.12, 3.47, 2.82, CARD_BG, AMBER, 1.2, rounded=True)
    add_text(slide, 9.51, 4.24, 3.10, 0.28, "REAL-WORLD APPLICATIONS", size=11.5, bold=True, color=AMBER)
    add_bullets(
        slide,
        9.51,
        4.58,
        3.10,
        2.28,
        [
            ("University Campuses:", "Deployable across VIT, IITs, NITs, and large residential colleges."),
            ("Corporate IT Tech Parks:", "Last-mile micro-mobility across Infosys, TCS, & SEZ campuses."),
            ("Metro & Transit Hubs:", "Organized cycle feeder parking at railway and metro stations."),
            ("Smart Township Zones:", "Community dock networks with zero abandoned-cycle clutter."),
        ],
        size=10.3,
        space_after=5,
        bullet_color=AMBER,
    )


def build_slide_4(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_chrome(slide, 4, "Technical Approach & Implementation", "System Architecture, Tech Stack & Security Engineering")

    # Left: System Architecture Diagram
    add_rect(slide, 0.55, 1.72, 7.35, 4.65, CARD_BG, CARD_BORDER, 1.5, rounded=True)
    add_text(slide, 0.78, 1.82, 6.9, 0.25, "MULTI-LAYERED SYSTEM ARCHITECTURE DIAGRAM", size=10.5, bold=True, color=CYAN)
    slide.shapes.add_picture(ARCH_DIAGRAM, Inches(0.72), Inches(2.12), width=Inches(7.01))

    # Bottom-Left Highlight Metric Strip
    add_rect(slide, 0.55, 6.46, 7.35, 0.52, CARD_ALT, EMERALD, 1.0, rounded=True)
    add_text(
        slide,
        0.72,
        6.48,
        7.0,
        0.48,
        "Verification Results:  105 / 105 Automated Tests Passing   |   0 TypeScript Errors   |   Sub-100ms Cloud Sync",
        size=10.5,
        bold=True,
        color=EMERALD,
        align=PP_ALIGN.CENTER,
        valign=MSO_ANCHOR.MIDDLE,
    )

    # Right: Tech Stack & Methodology
    add_rect(slide, 8.12, 1.72, 4.66, 2.72, CARD_BG, SKY, 1.2, rounded=True)
    add_text(slide, 8.34, 1.84, 4.25, 0.28, "TECHNOLOGIES & TOOLS USED", size=11.5, bold=True, color=SKY)
    add_bullets(
        slide,
        8.34,
        2.18,
        4.25,
        2.20,
        [
            ("Frontend & Styling:", "React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons."),
            ("3D Engine & Routing:", "Three.js, React Three Fiber, Drei, TanStack Router, 60 FPS loop."),
            ("State & Offline PWA:", "Zustand modular stores, Service Worker, PGLite WASM fallback."),
            ("Backend & Security:", "Firebase Phone OTP, Cloud Functions v2, Cloud Firestore Rules, html5-qrcode."),
        ],
        size=10.3,
        space_after=5,
        bullet_color=SKY,
    )

    add_rect(slide, 8.12, 4.58, 4.66, 2.40, CARD_BG, PURPLE, 1.2, rounded=True)
    add_text(slide, 8.34, 4.70, 4.25, 0.28, "IMPLEMENTATION & HOW IT WORKS", size=11.5, bold=True, color=PURPLE)
    add_bullets(
        slide,
        8.34,
        5.04,
        4.25,
        1.88,
        [
            ("1:1 Scale Spatial Twin:", "world.ts maps AB1–AB3 coordinates (1 unit = 1m) with AABB collision & pathfinding."),
            ("Cryptographic QR Flow:", "FNV-1a / HMAC stand tokens prevent spoofed QR unlocks."),
            ("Brute-Force & Concurrency:", "Salted PINs lock out after 5 wrong tries; Firestore transactions guard every slot."),
        ],
        size=10.3,
        space_after=5,
        bullet_color=PURPLE,
    )


def build_slide_5(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_chrome(slide, 5, "Project Demonstration & Visuals", "Authentic Live Screenshots from Running ParkShark Platform")

    # 2x2 Grid of authentic captured screenshots with crisp border & caption strip
    panels = [
        (SHOT_LOGIN, "1. Institutional Whitelist & OTP Login", "1,000+ pre-registered VIT Bhopal IDs verified via Phone OTP.", SKY),
        (SHOT_NAV, "2. 3D VIT Bhopal Twin & Waypoint Navigation", "Live Three.js campus, AB1-AB3 occupancy, 2D radar & ground ribbon.", CYAN),
        (SHOT_LOCK, "3. Signed QR Stand Verification & PIN Locking", "Supports live camera QR scan or signed manual payload + duration.", EMERALD),
        (SHOT_ADMIN, "4. Role-Gated Admin Control Center", "Live campus utilization analytics, force-release, CSV & QR placard suite.", PURPLE),
    ]

    pw = 5.95
    ph = 2.48
    img_w = 3.92
    img_h = 2.205  # exact 16:9 ratio for 2560x1440 screenshots

    for idx, (img_path, title, caption, col) in enumerate(panels):
        c = idx % 2
        r = idx // 2
        x = 0.55 + c * 6.28
        y = 1.72 + r * 2.66
        add_rect(slide, x, y, pw, ph, CARD_BG, col, 1.4, rounded=True)
        # Left screenshot image
        slide.shapes.add_picture(img_path, Inches(x + 0.14), Inches(y + 0.14), width=Inches(img_w), height=Inches(img_h))
        # Right label + caption
        add_rect(slide, x + 4.18, y + 0.18, 1.62, 0.06, col)
        add_text(slide, x + 4.18, y + 0.34, 1.64, 0.78, title, size=11.5, bold=True, color=WHITE)
        add_text(slide, x + 4.18, y + 1.18, 1.64, 1.15, caption, size=9.8, color=SLATE)


def build_slide_6(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_chrome(slide, 6, "Feasibility, Impact & Future Scope", "Practical Viability, Risk Mitigation & Campus Sustainability")

    quads = [
        (
            "TECHNICAL & PRACTICAL FEASIBILITY",
            SKY,
            [
                ("Zero App-Store Friction:", "Runs as a cross-platform PWA in any mobile browser (iOS/Android/Desktop)."),
                ("Low Infrastructure Cost:", "Software runs on existing student phones; printed QR placards cost < Rs. 20/stand."),
                ("Proven Reliability:", "105/105 automated tests pass, zero TS errors, tested end-to-end."),
            ],
        ),
        (
            "RESOURCES, RISKS & MITIGATION",
            ROSE,
            [
                ("Weak Campus Wi-Fi Risk:", "Mitigated via PWA Service Worker offline cache & PGLite local fallback."),
                ("Double-Booking / Spoofing:", "Mitigated via atomic Firestore transactions & HMAC-signed stand QRs."),
                ("Budget Smartphone Lag:", "Mitigated via 1-tap Low Graphics mode (clamps DPR, keeps 60 FPS)."),
            ],
        ),
        (
            "REAL-WORLD IMPACT & BENEFITS",
            EMERALD,
            [
                ("60% Faster Commute:", "Replaces 10-15 min blind rack hunting with direct guided parking."),
                ("Campus Safety & Security:", "Eliminates cycle theft via PIN audit trails & clears fire corridors."),
                ("Carbon Reduction:", "~12.8 metric tons CO2 saved/year per 1,000 daily campus cyclists."),
            ],
        ),
        (
            "FUTURE SCOPE & SCALABILITY",
            AMBER,
            [
                ("Hardware IoT Rollout:", "Integrate ESP32 microcontrollers + solenoid relay smart rack latches."),
                ("AI Demand Forecasting:", "ML timetable prediction to warn students of peak 8:30 AM block fill-ups."),
                ("Multi-Campus Expansion:", "Scalable SaaS template for VIT campuses, IITs, SEZs & metro stations."),
            ],
        ),
    ]

    qw = 6.00
    qh = 2.52
    for idx, (q_title, q_col, bullets) in enumerate(quads):
        c = idx % 2
        r = idx // 2
        x = 0.55 + c * 6.23
        y = 1.72 + r * 2.66
        add_rect(slide, x, y, qw, qh, CARD_BG, CARD_BORDER, 1.3, rounded=True)
        add_rect(slide, x, y, qw, 0.08, q_col)
        add_text(slide, x + 0.22, y + 0.18, qw - 0.44, 0.28, q_title, size=12, bold=True, color=q_col)
        add_bullets(slide, x + 0.22, y + 0.54, qw - 0.44, 1.90, bullets, size=10.8, space_after=7, bullet_color=q_col)


def build_slide_7(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_chrome(slide, 7, "Conclusion & References", "Key Outcomes, Project Value & Source Acknowledgements")

    # Left Card: Conclusion & Key Achievements
    add_rect(slide, 0.55, 1.72, 6.05, 5.20, CARD_BG, EMERALD, 1.5, rounded=True)
    add_rect(slide, 0.55, 1.72, 6.05, 0.08, EMERALD)
    add_text(slide, 0.78, 1.92, 5.6, 0.30, "PROJECT CONCLUSION & KEY VALUE", size=12.5, bold=True, color=EMERALD)
    add_bullets(
        slide,
        0.78,
        2.30,
        5.6,
        2.25,
        [
            ("Summary:", "ParkShark transforms chaotic campus bicycle parking into an intuitive 3D spatial twin and cryptographically verified locking workflow."),
            ("Key Achievements:", "Full 1:1 3D VIT Bhopal campus (AB1–AB3, 150 stands), 1,000+ student CSV whitelist, role-gated Admin & QR Placard Suite, 105/105 tests passing."),
            ("Why Meaningful:", "Directly improves daily punctuality, student cycle security, pedestrian safety, and campus sustainability at VIT Bhopal University."),
        ],
        size=11,
        space_after=8,
        bullet_color=EMERALD,
    )

    # Bottom highlight box inside Left card
    add_rect(slide, 0.78, 4.92, 5.58, 1.76, CARD_ALT, CYAN, 1.2, rounded=True)
    add_text(slide, 0.96, 5.04, 5.22, 0.26, "PROJECT REPOSITORY & LIVE DEMONSTRATION", size=10.5, bold=True, color=CYAN)
    add_bullets(
        slide,
        0.96,
        5.36,
        5.22,
        1.24,
        [
            ("GitHub Repository:", "https://github.com/TanishkaSahu191/ParkShark"),
            ("Live Local App:", "http://localhost:8080/ (Student: 21BCE1001 | Admin: ADMIN001)"),
            ("Developed By:", "Tanishka Sahu (25BCE10056) — B.Tech CSE Core"),
        ],
        size=10.2,
        space_after=5,
        bullet_color=CYAN,
    )

    # Right Card: References & Acknowledgments
    add_rect(slide, 6.82, 1.72, 5.96, 5.20, CARD_BG, SKY, 1.5, rounded=True)
    add_rect(slide, 6.82, 1.72, 5.96, 0.08, SKY)
    add_text(slide, 7.05, 1.92, 5.5, 0.30, "REFERENCES, APIs & ACKNOWLEDGMENTS", size=12.5, bold=True, color=SKY)
    add_bullets(
        slide,
        7.05,
        2.32,
        5.5,
        4.45,
        [
            ("Frontend & 3D Libraries:", "React 19 (react.dev), Three.js (threejs.org), React Three Fiber & Drei (docs.pmnd.rs), Tailwind CSS v4 (tailwindcss.com)."),
            ("Routing & State:", "TanStack Start / Router (tanstack.com), Zustand State Management (zustand-demo.pmnd.rs), Lucide Icons."),
            ("Cloud, Auth & Database:", "Google Firebase Authentication (Phone OTP), Cloud Firestore Security Rules & Transactions, Cloud Functions v2 (firebase.google.com)."),
            ("QR Scanning & Offline DB:", "html5-qrcode WebRTC scanner library, PGLite WASM (electric-sql/pglite), W3C Service Worker PWA Specification."),
            ("Testing & Verification:", "Playwright E2E Browser Automation, Node Test Runner, TypeScript Compiler v5.7."),
            ("Datasets & Campus Assets:", "VIT Bhopal University Campus Spatial Reference (AB 1, AB 2, AB 3); Generated 1,000-Student Whitelist CSV; Office of Students' Welfare & VIT Bhopal University official logos."),
        ],
        size=10.5,
        space_after=8,
        bullet_color=SKY,
    )


def main():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    build_slide_1(prs)
    build_slide_2(prs)
    build_slide_3(prs)
    build_slide_4(prs)
    build_slide_5(prs)
    build_slide_6(prs)
    build_slide_7(prs)

    prs.save(PPTX_PATH)
    print(f"[PPTX] Saved 7-slide Project Gallery presentation to: {PPTX_PATH}")


if __name__ == "__main__":
    main()
