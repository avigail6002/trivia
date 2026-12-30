# תמונות השער של המשחקים המוכנים

התמונות ב-`client/src/assets/covers` הן צילומים אמיתיים (Wikimedia Commons, CC0) וסריקות של חפצים אמיתיים (Poly Haven, CC0) שצולמו ב-Blender על רקע בהיר ונקי.

- `st.py` – הסטודיו: חומרים, צורות, תאורה, מצלמה. `sc1.py`, `sc2.py` – הסצנות, פונקציה לכל תמונה. `sprig.py` – ענף השקדייה השקוף של דף הבית. `post.py` – גימור ושמירה כ-webp.
- `sc5.py` – כלי השחמט: השורה השקופה של עיצוב "שחמט" (`row`), התמונה הגבוהה של הפרסומת (`tall`) והתמונה בגלריה (`smart`, עם `LIGHT=1`).
- `sc6.py` – עיצובי הפרסום עם חפצים אמיתיים: `python sc6.py 1 books:row books:tall`. השורה נחתכת לגודל 1200×560 עם רווח של 16 פיקסלים מלמטה, והתמונה הגבוהה נחתכת ל-480×970 ומובהרת מעט. שתיהן ב-`client/src/assets/season`.
- `sc7.py` – טבעות זהב לעיצוב לזוג. `nat.py` – צילומי טבע (מתוך צילומי 360 של Poly Haven, CC0; המפל והצבעונים מ-Wikimedia Commons, CC0). `glit.py`, `boom.py` – נצנצים ובום של אש וקרח. לכל אחד תמונה רחבה 1100×560 (`-wide`) וגבוהה 480×970.
- `gallery.py`, `pano.py` – התמונות הכלליות של הגלריה (פרחים, עלים, נוף, אור), 1080×528. הקבוצות שלהן בגלריה – `GROUPS` ב-`PackCover.jsx`.
- גלריה אחת לכל המקומות (הפרסומת, הדף "משחקים מוכנים" ואצל הלקוחות). `evening.py` – חפצים קלאסיים כתמונה רחבה (`t-<שם>`), וגוון כהה לכל תמונה (`tones.json`). אחרי תמונה חדשה: `python evening.py ../../client/src/assets --tones`. נקודת הפתיחה בפרסומת – `FOCUS` ב-`AdPhoto.jsx`.
- `ph.py` – טעינת הסריקות (`dl.py` מוריד אותן), `sc3.py` – הסצנות שלהן, `sc4.py` – חפץ בודד לתשובה בתמונה, `finish.py` – הצילומים, גוון עדין לרקע ושמירה כ-webp. `LIGHT=1` – הרקע הבהיר.
- הרצה: `pip install bpy pillow numpy`, ואז `python sc2.py 0 world` (טיוטה) או `python sc2.py 1 world` (סופי, כמה דקות), ו-`python post.py out <תיקיית יעד>`.
- לצד הקבצים צריך: `font.ttf` (Heebo 700, עברית ולטינית), ו-`tex/` עם `venice_sunset_1k.hdr`, `earth_atmos_2048.jpg`, `earth_specular_2048.jpg` מדוגמאות three.js.
- תמונה חדשה בתיקיית התמונות מופיעה לבד בגלריה שבניהול; השם שלה – ב-`client/src/components/PackCover.jsx`.
