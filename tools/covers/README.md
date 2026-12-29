# תמונות השער של המשחקים המוכנים

התמונות ב-`client/src/assets/covers` מרונדרות בתלת-ממד (Blender כמודול Python) – אותו שולחן, אותה תאורת אש-וקרח.

- `st.py` – הסטודיו: חומרים, צורות, תאורה, מצלמה. `sc1.py`, `sc2.py` – הסצנות, פונקציה לכל תמונה. `sprig.py` – ענף השקדייה השקוף של דף הבית. `post.py` – גימור ושמירה כ-webp.
- הרצה: `pip install bpy pillow numpy`, ואז `python sc2.py 0 world` (טיוטה) או `python sc2.py 1 world` (סופי, כמה דקות), ו-`python post.py out <תיקיית יעד>`.
- לצד הקבצים צריך: `font.ttf` (Heebo 700, עברית ולטינית), ו-`tex/` עם `venice_sunset_1k.hdr`, `earth_atmos_2048.jpg`, `earth_specular_2048.jpg` מדוגמאות three.js.
- תמונה חדשה בתיקיית התמונות מופיעה לבד בגלריה שבניהול; השם שלה – ב-`client/src/components/PackCover.jsx`.
