# Yıldız Futbolcu 26/27 — Çevrimdışı Futbol Kariyer Oyunu

Klasik "tek oyunculu yıldız kariyeri" türünden ilham alan, **2026–27** verileriyle, **tamamen internetsiz** çalışan,
telefon + tablet + masaüstü uyumlu futbol kariyer ve maç içi kontrol oyunu. (Orijinal isim/tasarım; herhangi bir
mevcut oyunun kopyası değildir.)

```bash
npm install        # yalnızca geliştirme araçları (çalışma zamanı bağımlılığı YOK)
npm run dev        # geliştirme sunucusu
npm test           # 103 birim/entegrasyon testi (motor, maç, VAR, kayıt, denge, Aşama 2–8)
npm run build      # dist/ — statik, çevrimdışı PWA (Service Worker dahil)
```

## 1. Teknoloji ve çevrimdışı mimari kararı

| Karar | Gerekçe |
|---|---|
| **TypeScript + Vite**, çalışma zamanında **sıfır bağımlılık** (React yok) | Küçük paket (~68 KB gzip), hızlı açılış, eski telefonlarda bile akıcı; kırılacak 3. parti kod yok. |
| **HTML5 Canvas** (maç), **DOM + CSS Grid** (menüler) | Canvas 60 FPS fizik/efekt için; menüler erişilebilir ve duyarlı. |
| **IndexedDB (birincil) + localStorage (yedek)** | Dünya ~3.6 MB; IndexedDB büyük veri için, localStorage IndexedDB yoksa devreye girer. |
| **PWA Service Worker** (derlemede otomatik üretilir) | İlk açılıştan sonra %100 internetsiz. `base: './'` ile **Capacitor / Electron** paketlemeye hazır. |
| **Deterministik RNG** (durumu kayda yazılır) | Aynı tohum = aynı dünya; test edilebilir simülasyon. |

## 2. Klasör yapısı

```
src/
  core/      rng.ts (kayıtlı RNG) · types.ts (tüm veri şeması) · util.ts
  data/      leagues.ts · clubsTurkey.ts · clubsEurope.ts · names.ts · stadiums.ts · schema.ts (derbiler)
  engine/    worldGen · ratings · playerGen · fixtures · quickSim · season · aging · transfers
             career (antrenman, mağaza, etkinlik, sponsor, teklif) · drama (başkan/hoca/isyan/medya)
             atmosphere (önem, seyirci, koreografi, meşale) · var (VAR karar motoru)
  match/     moment.ts (pozisyon fiziği) · liveMatch.ts (dakika dakika maç) · render.ts (canvas)
  storage/   saves.ts (5 slot + yedek + dosyaya aktar/içe al)
  ui/        app.ts · dom.ts · screens/ (menu, newCareer, hub, match, seasonEnd)
tests/       engine · moment · live · storage · balance
```

## 3. Ligler ve veri şeması

- **Türkiye piramidi (5 basamak):** Süper Lig (18) → 1. Lig (20) → 2. Lig Beyaz/Kırmızı (2×18) → 3. Lig (4×16) →
  Bölgesel Amatör Lig (2×16, kurgusal yerel kulüpler — en alttan başlama).
  Terfi/düşme: 3↓/2+PO↑ · 4↓/grup başı 1+PO↑ · grup başı 2↓/2↑ · BAL'dan 8↑. Grup dağılımı otomatik dengelenir.
- **Avrupa ilk 10:** İngiltere, İtalya, İspanya, Almanya, Fransa, Hollanda, Portekiz, Belçika, Çekya + Türkiye.
- **Oyuncu satırı:** `"Ad Soyad|POZ|DoğumYılı|Ülke|OVR"` — kadro 24'e prosedürel oyuncularla tamamlanır.
  Yeni kulüp/oyuncu eklemek için ilgili `data/*.ts` dizisine satır eklemek yeterli.
- ⚠️ Kadrolar ve alt lig grupları **2026 yazı itibarıyla bilinen en iyi tahmindir**; yaz transferleri sonrası
  `data/` dosyalarından güncellenmelidir. Başkan/hoca isimleri bilerek **kurgusaldır** (gerçek kişiler hakkında
  uydurma kriz haberi üretmemek için).

