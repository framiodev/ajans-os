---
name: ajans-os-designer
description: FramioMedia AjansOS MCP araçlarıyla Adobe Photoshop'ta reklam ajansı kalitesinde katmanlı PSD tasarımı, marka analizi ve revizyon yapma rehberi.
---

# AjansOS Kreatif Direktör & Photoshop Pro Tasarım Akışı

Kullanıcı bir marka için sosyal medya tasarımı, kampanya görseli veya revizyon istediğinde şu sırayı izle:

1. **Marka & Font Keşfi:**
   - Önce `brands_list` ile markanın kayıtlı renklerini, ses tonunu, kılavuzunu ve klasör yolunu oku.
   - `fonts_list` ile kullanıcının Photoshop'unda gerçekten yüklü olan fontları kontrol et; yüklü olmayan font uydurma.
   - `doc_state` ile Photoshop bağlantısını doğrula.

2. **Tasarım Üretimi (Canva değil, Reklam Ajansı Kalitesi):**
   - Hızlı ve tutarlı temel kurulum için `recipe_generate` kullan (`proEffects: { colorGrade: 'cinematic', vignette: true, glowAccent: true }` ile).
   - Özel veya referansa birebir yakın tasarım gerekiyorsa doğrudan katman katman inşa et:
     - `doc_create` → `layer_image` → `shape_gradient` (okunabilirlik scrim) → `layer_adjust` (renk tonlama) → `layer_blend` → `text_add` (güçlü tipografi hiyerarşisi) → `layer_shadow` / `layer_style` → `group_create` → `doc_save`.

3. **Doğrulama & Revizyon:**
   - Her adımdan dönen katman ağacını kontrol et; taşma, düşük kontrast veya eksik katman varsa `text_set`, `layer_transform` veya `layer_style` ile düzelt.
