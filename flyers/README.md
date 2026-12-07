# פלייר גביע הליגה — ליגת ליבי

פלייר 1080×1350 (אינסטגרם פיד 4:5), מותאם גם לוואטסאפ (צ'אט + סטטוס).

| קובץ | מה זה |
|---|---|
| `cup-flyer.html` | הפלייר עצמו — HTML/CSS בלבד, פונטים Heebo/Rubik מ-Google Fonts |
| `cup-final.example.json` | כל הטקסטים במקום אחד — מעתיקים, עורכים, מייצאים |
| `export-flyer.mjs` | ייצוא ל-PNG עם Playwright |
| `out/` | קבצי PNG מוכנים |

## ייצוא

```bash
cp flyers/cup-final.example.json flyers/cup-final.json   # לערוך את הטקסטים
node flyers/export-flyer.mjs --data flyers/cup-final.json --out flyers/out/final.png
node flyers/export-flyer.mjs --data flyers/cup-final.json --scale 2 --out flyers/out/final@2x.png
```

בפעם הראשונה במחשב חדש: `npm i -D playwright && npx playwright install chromium`.

בלי סקריפט: לפתוח את `cup-flyer.html?teamA=...&teamB=...` בכרום, DevTools → Ctrl+Shift+P → "Capture node screenshot" על `#flyer`.

## שדות

`league`, `season`, `stageTag`, `kicker`, `headlineA` (לבן), `headlineB` (זהב), `teamA`, `teamB`,
`teamAColor`, `teamBColor`, `teamAInitial`, `teamBInitial` (ברירת מחדל: אות ראשונה של שתי המילים הראשונות),
`date`, `time`, `venue`, `city`, `extra`, `extraSub`, `cta`, `ctaSub`, `org`, `orgSub`, `logo` (נתיב לתמונה).

כותרת ושמות קבוצות ארוכים מתכווצים אוטומטית כדי לא לחרוג מהמסגרת.

## טיפים לשליחה

- **וואטסאפ:** לשלוח את ה-1080 (לא את ה-@2x) — וואטסאפ דוחס תמונות גדולות יותר ומטשטש טקסט. לשליחה בלי דחיסה בכלל: לצרף כ"מסמך".
- **אינסטגרם:** ה-1080×1350 בדיוק לפי המפרט; שוליים של 64px שומרים שום דבר לא ייחתך בתצוגת הגריד של הפרופיל.
- **סטורי (9:16):** אפשר להעלות את הפלייר כמו שהוא — אינסטגרם מוסיפה רקע מעל ומתחת.