## 4. Yaşlanma motoru (`engine/aging.ts`)
Her sezon sonunda **kullanıcı dahil herkes 1 yaş büyür**. Özellikler 4 gruba ayrılır (fizik / teknik / bitiricilik / zihinsel):
17–21 hızlı gelişim · 22–27 zirve · 28–31 tecrübe↑ hız↓ · 32+ hız/dayanıklılık belirgin düşüş, liderlik ve bitiricilik dirençli.
Gelişim potansiyel farkı ve oynama süresiyle ölçeklenir. Emeklilik olasılığı yaş, güç, kulüpsüzlük, ağır sakatlık ve forma
göre hesaplanır; emekli oyuncu kariyer istatistikleriyle arşive yazılır. Her kulübe her sezon 1–3 altyapı oyuncusu
katılır (%4 "harika çocuk").

## 5. VAR sistemi (`engine/var.ts`)
Olay → AVAR kontrolü → gerekirse saha kenarı monitörü (OFR) → karar.
Ofsayt (kalibre çizgi, cm cinsinden) · penaltı/temas şiddeti eşikleri · elle oynama (kol pozisyonu + mesafe) ·
kırmızı kart yükseltme/düşürme · gole kaleciye faul. Kararlar skora, kartlara, oyuncu puanına ve istatistiklere işlenir;
ekranda kamera açısı + donmuş kare + ofsayt çizgileri + monitör + karar sekansı oynar; maç sonu raporunda ve TV
yorumcularında (eski hakem yorumcu) özetlenir.

## 6. Bu sürümde çalışan özellikler
- Maç içi kontrol: şut (sürükle: uzunluk = güç, kavis = falso), aşırtma, pas, verkaç ("pas iste"), çalım/koşu,
  kafa vuruşu, serbest vuruş (baraj), penaltı; klavye + fare + dokunmatik.
- Kondisyon/form/moral/hoca güveni/takım uyumu/taraftar/şöhret saha performansını ve kadroya girmeyi etkiler.
- Tribünler: gerçek stadyum profilleri (koltuk renk/deseni, çatı, kat, pist), doluluk (boş koltuklar görünür),
  maç önemine göre seyirci, koreografiler, meşale + duman, sahaya giren taraftar ve güvenlik kovalamacası.
- Kulüp dramı: hoca kovulmaları, başkan değişimi, mali kriz, ödenmeyen maaş, oyuncu isyanı, sözleşme feshi,
  antrenmanı asma (ceza riski), gazete manşetleri, TV yorumcuları.
- Mağaza (mülk, araba, tekne/yat, helikopter/jet, lüks, kişisel ekip; kira geliri) ve şöhret kazandıran etkinlikler;
  sponsorluk teklifleri.
- Transfer/kiralık/sözleşme yenileme teklifleri, YZ transferleri, sezon sonu raporu, emeklilik ve kariyer özeti.
- 5 kariyer slotu, otomatik kayıt, yedek kopya, JSON dosyasına aktar/içe al.

## 6b. Aşama 2 — tamamlandı (v2)
- **Hava & zemin** (`engine/conditions.ts`): iklim bölgesi (Erzurum/Kars soğuk, Karadeniz yağışlı, Antalya sıcak; Avrupa iklimleri) + takvim ayı →
  açık/bulutlu/yağmur/sağanak/kar/sis, ıslak/ağır/çamur/karlı/donmuş zemin, rüzgâr, gündüz/akşam/gece. Top fiziği (rüzgâr sürüklenmesi, zemin sürtünmesi),
  pas hatası, oyuncu hızı, yorgunluk, sakatlık riski ve gol beklentisi değişir; ıslak zeminde kaleci topu sektirebilir → **dönen top** pozisyonu.
  Ekranda yağmur, kar, sis, gece projektörleri, çamur/kar aşınması, karda turuncu top ve mavi çizgiler.
