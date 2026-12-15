# YKS Asistanı

Tek kod tabanı (HTML/CSS/JS, kurulum gerektirmez). Bütün hesaplar `engine.js` içindeki tek planlama motorunda yapılır.

## İki arayüz
- **`index.html` (yeni):** sade tasarım; Bugün ekranında ana dersler üstte, tekrarlar altta. Ek olarak Odak modu (Pomodoro), Yanlış defteri, ruh hali kaydı, zayıf nokta analizi, açık/koyu tema ve **Koç** (Google Gemini ile sohbet).
- **`index_eski.html` (eski):** önceki arayüzün birebir aynısı.
İkisi de aynı verileri (tarayıcı depolaması) kullanır; istediğin zaman birinden ötekine geçebilirsin.

## Koç (Gemini)
Koç ekranında https://aistudio.google.com/apikey adresinden aldığın API anahtarını gir. Anahtar yalnızca bu tarayıcıda saklanır, yedek dosyasına girmez. Kiminle (motivasyon koçu, sert hoca, arkadaş, öğretmen, mentor, aile büyüğü ya da kendi tarif ettiğin karakter) ve ne hakkında konuşacağını seçersin; izin verirsen çalışma özetin her mesajla gönderilir.

## Çalıştırma
- **Windows PC:** `index.html` dosyasını Chrome veya Edge ile aç. Veriler tarayıcıda kalıcı saklanır ve internet gerekmez.
- **Android tablet (uygulama olarak):** Klasörü HTTPS adresi olan herhangi bir statik barındırmaya yükle (GitHub Pages, Netlify Drop vb.). Adresi Chrome'da aç ve **Ana ekrana ekle / Yükle** seçeneğine dokun. İlk açılıştan sonra internetsiz çalışır.
- **PC ↔ tablet:** Ayarlar → *Yedeği indir* ile `.json` dosyası alınır, diğer cihazda *Yedekten geri yükle* ile açılır. Uygulama ayrıca her gün otomatik olarak yerel bir yedek alır ve son 5 günü saklar.

## Dosyalar
| Dosya | Görev |
|---|---|
| `data.js` | Kaynakların, bölümlerin, sayfa aralıklarının ve durumların başlangıç verisi |
| `engine.js` | Hız modeli, kapasite, simülasyon, tekrarlar, denemeler, GÜNÜ BİTİR, hedefler |
| `app-yeni.js`, `styles-yeni.css` | Yeni arayüz (index.html) |
| `app.js`, `styles.css` | Eski arayüz (index_eski.html) |
| `sw.js`, `manifest.webmanifest` | Çevrimdışı çalışma ve uygulama olarak yükleme |
| `tests/engine.test.js` | Motor testleri: `node --test tests/engine.test.js` |
