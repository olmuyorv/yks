/* YKS Asistanı – kullanıcının bildirdiği kaynak verisi.
   Biçim:  SRC id|ad|sınav|ders|ölçü(page/test)|başlangıç dk/birim tahmini
           ## Bölüm adı
           Başlık|başlangıç[-bitiş]|test sayısı|durum|not
   Durum: d=bitti t=yapılacak r=tekrar(🔁) w=eksik(⚠️) u=durumu belirtilmedi pN=N test çözüldü
   Bitiş verilmezse bir sonraki konunun başlangıcı-1 alınır. Kitabın son konusunun bitişi
   bilinmiyorsa boş bırakılır ve uygulama "Eksik bilgi" olarak sorar (uydurulmaz). */
(function (root) {
const RAW = `
SRC tytmat|TYT Matematik – Orijinal|TYT|Matematik|page|9
## 1. Bölüm
Temel Kavramlar|12|8|d
Tek ve Çift Sayılar|26|3|d
Basamak Kavramı|32|3|d
Özel Sayı Tanımlama|38|1|d
Ardışık Sayılar|40|4|d
Faktöriyel, Asal ve Aralarında Asal Sayılar|46|3|d
Bölme ve Bölünebilme|52|6|d
EBOB-EKOK|62|5|d
Rasyonel Sayılar|70|7|d
ÖSYM'de Çıkmış Sorular (1. Bölüm)|84||d
## 2. Bölüm
Birinci Dereceden Denklem ve Eşitsizlikler|92|6|d
Basit Eşitsizlikler|102|6|d
Mutlak Değer|112|7|d
Üslü Sayılar|124|8|d
Köklü Sayılar|138|9|d
Çarpanlara Ayırma|154|6|d
ÖSYM'de Çıkmış Sorular (2. Bölüm)|166||d
## 3. Bölüm
Oran-Orantı|172|7|d
Sayı Problemleri|184|8|d
Kesir Problemleri|200|4|d
Yaş Problemleri|206|3|d
İşçi Problemleri|212|4|t
Hareket Problemleri|218|7|t
ÖSYM'de Çıkmış Sorular (3. Bölüm)|231||u
## 4. Bölüm
Yüzde-Kâr-Zarar|240|7|t
Karışım Problemleri|252|4|t
Grafik Problemleri|258|2|t
Periyodik Durumlar|262|4|t
Sayısal ve Sözel Mantık|266|5|t
Problem Denemeleri|275|6|w
ÖSYM'de Çıkmış Sorular (4. Bölüm)|289||u
## 5. Bölüm
Permütasyon|296|5|r
Kombinasyon|304|4|t
Binom|312|2|t
Olasılık|316|5|t
İstatistik|328|4|t
ÖSYM'de Çıkmış Sorular (5. Bölüm)|334||u
## 6. Bölüm
Mantık|340|5|t
Kümeler ve Kartezyen Çarpım|350|7|t
Fonksiyon|364|9|d
Polinomlar|384|3|r
2. Dereceden Denklemler|392|4|w
ÖSYM'de Çıkmış Sorular (6. Bölüm)|399||u|Bitiş sayfası bildirilmedi

SRC acil|TYT Matematik – Acil|TYT|Matematik|page|8
## Konular
Sayı Kümeleri|3-6||d
Pozitif ve Negatif Sayılar|7-12||d
Tek Çift Sayılar|13-19||d
Ardışık Sayılar|20-25||d
Basamak Kavramı|26-35||t
En Küçük ve En Büyük Değer|36-41||t
Bölme İşlemi|42-47||t
Bölünebilme Kuralları|48-55||t
Faktöriyel|56-59||t
Asal Sayılar|60-67||t
EBOB-EKOK|68-78||t
Rasyonel Sayılar|79-89||t
Ondalık Sayılar|90-96||t
Basit Eşitsizlik|97-109||t
Mutlak Değer|110-121||t
Üslü Sayılar|122-133||t
Köklü Sayılar|134-145||t
İşlem Yeteneği|146-148||t
Çarpanlara Ayırma|149-162||t
Oran-Orantı|163-176||t
Birinci Dereceden Denklemler|177-186||t
Problemler|187-272||t
Mantık|273-287||t
Kümeler|288-306||t
Kartezyen Çarpım|307-313||t
Fonksiyon|314-345||t
Permütasyon|346-357||t
Kombinasyon|358-373||t
Binom-Olasılık|374-386||t
Grafikler-İstatistik|387-400||t

SRC problem|Orijinal Problemler Fasikülü|TYT|Matematik|test|20
## Problemler (TYT kitabıyla aynı sıra)
Oran-Orantı|||d
Sayı Problemleri|||d
Kesir Problemleri|||d
Yaş Problemleri|||d
İşçi Problemleri|||t|Test/sayfa sayısı bildirilmedi
Hareket Problemleri|||t|Test/sayfa sayısı bildirilmedi
Yüzde-Kâr-Zarar|||t|Test/sayfa sayısı bildirilmedi
Karışım Problemleri|||t|Test/sayfa sayısı bildirilmedi
Grafik Problemleri|||t|Test/sayfa sayısı bildirilmedi

SRC ilac|Matematiğin İlacı TYT Branş Denemesi|TYT|Matematik|test|55
## Denemeler
Branş Denemeleri|||t|Deneme sayısı bildirilmedi

SRC aytmat|AYT Matematik – Orijinal|AYT|Matematik|page|10
## 1. Bölüm
Polinomlar|8-23|10|t
2. Dereceden Denklemler|24-39|9|t
Karmaşık Sayılar|40-43|2|t
Eşitsizlikler|44-61|9|t
Parabol|62-79|9|t
ÖSYM (1. Bölüm)|80-83||t
## 2. Bölüm
Trigonometri I|88-107|10|t
Trigonometri II|108-115|4|t
Trigonometri III|116-129|7|t
Trigonometri IV|130-139|5|t
Fonksiyonlar|142-179|19|t
Logaritma|182-207|15|t
Diziler|208-227|12|t
ÖSYM (2. Bölüm)|228-233||t
## 3. Bölüm
Limit|238-267|15|t
Türev|268-329|32|t
İntegral|332-381|26|t
ÖSYM (3. Bölüm)|382-386||t
## 4. Bölüm
Permütasyon|390-395|3|t
Kombinasyon|396-401|3|t
Binom|402-405|3|t
Olasılık|406-413|4|t
ÖSYM (4. Bölüm)|414-416||t

SRC geo|Geometri – Orijinal (TYT+AYT)|TYT+AYT|Geometri|page|10
## 1. Bölüm: Üçgenler
Temel Kavramlar ve Doğruda Açılar|8|3|d
Üçgende Açılar|14|8|d
Dik ve Özel Üçgenler|28|10|p4
İkizkenar Üçgen|46|6|t
Eşkenar Üçgen|56|6|t
Açıortay|66|6|t
Kenarortay|76|6|t
Eşlik-Benzerlik|86|13|t
Üçgende Merkezler|110|3|t
Üçgende Alan|116|11|t
Açı-Kenar Bağıntıları|137|4|t
ÖSYM (1. Bölüm)|145||t
## 2. Bölüm: Dörtgenler
Çokgenler|151|9|t
Dörtgenler|167|5|t
Deltoid|175|3|t
Paralelkenar|179|10|t
Eşkenar Dörtgen|197|6|t
Dikdörtgen|207|10|t
Kare|225|9|t
Yamuk|241|9|t
ÖSYM (2. Bölüm)|257||t
## 3. Bölüm: Çember
Çemberde Açı|262|9|t
Çemberde Uzunluk|278|11|t
Dairede Çevre ve Alan|298|11|t
ÖSYM (3. Bölüm)|318||t
## 4. Bölüm: Analitik
Noktanın Analitiği|323|8|t
Doğrunun Analitiği|337|11|t
Analitik Düzlemde Dönüşümler|358|7|t
Çemberin Analitiği|370|9|t
ÖSYM (4. Bölüm)|386||t
## 5. Bölüm: Katı Cisimler
Prizmalar|390|11|t
Piramit|410|7|t
Küre|422|3|t
Dönel Cisimler|426|1|t
ÖSYM (5. Bölüm)|428||t|Bitiş sayfası bildirilmedi

SRC tytfiz|TYT Fizik – 3D|TYT|Fizik|page|8
## 01-04 (bitti)
01 Fizik Bilimine Giriş|11-23||d
02 Madde ve Özellikleri|25-43||d
03 Basınç|45-69||d
04 Kaldırma Kuvveti|71-83||d
## 05 Isı-Sıcaklık-Genleşme
Isı-İç Enerji|85||t
Termometreler|87||t
Isı Alış-Verişi|91||t
Hal Değişimi|95||t
Isının Yayılma Yolları|99||t
Genleşme|101||t
Küresel Isınma|107||t
Karma|109||t
ÖSYM|113||t
Gündelik Hayatta Fizik|117||t
TÜMEVARIM-I|119||t
## 06 Hareket
Hareket Kavramı|127||t
Temel Kavramlar|129||t
Düzgün Doğrusal Hareket|133||t
İvme|139||t
Boyutlu Cisimler|141||t
Karma|143||t
ÖSYM|145||t
Gündelik Hayatta Fizik|147||t
## 07 Newton Yasaları
Kuvvet|149||t
1. Yasa|151||t
2. Yasa|153||t
3. Yasa|155||t
Sürtünme|157||t
Dinamik Karma|159||t
ÖSYM|163||t
Gündelik Hayatta Fizik|165||t
## 08 İş-Güç-Enerji
İş|167||t
Güç|169||t
Enerji|171||t
Enerji Korunumu|173||t
Enerji Kaynakları|177||t
Karma|179||t
ÖSYM|181||t
Gündelik Hayatta Fizik|183||t
TÜMEVARIM-II|185||t
## 09 Elektrik ve Manyetizma
Elektrostatik|189||t
Direnç|195||t
Akım-Potansiyel|199||t
Üreteçler|205||t
Elektrik Enerjisi-Güç|209||t
Lambalı Devreler|211||t
Mıknatıslar|217||t
Akım-Manyetik Alan|219||t
Karma|221||t
ÖSYM|223||t
Gündelik Hayatta Fizik|225||t
TÜMEVARIM-III|227||t
## 10 Optik
Aydınlanma|231||t
Gölge|233||t
Düzlem Ayna|237||t
Küresel Ayna|241||t
Kırılma|247||t
Renkler|255||t
Mercekler|257||t
ÖSYM|263||t
Gündelik Hayatta Fizik|267||t
TÜMEVARIM-IV|269||t
## 11 Dalgalar
Genel Özellikler|273||t
Ses|275||t
Yay Dalgaları|279||t
Su Dalgaları|285||t
Gündelik Hayatta Fizik|291||t
TÜMEVARIM-V|293||t|Bitiş sayfası bildirilmedi

SRC aytfiz|AYT Fizik – 3D|AYT|Fizik|page|9
## 01 Kuvvet ve Denge
Vektörler|7||t
Kuvvet-Denge|13||t
Tork-Denge|19||t
Ağırlık Merkezi|29||t
Basit Makineler|37||t
ÖSYM|43||t
Gündelik Hayatta Fizik|45||t
## 02 Hareket
Doğrusal Hareket|47||t
Sabit Hızlı İki Cisim|53||t
Bileşke-Bağıl Hareket|57||t
Düşey Atışlar|61||t
Hava Direnci|65||t
İki Boyutta Atışlar|67||t
Karma|73||t
ÖSYM|77||t
Gündelik Hayatta Fizik|81||t
## 03 Enerji ve Momentum
Newton|83||t
İş-Güç-Enerji|93||t
Mekanik Enerji Korunumu|97||t
Korunmayan Sistemler|101||t
Yayda Enerji|105||t
İtme-Momentum|107||t
ÖSYM|115||t
Gündelik Hayatta Fizik|117||t
TÜMEVARIM-I|119||t
## 04 Çembersel ve Harmonik Hareket
Düzgün Çembersel Hareket|123||t
Açısal Momentum|131||t
Kütle Çekim-Kepler|137||t
Basit Harmonik Hareket|141||t
ÖSYM|147||t
Gündelik Hayatta Fizik|149||t
## 05 Elektrik
Elektriksel Kuvvet-Alan|151||t
Potansiyel Enerji|155||t
Potansiyel|157||t
Paralel Levhalar|159||t
Sığaçlar|165||t
Karma|169||t
ÖSYM|173||t
Gündelik Hayatta Fizik|177||t
TÜMEVARIM-II|179||t
## 06 Manyetizma
Manyetik Alan|181||t
Manyetik Kuvvet|189||t
Yüklü Parçacık|193||t
İndüksiyon|195||t
Alternatif Akım|201||t
Transformatör|205||t
ÖSYM|207||t
Gündelik Hayatta Fizik|211||t
## 07 Dalgalar
Su Dalgası Kırınım|213||t
Girişim|215||t
Tek-Çift Yarık|221||t
Doppler|227||t
Elektromanyetik Dalgalar|229||t
ÖSYM|235||t
Gündelik Hayatta Fizik|239||t
## 08 Atom Fiziği
Thomson-Rutherford|241||t
Bohr|243||t
Atomun Uyarılması|247||t
Modern Atom Teorisi|251||t
Big-Bang|253||t
Atomaltı Parçacıklar|255||t
Radyoaktivite|261||t
ÖSYM|265||t
## 09 Modern Fizik
Özel Görelilik|269||t
Siyah Cisim Işıması|275||t
Fotoelektrik|277||t
Compton|285||t
İkili Yapı-De Broglie|287||t
ÖSYM|289||t
Gündelik Hayatta Fizik|293||t
TÜMEVARIM-III|295||t
## 10 Modern Fizik Uygulamaları
Görüntüleme Cihazları|299||t
Yarı İletken|301||t
Süperiletkenlik|303||t
Nanoteknoloji|305||t
Lazer|307||t
Modern Fizik Uygulamaları|309||t
Gündelik Hayatta Fizik|311||t|Bitiş sayfası bildirilmedi

SRC tytkim|TYT Kimya – 3D|TYT|Kimya|page|8
## 01-02 (bitti)
01 Kimya Bilimi|9-27||d
02 Atomun Yapısı ve Periyodik Sistem|29-63||d
## 03 Kimyasal Türler Arası Etkileşimler
Kimyasal Türler|65||d
Atom ve İyonların Lewis Yapısı|67||d
İyonik Bileşik Oluşumu-Adlandırma|69||t
İyonik Bileşiklerin Çözünmesi|73||t
ÖSYM|75||t
Kovalent Bileşikler|77||t
Polarlık|81||t
Metalik Bağ|83||t
ÖSYM|85||t
Van der Waals-H Bağı|87||t
Fiziksel-Kimyasal Değişim|91||t
ÖSYM|95||t
## 04 Maddenin Halleri
Katılar|97||t
Sıvılar|99||t
Gazlar|103||t
Hal Değişimi|105||t
ÖSYM|109||t
## 05 Doğa ve Kimya
Su ve Hayat|111||t
Çevre Kimyası|113||t
ÖSYM|117||t
TÜMEVARIM-II|119||t
## 06 Kimyasal Hesaplamalar
Kütlenin Korunumu|131||t
Sabit Oranlar|133||t
Katlı Oranlar|139||t
ÖSYM|143||t
Mol|145||t
ÖSYM|151||t
Denkleştirme|153||t
Yanma|155||t
Asit-Baz Tepkimeleri|157||t
Analiz-Sentez|159||t
ÖSYM|161||t
Mollü Geçiş|163||t
Sınırlayıcı Bileşen|165||t
Saflık-Formül|167||t
ÖSYM|169||t
## 07 Karışımlar
Homojen-Heterojen|171||t
Kütlece Yüzde|175||t
Derişim-ppm|179||t
Koligatif Özellikler|181||t
ÖSYM|185||t
Tanecik Boyutu|187||t
Yoğunluk|189||t
Çözünürlük|191||t
Kaynama Noktası|193||t
ÖSYM|195||t
TÜMEVARIM-III|197||t
## 08 Asitler, Bazlar, Tuzlar
Asit-Baz Özellikleri|209||t
Nötralleşme|213||t
pH-pOH|215||t
ÖSYM|217||t
Metallerle Tepkime|219||t
Kullanım Alanları|221||t
Fayda-Zarar|223||t
Tuzlar|225||t
ÖSYM|227||t
## 09 Kimya Her Yerde
Temizlik Maddeleri|229||t
Polimerler|231||t
Kozmetik-İlaç|233||t
Hazır Gıdalar|235||t
Yağlar|237||t
ÖSYM|239||t
TÜMEVARIM-IV|241||t
## 10 Beceri Temelli Yeni Nesil Sorular
Beceri Temelli Yeni Nesil Sorular|245-255||t|Sayfa aralığı yaklaşık (s.245-255) – kontrol et

SRC aytkim|AYT Kimya – Görkem Şahin|AYT|Kimya|page|8
## 1. Modern Atom Teorisi
Kuantum Modeli|5||t
Orbitaller|9||t
Periyodik Sistem|13||t
Elementler-Yükseltgenme|19||t
Testler|21||t
Çıkmışlar|29||t
## 2. Gazlar
Gaz Yasaları|35||t
İdeal Gaz|43||t
Kısmi Basınç|49||t
Kinetik Teori-Difüzyon|55||t
Gerçek Gazlar-Faz Diyagramı|57||t
Testler|59||t
Çıkmışlar|65||t
## 3. Sıvı Çözeltiler
Etkileşimler|71||t
Derişim|73||t
Koligatif Özellikler|81||t
Çözünürlük|85||t
Testler|93||t
Çıkmışlar|99||t
## 4. Enerji
Isı Değişimi|107||t
Oluşum Entalpisi|109||t
Hess-Bağ Enerjileri|115||t
Testler|117||t
Çıkmışlar|125||t
## 5. Hız
Tepkime Hızları|127||t
Hız Bağıntıları|131||t
Etki Eden Faktörler|133||t
Çıkmışlar|139||t
## 6. Denge
Kimyasal Denge|149||t
Etki Eden Faktörler|157||t
Testler|161||t
Çıkmışlar|165||t
## 7. Sulu Çözelti Dengesi
Otoiyonizasyon-pH|169||t
Asit-Baz Tanımları|171||t
pH-pOH Hesapları|173||t
Asit-Baz Kuvveti|177||t
Nötralleşme-Tampon-Titrasyon|179||t
Tampon-Hidroliz-Titrasyon|181||t
Testler|183||t
Çıkmışlar|187||t
## 8. Çözünürlük Dengesi
Çözünürlük Çarpımı|193||t
Testler|197||t
Çıkmışlar|201||t
## 9. Kimya ve Elektrik
Aktiflik-Redoks|203||t
Elektrotlar|207||t
Elektroliz|213||t
Elektroliz-Korozyon|215||t
Test|217||t
Çıkmışlar|219||t
## 10. Karbon Kimyası
Organik-Anorganik|227||t
Doğada Karbon|229||t
Lewis-Hibritleşme-Geometri|231||t
Değerlendirme|235||t
İzomeri|239||t
Alkanlar|241||t
Alkenler|247||t
Alkinler|253||t
Aromatikler|259||t
Değerlendirme|263||t
Fonksiyonel Gruplar|269||t
Alkoller-Eterler|271||t
Aldehit-Keton|277||t
Karboksilik Asit-Ester|281||t
Testler|285||t
Çıkmışlar|291||t
Fosil Yakıtlar|299||t
Enerji Kaynakları|301||t|Bitiş sayfası bildirilmedi

SRC tytbio|TYT Biyoloji – Biyotik|TYT|Biyoloji|page|6.5
## Ünite 1 Yaşam Bilimi
Canlıların Ortak Özellikleri ve Grafik Yorumlama|9||d
Bilimsel Yöntem|19||t
İnorganik Maddeler|23||d
Organik Bileşiklere Giriş-Karbonhidratlar|29||t
Karbonhidratlar|31||t
Lipitler|35||t
Proteinler|39||t
Karma|43||t
Enzimler|45||t
Vitamin-Nükleik Asit-ATP-Hormon|53||t
Ünite Değerlendirme|59||t
## Ünite 2 Hücre
Hücre Zarı|71||t
Difüzyon-Osmoz|73||t
Aktif Taşıma-Endo/Ekzositoz|77||t
Karma|79||t
Sitoplazma-Ribozom-ER|83||t
Golgi-Koful-Lizozom|87||t
Sentrozom-Mitokondri-Plastit|89||t
Çekirdek-Hücre İskeleti-Çeper|93||t
Değerlendirme|95||t
## Ünite 3 Canlılar Dünyası
Sınıflandırma|113||t
Bakteri-Arke|119||t
Bakteri-Arke-Protista|125||t
Protista-Bitki-Mantar|129||t
Hayvanlar|133||t
Virüsler|137||d
Değerlendirme|141||t
## Ünite 4 Hücre Bölünmeleri
Mitoz|151||t
Eşeysiz Üreme|161||t
Mayoz|167||t
Eşeyli Üreme|175||t
Değerlendirme|179||t
## Ünite 5 Kalıtım
Kalıtıma Giriş|193||t
Mendel|197||t
Kontrol Çaprazı-Eş Baskınlık-Çok Alellik|203||t
Kan Grupları|207||t
Eşeye Bağlı Kalıtım-Soyağacı|211||t
Mitokondriyal Kalıtım-Mutasyon|219||t
Değerlendirme|221||t
## Ünite 6 Ekoloji
Ekosistem|233||t
Çevre Sorunları|241||t
Değerlendirme|247||t|Bitiş sayfası bildirilmedi

SRC aytbio|AYT Biyoloji – Biyotik|AYT|Biyoloji|page|6.5
## Ünite 1 İnsan Fizyolojisi
Sinir Sistemi|9||t
Sinir Sistemi – Tekrar|25||t
Endokrin Sistem|29||t
Endokrin Sistem – Tekrar|37||t
Duyu Organları|41||t
Duyu Organları – Tekrar|49||t
Destek ve Hareket|53||t
Destek ve Hareket – Tekrar|61||t
Sindirim|65||t
Sindirim – Tekrar|75||t
Dolaşım|81||t
Dolaşım – Tekrar|95||t
Solunum|101||t
Solunum – Tekrar|109||t
Üriner Sistem|113||t
Üriner Sistem – Tekrar|123||t
Üreme-Embriyonik Gelişim|127||t
Üreme-Embriyonik Gelişim – Tekrar|137||t
## Ünite 2 Genden Proteine
Nükleik Asitler|145||t
Genetik Şifre-Protein Sentezi|155||t
Biyoteknoloji|163||t
Değerlendirme|167||t
## Ünite 3 Enerji Dönüşümleri
Canlılık ve Enerji|175||t
Fotosentez|179||t
Fotosentez-Kemosentez|191||t
Hücresel Solunum-Fermantasyon|193||t
Fotosentez-Solunum|205||t
Değerlendirme|207||t
## Ünite 4 Bitki Biyolojisi
Bitkinin Temel Kısımları|215||t
Hormonlar-Hareket|229||t
Beslenme-Taşıma|235||t
Eşeyli Üreme|243||t
Değerlendirme|251||t
## Ünite 5 Ekoloji
Komünite|259||t
Popülasyon|263||t
Canlılar ve Çevre|267||t
Değerlendirme|271||t|Bitiş sayfası bildirilmedi

SRC retro|TYT Türkçe – Retro|TYT|Türkçe|page|7
## Anlam
Sözcükte Anlam|1-21|10|u
Cümlede Anlam|23-43|10|u
Paragrafta Anlam|45-120|37|u
## Dil Bilgisi
Ses Bilgisi|122-127|3|u
Yazım Kuralları|129-136|4|u
Noktalama|138-145|4|u
Ses-Yazım-Noktalama Karma|147-149|2|u
Sözcükte Yapı|151-163|6|u
Sözcük Türleri|165-190|12|u
Fiil, Fiilimsi, Ek Fiil, Çatı|192-212|10|u
Sözcük Türleri-Fiilimsiler Karma|214-218|3|u
Cümlenin Ögeleri / Cümle Türleri|220-242|11|u
Anlatım Bozuklukları|244-260|8|u
Dil Bilgisi Karma|262-270|5|u

SRC ritim|Paragrafın Ritmi|TYT|Türkçe|test|18
## Testler
Paragraf Testleri|1-98|98|p13
`;

const EXAM_OF = { TYT: 'TYT', AYT: 'AYT', 'TYT+AYT': 'TYT+AYT' };

function parse() {
  const sources = [];
  let src = null, section = '';
  for (const lineRaw of RAW.split('\n')) {
    const line = lineRaw.trim();
    if (!line) continue;
    if (line.startsWith('SRC ')) {
      const [id, name, exam, subject, measure, prior] = line.slice(4).split('|');
      src = { id, name, exam: EXAM_OF[exam], subject, measure, prior: parseFloat(prior), units: [] };
      sources.push(src); section = ''; continue;
    }
    if (line.startsWith('## ')) { section = line.slice(3); continue; }
    const [title, range, tests, st, note] = line.split('|');
    let start = null, end = null;
    if (range) {
      const m = range.split('-');
      start = parseInt(m[0], 10);
      end = m[1] ? parseInt(m[1], 10) : undefined; // undefined => türetilecek
    }
    let status = { d: 'done', t: 'todo', r: 'review', w: 'weak', u: 'unknown' }[st] || 'todo';
    let doneTests = 0;
    if (st && st[0] === 'p') { status = 'doing'; doneTests = parseInt(st.slice(1), 10); }
    src.units.push({ id: src.id + '-' + (src.units.length + 1), section, title, start, end,
      tests: tests ? parseInt(tests, 10) : null, status, doneTests, note: note || '' });
  }
  // Bitişleri türet: bir sonraki konunun başlangıcı - 1. Son konu: bilinmiyorsa null.
  for (const s of sources) {
    s.units.forEach((u, i) => {
      if (u.start == null) { u.end = null; return; }
      if (u.end === undefined) {
        const next = s.units.slice(i + 1).find(n => n.start != null);
        u.end = next ? next.start - 1 : null;
      }
    });
    for (const u of s.units) {
      const amt = u.start != null && u.end != null ? u.end - u.start + 1 : null;
      if (s.measure === 'test' && u.status === 'doing') u.done = u.doneTests;
      else if (u.status === 'doing' && amt && u.tests) u.done = Math.round(amt * u.doneTests / u.tests);
      else u.done = (u.status === 'done' || u.status === 'review') && amt ? amt : 0;
      delete u.doneTests;
    }
  }
  return sources;
}

/* TYT Matematik (Orijinal) konularının tekrarı Acil Matematik'in aynı konusundan yapılır.
   Eşi olmayan konular (ÖSYM bölümleri, Polinomlar, 2. Dereceden Denklemler) kendi kitabından tekrar edilir. */
const REVIEW_MAP = {
  reviewSource: 'acil', from: ['tytmat'], version: 1,
  map: {
    'Temel Kavramlar': ['Sayı Kümeleri', 'Pozitif ve Negatif Sayılar', 'En Küçük ve En Büyük Değer'],
    'Tek ve Çift Sayılar': ['Tek Çift Sayılar'],
    'Basamak Kavramı': ['Basamak Kavramı'],
    'Özel Sayı Tanımlama': ['İşlem Yeteneği'],
    'Ardışık Sayılar': ['Ardışık Sayılar'],
    'Faktöriyel, Asal ve Aralarında Asal Sayılar': ['Faktöriyel', 'Asal Sayılar'],
    'Bölme ve Bölünebilme': ['Bölme İşlemi', 'Bölünebilme Kuralları'],
    'EBOB-EKOK': ['EBOB-EKOK'],
    'Rasyonel Sayılar': ['Rasyonel Sayılar', 'Ondalık Sayılar'],
    'Birinci Dereceden Denklem ve Eşitsizlikler': ['Birinci Dereceden Denklemler'],
    'Basit Eşitsizlikler': ['Basit Eşitsizlik'],
    'Mutlak Değer': ['Mutlak Değer'],
    'Üslü Sayılar': ['Üslü Sayılar'],
    'Köklü Sayılar': ['Köklü Sayılar'],
    'Çarpanlara Ayırma': ['Çarpanlara Ayırma'],
    'Oran-Orantı': ['Oran-Orantı'],
    'Sayı Problemleri': ['Problemler'], 'Kesir Problemleri': ['Problemler'], 'Yaş Problemleri': ['Problemler'],
    'İşçi Problemleri': ['Problemler'], 'Hareket Problemleri': ['Problemler'], 'Yüzde-Kâr-Zarar': ['Problemler'],
    'Karışım Problemleri': ['Problemler'], 'Grafik Problemleri': ['Problemler'], 'Periyodik Durumlar': ['Problemler'],
    'Sayısal ve Sözel Mantık': ['Problemler'], 'Problem Denemeleri': ['Problemler'],
    'Permütasyon': ['Permütasyon'], 'Kombinasyon': ['Kombinasyon'],
    'Binom': ['Binom-Olasılık'], 'Olasılık': ['Binom-Olasılık'],
    'İstatistik': ['Grafikler-İstatistik'],
    'Mantık': ['Mantık'],
    'Kümeler ve Kartezyen Çarpım': ['Kümeler', 'Kartezyen Çarpım'],
    'Fonksiyon': ['Fonksiyon'],
  },
};

const api = { seedSources: parse, REVIEW_MAP };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.YKSData = api;
})(typeof window !== 'undefined' ? window : globalThis);
