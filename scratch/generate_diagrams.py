import os
import matplotlib.pyplot as plt
import matplotlib.patches as patches

os.makedirs("scratch/assets", exist_ok=True)


def draw_arch_diagram():
    fig, ax = plt.subplots(figsize=(10, 5.6), dpi=240)
    fig.patch.set_facecolor("#0A152E")
    ax.set_facecolor("#0A152E")
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 56)
    ax.axis("off")

    def box(x, y, w, h, title, subtitle, border_c="#00C2CB", fill_c="#112244", title_c="#FFFFFF"):
        rect = patches.FancyBboxPatch(
            (x, y), w, h,
            boxstyle="round,pad=0.6,rounding_size=1.8",
            linewidth=1.8, edgecolor=border_c, facecolor=fill_c
        )
        ax.add_patch(rect)
        ax.text(x + w / 2, y + h * 0.65, title, ha="center", va="center",
                fontsize=11.5, fontweight="bold", color=title_c, family="DejaVu Sans")
        ax.text(x + w / 2, y + h * 0.30, subtitle, ha="center", va="center",
                fontsize=8.8, color="#CBD5E1", family="DejaVu Sans")

    def arrow(x1, y1, x2, y2, color="#38BDF8"):
        ax.annotate(
            "", xy=(x2, y2), xytext=(x1, y1),
            arrowprops=dict(arrowstyle="->,head_width=0.45,head_length=0.55",
                            color=color, lw=2.0)
        )

    # Tier labels on left
    tiers = [
        (47, "CLIENT UI & PWA", "#38BDF8"),
        (33, "3D TWIN & STATE", "#00C2CB"),
        (19, "CLOUD & SECURITY", "#A855F7"),
        (5, "DATABASE & EDGE", "#10B981"),
    ]
    for y_c, lbl, col in tiers:
        ax.text(1.2, y_c, lbl, ha="left", va="center", fontsize=8.5,
                fontweight="bold", color=col, family="DejaVu Sans")

    # Row 1: Client UI
    box(20, 42.5, 24, 9, "React 19 + TypeScript", "Vite 8 · Tailwind CSS v4\nRole-Gated SPA Routes", "#38BDF8", "#13294B")
    box(47, 42.5, 24, 9, "PWA & Offline Shell", "Service Worker Cache\nNetwork-First + offline.html", "#38BDF8", "#13294B")
    box(74, 42.5, 24, 9, "Camera & QR Scanner", "html5-qrcode WebRTC\nManual & URL Fallback", "#38BDF8", "#13294B")

    # Row 2: 3D Engine & State
    box(20, 28.5, 37, 9, "Three.js / R3F 3D Campus Twin", "1:1 Scale VIT Bhopal (AB1, AB2, AB3)\n150 Stands · 60 FPS Motion & Heatmap", "#00C2CB", "#0F2D46")
    box(61, 28.5, 37, 9, "Zustand Modular State Stores", "useAuthStore · useBikesStore\nuseSessionStore · useComplaintStore", "#00C2CB", "#0F2D46")

    # Row 3: Cloud Functions & Security
    box(20, 14.5, 24, 9, "Firebase Phone Auth", "reCAPTCHA Verification\n1,000+ CSV Student Whitelist", "#A855F7", "#1F1D48")
    box(47, 14.5, 24, 9, "Cloud Functions v2", "Atomic lockBicycle / unlock\nHMAC QR Token Verification", "#A855F7", "#1F1D48")
    box(74, 14.5, 24, 9, "Brute-Force Guard", "Salted SHA-256 PIN Hash\n5 Attempts = 5-Min Lockout", "#F43F5E", "#2D1836")

    # Row 4: Data & Edge
    box(20, 1.0, 37, 8.8, "Cloud Firestore + Security Rules", "Sub-100ms Snapshot Sync · runTransaction()\nZero Direct Student Writes to Stands", "#10B981", "#0D2F2D")
    box(61, 1.0, 37, 8.8, "PGLite WASM & Stand IoT Layer", "Local DB Fallback · Signed QR Placards\nReady for ESP32 Solenoid Relay Locks", "#10B981", "#0D2F2D")

    # Vertical connections
    arrow(32, 42.2, 32, 38.0, "#38BDF8")
    arrow(59, 42.2, 75, 38.0, "#38BDF8")
    arrow(86, 42.2, 86, 38.0, "#38BDF8")

    arrow(32, 28.2, 32, 24.0, "#00C2CB")
    arrow(79, 28.2, 59, 24.0, "#00C2CB")
    arrow(79, 28.2, 86, 24.0, "#A855F7")

    arrow(32, 14.2, 32, 10.3, "#A855F7")
    arrow(59, 14.2, 45, 10.3, "#10B981")
    arrow(86, 14.2, 80, 10.3, "#10B981")

    plt.tight_layout(pad=0.3)
    plt.savefig("scratch/assets/arch_diagram.png", facecolor=fig.get_facecolor())
    plt.close()
    print("Saved arch_diagram.png")


def draw_workflow_diagram():
    fig, ax = plt.subplots(figsize=(11.5, 2.4), dpi=240)
    fig.patch.set_facecolor("#0A152E")
    ax.set_facecolor("#0A152E")
    ax.set_xlim(0, 115)
    ax.set_ylim(0, 24)
    ax.axis("off")

    steps = [
        ("1. Auth & ID", "Pre-registered ID\n+ Phone OTP", "#38BDF8"),
        ("2. Find Rack", "Live 3D Occupancy\n& Nearest Slot", "#00C2CB"),
        ("3. Waypoint Nav", "Ground Ribbon\n< 2m Arrival", "#10B981"),
        ("4. Scan QR", "Signed HMAC\nStand Verification", "#F59E0B"),
        ("5. Atomic Lock", "4-Digit PIN\nrunTransaction()", "#A855F7"),
        ("6. Track/Unlock", "Live Timer + PIN\nRelease Stand", "#F43F5E"),
    ]

    w = 15.8
    gap = 3.2
    start_x = 1.8
    for i, (t, sub, col) in enumerate(steps):
        x = start_x + i * (w + gap)
        rect = patches.FancyBboxPatch(
            (x, 3.0), w, 18.0,
            boxstyle="round,pad=0.4,rounding_size=1.8",
            linewidth=2.0, edgecolor=col, facecolor="#112244"
        )
        ax.add_patch(rect)
        # Top badge bar
        bar = patches.FancyBboxPatch(
            (x + 0.8, 16.5), w - 1.6, 3.6,
            boxstyle="round,pad=0.1,rounding_size=0.9",
            linewidth=0, facecolor=col
        )
        ax.add_patch(bar)
        ax.text(x + w / 2, 18.3, t, ha="center", va="center",
                fontsize=9.5, fontweight="bold", color="#08162B", family="DejaVu Sans")
        ax.text(x + w / 2, 9.6, sub, ha="center", va="center",
                fontsize=8.8, color="#E2E8F0", family="DejaVu Sans", linespacing=1.35)
        if i < len(steps) - 1:
            ax.annotate(
                "", xy=(x + w + gap - 0.3, 12.0), xytext=(x + w + 0.3, 12.0),
                arrowprops=dict(arrowstyle="->,head_width=0.4,head_length=0.45",
                                color="#94A3B8", lw=2.0)
            )

    plt.tight_layout(pad=0.2)
    plt.savefig("scratch/assets/workflow_diagram.png", facecolor=fig.get_facecolor())
    plt.close()
    print("Saved workflow_diagram.png")


if __name__ == "__main__":
    draw_arch_diagram()
    draw_workflow_diagram()
