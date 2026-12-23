# SPEC: Países nas notícias

Versão de 22/12/2026. Descreve o comportamento atual do código. Os códigos entre colchetes (como [DET-1]) são os testes que verificam cada regra, em `testes/testes.js`. Regras sem código não têm teste automático.

## 1. Objetivo

Dado o endereço de um portal de notícias, mostrar quais países aparecem nas matérias mais recentes, em quantas e em quais matérias, e colorir esses países num mapa-múndi.

Fora do escopo: guardar histórico, comparar portais entre si, avaliar o tom das matérias, ler conteúdo de assinantes e traduzir.

## 2. Entrada

| Campo | Padrão | Limites | Parâmetro na URL |
|---|---|---|---|
| Endereço do portal, da seção ou do feed RSS/Atom | nenhum | http ou https | `url` |
| Número de matérias | 5 | 1 a 30 | `materias` |
| Últimos dias | 2 | 1 a 30 | `dias` |
| Contar gentílicos | ligado | | |
| Contar capitais e instituições | ligado | | |
| Só título e resumo | desligado | | |

- As duas condições valem juntas: no máximo N matérias, todas publicadas nos últimos D dias. Um dia equivale a 24 horas contadas a partir de agora.
- Abrir a página com `?url=` inicia a análise automaticamente.
- Os limites de 1 a 30 valem no formulário. Valores passados pela URL só têm o mínimo de 1 garantido.

## 3. Arquitetura

```
navegador: index.html ou en/index.html + app.js (tela) → analisador.js (coleta e detecção) + paises.js (dicionário)
                                           │
                                           ▼
servidor:                              proxy.php → portal de notícias
```

- Toda a análise acontece no navegador. O servidor só baixa páginas, porque o navegador não pode ler outros sites (CORS).
- Dependências, carregadas de cdn.jsdelivr.net: D3 7, topojson-client 3 e world-atlas 2 (mapa 1:50 milhões).
- Navegadores: precisam aceitar *lookbehind* e `\p{L}` em expressões regulares (Safari 16.4 ou mais novo).

## 4. Coleta das matérias

### 4.1 Origem

1. O endereço é um feed: usa os itens dele. Lê RSS e Atom, com links relativos, e descarta links que não sejam http(s). [FEED-1, FEED-2, FEED-3]
2. O endereço é uma página que indica um feed: usa o feed se pelo menos 3 itens (ou todos, se houver menos de 3) forem da mesma seção. Um feed geral do site é recusado. Testa até 3 feeds. [FLX-4]
3. Nos demais casos, coleta os links da página. [FLX-1]

Se o endereço vier sem protocolo, usa `https://`. [FLX-11]

### 4.2 Escolha de links da página

- Aceita só links do mesmo site, sem repetição, que pareçam matéria: endereço longo com hífens, com data, com número de identificação ou com texto de link longo. [LNK-1]
- Descarta páginas de tag, autor, busca, vídeo, galeria, categoria e semelhantes. [LNK-1]
- `/ultimas-noticias/` no fim do endereço é uma lista e é descartada; no meio do endereço é aceita (padrão do UOL). [LNK-3]
- Se houver 3 ou mais links da própria seção, usa só esses. [LNK-2]
- Baixa no máximo 20 candidatas, ou 4 × N quando esse número for maior, na ordem da página e 4 por vez. [FLX-11]

### 4.3 Seleção

- Fica com as N mais recentes dentro da janela, da mais nova para a mais antiga. [FLX-1]
- Nenhuma na janela: mostra as mais recentes encontradas, com aviso. [FLX-6]
- Nenhuma com data: mostra as primeiras, com aviso. [FLX-7]

### 4.4 Leitura de cada matéria

- **Título e resumo:** metadados Open Graph; na falta, JSON-LD, `h1` ou `title`. [MAT-1]
- **Corpo:** `articleBody` do JSON-LD, se tiver pelo menos 300 caracteres; senão, os parágrafos com mais de 40 caracteres do artigo. [MAT-1, MAT-2]
- **Data:** JSON-LD, metadados, `<time>` e, por último, a data no endereço. [MAT-2, MAT-5]
- **Datas com barras, pontos ou hífens** (`10/12/2026`) são sempre dia/mês/ano. [MAT-4]
- **Codificação:** respeita a informada pelo cabeçalho, pelo `<meta>` ou pelo XML. [FLX-10]

### 4.5 Limpeza

- Remove menus, rodapés, assinaturas e blocos como "Leia também" e "Mais lidas". [MAT-1, MAT-3]
- Remove linhas idênticas presentes em duas ou mais matérias. [FLX-3]
- Remove do título o nome do portal, quando ele se repete ou coincide com o nome declarado pelo site. [FLX-3]

## 5. Detecção de países

A busca é por palavras inteiras, sem interpretar o contexto. [DET-3]

| Regra | Exemplo | Teste |
|---|---|---|
| Cada ocorrência é uma menção | "Rússia… a Rússia" = 2 | DET-1 |
| Nomes diferenciam maiúsculas | "Peru" conta, "peru" não | DET-2 |
| O nome mais longo vence | "Sudão do Sul" não conta para Sudão | DET-4 |
| Gentílicos em gênero e número (opcional) | "russos", "chinesa" | DET-5, DET-6 |
| Capitais e instituições (opcional) | "Kremlin" = Rússia, "Cidade do México" = México | DET-7, DET-10 |
| Expressões ignoradas | "Novo México", "Paris Hilton", "Latin American" | DET-8, DET-14 |
| Palavras ambíguas ficam de fora | "checa" (verbo) não é Tchéquia | DET-9 |

