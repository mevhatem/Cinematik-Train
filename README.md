# Orient-Express • Canyon Express

Three.js ile geliştirilmiş, Altın Saat kanyon viyadüklerinden, dağ tünellerinden ve 1920'ler taş dağ istasyonlarından geçen sonsuz Orient-Express lokomotif ve lüks yemek vagonu deneyimi.

## Sayfalar

- **Oynanabilir Sürüş (`/`, `index.html`)**: Lokomotif regülatörü, hız göstergesi, istasyon yolcu bindirme sistemi, buhar düdüğü ve ses kontrolü içeren tam HUD arayüzlü sürüş deneyimi.
- **Sinematik Sonsuz Döngü (`/sinematik.html`, `sinematik.html`)**: Sıfır HUD arayüzlü, otopilot kontrollü (seyir → istasyon yaklaşımı & duruş → yolcu bindirme → düdük & kalkış → seyir) kesintisiz tam ekran sinema modu.

## Kontroller (`index.html`)

- **W / S**: Buhar regülatörünü artır (gaz) / azalt ve havalı fren uygula
- **B**: Buhar düdüğünü çal
- **C**: Oynanabilir kameralar arasında geçiş yap (`3. Şahıs Takip`, `Makinist Kabini`, `Restoran Masası`)
- **1 – 5**: Vagon içi ve dış kanyon kamera önayarları
- **H**: Tüm HUD panellerini gizle / göster
- **Fare**: Kamerayı döndür ve yakınlaştır (`OrbitControls`)

## Çalıştırma

```bash
npm install
npm run dev
```

Üretim derlemesi için:

```bash
npm run build
```
