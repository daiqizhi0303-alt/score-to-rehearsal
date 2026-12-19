"""把若干张整页截图拼成 A4 灰度 PDF（带页码）。

用法：python3 mkpdf.py 输出.pdf 第1页.png 第2页.png ...
依赖 ffmpeg / ffprobe（只用来解码 PNG）。
"""
import subprocess
import sys
import zlib

out, files = sys.argv[1], sys.argv[2:]

MM = 72 / 25.4
PW, PH = 210 * MM, 297 * MM
ML, MT, CW = 12 * MM, 12 * MM, 186 * MM

images = []
for f in files:
    wh = subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).decode().strip().split(',')
    w, h = int(wh[0]), int(wh[1])
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'])
    images.append((w, h, zlib.compress(raw, 9)))

objs = []


def add(b):
    objs.append(b)
    return len(objs)


font = add(b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
pages_id = len(objs) + 1 + len(images) * 3
kids = []
for i, (w, h, data) in enumerate(images):
    img = add(b'<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length %d >>\nstream\n' % (w, h, len(data)) + data + b'\nendstream')
    dw = CW
    dh = h * dw / w
    if dh > PH - MT - 14 * MM:
        dh = PH - MT - 14 * MM
        dw = w * dh / h
    y = PH - MT - dh
    label = ('%d / %d' % (i + 1, len(images))).encode()
    content = b'q %.3f 0 0 %.3f %.3f %.3f cm /Im0 Do Q BT /F1 8 Tf 0.5 g %.3f %.3f Td (%s) Tj ET' % (dw, dh, (PW - dw) / 2, y, PW / 2 - 10, 8 * MM, label)
    cs = add(b'<< /Length %d >>\nstream\n' % len(content) + content + b'\nendstream')
    pg = add(b'<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %.3f %.3f] /Resources << /XObject << /Im0 %d 0 R >> /Font << /F1 %d 0 R >> >> /Contents %d 0 R >>' % (pages_id, PW, PH, img, font, cs))
    kids.append(pg)
assert add(b'<< /Type /Pages /Kids [%s] /Count %d >>' % (b' '.join(b'%d 0 R' % k for k in kids), len(kids))) == pages_id
title = '祂名叫耶稣 合唱简谱总谱'.encode('utf-16-be')
info = add(b'<< /Title <FEFF' + title.hex().upper().encode() + b'> /Producer (piano-app) >>')
cat = add(b'<< /Type /Catalog /Pages %d 0 R >>' % pages_id)

pdf = bytearray(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
offs = []
for i, o in enumerate(objs):
    offs.append(len(pdf))
    pdf += b'%d 0 obj\n' % (i + 1) + o + b'\nendobj\n'
x = len(pdf)
pdf += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1)
for o in offs:
    pdf += b'%010d 00000 n \n' % o
pdf += b'trailer\n<< /Size %d /Root %d 0 R /Info %d 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objs) + 1, cat, info, x)
open(out, 'wb').write(pdf)
print(out, len(images), 'pages', round(len(pdf) / 1048576, 2), 'MB')
