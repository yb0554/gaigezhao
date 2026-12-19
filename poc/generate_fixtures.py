#!/usr/bin/env python3
"""Generate deterministic, privacy-free synthetic test fixtures for Stage 2 PoC.
Uses only Python stdlib + macOS `sips`."""
import math
import os
import random
import struct
import subprocess
import zlib

FIX = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures")
os.makedirs(FIX, exist_ok=True)


def write_png(path, w, h, rgba_bytes, has_alpha=False):
    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ctype = 6 if has_alpha else 2
    bpp = 4 if has_alpha else 3
    stride = w * bpp
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw.extend(rgba_bytes[y * stride : (y + 1) * stride])
    ihdr = struct.pack(">IIBBBBB", w, h, 8, ctype, 0, 0, 0)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 6)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(data)


def render_portrait(w, h, bg=(67, 142, 219), noise=0, alpha_bg=False, rotate90=False):
    """Render a synthetic ID-photo portrait (head, hair, eyes, mouth, collar, suit) on pure background."""
    rng = random.Random(42)
    bpp = 4 if alpha_bg else 3
    buf = bytearray(w * h * bpp)
    cx, cy = w * 0.5, h * 0.36
    rx, ry = w * 0.21, h * 0.21
    for y in range(h):
        for x in range(w):
            # normalized coords
            dx = (x - cx) / rx
            dy = (y - cy) / ry
            d_head = dx * dx + dy * dy

            # shoulders / suit
            sy = (y - h * 0.78) / (h * 0.28)
            sx = (x - w * 0.5) / (w * 0.44)
            in_body = (y > h * 0.62) and (sx * sx + sy * sy < 1.0 or y > h * 0.80 and abs(x - w * 0.5) < w * 0.42)
            # neck
            in_neck = (h * 0.52 < y < h * 0.68) and (abs(x - w * 0.5) < w * 0.09)
            # hair cap
            hx = (x - cx) / (rx * 1.06)
            hy = (y - (cy - ry * 0.18)) / (ry * 1.02)
            in_hair = (hx * hx + hy * hy < 1.0) and (y < cy + ry * 0.15)
            # ears
            ear_l = ((x - (cx - rx * 0.98)) / (rx * 0.14)) ** 2 + ((y - (cy + ry * 0.05)) / (ry * 0.24)) ** 2 < 1.0
            ear_r = ((x - (cx + rx * 0.98)) / (rx * 0.14)) ** 2 + ((y - (cy + ry * 0.05)) / (ry * 0.24)) ** 2 < 1.0

            a = 255
            if d_head < 1.0 or ear_l or ear_r:
                # skin with mild shading
                shade = int(12 * (1.0 - min(1.0, d_head)))
                r, g, b = 225 + shade, 185 + shade, 155 + shade
                # hair over forehead
                if in_hair and y < cy - ry * 0.38:
                    r, g, b = 34, 30, 28
                # eyes
                el = ((x - (cx - rx * 0.36)) / (rx * 0.13)) ** 2 + ((y - (cy - ry * 0.05)) / (ry * 0.07)) ** 2 < 1.0
                er = ((x - (cx + rx * 0.36)) / (rx * 0.13)) ** 2 + ((y - (cy - ry * 0.05)) / (ry * 0.07)) ** 2 < 1.0
                if el or er:
                    r, g, b = 38, 32, 30
                # mouth
                if ((x - cx) / (rx * 0.24)) ** 2 + ((y - (cy + ry * 0.45)) / (ry * 0.06)) ** 2 < 1.0:
                    r, g, b = 175, 95, 95
            elif in_hair:
                r, g, b = 32, 28, 26
            elif in_neck:
                r, g, b = 212, 172, 142
            elif in_body:
                # shirt collar V
                if y < h * 0.74 and abs(x - w * 0.5) < (h * 0.74 - y) * 0.55:
                    r, g, b = 242, 244, 248
                else:
                    # dark suit with subtle weave
                    weave = ((x ^ y) & 3) * 4
                    r, g, b = 36 + weave, 42 + weave, 56 + weave
            else:
                r, g, b = bg
                if alpha_bg:
                    a = 0
                elif noise == 0:
                    # slight realistic studio gradient (+-3)
                    g_off = int(3 * math.sin(x / max(1, w) * math.pi))
                    r = max(0, min(255, r + g_off))
                    g = max(0, min(255, g + g_off))
                    b = max(0, min(255, b + g_off))

            if noise > 0 and (not alpha_bg or a > 0):
                n = rng.randint(-noise, noise)
                r = max(0, min(255, r + n))
                g = max(0, min(255, g + n))
                b = max(0, min(255, b + n))

            idx = (y * w + x) * bpp
            buf[idx] = r
            buf[idx + 1] = g
            buf[idx + 2] = b
            if alpha_bg:
                buf[idx + 3] = a

    if not rotate90:
        return w, h, bytes(buf)
    # Rotate 90 deg CCW so EXIF Orientation=6 (90 CW) restores upright
    rw, rh = h, w
    out = bytearray(rw * rh * bpp)
    for y in range(h):
        for x in range(w):
            nx = y
            ny = w - 1 - x
            s = (y * w + x) * bpp
            d = (ny * rw + nx) * bpp
            out[d : d + bpp] = buf[s : s + bpp]
    return rw, rh, bytes(out)