- **Hakemler & disiplin** (`engine/referee.ts`): ülke başına kurgusal hakem havuzu (kalite, kartçılık, avantaj, penaltı cesareti, baskı);
  önemli maça iyi hakem. Her 4. sarıda 1 maç, kırmızıda 1–3 maç ceza; cezalı oyuncu kadroya giremez. **Hakeme itiraz** (kaptan daha az risk),
  tartışmalı maç sonrası Hakem Kurulu açıklamaları.
- **xG**: her şut için mesafe/açı/baskı tabanlı beklenen gol; maç raporunda takım xG + şut sayıları, kişisel xG.
- **İmza hareketleri** (`engine/identity.ts`): 8 imza (uzak direğe plase, hava hakimi, buz gibi penaltı, uzun pas, frikik ustası,
  çalım+patlama, ceza sahası tilkisi, uzaktan füze) — maç fiziğinde gerçek bonus ve "İMZA HAREKETİ!" anlatımı.
- **Kaptanlık & duran top sırası**: liderlik/yaş/ilişkilerle pazubent; penaltı/frikik/korner sırası.
- **Akış (flow)**: başarılı çalım/pas/gol ile "akışta" (isabet bonusu), kaçan net fırsat/top kaybında "gergin" (nişan titrer, sapma artar).
- **Saha kenarı**: hocaya taktik önerisi (vakit eritme, kontra, yüksek pres, tüm hatlarla hücum), rol değişimi (ceza sahasına gir, kanada aç,
  geriye yardım, serbest rol); rakip hocalar da skora göre taktik değiştirir. Telefonda alttan açılan çekmece.
- **Tribün sesi**: Web Audio ile çevrimdışı sentez — uğultu son dakikalarda ve yakın skorda yükselir; gol kükremesi, "uuuh", ıslık, davul, hakem düdüğü.

## 6c. Aşama 3 — tamamlandı (v3)
- **Ulusal kupalar** (`engine/cups.ts`): Türkiye Kupası 1.–4. basamaktan 138 takımla (üst sıradakiler bay geçer, alt lig takımı ev sahibi);
  diğer 9 ülkede FA Cup, Copa del Rey, Coppa Italia, DFB-Pokal, Coupe de France, KNVB Beker, Taça de Portugal, Belçika ve Çekya kupaları.
  Tek maç eleme, uzatma, penaltılar; "DEV AVLADI" manşetleri. Kupa galibi Avrupa Ligi'ne gider.
- **Avrupa kupaları**: Şampiyonlar Ligi / Avrupa Ligi / Konferans Ligi — lig sırası + ülke kontenjanı ile 36'şar takım, 8 maçlık lig aşaması
  (aynı ülke eşleşmesi yok), 9–24 play-off, ilk 8 son 16'da, tek maç eleme ve tarafsız sahada final; tarafsız hakem, "AVRUPA GECESİ" atmosferi, para ödülleri.
- **Canlı uzatma ve oynanabilir penaltı atışları**: 105+ / 120+ uzatmaları, uzatmada ek pozisyon anları; atışlarda sıra sana gelince
  penaltıyı kendin atarsın, diğer atışlar aynı fizik motoruyla canlı oynanır (atıcı adı ve forma renkleriyle), skor tablosu, ani ölüm.
- **Milli takım** (`engine/national.ts`): 42 ülke, form/güç/şöhrete göre 26 kişilik kadro daveti (ara hafta başında), Uluslar Ligi,
  EURO / Dünya Kupası elemeleri, vize (ev sahibi / grup / play-off), yaz turnuvası: grup + son 16 → final (EURO 2028, Dünya Kupası 2030, EURO 2032 Türkiye-İtalya).
  Milli maçlar kulüp istatistiğine ve kart cezalarına yazılmaz; ilk davet, ilk maç ve ilk gol haber/manşet olur.
- **Bireysel ödüller** (`engine/awards.ts`): her ligde Gol Kralı, Asist Kralı, Yılın Oyuncusu, Yılın Genç Oyuncusu; 10 büyük ligden Altın Top ilk 10 oylaması.
  Ödüller vitrine (🏅) ve şöhrete işlenir, sezon sonu raporunda gösterilir.
