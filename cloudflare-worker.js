/*
 * Proxy para quando o site está em hospedagem estática (ex.: GitHub Pages),
 * que não executa o proxy.php. Publique em um Cloudflare Worker e coloque o
 * endereço dele em window.PROXY_URL, no index.html.
 */

// Sites que podem usar o proxy (só o domínio, sem o caminho e sem barra no fim).
const ORIGENS_PERMITIDAS = ['https://rafaelwerneck.github.io'];
// Portais aceitos, ex.: ['globo.com', 'uol.com.br', 'bbci.co.uk']. Vazio aceita qualquer um.
const DOMINIOS_PERMITIDOS = [];
const TAMANHO_MAXIMO = 5 * 1024 * 1024;
const TEMPO_MAXIMO = 20000;          // milissegundos
const MAX_REDIRECIONAMENTOS = 5;

function urlSegura(texto, base) {
  let u;
  try { u = new URL(texto, base); } catch (e) { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  if (!['', '80', '443', '8080'].includes(u.port)) return null;
  // Só nomes de domínio públicos: recusa IPs, localhost e nomes internos.
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || host.startsWith('[') || /^[\d.]+$/.test(host) || /\.(local|localhost|internal)$/.test(host)) return null;
  if (DOMINIOS_PERMITIDOS.length && !DOMINIOS_PERMITIDOS.some(d => host === d || host.endsWith('.' + d))) return null;
  return u;
}

// Lê no máximo TAMANHO_MAXIMO bytes; o excedente é cortado.
async function lerCorpo(resposta) {
  if (!resposta.body) return new Uint8Array();
  const leitor = resposta.body.getReader();
  const partes = [];
  let total = 0;
  while (total < TAMANHO_MAXIMO) {
    const { done, value } = await leitor.read();
    if (done) break;
    const parte = value.subarray(0, TAMANHO_MAXIMO - total);
    partes.push(parte);
    total += parte.length;
  }
  if (total >= TAMANHO_MAXIMO) await leitor.cancel();
  const corpo = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) { corpo.set(p, pos); pos += p.length; }
  return corpo;
}

export default {
  async fetch(pedido) {
    const origem = pedido.headers.get('Origin');
    const cabecalhos = {
      'Vary': 'Origin',
      'Access-Control-Expose-Headers': 'X-Final-Url',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'"
    };
    const falhar = (status, msg) =>
      new Response(msg, { status, headers: { ...cabecalhos, 'Content-Type': 'text/plain; charset=utf-8' } });

    if (!ORIGENS_PERMITIDAS.includes(origem)) return falhar(403, 'Origem não permitida.');
    cabecalhos['Access-Control-Allow-Origin'] = origem;
    if (pedido.method !== 'GET') return falhar(405, 'Método não permitido.');

    const texto = new URL(pedido.url).searchParams.get('url');
    if (!texto) return falhar(400, 'Parâmetro url ausente.');
    let url = urlSegura(texto);

    try {
      const signal = AbortSignal.timeout(TEMPO_MAXIMO);
      for (let i = 0; i <= MAX_REDIRECIONAMENTOS; i++) {
        if (!url) return falhar(403, 'Endereço não permitido.');
        const r = await fetch(url.href, {
          redirect: 'manual',
          signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; MapaPaisesNoticias/1.0)',
            'Accept': 'text/html,application/xhtml+xml,application/xml,application/rss+xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8'
          }
        });
        const destino = r.headers.get('Location');
        if (r.status >= 300 && r.status < 400 && destino) { url = urlSegura(destino, url); continue; }
        return new Response(await lerCorpo(r), {
          status: r.status >= 200 && r.status !== 204 && r.status !== 205 && r.status !== 304 ? r.status : 502,
          headers: {
            ...cabecalhos,
            'Content-Type': r.headers.get('Content-Type') || 'text/html',
            'X-Final-Url': url.href,
            'Cache-Control': 'public, max-age=600'
          }
        });
      }
      return falhar(508, 'Redirecionamentos demais.');
    } catch (e) {
      return falhar(502, 'Erro ao baixar: ' + e.message);
    }
  }
};
