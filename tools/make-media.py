"""Renders assets/demo.gif and the social preview from Proofread's own output.
Run from the repo root: python3 tools/make-media.py  (needs Pillow and node)."""
import json, subprocess, re
from PIL import Image, ImageDraw, ImageFont

STAGE = json.loads(subprocess.check_output(['node', 'tools/stage.mjs']))
PAPER, INK, MUTED, RED, RULE, EDITOR, CODEFG, GREEN = '#f6f1e7', '#1b1a17', '#6b655b', '#d23b25', '#d9cfbb', '#22201b', '#efe9dc', '#2f7d4f'
F = '/usr/share/fonts/'
def font(name, size):
    paths = {
        'serif': F + 'X11/Type1/c0648bt_.pfb', 'serif-i': F + 'X11/Type1/c0649bt_.pfb', 'serif-b': F + 'X11/Type1/c0632bt_.pfb', 'caret': F + 'truetype/dejavu/DejaVuSerif-Bold.ttf',
        'mono': F + 'truetype/dejavu/DejaVuSansMono.ttf', 'mono-b': F + 'truetype/dejavu/DejaVuSansMono-Bold.ttf',
        'sans': F + 'opentype/inter/Inter-Regular.otf', 'sans-b': F + 'opentype/inter/Inter-SemiBold.otf',
        'display': F + 'opentype/inter/InterDisplay-Bold.otf',
    }
    return ImageFont.truetype(paths[name], size)

W, H = 1100, 530
SCALE = 1

def caret(d, x, y, size, width):
    d.line([(x, y + size), (x + size * 0.55, y), (x + size * 1.1, y + size)], fill=RED, width=width, joint='curve')

def base(tag):
    im = Image.new('RGB', (W, H), PAPER)
    d = ImageDraw.Draw(im)
    for y in range(0, H, 32):
        d.line([(0, y + 31), (W, y + 31)], fill='#ede6d6')
    d.rectangle([0, 0, 8, H], fill=RED)
    caret(d, 44, 40, 20, 5)
    d.text((74, 38), 'Proofread', font=font('serif-b', 28), fill=INK)
    tw = d.textlength(tag, font=font('sans', 18))
    d.text((W - 48 - tw, 44), tag, font=font('sans', 18), fill=MUTED)
    return im, d

def wrap_tokens(d, tokens, maxw):
    """tokens: list of (text, fontobj, color). Returns lines of tokens, splitting on spaces."""
    lines, cur, w = [], [], 0
    for text, f, col in tokens:
        for word in re.split(r'(\s+)', text):
            if not word:
                continue
            ww = d.textlength(word, font=f)
            if word.isspace():
                if cur:
                    cur.append((word, f, col)); w += ww
                continue
            if w + ww > maxw and cur:
                while cur and cur[-1][0].isspace():
                    w -= d.textlength(cur[-1][0], font=cur[-1][1]); cur.pop()
                lines.append(cur); cur, w = [], 0
            cur.append((word, f, col)); w += ww
    if cur:
        lines.append(cur)
    return lines

def say_tokens(text, size):
    out = []
    for i, part in enumerate(text.split('`')):
        if not part:
            continue
        out.append((part, font('mono', int(size * 0.8)) if i % 2 else font('serif-i', size), '#8a2c1c' if i % 2 else INK))
    return out

def draw_lines(d, lines, x, y, lh):
    for line in lines:
        cx = x
        for text, f, col in line:
            d.text((cx, y + lh * 0.72), text, font=f, fill=col, anchor='ls')
            cx += d.textlength(text, font=f)
        y += lh
    return y

def code_block(d, s, y):
    kw = s['kind'] + ' ' + (s['label'] + ' ' if s['label'] else '')
    toks = [(s['kind'] + ' ', font('mono-b', 24), '#f08a75')]
    if s['label']:
        toks.append((s['label'] + ' ', font('mono', 24), '#a9a294'))
    toks += [('{ ' + s['src'] + ' }', font('mono', 24), CODEFG)]
    lines = wrap_tokens(d, toks, W - 2 * 48 - 56)
    h = len(lines) * 36 + 44
    d.rounded_rectangle([48, y, W - 48, y + h], radius=16, fill=EDITOR)
    draw_lines(d, lines, 76, y + 22, 36)
    return y + h