- **Haftalık akış** (`engine/pending.ts`): aynı haftada milli maç → kupa → lig sırasıyla oynanır; her biri canlı oynanabilir veya simüle edilebilir.
- Ana sayfada kupa ve milli takım kartları, Lig sekmesinde kupa eşleşmeleri ve Avrupa lig aşaması tablosu, Oyuncu sekmesinde milli takım ve ödül vitrini.
- Kayıt sürümü 3: eski kayıtlara kupalar ve milli takım otomatik eklenir.

## 6d. Aşama 4 — tamamlandı (v4)
- **Soyunma odası grupları** (`engine/locker.ts`): tecrübeliler, gençler, yerliler, yabancılar; her grubun lideri, morali ve sana desteği.
  Destek takım uyumunu ve hocanın güvenini belirler; moral çökerse liderler hocaya cephe alır (hoca koltuğu sallanır).
- **İlişki ağı**: her takım arkadaşıyla ilişki puanı; birlikte gol/asist bağı güçlendirir, yakın arkadaşlar maç anlarında pas uyumu bonusu verir.
  Yakın arkadaş gidince moral düşer; yıllar sonra başka kulüpte buluşursanız eski uyum korunur.
- **Hocayla özel görüşme** (4 haftada bir): daha fazla süre (takip edilen söz: 4 haftada 2 maç), mevki değişikliği (5 haftalık deneme),
  transfer önerisi (eski dostlar / serbest oyuncular), ayrılık talebi (başkan reddedebilir ya da transfer listesine konursun).
- **Kriz / fırsat olayları** (seçimli): transfer dedikodusu, erken dönüş baskısı (nüksetme riski), forma rakibinin basın çıkışı, ağabeyden mentorluk,
  gençlerin gece daveti (basına sızma riski), maaş boykotu, hastane ziyareti, sürpriz teklif. Cevap verilmezse varsayılan seçenek uygulanır.
- **Röportajlar**: maç önü basın toplantısı ve maç sonu karma bölge — alçakgönüllü / iddialı / takımı savunan / taraftara seslenen.
  İddialı "gol atacağım" sözü akışa hızlı sokar; tutarsan manşet, tutamazsan alay konusu olursun.
