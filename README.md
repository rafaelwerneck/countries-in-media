# Países nas notícias

Recebe o endereço de um portal de notícias (de preferência a seção Mundo, ou o feed RSS dela) e lê as matérias mais recentes: por padrão, as 5 últimas dos últimos 2 dias. Depois mostra:

- quais países são citados, em quantas matérias e quantas vezes;
- quais matérias citam cada país, com o trecho em que ele aparece;
- um mapa-múndi em que só os países citados ficam coloridos (quanto mais escuro, mais matérias o citam).

## Arquivos

| Arquivo | Função |
|---|---|
| `index.html` | página em português |
| `en/index.html` | página em inglês; usa os mesmos arquivos da pasta principal |
| `estilo.css` | aparência das duas páginas |
| `config.js` | endereço do proxy, usado pelas duas páginas |
| `textos.js` | mensagens em português e inglês e nomes dos países em inglês |
| `app.js` | interface e mapa (D3 + world-atlas, carregados de cdn.jsdelivr.net) |
| `analisador.js` | encontra as matérias, lê data e texto, detecta os países |
| `paises.js` | dicionário de países: nomes PT/EN, gentílicos, capitais e expressões a ignorar |
| `proxy.php` | baixa as páginas dos portais para o navegador (necessário por causa do CORS) |
| `cloudflare-worker.js` | substitui o `proxy.php` em hospedagem sem PHP, como o GitHub Pages |
| `servidor-local.ps1` | servidor de teste no Windows, sem instalar nada |
| `testes/` | testes automáticos; abra `testes/testes.html` pelo servidor |
| `SPEC.md` | especificação: regras, decisões e limitações |

## Publicar no seu site

1. Envie todos os arquivos (exceto `servidor-local.ps1`) para uma pasta do site, por exemplo `/paises-nas-noticias/`.
2. O servidor precisa de PHP com a extensão cURL (a maioria das hospedagens tem).
3. Recomendado: em `proxy.php`, preencha `$DOMINIOS_PERMITIDOS` com os portais que você vai usar, para que o proxy não seja usado para baixar qualquer página.
4. Abra `testes/testes.html` no seu site: os testes PRX conferem se o `proxy.php` funciona e está protegido.
5. Se o proxy ficar em outro endereço, ajuste `window.PROXY_URL` em `config.js`.

Link direto com análise automática:
`index.html?url=https://g1.globo.com/mundo/&materias=5&dias=2`

Para incorporar em outra página: `<iframe src="/paises-nas-noticias/?url=..." width="100%" height="1400"></iframe>`

### Publicar no GitHub Pages

O GitHub Pages não executa PHP, então o proxy precisa ficar em outro lugar. O `cloudflare-worker.js` faz esse papel:

1. No painel da Cloudflare, crie um Worker, substitua o código dele pelo conteúdo de `cloudflare-worker.js` e publique.
2. Se o site não estiver em `https://rafaelwerneck.github.io`, ajuste `ORIGENS_PERMITIDAS` no Worker.
3. Em `config.js`, troque o valor de `window.PROXY_URL` pelo endereço do Worker (`https://....workers.dev/`).
4. Faça commit e push.

Os testes PRX verificam só o `proxy.php` e falham no GitHub Pages.

## Versões em português e inglês

As duas são publicadas juntas, no mesmo repositório:

- Português: https://rafaelwerneck.github.io/countries-in-media/
- Inglês: https://rafaelwerneck.github.io/countries-in-media/en/

A versão em inglês traduz a interface e sugere portais em inglês. A detecção é a mesma nas duas: reconhece nomes, gentílicos e as principais capitais em português e em inglês. Ao mudar um texto fixo, altere `index.html` e `en/index.html`; as mensagens ficam em `textos.js`.

## Testar no computador

```powershell
powershell -ExecutionPolicy Bypass -File .\servidor-local.ps1
```
Depois abra http://localhost:8765/

## Como funciona

1. Se o endereço for um feed RSS/Atom, usa os itens dele. Se for uma página e ela indicar um feed da mesma seção, usa o feed.
2. Se não houver feed, coleta os links da página que parecem matérias (endereço longo, com data ou com ID) e baixa até 20 delas.
3. Em cada matéria, lê a data (metadados `article:published_time`, JSON-LD etc.) e o texto (JSON-LD `articleBody` ou os parágrafos do `<article>`). Descarta menus, "mais lidas", "leia também" e as linhas que se repetem em várias matérias do mesmo portal.
4. Fica com as N mais recentes dentro da janela de dias e procura os países:
   - nomes, com diferença de maiúsculas ("Peru" é país, "peru" não);
   - gentílicos, opcional ("russo", "chinesa", "Russian", "Americans");
   - capitais e instituições, opcional ("Kremlin", "Casa Branca", "Teerã").

   Expressões como "Novo México", "Paris Hilton" e "CNN Brasil" são ignoradas. Para ajustar a detecção, edite `paises.js`.

## Limitações

- Portais que montam a lista de matérias só com JavaScript, ou que bloqueiam robôs, podem não trazer links. Nesse caso, use o feed RSS da seção.
- A detecção é por palavras. Uma menção de passagem conta igual a uma matéria sobre o país (por isso a tabela mostra também o número de menções).
