# Кодмод канона типографики (#121). Запуск: python3 tools/typography-codemod.py
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
CSS = ROOT / "css" / "styles.css"
ADMIN = ROOT / "admin" / "admin.css"

MAP = {
    "7": 10, "7.5": 10, "8": 10, "8.5": 10, "9": 10, "9.5": 10,
    "10": 10, "10.5": 11, "11": 11,
    "11.5": 12, "12": 12,
    "12.5": 13, "13": 13, "13.5": 13,
    "14": 14, "14.5": 14,
    "15": 16, "15.5": 16, "16": 16, "17": 16,
    "18": 18,
    "19": 20, "20": 20, "21": 20, "22": 20,
    "23": 24, "24": 24, "25": 24,
    "38": 40, "48": 48, "50": 48, "54": 48,
}

TOKENS = """  /* Канон типографики (#121): 12 ступеней, 10–48. */
  --fs-10: 10px; --fs-11: 11px; --fs-12: 12px; --fs-13: 13px;
  --fs-14: 14px; --fs-16: 16px; --fs-18: 18px; --fs-20: 20px;
  --fs-24: 24px; --fs-32: 32px; --fs-40: 40px; --fs-48: 48px;
"""

def tok(value):
    key = str(value)
    if key not in MAP:
        raise SystemExit(f"нет соответствия для {key}px")
    return f"var(--fs-{MAP[key]})"

s = CSS.read_text(encoding="utf-8")
report = {"font-size": 0, "font": 0, "alias": 0, "special": 0}

# 1. Токены: убрать старые объявления и вставить канон один раз
old_token_lines = [line for line in s.split("\n")
                   if re.match(r"\s*--fs-(\d+|xs|sm|md|lg|xl|2xl):", line)]
for line in old_token_lines:
    s = s.replace(line + "\n", "")
anchors = [
    "  --fs-48: 48px; --fs-40: 40px;\n",
]
# вставляем канон после блока размеров шрифта (перед --r-4)
marker = "  --r-4: 4px;"
if s.count(marker) != 1:
    raise SystemExit("не нашёл маркер --r-4")
s = s.replace(marker, TOKENS + "\n" + marker, 1)

# 2. Алиасы
alias_map = {
    "var(--fs-xs)": "var(--fs-12)",
    "var(--fs-sm)": "var(--fs-13)",
    "var(--fs-md)": "var(--fs-16)",
}
for old, new in alias_map.items():
    n = s.count(old)
    report["alias"] += n
    s = s.replace(old, new)

# 3. Особые случаи
specials = [
    ("clamp(20px, 2.6vw, 24px)", "clamp(var(--fs-20), 2.6vw, var(--fs-24))"),
    ("clamp(26px, 6vw, 34px)", "clamp(var(--fs-24), 6vw, var(--fs-32))"),
    ("font-size: 0.92em", "font-size: var(--fs-13)"),
]
for old, new in specials:
    n = s.count(old)
    report["special"] += n
    s = s.replace(old, new)

# 4. font-size: Npx
def fs_repl(m):
    report["font-size"] += 1
    return "font-size: " + tok(m.group(1))

s, n = re.subn(r"font-size:\s*(\d+(?:\.\d+)?)px", fs_repl, s)
report["font-size"] = n

# 5. font: шорткат — только размер перед слешем или перед семейством
def font_repl(m):
    prefix, size, slash = m.group(1) or "", m.group(2), m.group(3) or ""
    report["font"] += 1
    return f"font: {prefix}{tok(size)}{slash}"

s, n = re.subn(
    r"font:\s*((?:\d{3}|normal)\s+)?(\d+(?:\.\d+)?)px((?:/[^\s;]+)?)",
    font_repl,
    s,
)
report["font"] = n

CSS.write_text(s, encoding="utf-8")

# 6. Админка
a = ADMIN.read_text(encoding="utf-8")
a2 = a.replace("var(--fs-xs)", "var(--fs-12)")
ADMIN.write_text(a2, encoding="utf-8")
report["admin"] = a.count("var(--fs-xs)")

print("Кодмод:", report)
print("Остались сырые px в font-size:", len(re.findall(r"font-size:\s*\d", s)))
print("Остались веса --fs-xs/sm/md:", len(re.findall(r"--fs-(xs|sm|md)\b", s)))