- **Sosyal medya**: takipçi sayısı, gündem etiketleri (#…Oynasın, #…Yönetimİstifa, #Kale…), taraftar/rakip/basın paylaşımları.
- **Kale ve protesto**: iç sahada 5+ maç yenilmezlik "KALE" atmosferi (ek ev avantajı); kötü seride taraftar protestosu (yarı boş, gergin tribün, hocaya baskı).
- Sıcaklık modeli düzeltildi: aylara göre yumuşak eğri, akşam/gece maçları daha serin, sıcak havada sağanak nadir.

## 6e. Aşama 5 — tamamlandı (v5)
- **Birikimli sakatlık riski** (`engine/life.ts`): fiziksel yük (sık maç, yorgunluk), stres, gece hayatı, yaş ve kronik bölgeler çarpan üretir
  (Gelişim sekmesinde "Sakatlık riski" etiketi). Aşırı yükte antrenman sakatlığı; maç içi sakatlık olasılığı da bu çarpana bağlı.
- **Kronik bölgeler**: ağır sakatlık bölgeye iz bırakır; ağır zemin/yorgunlukta maç öncesi "sinyal" verir, nüksetme ihtimali artar.
- **Rehabilitasyon ve korku eşiği**: ağır sakatlık sonrası birkaç hafta kademeli dönüş (antrenman ×0.6, kadroda geri planda);
  ikili mücadelede güç/top sürme/soğukkanlılık düşer, başarılı anlar korkuyu yener.
- **Özel yetenekler**: plase bitirici, frikik ustası, pres canavarı, çalım sonrası patlama, hava hakimi, buz gibi, saha içi lider, demir adam —
  sahada yaptıklarınla açılır, maç anlarında ve risk modelinde etkili.
- **Zayıf yön çalışması, fizyoterapi seansı, mentorluk** (ağabeyden öğren; 28 yaşından sonra genç bir oyuncuya mentor ol).
- **Kişisel finans**: vadeli hesap (faiz), endeks/altın fonu, kiralık daire, dükkân, rezidans, kafe/spor salonu/futbol okulu (batma riski);
  net servet emeklilik ekranında. **Sponsor denetimi**: şartlar (form/gece hayatı) 6 haftada bir kontrol edilir; iki ihlalde sözleşme biter.
- **Sezon arası seçimleri** (yaz/kış): özel antrenman, kondisyon kampı, tatil, aile zamanı (maaşa göre ölçekli fiyat); yaz hazırlık maçları.

## 6f. Aşama 6 — tamamlandı (v6)
- **Avrupa'da ikinci ligler** (`data/clubsEurope2.ts`): Championship, Serie B, LaLiga Hypermotion, 2. Bundesliga, Ligue 2, KKD, Liga Portugal 2,
  Challenger Pro League, Národní Liga. Her ülke kendi piramidinde terfi/düşme yaşar (terfi kodu tüm piramitler için genelleştirildi).
- **Dinamik piyasa değeri** (`engine/market.ts`): performans, yaş/potansiyel, kalan sözleşme (son 6 ayda sert düşüş), lig prestiji ve şöhret.
  Transfer sekmesinde değer grafiği. **Maaş skalası** kulüp itibarı ve lig prestijine göre.
- **Bosman ön anlaşması**: sözleşmenin son 6 ayında bonservissiz teklifler; imzalarsan sezon sonunda bedelsiz gidersin (kulübün erken yenileme teklifi de gelir).
- **Pazarlık**: maaş, süre, serbest kalma maddesi talebi → kabul / karşı teklif / masadan kalkma (kulübün sabrı ve sana ilgisi belirler).
  Teklif paketleri: imza parası, gol ve maç primi, serbest kalma bedeli, **kiralık + satın alma opsiyonu**, **sonraki satıştan pay**.
- **Satan kulübün kararı**: bonservis azsa kulüp reddeder → **bastır** (ilişkiler zarar görür) veya **takas öner** (alıcı kulüp bir oyuncu ekler).
  Serbest kalma bedeli ödenirse kulüp engelleyemez.
- **Kulüp tesisleri** (antrenman, sağlık, altyapı; 1-5 yıldız): antrenman verimi, sakatlık riski/iyileşme hızı ve genç potansiyeli. Kulüpler gelirle yatırım yapar.
- **Dinamik UEFA katsayısı**: Avrupa sonuçları ülke puanı üretir; son 5 sezon toplamı sıralamayı, lig prestijini ve Avrupa kontenjanını belirler.
- **Kulüp hedefleri** (şampiyonluk, Avrupa, ilk yarı, kümede kalma, terfi): başarı bütçe/itibar getirir, başarısızlık hocayı yakar.
- **Yaşayan dünya**: bütçeye göre itibar kayması, lig tarihçesi (şampiyonlar, en çok şampiyonluk, gol kralları), yükselen yıldızlar, en zengin kulüpler.

## 6g. Aşama 7 — tamamlandı (v7)
- **Başlangıç senaryoları**: genç yetenek (17), harika çocuk (16, çok yüksek potansiyel), tecrübeli isim (27), **kendi kulübünü kur**
  (ad, kısa ad, renkler; seçilen ligin en zayıf kulübünün yerini alır). Zorluk: rahat / gerçekçi / zorlu.
- **Kariyer Albümü** (`engine/chronicle.ts`): ilk gol, derbi golü/hat-trick, son dakika galibiyet golü, VAR'dan dönen karar, ilk Avrupa/milli gol,
  final golü, büyük transfer, kupalar ve ödüller kart olarak saklanır; her kartta maçın gol zaman çizelgesiyle **mini tekrar**.
- **"İlkler" listesi** (16 madde), **meydan okumalar ve rozetler** (15 rozet; ör. "3. Lig'den Süper Lig şampiyonluğuna", "Avrupa'da gol kralı",
  "Aynı kulüpte 15 sezon + jübile"), **kariyer günlüğü**, **gazete kupürleri**, **kişisel müze/rekorlar**, **zaman tüneli**, **sezon form grafiği**.
- **Kadro/isim içe aktarma** (Kayıt sekmesi, `engine/importer.ts`): CSV veya JSON; oyuncu güncelleme/transfer/ekleme ve kulüp adı değişikliği.
- **Hızlı mod: penaltı düellosu** (ana menü): kaydedilmeyen, büyük bir kulüpte tek maçlık oynanabilir penaltı atışları.
- Paketleme notu: uygulama PWA olarak kurulabilir; Android/iOS paketi için `npm i @capacitor/core @capacitor/cli && npx cap init && npx cap add android`
  (`webDir: dist`) yeterlidir — internet gerektirmediği için ek ayar gerekmez. (Yarı 3B stadyum görünümü bu sürümde yok.)

## 6h. Aşama 8 — tamamlandı (v8)
- **Efsane statüsü** (`engine/legacy.ts`): kulüp / lig / milli efsane puanı — sadakat (art arda sezonlar, düşmede kalmak), maç/gol/asist,
  kupalar, derbi/final anları, bireysel ödüller ve taraftar bağı. Seviyeler: Kariyer Oyuncusu → Sevilen İsim → Kulüp İkonu → EFSANE.
- **Jübile maçı** (oynanabilir): efsane kulübün vs "Yıldızlar Karması" (eski takım arkadaşları + yıldız veteranlar); dolu tribün, mozaik ve pankart,
  forma numaran dakikasında ayakta alkış, 88. dakikada son penaltı. İstatistiğe yazılmaz, albüme veda kartı eklenir.
- **Onurlar**: müzede köşe, forma numarasının emekliye ayrılması, tribüne/altyapı tesislerine isim, heykel. **Kariyer Efsane Kartı**.
- **Kariyer Filmi**: sezon sezon günlük, albüm, ilkler ve kupürlerden otomatik akan kronolojik sunum.
- **Futbol sonrası**: şöhret, liderlik, ilişkiler ve kulüp bağlılığına göre teklifler — teknik direktör (sezon felsefesi oyuncuların form/moraline
  yansır; hedef tutmazsa kovulursun), sportif direktör (yıldız transferi / tesis / altyapı), altyapı antrenörü (keşfettiğin gençler A takıma çıkar),
  TV yorumcusu, milli takım elçisi veya sakin emeklilik finali. Dünya sen emekliyken de yaşamaya devam eder.

## Tek dosya sürüm
`npm run single` → `YildizFutbolcu.html`: Node.js gerekmeden çift tıklayınca açılan, tamamen çevrimdışı tek dosya (kayıtlar tarayıcıda saklanır).

## 6i. Ek: Frikik düellosu (hızlı mod)
- Ana menüden **🎯 Frikik Düellosu**: iki takım sırayla barajlı serbest vuruş kullanır (5'er atış, eşitlikte ani ölüm).
  Atış sırası takımın frikikçilerine göre belirlenir; sıra sana gelince barajın üstünden kavisli çizgiyle vurursun. Kaydedilmez.

## 7. Yol haritası (sonraki aşamalar)

**Aşama 2 — Maç derinliği ve saha koşulları** ✅ (kalanlar: kaleci kariyeri, savunma anları, interaktif korner)
- Hava/zemin: yağmurda hızlanan ve kayan top, ağır zeminde ek yorgunluk, rüzgârın uzun top ve falsoya etkisi, gece/gündüz ışığı, kış zemini.
- Hakem profilleri (kartçı, avantajcı, penaltıya cesur, derbide zorlanan), sarı kart birikimi ve ceza, itiraz kartı, hakem/federasyon açıklamaları.
- xG ve detaylı maç istatistikleri, kaleci kariyeri, savunma anları (müdahale/pozisyon alma).
- Kaptanlık ve duran top yetkisi (penaltı/frikik/korner sırası saygınlığa bağlı).
- **Akış (flow) ve baskı:** üst üste başarılı çalım/kilit pas/gol ile "akışa girme" (isabet ve karar bonusu); kaçan net fırsat veya top kayıplarında gerginlik (titreyen nişan, düşen soğukkanlılık).
- Tribün sesi/ritmi: son 10 dakikada skora göre artan uğultu, kritik korner/penaltıda yükselen gerilim (Web Audio ile çevrimdışı ses sentezi).
- **Saha kenarı taktik iletişimi:** öndeyken vakit eritme/kontra, gerideyken yüksek pres ve kanat/ceza sahası yüklenmesi; oyuncunun maç içinde geçici olarak başka bir role kayması.
- **Oyuncu stili ve imza hareketler:** her oyuncuya (kullanıcı dahil) bir imza (uzak direğe plase, son dakika kafası, soğukkanlı penaltı, uzun pasla asist); imza pozisyonlarında bonus ve özel anlatım.

**Aşama 3 — Kupalar, Avrupa ve milli takım** ✅
- Türkiye Kupası ve kura çekimi; Şampiyonlar Ligi/Avrupa Ligi/Konferans Ligi (lig sıralamasından katılım), özel Avrupa gecesi ekranları.
- Milli takım daveti (form + güç + şöhret), eleme maçları, büyük turnuva kadrosu.
- Bireysel ödüller (Gol Kralı, Yılın Oyuncusu, Altın Top) ve ödül vitrini.
- Tek maç eleme sürprizleri: alt lig takımlarının dev avcılığı, uzatmalar, **penaltı atışları** (oynanabilir).

**Aşama 4 — Soyunma odası ve medya** ✅
- Kadro içi güç dengesi: veteranlar, genç grup, yerli/yabancı blokları, soyunma odası liderlerinin hocaya/oyuncuya desteği veya tepkisi.
- Takım arkadaşı ilişki ağı (sevilen arkadaşın gönderilmesi, verilen sözler, yedek kalma süresi zincirleme moral).
- Maç önü/sonu röportaj seçenekleri (alçakgönüllü / iddialı / takımı savunan / taraftara oynayan) ve etkileri; sosyal medya gündemi.
- İç sahada seri ile "kale" atmosferi, kötü gidişte taraftar protestosu.
- Hocayla özel görüşmeler: oynama süresi, pozisyon değişikliği, transfer önerisi, ayrılma talebi.
- Kriz/fırsat olayları: sakatlık dönüşü baskısı, transfer dedikoduları, sürpriz teklifler.

**Aşama 5 — Yaşam dengesi ve gelişim** ✅
- **Rehabilitasyon ve korku eşiği:** ağır sakatlık sonrası kademeli dönüş (kulübeden giriş, antrenman temposu), ikili mücadelelerde "korkuyu yenme" süreci; eski sakatlık bölgesinin zorlu zemin/aşırı yüklenmede sinyal vermesi (kronik hassasiyet).
- Sakatlık riskinin yorgunluk, sık maç, stres ve gece hayatına bağlanması (rastgelelik yerine birikimli risk).
- Kişisel finans: güvenli birikim (faiz), gayrimenkul getirisi, kulüp/işletme yatırımı — kariyer sonrasına hazırlık.
- Banka/yatırım, harcamaların odak ve moral üzerindeki etkisi; sponsor şartlarının denetlenmesi.
- Özel yetenekler (plase bitirici, frikik ustası, pres canavarı, çalım sonrası patlama…) ve zayıf yön çalışması; mentorluk.
- Sezon arası (yaz/kış) seçimleri: bireysel özel antrenman, kondisyon/esneklik kampı, tatil/dinlenme, aile/sosyal zaman — enerji, sakatlık direnci ve sezona başlangıç formuna etkisi; hazırlık maçları.
- Eski dostluklar: yıllar önceki takım arkadaşıyla başka kulüpte veya milli takımda yeniden buluşma, korunan saha içi pas uyumu.

**Aşama 6 — Transfer pazarı ve kulüp dünyası** ✅
- Dinamik piyasa değeri (performans, yaş, kalan sözleşme, lig prestiji) ve maaş skalası; sözleşme bitimine 6 ay kala **bonservissiz (Bosman) ön anlaşma** pazarlığı.
- Pazarlık: maaş/süre, kiralık + satın alma opsiyonu, sonraki satıştan pay, şarta bağlı bonuslar, takas.
- Kulüp tesisleri: antrenman tesisi, sağlık ekibi ve gençlik merkezi seviyeleri gelişim ve iyileşme hızını etkiler; kulüpler gelirle yatırım yapar.
- Dinamik UEFA ülke/kulüp katsayısı: Avrupa başarısıyla yıllar içinde lig prestiji ve Avrupa kontenjanı değişir.
- Kulüp hedefleri (kümede kalma, ilk 4, genç oynatma) ve finansa göre YZ transferleri.
- Avrupa liglerinde de alt lig / küme düşme.
- **Yaşayan tarih:** yıllar içinde kulüplerin finansal güç değişimi, yeni nesil yıldızların yükselişi, eski yıldızların emekliliği; lig şampiyonları, gol kralları ve kulüp tarihçesinin kendiliğinden yazılması (temeli bu sürümde var: yaşlanma, altyapı, emeklilik arşivi).

**Aşama 7 — Modlar, kişiselleştirme ve tarihçe** ✅ (kalanlar: kısa sezon modu, yarı 3B stadyum)
- Başlangıç senaryoları (alt ligden genç, yüksek potansiyelli yetenek, tecrübeli isim), kendi kulübünü kur modu.
- JSON/CSV ile kadro ve isim güncellemesi (içe aktarım ekranı).
- **Kariyer Albümü:** unutulmaz anlar ayrı kartlar olarak saklanır (şampiyonluğu getiren son dakika golü, derbide hat-trick, VAR'dan dönen karar, ilk milli gol) — tarih, rakip, skor ve mini tekrar ile.
- **Meydan okumalar ve rozetler:** "3. Lig'den başla, Süper Lig şampiyonu ol", "Avrupa ilk 10 liginden birinde gol kralı ol", "Aynı kulüpte 15 sezon oynayıp jübile yap" vb.
- Hızlı modlar: kısa sezon/turnuva, tek maç penaltı/frikik düellosu; zorluk: rahat / gerçekçi / zorlu.
- **Kariyer Günlüğü ve gazete kupürleri:** her sezonun kırılma anları manşet + kısa not olarak birikir.
- **"İlkler" listesi:** ilk profesyonel maç, ilk gol, ilk derbi golü, ilk hat-trick, ilk kupa, ilk milli maç, ilk VAR kararı.
- Kulüp/oyuncu müzesi, rekorlar, "Kariyer Zaman Tüneli", sezonluk form grafiği.
- Capacitor ile Android/iOS paketleme, daha gelişmiş (yarı 3B) stadyum görünümü.

**Aşama 8 — Efsane statüsü, jübile ve futbol sonrası hayat** ✅
- **Efsane statüsü** (Kulüp / Lig / Milli Efsane): sadakat (aynı kulüpte yıllar, zor dönemde ayrılmamak), kulüp rekorları (gol/asist/maç), kupalar ve bireysel ödüller, kritik anlar (derbi golleri, şampiyonluk maçları, finaller) ve taraftar bağı puanlanır.
- **Jübile maçı:** eski takım arkadaşları ve efsanelerden oluşan "Yıldızlar Karması"na karşı oynanabilir veda maçı; forma numarası dakikasında tribünlerin ayağa kalkması, özel koreografi/pankart mesajları, son penaltı/frikik ve son gol şansı.
- **Onurlar:** forma numarasının emekliye ayrılması, stadyum/tesis/altyapı köşesine isim, kulüp müzesinde yer, **Kariyer Efsane Kartı**.
- **"Kariyer Filmi":** jübilede tüm kariyerin günlük, kupür, albüm anları ve ilkler üzerinden kronolojik sunumu.
- Jübile sonrası isteğe bağlı yeni sayfa; ya da elçilik / yorumculuk / birikim-yatırım özetiyle sakin emeklilik finali.
- Emeklilikten sonra hikâye sürer: teknik direktörlük (kadro/taktik/transfer yönetimi), sportif direktörlük, altyapı antrenörlüğü veya TV yorumculuğu.
- Oyunculuk dönemindeki şöhret, liderlik, ilişkiler ve kulüp bağlılığı yeni görev tekliflerini belirler.