Decisões do dicionário:

- Nomes em português (Brasil e Portugal) e em inglês. Gentílicos em português e em inglês; os em inglês só contam com inicial maiúscula ("Polish", não "polish"). [DET-12]
- "US" e "UK" contam; "US$" não. [DET-13]
- Em inglês, "Jordan", "Georgia" e "Chad" não contam, por serem também nome de pessoa ou estado americano (os gentílicos contam). "English" e "Korean" sozinhos também não. "Spanish" e "Portuguese" contam, exceto em "-speaking" e "-language".
- Têm entrada própria: Palestina (inclui Gaza e Cisjordânia), Taiwan, Kosovo, Hong Kong, Groenlândia e Porto Rico.
- Inglaterra, Escócia, País de Gales e Irlanda do Norte contam como Reino Unido.
- "Congo" sozinho conta como República do Congo. A República Democrática do Congo precisa do nome completo, "RD Congo", "RDC" ou do gentílico "congolês".
- "americano" conta como Estados Unidos.
- "inglês", "português", "espanhol", "Granada" e "Maurício" sozinhos não contam, por serem também idioma, cidade ou nome de pessoa.
- Cada nome pertence a um só país, e os códigos ISO são únicos. [DIC-1 a DIC-4]

## 6. Saída

- **Números:** países citados, matérias analisadas e total de menções.
- **Ordem dos países:** por número de matérias, depois menções, depois ordem alfabética. [FLX-2]
- **Mapa:** países citados em tons de azul conforme o número de matérias; os demais em cinza, com opção de esconder. Territórios muito pequenos ganham um ponto. Aceita zoom e arraste.
- **Seleção:** clicar num país (mapa, tabela ou etiqueta) filtra as matérias e mostra o trecho da primeira menção. Clicar de novo desfaz. [DET-11 cobre o trecho]
- **Sem forma no mapa:** Tuvalu aparece só na tabela, com a indicação "(sem forma no mapa)". [MAPA-1]
- **Tema:** claro ou escuro, conforme o sistema.
- **Idioma:** português em `/` e inglês em `/en/`, com um link que troca de versão e mantém a busca. Mudam a interface e os exemplos; a coleta e a detecção são iguais. [IDI-1 a IDI-3]

### Erros

| Situação | Comportamento | Teste |
|---|---|---|
| Portal fora do ar ou que recusa o acesso | mensagem com o código HTTP | FLX-8 |
| Página sem links de matérias | mensagem que sugere usar o RSS | FLX-8 |
| Hospedagem que não executa PHP | mensagem que pede outro proxy | FLX-12 |
| Uma matéria não abre | usa o resumo do feed; sem resumo, pula a matéria | FLX-5 |

## 7. Proxy

`GET proxy.php?url=<endereço>` devolve o conteúdo da página, com o endereço final no cabeçalho `X-Final-Url`.

- Só http e https; sem `url`, responde 4xx. [PRX-1]
- Envia `Content-Security-Policy: sandbox` e `nosniff`, para que uma página baixada não execute scripts como se fosse do seu site. [PRX-2]
- Recusa endereços da rede interna, inclusive depois de redirecionamentos. [PRX-3]
- Até 20 segundos por página, 5 redirecionamentos e 5 MB. Acima de 5 MB, o conteúdo vem cortado.
- `$DOMINIOS_PERMITIDOS` restringe os portais aceitos. Vazio, aceita qualquer site público, e terceiros podem usar o proxy.
- Não há limite de pedidos por visitante.

Em hospedagem sem PHP, `cloudflare-worker.js` substitui o `proxy.php`, com os mesmos limites de tempo, tamanho e redirecionamentos. Diferenças: só atende os sites em `ORIGENS_PERMITIDAS` (um programa fora do navegador consegue forjar a origem) e recusa endereços IP e nomes internos em vez de conferir o IP de cada domínio. Não tem teste automático no projeto.

`servidor-local.ps1` imita o proxy para testes, mas não tem o bloqueio de rede interna, a lista de domínios nem o limite de tamanho. Não deve ser publicado.

## 8. Testes

Abra `testes/testes.html` pelo servidor local (`http://localhost:8765/testes/testes.html`) ou pelo seu site. Os portais são simulados, então o resultado não depende das notícias do dia. MAPA-1 precisa de internet, e os PRX usam o proxy do servidor em que a página está aberta.

O que ainda não foi verificado:

- **`proxy.php` nunca foi executado.** Depois de publicar, abra a página de testes no seu site: lá, PRX-1 a PRX-3 verificam o próprio `proxy.php`. No computador, PRX-3 é pulado.
- A tela (mapa, filtros, zoom) só tem verificação manual.

## 9. Limitações conhecidas

- Portais que montam a lista só com JavaScript ou bloqueiam robôs podem não funcionar. Use o RSS da seção.
- "Mais recentes" vale entre as candidatas baixadas. Uma matéria nova listada depois da 20ª posição não é vista.
- Datas no formato americano (`12/10/2026` para 10 de dezembro) são lidas como dia/mês. Portais que usam o padrão ISO não são afetados.
- Uma menção de passagem pesa o mesmo que o tema da matéria.
- Um país homônimo de outro lugar pode contar errado, como Geórgia (país e estado americano).
