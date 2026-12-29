# Ders Kronometresi

Web sitesi ile iPhone/iPad uygulaması arasında senkron ders sayacı. Kurul görevleri, slayt planı, istatistikler ve widget'lar içerir.

- `server/`: Cloudflare Worker. Sayaç, oturumlar ve görevler Durable Object içindeki SQLite'ta durur; değişiklikler WebSocket ile anında yayılır.
- `web/`: web sitesi (derleme adımı yok).
- `ios/`: SwiftUI uygulaması ve widget'lar. GitHub Actions derler.

## Bilgisayarda çalıştırma

```bash
npm install
npm start
```

http://localhost:8787 adresini aç. Giriş anahtarı `.dev.vars` dosyasında, `APP_KEY` satırındadır. Testler: `npm test`.

## Yayınlama

iPhone uygulaması yalnızca `https` adresine bağlanır, bu yüzden önce sunucuyu yayınla:

```bash
npx wrangler login
npm run deploy
```

Yayındaki giriş anahtarı `.prod.vars` dosyasına yazılır. Bu dosya depoya girmez, kimseyle paylaşma.

## iPhone'a kurma

1. Depoyu GitHub'a gönder. `iOS` iş akışı imzasız `.ipa` derler ve yeni bir sürüm yayınlar. SideStore'un indirebilmesi için depo herkese açık olmalı.
2. SideStore > Sources > + ile şu kaynağı ekle: `https://github.com/CalpDev/ders-kronometre/releases/latest/download/source.json`
3. Stopwatch'ı kur. Web sitesinde **Phone**'a bas, çıkan kodu iPhone kamerasıyla okut.
4. Ana ekrana widget ekle: **Block** (iPhone'da üç boy, iPad'de ayrıca en büyük boy) ve **Timer**.
5. Sayaç çalışırken kilit ekranında ve Dynamic Island'da canlı görünür. Widget'lar ve canlı sayaç için SideStore'da **Keep App Extensions** seçilmeli; LiveContainer içinde çalışmazlar.

Ücretsiz Apple hesabında imza 7 gün geçerlidir; SideStore yeniler.

**Sınır:** Ücretsiz hesapta anlık bildirim olmadığı için widget, web'deki değişikliği hemen görmez. Uygulama açılınca, widget'taki düğmeye basınca veya iOS izin verdikçe (sayaç yaklaşık 15, kurul 30 dakikada bir) yenilenir. Canlı sayaç da web'de durdurulan sayacı uygulama açılınca fark eder. Uygulamanın kendisi anlık senkrondur.

## Pomodoro ve günlük hedef

Pomodoro açıkken tur dolunca sayacı sunucu durdurur (Durable Object alarmı), bu yüzden hiçbir cihaz açık olmasa da süre fazla sayılmaz. Telefon, tur ve mola bildirimlerini kendisi zamanlar. Günlük hedef, sabah kalan slaytın hedef güne kadar kalan günlere payıdır; ayarlardan elle de verilebilir.

## Claude eklentisi

Sunucudaki `/mcp` ucu, Claude'un görev ekleyip bitirmesini, sayacı yönetmesini ve istatistikleri okumasını sağlar:

```bash
claude mcp add --scope user --transport http kronometre https://SUNUCU/mcp --header "Authorization: Bearer ANAHTAR"
```
