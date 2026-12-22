# مرجع Python برای تست — خروجی این اسکریپت با خروجی persian-text.js مقایسه می‌شود
import sys
import json
import arabic_reshaper
from bidi.algorithm import get_display

def normalize(t):
    return t.replace('\u064A', '\u06CC').replace('\u0643', '\u06A9')

def shape(t):
    return get_display(arabic_reshaper.reshape(normalize(t)))

texts = json.load(sys.stdin)
result = [shape(t) for t in texts]
print(json.dumps(result, ensure_ascii=False))
