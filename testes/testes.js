/*
 * Testes de Países nas notícias. Rodam no navegador: abra testes/testes.html
 * por um servidor (local ou o do site). Os códigos (DET-1, FLX-2...) são os
 * requisitos do SPEC.md.
 *
 * Os portais são simulados; só MAPA-1 usa a internet e só PRX-* usa o proxy real.
 */
(async () => {
  const testes = [];
  const teste = (nome, fn) => testes.push({ nome, fn });
  class Pulado extends Error {}
  const pular = motivo => { throw new Pulado(motivo); };

  function igual(obtido, esperado, oque = '') {
    const a = JSON.stringify(obtido), b = JSON.stringify(esperado);
    if (a !== b) throw new Error(`${oque ? oque + '\n' : ''}esperado: ${b}\nobtido:   ${a}`);
  }
  async function falha(fn, padrao) {
    try { await fn(); } catch (e) {
      if (!padrao.test(e.message)) throw new Error(`erro inesperado: ${e.message}`);
      return;
    }
    throw new Error('deveria ter dado erro');
  }

  // ---------------------------------------------------------------- apoio
  // "Rússia:2, Ucrânia:1" em ordem alfabética
  function paisesEm(texto, opcoes) {
    return [...Analisador.montarDetector(opcoes)(texto)]
      .map(([i, a]) => `${PAISES[i].pt}:${a.mencoes}`).sort().join(', ');
  }

  const horasAtras = h => new Date(Date.now() - h * 3600000);
  const local = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()];
  const SITE = 'https://portal.com.br';
  const linkMateria = n => `${SITE}/mundo/noticia/materia-de-teste-numero-${n}.html`;

  function paginaMateria({ titulo = 'Título', data, corpo = '', extra = '' }) {
    return `<html><head><meta property="og:title" content="${titulo}">
      ${data ? `<meta property="article:published_time" content="${data.toISOString()}">` : ''}</head>
      <body><article>${corpo.split('\n').map(p => `<p>${p}</p>`).join('')}${extra}</article></body></html>`;
  }
  const paginaSecao = (ns, cabeca = '') => `<html><head>${cabeca}</head><body>${ns.map(n => `<a href="${linkMateria(n)}">Matéria ${n}</a>`).join('')}</body></html>`;
  const feed = itens => `<?xml version="1.0"?><rss version="2.0"><channel><title>Portal</title>${itens.map(i =>
    `<item><title>${i.titulo || 'Item'}</title><link>${i.url}</link>${i.data ? `<pubDate>${i.data.toUTCString()}</pubDate>` : ''}<description>${i.resumo || ''}</description></item>`).join('')}</channel></rss>`;

  // Troca o fetch por um portal de mentira: { url: html | {corpo, tipo, status} }
  async function comPortal(paginas, fn) {
    const original = window.fetch;
    const pedidos = [];
    window.fetch = async pedido => {
      const url = new URL(pedido, location.href).searchParams.get('url');
      pedidos.push(url);
      let p = paginas[url];
      if (p === undefined) p = { corpo: 'não existe', status: 404 };
      if (typeof p === 'string') p = { corpo: p };
      return new Response(p.corpo, { status: p.status || 200, headers: { 'content-type': p.tipo || 'text/html; charset=utf-8' } });
    };
    try { return await fn(pedidos); } finally { window.fetch = original; }
  }
  const analisar = (url, op) => Analisador.analisar(url, { proxy: 'proxy.php', ...op });

  // ---------------------------------------------------------------- dicionário
  teste('DIC-1 códigos ISO têm 3 dígitos e não se repetem', () => {
    const ids = PAISES.map(p => p.id).filter(Boolean);
    igual(ids.filter(i => !/^\d{3}$/.test(i)), []);
    igual(ids.filter((x, i) => ids.indexOf(x) !== i), []);
  });
  teste('DIC-2 nenhum nome pertence a dois países nem está na lista de ignorados', () => {
    const dono = new Map(), conflitos = [];
    PAISES.forEach(p => [...p.nomes, ...p.gentEn].forEach(n => {
      if (dono.has(n) && dono.get(n) !== p.pt) conflitos.push(n);
      if (IGNORAR_NOMES.includes(n)) conflitos.push(n);
      dono.set(n, p.pt);
    }));
    igual(conflitos, []);
  });
  teste('DIC-3 toda capital ou instituição está ligada a um país', () => {
    const nomes = new Set(PAISES.flatMap(p => p.nomes));
    igual([...CAPITAIS].filter(c => !nomes.has(c)), []);
  });
  teste('DIC-4 cada país é reconhecido pelo nome exibido na tela', () => {
    // Nomes ambíguos: Granada (cidade espanhola) e Maurício (nome de pessoa) ficam de fora de propósito.
    const excecoes = ['Granada', 'Maurício', 'Rep. Dem. do Congo'];
    igual(PAISES.filter(p => !excecoes.includes(p.pt) && paisesEm(p.pt) !== `${p.pt}:1`).map(p => p.pt), []);
  });

  // ---------------------------------------------------------------- detecção
  teste('DET-1 conta cada menção por nome', () =>
    igual(paisesEm('Rússia ataca Ucrânia. A Rússia nega.'), 'Rússia:2, Ucrânia:1'));
  teste('DET-2 diferencia maiúsculas nos nomes', () =>
    igual(paisesEm('O peru de Natal; o Peru joga hoje.'), 'Peru:1'));
  teste('DET-3 só aceita palavras inteiras', () =>
    igual(paisesEm('Malinense, Omanense e Chinatown'), ''));
  teste('DET-4 o nome mais longo vence', () => {
    igual(paisesEm('Guiné-Bissau, Guiné Equatorial, Papua-Nova Guiné e Guiné'),
      'Guiné Equatorial:1, Guiné-Bissau:1, Guiné:1, Papua-Nova Guiné:1');
    igual(paisesEm('Sudão do Sul e Sudão'), 'Sudão do Sul:1, Sudão:1');
    igual(paisesEm('Irlanda do Norte e Irlanda'), 'Irlanda:1, Reino Unido:1');
    igual(paisesEm('República Democrática do Congo'), 'Rep. Dem. do Congo:1');
  });
  teste('DET-5 reconhece gentílicos em gênero, número e maiúsculas', () => {
    igual(paisesEm('Russos, chinesa, alemães, canadenses e belgas'), 'Alemanha:1, Bélgica:1, Canadá:1, China:1, Rússia:1');
    igual(paisesEm('norte-americano e sul-coreana'), 'Coreia do Sul:1, Estados Unidos:1');
  });
  teste('DET-6 gentílicos podem ser desligados', () =>
    igual(paisesEm('O russo visitou a China', { gentilicos: false }), 'China:1'));
  teste('DET-7 capitais e instituições podem ser desligadas', () => {
    igual(paisesEm('O Kremlin e a Casa Branca'), 'Estados Unidos:1, Rússia:1');
    igual(paisesEm('O Kremlin e a Casa Branca', { capitais: false }), '');
  });
  teste('DET-8 ignora expressões que não falam do país', () =>
    igual(paisesEm('Novo México, Paris Hilton, CNN Brasil, BBC News Brasil e líderes latino-americanos'), ''));
  teste('DET-9 "checa" (verbo) não é Tchéquia', () => {
    igual(paisesEm('A agência checa os dados'), '');
    igual(paisesEm('A atleta tcheca venceu'), 'Tchéquia:1');
  });
  teste('DET-10 Cidade do México conta como México', () => {
    igual(paisesEm('Protesto na Cidade do México'), 'México:1');
    igual(paisesEm('Protesto na Cidade do México', { capitais: false }), '');
  });
  teste('DET-12 reconhece gentílicos em inglês, só com maiúscula', () => {
    igual(paisesEm('Russian and South Korean officials met Spaniards'), 'Coreia do Sul:1, Espanha:1, Rússia:1');
    igual(paisesEm('They polish the table; Polish voters'), 'Polônia:1');
    igual(paisesEm('Russian troops in China', { gentilicos: false }), 'China:1');
  });
  teste('DET-13 reconhece US, UK e Northern Ireland, mas não US$', () => {
    igual(paisesEm('US and UK leaders in Northern Ireland'), 'Estados Unidos:1, Reino Unido:2');
    igual(paisesEm('Custou US$ 10 ou US$10'), '');
  });
  teste('DET-14 ignora expressões em inglês que não falam do país', () =>
    igual(paisesEm('Latin American and African-American, French Polynesia, US Open, Spanish-speaking'), ''));
  teste('DET-11 o trecho marca a primeira menção', () => {
    const [a] = Analisador.montarDetector()('Hoje o Japão assinou; o Japão celebra.').values();
    igual(a.trecho, 'Hoje o ⟦Japão⟧ assinou; o Japão celebra.');
  });

  // ---------------------------------------------------------------- feed
  teste('FEED-1 lê RSS e limpa o HTML do resumo', () => {
    const [i] = Analisador.lerFeed(`<rss><channel><item><title>Crise</title><link>${SITE}/a</link>
      <pubDate>Thu, 10 Dec 2026 12:00:00 GMT</pubDate><description><![CDATA[<b>Chile</b> &amp; Peru]]></description></item></channel></rss>`, SITE);
    igual([i.titulo, i.url, i.resumo, i.data.toISOString()], ['Crise', SITE + '/a', 'Chile & Peru', '2026-12-10T12:00:00.000Z']);
  });
  teste('FEED-2 lê Atom com link relativo', () => {
    const [i] = Analisador.lerFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Crise</title>
      <link rel="self" href="/x.atom"/><link rel="alternate" href="/mundo/a"/><updated>2026-12-10T12:00:00Z</updated></entry></feed>`, SITE);
    igual([i.url, i.data.toISOString()], [SITE + '/mundo/a', '2026-12-10T12:00:00.000Z']);
  });
  teste('FEED-3 recusa XML inválido e links que não são http', async () => {
    await falha(() => Analisador.lerFeed('<rss><item>', SITE), /inválido/);
    igual(Analisador.lerFeed('<rss><item><link>javascript:alert(1)</link></item></rss>', SITE), []);
  });

  // ---------------------------------------------------------------- links da seção
  const links = (html, base = SITE + '/mundo/') => Analisador.linksDeMaterias(html, base).links.map(l => new URL(l.url).pathname);
  teste('LNK-1 aceita matérias e descarta menu, tags, outros sites e repetidos', () => {
    const slug = '/mundo/noticia/acordo-de-paz-entre-dois-paises.html';
    igual(links(`<a href="${slug}">x</a><a href="${slug}#fotos">x</a><a href="/mundo/">Mundo</a><a href="/contato">Contato</a>
      <a href="/tag/acordo-de-paz-entre-dois-paises">x</a><a href="https://outro.com.br${slug}">x</a>`), [slug]);
  });
  teste('LNK-2 prefere links da seção quando há 3 ou mais', () => {
    const na = [1, 2, 3].map(n => `/mundo/uma-materia-qualquer-de-numero-${n}`);
    igual(links([...na, '/esporte/uma-materia-qualquer-de-futebol'].map(h => `<a href="${h}">x</a>`).join('')), na);
  });
  teste('LNK-3 aceita matérias dentro de /ultimas-noticias/ (padrão do UOL)', () => {
    const m = '/internacional/ultimas-noticias/2026/12/10/acordo-de-paz-entre-dois-paises.htm';
    igual(links(`<a href="${m}">x</a><a href="/internacional/ultimas-noticias/">Últimas notícias do Brasil e do mundo</a>`,
      'https://noticias.uol.com.br/internacional/'), [m]);
  });

  // ---------------------------------------------------------------- matéria
  const PARAGRAFO = 'Este parágrafo tem mais de quarenta caracteres e fala do Chile.';
  teste('MAT-1 lê título, resumo e corpo da página', () => {
    const m = Analisador.lerMateria(`<head><meta property="og:title" content="Título"><meta name="description" content="Resumo"></head>
      <nav><p>${PARAGRAFO}</p></nav><article><p>${PARAGRAFO}</p></article>`, SITE);
    igual([m.titulo, m.resumo, m.corpo], ['Título', 'Resumo', PARAGRAFO]);
  });
  teste('MAT-2 usa o texto do JSON-LD, inclusive dentro de @graph', () => {
    const corpo = 'Texto longo sobre o Chile. '.repeat(15).trim();
    const ld = { '@graph': [{ '@type': 'WebPage' }, { '@type': 'NewsArticle', datePublished: '2026-12-10T12:00:00Z', articleBody: corpo }] };
    const m = Analisador.lerMateria(`<script type="application/ld+json">${JSON.stringify(ld)}<\/script><article><p>outro</p></article>`, SITE);
    igual([m.corpo, m.data.toISOString()], [corpo, '2026-12-10T12:00:00.000Z']);
  });
  teste('MAT-3 descarta "Leia também" e assinatura', () => {
    const m = Analisador.lerMateria(`<article><p>${PARAGRAFO}</p><p>${PARAGRAFO}</p><p>${PARAGRAFO}</p>
      <p class="byline">Da redação em São Paulo e Londres, com agências internacionais</p>
      <section><h2>Leia também</h2><li>Argentina vence amistoso contra o Uruguai em casa</li></section></article>`, SITE);
    igual(m.corpo, [PARAGRAFO, PARAGRAFO, PARAGRAFO].join('\n'));
  });
  const dataDe = s => Analisador.lerMateria(`<meta name="date" content="${s}"><article></article>`, SITE).data;
  teste('MAT-4 lê datas brasileiras como dia/mês/ano', () => {
    igual(local(dataDe('10/12/2026')), [2026, 12, 10], '10/12/2026');
    igual(local(dataDe('10/12/2026 14h30')), [2026, 12, 10], '10/12/2026 14h30');
    igual(dataDe('10/12/2026 14:30').getHours(), 14);
    igual(local(dataDe('25/12/2026')), [2026, 12, 25], '25/12/2026');
  });
  teste('MAT-5 usa a data do endereço quando a página não informa', () =>
    igual(local(Analisador.lerMateria('<article></article>', SITE + '/2026/12/10/acordo').data), [2026, 12, 10]));

  // ---------------------------------------------------------------- fluxo completo
  teste('FLX-1 fica com as N mais recentes dentro da janela, da mais nova para a mais antiga', () =>
    comPortal({
      [SITE + '/mundo/']: paginaSecao([1, 2, 3, 4]),
      [linkMateria(1)]: paginaMateria({ titulo: 'A', data: horasAtras(20) }),
      [linkMateria(2)]: paginaMateria({ titulo: 'B', data: horasAtras(72) }),
      [linkMateria(3)]: paginaMateria({ titulo: 'C', data: horasAtras(2) }),
      [linkMateria(4)]: paginaMateria({ titulo: 'D', data: horasAtras(30) })
    }, async () => {
      const r = await analisar(SITE + '/mundo/', { maxMaterias: 2, dias: 2 });
      igual([r.materias.map(m => m.titulo), r.origem, r.aviso], [['C', 'A'], 'links da página', '']);
    }));
  teste('FLX-2 conta matérias e menções e ordena os países', () =>
    comPortal({
      [SITE + '/mundo/']: paginaSecao([1, 2]),
      [linkMateria(1)]: paginaMateria({ titulo: 'Chile e Peru', data: horasAtras(1) }),
      [linkMateria(2)]: paginaMateria({ titulo: 'Peru, Peru e Cuba, Cuba, Cuba, Cuba', data: horasAtras(2) })
    }, async () => {
      const r = await analisar(SITE + '/mundo/');
      igual(r.ranking.map(p => [p.pais.pt, p.nMaterias, p.mencoes]), [['Peru', 2, 3], ['Cuba', 1, 4], ['Chile', 1, 1]]);
    }));
  teste('FLX-3 ignora linhas repetidas entre matérias e o nome do portal no título', () => {
    const repetida = 'Número de argentinos morando fora do país mais que dobra em um ano';
    return comPortal({
      [SITE + '/mundo/']: paginaSecao([1, 2]),
      [linkMateria(1)]: paginaMateria({ titulo: 'Fato um - Jornal Brasil', data: horasAtras(1), corpo: repetida }),
      [linkMateria(2)]: paginaMateria({ titulo: 'Fato dois - Jornal Brasil', data: horasAtras(2), corpo: repetida })
    }, async () => {
      const r = await analisar(SITE + '/mundo/');
      igual([r.materias.map(m => m.titulo), r.ranking.length], [['Fato um', 'Fato dois'], 0]);
    });
  });
  teste('FLX-4 usa o feed da seção e recusa o feed geral do site', async () => {
    const url = SITE + '/mundo/', rss = SITE + '/rss';
    const cabeca = '<link rel="alternate" type="application/rss+xml" href="/rss">';
    const materias = Object.fromEntries([1, 2, 3].map(n => [linkMateria(n), paginaMateria({ titulo: 'M' + n, data: horasAtras(n) })]));
    const xml = urls => ({ corpo: feed(urls.map((u, i) => ({ url: u, data: horasAtras(i + 1) }))), tipo: 'application/rss+xml' });
    await comPortal({ [url]: paginaSecao([1, 2, 3], cabeca), [rss]: xml([1, 2, 3].map(linkMateria)), ...materias },
      async () => igual((await analisar(url)).origem, 'feed RSS da seção'));
    await comPortal({ [url]: paginaSecao([1, 2, 3], cabeca), [rss]: xml([1, 2, 3].map(n => `${SITE}/esporte/${n}`)), ...materias },
      async () => igual((await analisar(url)).origem, 'links da página'));
  });
  teste('FLX-5 usa o resumo do feed quando a matéria não abre', () =>
    comPortal({ [SITE + '/rss']: feed([{ url: linkMateria(1), titulo: 'Acordo', resumo: 'Chile assina', data: horasAtras(1) }]) },
      async () => igual((await analisar(SITE + '/rss')).ranking.map(p => p.pais.pt), ['Chile'])));
  teste('FLX-6 sem matéria na janela, mostra as mais recentes com aviso (página e feed)', async () => {
    const velha = paginaMateria({ titulo: 'Velha', data: horasAtras(24 * 9) });
    await comPortal({ [SITE + '/mundo/']: paginaSecao([1]), [linkMateria(1)]: velha }, async () => {
      const r = await analisar(SITE + '/mundo/');
      igual([r.materias.length, /Nenhuma matéria dos últimos 2/.test(r.aviso)], [1, true], 'página');
    });
    await comPortal({ [SITE + '/rss']: feed([{ url: linkMateria(1), data: horasAtras(24 * 9) }]), [linkMateria(1)]: velha }, async () => {
      const r = await analisar(SITE + '/rss');
      igual([r.materias.length, /Nenhuma matéria dos últimos 2/.test(r.aviso)], [1, true], 'feed');
    });
  });
  teste('FLX-7 matérias sem data são usadas com aviso', () =>
    comPortal({ [SITE + '/mundo/']: paginaSecao([1]), [linkMateria(1)]: paginaMateria({ titulo: 'Sem data' }) }, async () => {
      const r = await analisar(SITE + '/mundo/');
      igual([r.materias.length, /não informa a data/.test(r.aviso)], [1, true]);
    }));
  teste('FLX-8 dá erro claro sem links ou com o portal fora do ar', () =>
    comPortal({ [SITE + '/vazia/']: '<p>nada</p>' }, async () => {
      await falha(() => analisar(SITE + '/vazia/'), /Não encontrei links/);
      await falha(() => analisar(SITE + '/fora/'), /HTTP 404/);
    }));
  teste('FLX-9 "só título e resumo" não lê o corpo', () =>
    comPortal({ [SITE + '/mundo/']: paginaSecao([1]), [linkMateria(1)]: paginaMateria({ titulo: 'Cuba', data: horasAtras(1), corpo: PARAGRAFO }) }, async () => {
      igual((await analisar(SITE + '/mundo/')).ranking.map(p => p.pais.pt).sort(), ['Chile', 'Cuba']);
      igual((await analisar(SITE + '/mundo/', { soTitulo: true })).ranking.map(p => p.pais.pt), ['Cuba']);
    }));
  teste('FLX-10 lê páginas em ISO-8859-1', () => {
    const html = `<meta charset="iso-8859-1">` + paginaMateria({ titulo: 'Japão', data: horasAtras(1) });
    const latin1 = Uint8Array.from([...html], c => c.charCodeAt(0));
    return comPortal({ [SITE + '/mundo/']: paginaSecao([1]), [linkMateria(1)]: { corpo: latin1, tipo: 'text/html' } },
      async () => igual((await analisar(SITE + '/mundo/')).materias[0].titulo, 'Japão'));
  });
  teste('FLX-11 completa o endereço com https:// e baixa no máximo 20 candidatas', () =>
    comPortal({ [SITE + '/mundo/']: paginaSecao(Array.from({ length: 30 }, (_, i) => i + 1)), [linkMateria(1)]: paginaMateria({ data: horasAtras(1) }) },
      async pedidos => { await analisar('portal.com.br/mundo/'); igual([pedidos[0], pedidos.length], [SITE + '/mundo/', 21]); }));
  teste('FLX-12 avisa quando a hospedagem não executa o proxy.php', () =>
    comPortal({ [SITE + '/mundo/']: '<?php\n/* código do proxy */' },
      () => falha(() => analisar(SITE + '/mundo/'), /não executa PHP/)));

  // ---------------------------------------------------------------- idiomas
  teste('IDI-1 português e inglês têm os mesmos textos', () =>
    igual(Object.keys(TEXTOS.en), Object.keys(TEXTOS.pt)));
  teste('IDI-2 os nomes em inglês não são abreviados nem se repetem', () => {
    const nomes = PAISES.map(p => nomePais(p, 'en'));
    igual(nomes.filter(n => n.includes('.')), []);
    igual(new Set(nomes).size, PAISES.length);
  });
  teste('IDI-3 as duas páginas têm os mesmos elementos', async () => {
    const ids = async u => [...new DOMParser().parseFromString(await (await fetch(u)).text(), 'text/html').querySelectorAll('[id]')].map(e => e.id);
    igual(await ids('../en/index.html'), await ids('../index.html'));
  });

  // ---------------------------------------------------------------- mapa (internet)
  teste('MAPA-1 os países do dicionário existem no mapa', async () => {
    let topo;
    try { topo = await (await fetch('https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json')).json(); }
    catch (e) { pular('sem internet'); }
    const formas = topojson.feature(topo, topo.objects.countries).features;
    const semForma = PAISES.filter(p => !formas.some(f => (p.id && f.id === p.id) || f.properties.name === p.en)).map(p => p.pt);
    igual(semForma, ['Tuvalu']);   // o app mostra "(sem forma no mapa)" na tabela
  });

  // ---------------------------------------------------------------- proxy do servidor em uso
  const proxy = url => fetch('../proxy.php' + (url === null ? '' : '?url=' + encodeURIComponent(url)));
  const exigir4xx = async url => {
    const r = await proxy(url);
    if (r.status < 400 || r.status > 499) throw new Error(`esperado 4xx para ${url}, veio ${r.status}`);
    return r;
  };
  teste('PRX-1 recusa pedido sem url e protocolos que não são http', async () => {
    await exigir4xx(null);
    await exigir4xx('file:///etc/passwd');
    await exigir4xx('ftp://exemplo.com/');
  });
  teste('PRX-2 a página baixada não pode executar scripts no seu site', async () => {
    const r = await proxy(null);
    igual([/sandbox/.test(r.headers.get('content-security-policy') || ''), r.headers.get('x-content-type-options')], [true, 'nosniff']);
  });
  teste('PRX-3 recusa endereços da rede interna', async () => {
    if (/^(localhost|127\.)/.test(location.hostname)) pular('o servidor local não tem esse bloqueio; rode no site, com o proxy.php');
    for (const u of ['http://127.0.0.1/', 'http://localhost/', 'http://192.168.0.1/', 'http://169.254.169.254/']) await exigir4xx(u);
  });

  // ---------------------------------------------------------------- execução
  const conta = { ok: 0, falhou: 0, pulado: 0 };
  const lista = document.createElement('ul');
  document.getElementById('saida').append(lista);
  for (const t of testes) {
    let estado = 'ok', detalhe = '';
    try { await t.fn(); }
    catch (e) { estado = e instanceof Pulado ? 'pulado' : 'falhou'; detalhe = e.message; }
    conta[estado]++;
    const li = document.createElement('li');
    li.textContent = { ok: '✔ ', falhou: '✘ ', pulado: '– ' }[estado] + t.nome + (estado === 'pulado' ? ` (pulado: ${detalhe})` : '');
    if (estado === 'falhou') { const p = document.createElement('pre'); p.textContent = detalhe; li.append(p); }
    lista.append(li);
  }
  document.getElementById('placar').textContent = `${conta.ok} passaram, ${conta.falhou} falharam, ${conta.pulado} pulados`;
  document.title = (conta.falhou ? '✘ ' : '✔ ') + document.title;
})();