def frames_for(s):
    frames = []
    plain_len = len(s['say'].replace('`', ''))
    step = 3
    for k in list(range(0, plain_len + 1, step)) + [plain_len]:
        im, d = base(s['from'])
        y = code_block(d, s, 110)
        caret(d, 48, y + 22, 26, 6)
        # reveal k visible characters, keeping code spans
        shown, left = '', k
        for i, part in enumerate(s['say'].split('`')):
            take = part[:max(0, left)]
            left -= len(part)
            shown += ('`' + take + '`') if (i % 2 and take) else take
        lines = wrap_tokens(d, say_tokens(shown, 40), W - 2 * 48)
        end = draw_lines(d, lines, 48, y + 78, 54)
        if k < plain_len:
            frames.append((im, 40))
        else:
            frames.append((im, 2600))
    return frames

def diff_frame():
    im, d = base('is it weaker?')
    d.text((48, 108), 'An edit that still verifies,', font=font('serif-b', 44), fill=INK)
    d.text((48, 160), 'but proves less.', font=font('serif-b', 44), fill=RED)
    rows = [
        ('−', 'No longer proves: the reference decode of stream gives back the first n items of out.'),
        ('−', 'Now assumes: the length of data is at most 65535.'),
        ('−', 'Lost: always finishes, never panics.'),
    ]
    y = 236
    for sign, text in rows:
        lines = wrap_tokens(d, say_tokens(text, 30), W - 2 * 48 - 60)
        h = len(lines) * 40 + 16
        d.rounded_rectangle([48, y, W - 48, y + h], radius=10, fill='#f4d9cf')
        d.text((66, y + 6), sign, font=font('sans-b', 30), fill=RED)
        draw_lines(d, lines, 104, y + 8, 40)
        y += h + 10
    d.text((48, y + 8), 'proofread diff --git main  ·  or as a check on every pull request', font=font('mono', 21), fill=MUTED)
    return [(im, 4200)]

def main():
    frames = []
    for s in STAGE:
        frames += frames_for(s)
    frames += diff_frame()
    ims = [f[0].convert('P', palette=Image.ADAPTIVE, colors=64) for f in frames]
    ims[0].save('assets/demo.gif', save_all=True, append_images=ims[1:], duration=[f[1] for f in frames], loop=0, optimize=True, disposal=1)
    social()

def social():
    im = Image.new('RGB', (1280, 640), PAPER)
    d = ImageDraw.Draw(im)
    for y in range(0, 640, 32):
        d.line([(0, y + 31), (1280, y + 31)], fill='#ede6d6')
    d.rectangle([0, 0, 12, 640], fill=RED)
    caret(d, 70, 78, 36, 8)
    d.text((118, 70), 'Proofread', font=font('serif-b', 56), fill=INK)
    d.text((72, 180), 'They proved it.', font=font('serif-b', 76), fill=INK)
    d.text((72, 266), 'Now read what they proved.', font=font('serif-i', 76), fill=RED)
    d.rounded_rectangle([72, 392, 1208, 452], radius=12, fill=EDITOR)
    d.text((96, 405), 'ensures { self.new ≡ self.old ++ [ value ] }', font=font('mono', 28), fill=CODEFG)
    lines = wrap_tokens(d, say_tokens('`self` ends up as it was, with [`value`] added at the end.', 36), 1100)
    draw_lines(d, lines, 72, 476, 48)
    d.text((72, 572), "Plain-English contracts for Anthropic's Rattle · catch a weaker proof in review", font=font('sans', 24), fill=MUTED)
    im.save('assets/social.png')
    im.save('docs/social.png')

main()
