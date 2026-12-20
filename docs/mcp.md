# AjansOS MCP (iskelet, Faz M)

AjansOS uygulaması açıkken ve Photoshop eklentisi bağlıyken, Claude Code/Desktop köprü üzerinden PSD'de çalışabilir.

Claude Code:

```
claude mcp add ajans-os -- node <PROJE_KLASORU>/backend/mcp/mcpServer.mjs
```

Araçlar: `doc_state`, `doc_create`, `doc_open`, `doc_save`, `text_add`, `text_set`, `shape_rect`, `shape_ellipse`, `layer_rename`.
Her işlemden sonra katman ağacı özeti döner. Serbest JSX/batchPlay aracı yoktur. Çağrılar `mcp-log.jsonl` dosyasına yazılır (veri klasörü).
Uç noktalar yalnızca loopback + belirteçle çalışır (`/api/mcp/ops`, `/api/mcp/state`).
Sonraki adımlar: önizleme PNG'si, marka/tarif araçları, qa.hygiene, design.revise, Streamable HTTP.
