# Evidências sanitizadas
- Teste real pontual: 41 registros em três páginas (14+14+13); ZIP de 19.309.131 bytes; 41 nomes únicos, CRC íntegro, assinaturas JPEG válidas. Não inclui mídia, IDs, caminhos locais ou hashes de arquivos reais.
- Regressão sintética: 406 itens API e 28 coincidentes DOM, preservação dos 406; fila parcial bloqueada; recusa HTTP 403 interrompe sem fallback.
- Benchmark sintético local: 128 MiB, 32 entradas STORE, 1,24 s, ~103,6 MiB/s, CRC válido. Não mede rede ou pico integral de RAM do Chrome.
- Pendências: galerias grandes, streaming real integral, retomada após reinício, resolução máxima e concorrência.
