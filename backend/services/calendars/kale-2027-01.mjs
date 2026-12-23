// Kale Seyahat — Ocak 2027 Photoshop içerik takvimi (yalnızca statik tasarım: post 1080x1350, story 1080x1920).
// Kaynak: Varan/Uludağ referans analizi + Kale'nin kendi sütunları. Metinler Kale'nin sesine göredir, referanslardan kopya değildir.
// needs: üretimden önce kullanıcıdan gelmesi gereken bilgi; yoksa kalem "bekliyor" kalır (uydurma fiyat/izin yok).
export default {
  id: 'kale-2027-01',
  brandId: 'kale-seyahat',
  month: '2027-01',
  title: 'Kale Seyahat — Ocak 2027',
  pillars: {
    A: 'Rota / şehir hikâyesi',
    B: 'Etkileşim',
    C: 'Güven ve konfor',
    D: 'Bilet / kampanya',
    E: 'Marka ve özel gün'
  },
  rhythm: 'Haftada 4 tasarım (Pzt, Çar, Cum, Cmt) + seçili kalemlerde story karşılığı',
  items: [
    { id: 'k01', date: '2027-01-01', pillar: 'E', recipe: 'bold-center', formats: ['post', 'story'],
      copy: { eyebrow: 'Yeni Yıl', title: 'Yeni yıl, yeni yollar.', desc: "1975'ten bugüne yol arkadaşınız Kale Seyahat, 2027'de de yanınızda.", cta: 'Rotanı Seç' } },
    { id: 'k02', date: '2027-01-04', pillar: 'A', recipe: 'foto-hero', formats: ['post', 'story'], photoQuery: 'bursa uludag kis', scene: 'a modern white intercity coach bus driving on a snow-covered mountain road near Uludağ, Bursa, pine forest on both sides, soft winter morning light', angle: 'three-quarter front view from slightly low angle',
      copy: { eyebrow: 'Kış Rotaları', title: 'Her şehrin bir kış hikâyesi var.', desc: 'Bursa, İzmir, İstanbul... Kışın en güzel yollarına Kale konforuyla çıkın.', cta: 'Bilet Al' } },
    { id: 'k03', date: '2027-01-06', pillar: 'B', recipe: 'color-block', formats: ['post'],
      copy: { eyebrow: 'Sizce', title: 'Senin rotan neresi?', desc: 'Bu kış ilk nereye gitmek istersin? Yorumlarda buluşalım.', cta: 'Yorumla' } },
    { id: 'k04', date: '2027-01-08', pillar: 'C', recipe: 'editorial-dark', formats: ['post'],
      copy: { eyebrow: 'Konfor', title: 'Yolda da evinizdeki rahatlık.', desc: 'Ücretsiz Wi-Fi, ikramlar ve geniş koltuklarla her yolculuk keyifli.', cta: 'Rotanı Seç' } },
    { id: 'k05', date: '2027-01-09', pillar: 'D', recipe: 'color-block', formats: ['post', 'story'],
      copy: { eyebrow: 'Online Bilet', title: 'Biletin birkaç dokunuş uzakta.', desc: 'kaleseyahat.com.tr veya mobil uygulamadan kolayca bilet alın.', cta: 'Hemen Bilet Al' } },

    { id: 'k06', date: '2027-01-11', pillar: 'A', recipe: 'sehir-vurgu', formats: ['post', 'story'], photoQuery: 'bursa', scene: 'a modern white intercity coach bus on a scenic road approaching Bursa, historic city and Uludağ mountain in the background, clear late-afternoon light', angle: 'three-quarter front view',
      copy: { eyebrow: 'Rota', title: 'Bursa seni bekliyor', desc: 'Tarihin ve doğanın buluştuğu şehre konforlu yolculuk.', cta: 'Bilet Al' } },
    { id: 'k07', date: '2027-01-13', pillar: 'C', recipe: 'editoryal-acik', formats: ['post'],
      copy: { eyebrow: 'Kış Yolculuğu', title: 'Kış yolculuğunda 5 küçük ipucu.', desc: 'Sıcak giyin, yola erken çık, kişisel eşyalarını yanına al. Gerisi bizde.', cta: 'Kaydet' } },
    { id: 'k08', date: '2027-01-15', pillar: 'E', recipe: 'editorial-dark', formats: ['post'],
      copy: { eyebrow: '1975', title: "1975'ten bugüne aynı güven.", desc: 'Yarım asra yaklaşan tecrübe, modern filo ve güler yüzlü hizmet.', cta: 'Bizi Tanıyın' } },
    { id: 'k09', date: '2027-01-16', pillar: 'B', recipe: 'zit-baslik', formats: ['post', 'story'], photoQuery: 'kis yol', scene: 'aerial view of two modern white coach buses passing each other in opposite directions on a snow-covered winter road lined with pine forest, soft overcast light', angle: 'high drone view looking down along the road',
      copy: { eyebrow: 'Anket', title: 'Bursa mı?', title2: 'İzmir mi?', desc: 'Bu hafta sonu rotan hangisi?', cta: 'Yorumla' } },

    { id: 'k10', date: '2027-01-18', pillar: 'A', recipe: 'sehir-vurgu', formats: ['post', 'story'], photoQuery: 'izmir', scene: 'a modern white intercity coach bus on a coastal road near İzmir, palm trees and warm Aegean sunlight, blue sky', angle: 'three-quarter front view',
      copy: { eyebrow: 'Rota', title: 'İzmir seni çağırıyor', desc: 'Ege’nin güneşine uzanan yol Kale ile daha kısa.', cta: 'Bilet Al' } },
    { id: 'k11', date: '2027-01-20', pillar: 'C', recipe: 'foto-hero', formats: ['post'], photoQuery: 'otobus ic koltuk',
      copy: { eyebrow: 'Güvenle Her Yere', title: 'Her kavuşmanın arkasında güvenli bir yol var.', desc: 'Deneyimli kaptanlarımız ve bakımlı filomuzla sevdiklerinize ulaşın.', cta: 'Rotanı Seç' } },
    { id: 'k12', date: '2027-01-22', pillar: 'D', recipe: 'kampanya-fiyat', formats: ['post', 'story'], needs: ['price', 'kampanya'],
      copy: { eyebrow: 'Kampanya', title: 'Yarıyıl yolculuğuna özel fırsat', desc: 'Kampanya detayı onaylanınca eklenecek.', cta: 'Hemen Bilet Al' } },
    { id: 'k13', date: '2027-01-23', pillar: 'A', recipe: 'foto-hero', formats: ['post'], photoQuery: 'istanbul', scene: 'a modern white intercity coach bus crossing Istanbul with the Bosphorus and a winter sunset behind, soft golden light', angle: 'side three-quarter view',
      copy: { eyebrow: 'Rota', title: 'İstanbul’un kış ışığı', desc: 'Boğaz’ın kışı, Kale konforunun yanında daha güzel.', cta: 'Bilet Al' } },

    { id: 'k14', date: '2027-01-25', pillar: 'A', recipe: 'sehir-vurgu', formats: ['post', 'story'], photoQuery: 'uludag', scene: 'a modern white intercity coach bus on a snowy road at the foot of Uludağ ski slopes, fresh snow, bright cold daylight', angle: 'three-quarter front view',
      copy: { eyebrow: 'Kayak Sezonu', title: 'Uludağ kar tatilin adresi', desc: 'Kayak sezonu için biletini şimdiden al.', cta: 'Bilet Al' } },
    { id: 'k15', date: '2027-01-27', pillar: 'C', recipe: 'editorial-dark', formats: ['post'],
      copy: { eyebrow: 'İkram', title: 'Boza, banişka, espresso.', desc: 'Yolculuğa tatlı bir mola: araç içi ikramlarımızla keyfinizi tamamlayın.', cta: 'Rotanı Seç' } },
    { id: 'k16', date: '2027-01-29', pillar: 'E', recipe: 'foto-hero', formats: ['post'], photoQuery: 'galatasaray euroline relax', needs: ['izin'],
      copy: { eyebrow: 'Sponsorluk', title: 'Şampiyonların yolculuğunda Kale var.', desc: 'Resmî ulaşım sponsorluğu kapsamındaki görseller izin onayından sonra kullanılacak.', cta: 'Bizi Tanıyın' } },
    { id: 'k17', date: '2027-01-30', pillar: 'B', recipe: 'color-block', formats: ['post'],
      copy: { eyebrow: 'Hafta Sonu', title: 'Hafta sonu rotan hangisi?', desc: 'Bursa, İzmir ya da İstanbul. Yoruma yaz, seçimini görelim.', cta: 'Yorumla' } }
  ]
};