def png_to_jpg(png_path, jpg_path, quality=92):
    subprocess.run(
        ["sips", "-s", "format", "jpeg", "-s", "formatOptions", str(quality), png_path, "--out", jpg_path],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    os.remove(png_path)


def inject_exif_orientation_and_gps(jpg_path):
    """Inject a minimal valid EXIF APP1 segment with Orientation=6 and a dummy GPS IFD."""
    with open(jpg_path, "rb") as f:
        data = f.read()
    assert data[:2] == b"\xff\xd8"
    # Build little-endian TIFF with IFD0: Orientation (0x0112)=6, GPSInfoIFDPointer (0x8825)
    # Header: 'II' + 42 + offset 8
    # IFD0 at 8: count=2 -> 2*12=24 bytes + 4 bytes next=0 => ends at 38
    # GPS IFD at 38: count=1 (GPSLatitudeRef='N') -> 2 + 12 + 4 = 18 bytes => ends at 56
    tiff = bytearray()
    tiff += b"II" + struct.pack("<HI", 42, 8)
    # IFD0
    tiff += struct.pack("<H", 2)
    # Tag 0x0112 Orientation, SHORT(3), count=1, value=6
    tiff += struct.pack("<HHII", 0x0112, 3, 1, 6)
    # Tag 0x8825 GPS IFD pointer, LONG(4), count=1, offset=38
    tiff += struct.pack("<HHII", 0x8825, 4, 1, 38)
    tiff += struct.pack("<I", 0)
    # GPS IFD at 38
    tiff += struct.pack("<H", 1)
    # Tag 0x0001 GPSLatitudeRef, ASCII(2), count=2, value='N\0\0\0'
    tiff += struct.pack("<HHI", 0x0001, 2, 2) + b"N\x00\x00\x00"
    tiff += struct.pack("<I", 0)

    payload = b"Exif\x00\x00" + bytes(tiff)
    app1 = b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload
    with open(jpg_path, "wb") as f:
        f.write(data[:2] + app1 + data[2:])


def main():
    # 1. HD blue background portrait (1200x1600)
    w, h, b = render_portrait(1200, 1600, bg=(67, 142, 219))
    write_png(f"{FIX}/_tmp.png", w, h, b)
    png_to_jpg(f"{FIX}/_tmp.png", f"{FIX}/portrait_hd_blue.jpg", quality=92)

    # 2. HD white background portrait (1200x1600)
    w, h, b = render_portrait(1200, 1600, bg=(252, 252, 252))
    write_png(f"{FIX}/_tmp.png", w, h, b)
    png_to_jpg(f"{FIX}/_tmp.png", f"{FIX}/portrait_hd_white.jpg", quality=92)

    # 3. EXIF Orientation=6 + GPS tag (rotated 90 CCW stored pixels)
    w, h, b = render_portrait(600, 800, bg=(67, 142, 219), rotate90=True)
    write_png(f"{FIX}/_tmp.png", w, h, b)
    png_to_jpg(f"{FIX}/_tmp.png", f"{FIX}/portrait_exif_rot6_gps.jpg", quality=90)
    inject_exif_orientation_and_gps(f"{FIX}/portrait_exif_rot6_gps.jpg")

    # 4. Low-res portrait (200x260)
    w, h, b = render_portrait(200, 260, bg=(255, 255, 255))
    write_png(f"{FIX}/_tmp.png", w, h, b)
    png_to_jpg(f"{FIX}/_tmp.png", f"{FIX}/portrait_lowres.jpg", quality=88)

    # 5. High-entropy noisy portrait (900x1200, noise=35)
    w, h, b = render_portrait(900, 1200, bg=(240, 240, 240), noise=35)
    write_png(f"{FIX}/_tmp.png", w, h, b)
    png_to_jpg(f"{FIX}/_tmp.png", f"{FIX}/portrait_noisy.jpg", quality=95)

    # 6. Minimal flat portrait (600x800, very low size)
    w, h, b = render_portrait(600, 800, bg=(255, 255, 255), noise=0)
    write_png(f"{FIX}/_tmp.png", w, h, b)
    png_to_jpg(f"{FIX}/_tmp.png", f"{FIX}/portrait_minimal.jpg", quality=60)

    # 7. Transparent PNG (600x800 RGBA)
    w, h, b = render_portrait(600, 800, bg=(0, 0, 0), alpha_bg=True)
    write_png(f"{FIX}/portrait_alpha.png", w, h, b, has_alpha=True)

    # 8. Oversized 6000x4500 (generated fast via sips resample from HD)
    subprocess.run(
        ["sips", "-z", "4500", "6000", f"{FIX}/portrait_hd_white.jpg", "--out", f"{FIX}/oversized_6000x4500.jpg"],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    # 9. Fake extension: PNG saved as .jpg
    with open(f"{FIX}/portrait_alpha.png", "rb") as src, open(f"{FIX}/fake_png_as_jpg.jpg", "wb") as dst:
        dst.write(src.read())

    # 10. Corrupted/truncated JPEG
    with open(f"{FIX}/portrait_lowres.jpg", "rb") as src:
        raw = src.read()
    with open(f"{FIX}/corrupted_truncated.jpg", "wb") as dst:
        dst.write(raw[:24])

    for fn in sorted(os.listdir(FIX)):
        sz = os.path.getsize(os.path.join(FIX, fn))
        print(f"  {fn:30s} {sz:9d} B ({sz/1024:.1f} KB)")


if __name__ == "__main__":
    main()
