/*
 * Coleta as matérias mais recentes de um portal e detecta os países citados.
 * Roda no navegador; as páginas são baixadas pelo proxy (proxy.php), porque
 * o navegador não pode ler páginas de outros sites diretamente (CORS).
 */
const Analisador = (() => {
  const DIA = 86400000;

  // ---------------------------------------------------------------- download
  async function baixar(url, proxy) {
    const r = await fetch(proxy + (proxy.includes('?') ? '&' : '?') + 'url=' + encodeURIComponent(url));
    if (!r.ok) {
      let msg = '';
      try { msg = (await r.text()).slice(0, 200); } catch (e) { /* ignora */ }
      throw new Error(`HTTP ${r.status} ao baixar ${url}${msg ? ' — ' + msg : ''}`);
    }
    const buf = await r.arrayBuffer();
    const tipo = r.headers.get('content-type') || '';
    const texto = decodificar(buf, tipo);
    // Hospedagem estática (ex.: GitHub Pages) devolve o código do proxy.php em vez de executá-lo.
    if (/^\s*<\?php/i.test(texto)) {
      throw new Error('Esta hospedagem não executa PHP, então o proxy.php não funciona. Configure outro proxy em window.PROXY_URL (veja "Publicar no GitHub Pages" no README).');
    }
    return { texto, tipo, url: r.headers.get('x-final-url') || url };
  }

  // Respeita o charset do cabeçalho, do <meta> ou da declaração XML (portais antigos usam ISO-8859-1).
  function decodificar(buf, tipo) {
    let cs = (tipo.match(/charset=["']?([\w-]+)/i) || [])[1];
    if (!cs) {
      const inicio = new TextDecoder('latin1').decode(buf.slice(0, 4096));
      cs = (inicio.match(/<meta[^>]+charset=["']?([\w-]+)/i) || inicio.match(/<\?xml[^>]+encoding=["']([\w-]+)/i) || [])[1];
    }
    try { return new TextDecoder(cs || 'utf-8').decode(buf); }
    catch (e) { return new TextDecoder('utf-8').decode(buf); }
  }

  async function emParalelo(itens, limite, fn) {
    const saida = new Array(itens.length);
    let i = 0;
    const trabalhador = async () => {
      while (i < itens.length) { const k = i++; saida[k] = await fn(itens[k], k); }
    };
    await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, trabalhador));
    return saida;
  }

  // ---------------------------------------------------------------- datas
  function lerData(s) {
    if (!s) return null;
    s = String(s).trim();
    // Dia primeiro (10/12/2026 14h30, 10.12.2026): new Date() leria como mês/dia.
    const m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})(?:\D+(\d{1,2})[h:](\d{2}))?/);
    const d = m && +m[2] <= 12
      ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 12), +(m[5] || 0))
      : new Date(s);
    return isNaN(d) ? null : d;
  }

  function dataNaUrl(url) {
    const m = url.match(/\/(20\d{2})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:\/|-|$)/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : null;
  }

  // ---------------------------------------------------------------- feeds RSS / Atom
  function pareceFeed(texto, tipo) {
    if (/(rss|atom)\+xml|\/xml|text\/xml/i.test(tipo)) return true;
    const ini = texto.slice(0, 600).toLowerCase();
    return ini.includes('<rss') || ini.includes('<feed') || ini.includes('<rdf:rdf');
  }

  function lerFeed(texto, base) {
    const doc = new DOMParser().parseFromString(texto, 'text/xml');
    if (doc.querySelector('parsererror')) throw new Error('Feed RSS/Atom inválido');
    const filho = (el, ...nomes) => {
      for (const n of nomes) {
        const e = el.getElementsByTagName(n)[0];
        if (e && e.textContent.trim()) return e.textContent.trim();
      }
      return '';
    };
    return [...doc.querySelectorAll('item, entry')].map(it => {
      let link = '';
      for (const l of it.getElementsByTagName('link')) {
        const href = l.getAttribute('href');
        if (href && (!l.getAttribute('rel') || l.getAttribute('rel') === 'alternate')) { link = href; break; }
        if (!href && l.textContent.trim()) { link = l.textContent.trim(); break; }
      }
      if (!link) link = filho(it, 'guid', 'id');
      try { link = new URL(link, base).href; } catch (e) { /* mantém */ }
      return {
        url: link,
        titulo: textoPuro(filho(it, 'title')),
        resumo: textoPuro(filho(it, 'description', 'summary', 'content:encoded', 'content')),
        data: lerData(filho(it, 'pubDate', 'dc:date', 'published', 'updated', 'a10:updated'))
      };
    }).filter(i => /^https?:/.test(i.url));
  }

  function textoPuro(html) {
    if (!html || !/[<&]/.test(html)) return html || '';
    return new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
  }

  // ---------------------------------------------------------------- página de seção
  function raizDoSite(host) {
    const p = host.replace(/^www\./, '').split('.');
    if (p.length >= 3 && p[p.length - 1].length === 2 && /^(com|co|org|net|gov|edu|ac|jor|art|blog|tv)$/.test(p[p.length - 2])) {
      return p.slice(-3).join('.');
    }
    return p.slice(-2).join('.');
  }

  const LINK_RUIM = /\/(tag|tags|topico|topicos|autor|autores|author|authors|busca|search|login|assine|assinatura|newsletter|podcast|podcasts|videos?|galeria|fotos|page|pagina|categoria|category|colunistas?|sobre|contato|termos|privacidade|especiais)(\/|$)|\/ultimas-noticias\/?$|\.(jpe?g|png|gif|pdf|mp3|mp4|xml)$/i;

  function linksDeMaterias(html, base) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const urlBase = new URL(base);
    const raiz = raizDoSite(urlBase.hostname);
    const caminhoSecao = urlBase.pathname.replace(/\/(index\.\w+)?$/, '').replace(/\.\w+$/, '');
    const vistos = new Set();
    const candidatos = [];

    doc.querySelectorAll('a[href]').forEach((a, ordem) => {
      let u;
      try { u = new URL(a.getAttribute('href'), base); } catch (e) { return; }
      if (!/^https?:$/.test(u.protocol) || raizDoSite(u.hostname) !== raiz) return;
      u.hash = '';
      const chave = u.origin + u.pathname;
      if (vistos.has(chave) || LINK_RUIM.test(u.pathname)) return;
      const segs = u.pathname.split('/').filter(Boolean);
      if (!segs.length) return;
      if (u.pathname.replace(/\/$/, '') === urlBase.pathname.replace(/\/$/, '')) return;

      const ultimo = segs[segs.length - 1].replace(/\.\w+$/, '');
      const hifens = (ultimo.match(/-/g) || []).length;
      const titulo = (a.textContent || a.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
      let pontos = 0;
      if (hifens >= 3 && ultimo.length >= 20) pontos += 2;
      if (/\.(ghtml|shtml|html?|php)$/i.test(u.pathname) && ultimo.length >= 15) pontos += 1;
      if (/\/20\d{2}\/\d{1,2}\//.test(u.pathname) || /20\d{2}-?\d{2}-?\d{2}/.test(u.pathname)) pontos += 2;
      if (/\d{5,}/.test(ultimo)) pontos += 1;            // IDs numéricos (ex.: /noticia-123456)
      if (titulo.length >= 30) pontos += 1;
      if (pontos < 2) return;
      if (caminhoSecao && caminhoSecao !== '/' && u.pathname.startsWith(caminhoSecao + '/')) pontos += 2;

      vistos.add(chave);
      candidatos.push({ url: u.href, titulo, pontos, ordem });
    });

    // Prefere links dentro da seção; mantém a ordem da página (que costuma ser a mais recente primeiro).
    const naSecao = candidatos.filter(c => caminhoSecao.length > 1 && c.url.includes(caminhoSecao + '/'));
    const lista = naSecao.length >= 3 ? naSecao : candidatos;
    return {
      links: lista.sort((a, b) => a.ordem - b.ordem),
      feeds: [...doc.querySelectorAll('link[rel="alternate"][type*="rss"], link[rel="alternate"][type*="atom"]')]
        .map(l => { try { return new URL(l.getAttribute('href'), base).href; } catch (e) { return null; } })
        .filter(Boolean),
      caminhoSecao
    };
  }

  // ---------------------------------------------------------------- página da matéria
  const LIXO = 'script, style, noscript, nav, aside, footer, header, form, iframe, svg, button, [role="navigation"], [aria-hidden="true"]';
  const CLASSE_LIXO = /(related|relacionad|recomend|recommend|leia-?tamb|veja-?tamb|saiba-?mais|newsletter|coment|comment|share|compartilh|social|publicidade|advert|banner|outbrain|taboola|mais-lidas|most-read|menu|rodape|footer|breadcrumb|byline|author|autor|credit|credito)/i;
  const TITULO_LIXO = /^(mais lidas?|as mais lidas|leia (também|mais)|veja (também|mais)|saiba mais|mais notícias|notícias relacionadas|relacionad[ao]s|recomendad[ao]s|você pode gostar|most read|related|top stories|read more|more on this)/i;

  function lerMateria(html, url) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const meta = (...seletores) => {
      for (const s of seletores) {
        const e = doc.querySelector(s);
        const v = e && (e.getAttribute('content') || e.getAttribute('datetime') || e.textContent);
        if (v && v.trim()) return v.trim();
      }
      return '';
    };

    // JSON-LD (NewsArticle) costuma ter data, título e o corpo completo.
    let ld = {};
    doc.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
      try {
        const procurar = o => {
          if (!o || typeof o !== 'object') return;
          if (Array.isArray(o)) return o.forEach(procurar);
          if (o['@graph']) procurar(o['@graph']);
          const t = [].concat(o['@type'] || []).join(' ');
          if (/Article|Posting|Report/i.test(t)) ld = { ...o, ...ld };
        };
        procurar(JSON.parse(s.textContent));
      } catch (e) { /* JSON-LD inválido: ignora */ }
    });

    const titulo = textoPuro(meta('meta[property="og:title"]', 'meta[name="twitter:title"]') || ld.headline || meta('h1', 'title'));
    const resumo = textoPuro(meta('meta[property="og:description"]', 'meta[name="description"]') || ld.description || '');
    const data = lerData(ld.datePublished) ||
      lerData(meta('meta[property="article:published_time"]', 'meta[name="article:published_time"]',
        'meta[itemprop="datePublished"]', 'meta[name="pubdate"]', 'meta[name="publishdate"]',
        'meta[name="date"]', 'meta[name="DC.date.issued"]', 'meta[property="og:updated_time"]',
        'time[itemprop="datePublished"]', 'article time[datetime]', 'time[datetime]')) ||
      lerData(ld.dateModified) || dataNaUrl(url);

    let corpo = ld.articleBody ? textoPuro(String(ld.articleBody)) : '';
    if (corpo.length < 300) {
      const raiz = doc.querySelector('[itemprop="articleBody"]') || doc.querySelector('article') ||
        doc.querySelector('main') || doc.body;
      raiz.querySelectorAll(LIXO).forEach(e => e.remove());
      raiz.querySelectorAll('[class], [id]').forEach(e => {
        const nome = (e.getAttribute('class') || '') + ' ' + (e.id || '');
        if (CLASSE_LIXO.test(nome) && e !== raiz) e.remove();
      });
      // Blocos com título "Mais lidas", "Leia também" etc.
      raiz.querySelectorAll('h2, h3, h4, strong').forEach(h => {
        if (!TITULO_LIXO.test(h.textContent.trim())) return;
        const bloco = h.closest('section, aside, [role="region"]') || h.parentElement;
        if (bloco && bloco !== raiz && raiz.contains(bloco) &&
            bloco.textContent.length < raiz.textContent.length * 0.4) bloco.remove();
      });
      const paragrafos = [...raiz.querySelectorAll('p, h2, h3, li')]
        .map(p => p.textContent.replace(/\s+/g, ' ').trim())
        .filter(t => t.length > 40);
      const alternativo = paragrafos.length ? paragrafos.join('\n') : raiz.textContent.replace(/\s+/g, ' ').trim();
      if (alternativo.length > corpo.length) corpo = alternativo;
    }
    const site = meta('meta[property="og:site_name"]');
    return { url, titulo, resumo, data, corpo, site };
  }

  // ---------------------------------------------------------------- detecção de países
  function expandir(padrao) {
    const sufixos = { o: '(?:o|a|os|as)', es: '(?:ês|esa|eses|esas)', ense: '(?:ense|enses)', a: '(?:a|as)', ao: '(?:ão|ã|ães|ãs)', e: '(?:e|es)', no: '(?:no|na|nos|nas)' };
    const m = padrao.match(/^(.*)\*(o|es|ense|a|ao|e|no)$/);
    return m ? m[1] + sufixos[m[2]] : padrao;
  }
  const escapar = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const LIMITE_ANTES = '(?<![\\p{L}\\p{N}])';
  const LIMITE_DEPOIS = '(?![\\p{L}\\p{N}])';

  function montarDetector({ gentilicos = true, capitais = true } = {}) {
    const nomes = [];   // [texto, idx]
    PAISES.forEach((p, i) => p.nomes.forEach(n => {
      // Capital desligada é ignorada, não omitida: "Cidade do México" não pode virar "México".
      nomes.push([n, !capitais && CAPITAIS.has(n) ? -1 : i]);
    }));
    IGNORAR_NOMES.forEach(n => nomes.push([n, -1]));
    nomes.sort((a, b) => b[0].length - a[0].length);
    const mapaNomes = new Map(nomes.map(([n, i]) => [n, i]));
    const reNomes = new RegExp(LIMITE_ANTES + '(' + nomes.map(([n]) => escapar(n)).join('|') + ')' + LIMITE_DEPOIS, 'gu');

    const gents = [];   // [regex parcial, idx]
    if (gentilicos) PAISES.forEach((p, i) => p.gent.forEach(g => gents.push([expandir(g), i])));
    IGNORAR_GENT.forEach(g => gents.push([expandir(g), -1]));
    gents.sort((a, b) => b[0].length - a[0].length);
    const reGent = gents.length ? new RegExp(LIMITE_ANTES + '(?:' + gents.map(([g], k) => `(?<g${k}>${g})`).join('|') + ')' + LIMITE_DEPOIS, 'giu') : null;

    return function detectar(texto) {
      const achados = new Map(); // idx -> {mencoes, trecho}
      const anotar = (idx, pos, len) => {
        if (idx < 0) return;
        const a = achados.get(idx) || { mencoes: 0, trecho: '', termos: new Set() };
        a.mencoes++;
        a.termos.add(texto.substr(pos, len));
        if (!a.trecho) a.trecho = trecho(texto, pos, len);
        achados.set(idx, a);
      };
      // 1) nomes (diferenciando maiúsculas); depois apaga o trecho para não contar de novo
      let mascarado = texto.replace(reNomes, (m, g, pos) => { anotar(mapaNomes.get(m), pos, m.length); return ' '.repeat(m.length); });
      // 2) gentílicos
      if (reGent) {
        for (const m of mascarado.matchAll(reGent)) {
          const k = Object.keys(m.groups).find(c => m.groups[c] !== undefined);
          anotar(gents[+k.slice(1)][1], m.index, m[0].length);
        }
      }
      return achados;
    };
  }

  function trecho(texto, pos, len) {
    const ini = Math.max(0, pos - 90), fim = Math.min(texto.length, pos + len + 90);
    return (ini > 0 ? '…' : '') + texto.slice(ini, pos) + '⟦' + texto.substr(pos, len) + '⟧' + texto.slice(pos + len, fim) + (fim < texto.length ? '…' : '');
  }

  // ---------------------------------------------------------------- fluxo principal
  async function analisar(urlEntrada, opcoes, log = () => {}) {
    const { proxy = 'proxy.php', maxMaterias = 5, dias = 2, gentilicos = true, capitais = true, soTitulo = false } = opcoes;
    const limite = Date.now() - dias * DIA;
    let url = urlEntrada.trim();
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

    log(`Baixando ${url}`);
    const pagina = await baixar(url, proxy);
    let materias = [];
    let origem = '';

    const dentroDaJanela = m => m.data && m.data.getTime() >= limite && m.data.getTime() <= Date.now() + DIA;
    const ordenar = arr => arr.sort((a, b) => (b.data || 0) - (a.data || 0));

    const tentarFeed = async (texto, base, filtroSecao) => {
      let itens = lerFeed(texto, base);
      if (filtroSecao && filtroSecao.length > 1) {
        const daSecao = itens.filter(i => new URL(i.url).pathname.startsWith(filtroSecao + '/'));
        if (daSecao.length < Math.min(3, itens.length)) return null;   // feed geral do site, não da seção
        itens = daSecao;
      }
      return itens;
    };

    if (pareceFeed(pagina.texto, pagina.tipo)) {
      materias = await tentarFeed(pagina.texto, pagina.url, null);
      origem = 'feed RSS informado';
    } else {
      const secao = linksDeMaterias(pagina.texto, pagina.url);
      for (const f of secao.feeds.slice(0, 3)) {
        try {
          log(`Encontrei um feed RSS: ${f}`);
          const fd = await baixar(f, proxy);
          const itens = await tentarFeed(fd.texto, fd.url, secao.caminhoSecao);
          if (itens && itens.length) { materias = itens; origem = 'feed RSS da seção'; break; }
          log('O feed não corresponde à seção; vou ler os links da página.');
        } catch (e) { log('Feed ignorado: ' + e.message); }
      }
      if (!materias.length) {
        const cands = secao.links.slice(0, Math.max(15, maxMaterias * 4));
        if (!cands.length) throw new Error('Não encontrei links de matérias nesta página. Tente o endereço do feed RSS da seção.');
        log(`${secao.links.length} links de matérias encontrados; verificando datas de ${cands.length}…`);
        materias = cands.map(c => ({ url: c.url, titulo: c.titulo, data: dataNaUrl(c.url) }));
        origem = 'links da página';
      }
    }

    // Baixa as matérias (para obter data e texto completo)
    let feitos = 0;
    const recentes = materias.filter(dentroDaJanela);
    const precisaBaixar = origem === 'links da página' ? materias
      : ordenar(recentes.length ? recentes : materias).slice(0, maxMaterias);
    const lidas = await emParalelo(precisaBaixar, 4, async m => {
      try {
        const r = await baixar(m.url, proxy);
        const lida = lerMateria(r.texto, r.url);
        log(`(${++feitos}/${precisaBaixar.length}) ${lida.titulo || m.url}`);
        return {
          ...m, ...lida,
          titulo: lida.titulo || m.titulo,
          resumo: lida.resumo || m.resumo || '',
          data: origem === 'links da página' ? (lida.data || m.data) : (m.data || lida.data),
          corpo: lida.corpo || m.resumo || ''
        };
      } catch (e) {
        log(`(${++feitos}/${precisaBaixar.length}) Falhou: ${m.url} — ${e.message}`);
        return m.resumo ? { ...m, corpo: m.resumo } : null;
      }
    });

    let validas = lidas.filter(Boolean);
    let aviso = '';
    let escolhidas = ordenar(validas.filter(dentroDaJanela)).slice(0, maxMaterias);
    if (!escolhidas.length) {
      const semData = validas.filter(m => !m.data);
      if (semData.length) {
        escolhidas = semData.slice(0, maxMaterias);
        aviso = 'O portal não informa a data das matérias; usei as primeiras da página.';
      } else if (validas.length) {
        aviso = `Nenhuma matéria dos últimos ${dias} dia(s). Mostrando as mais recentes encontradas.`;
        escolhidas = ordenar(validas).slice(0, maxMaterias);
      }
    }
    if (!escolhidas.length) throw new Error('Não consegui ler nenhuma matéria.');

    // Tira o nome do portal do fim dos títulos ("... | G1", "... - BBC News Brasil").
    const SUFIXO = /\s+[|\-–—:]\s+([^|\-–—]{2,45})$/;
    const sufixos = new Map();
    escolhidas.forEach(m => { const s = (m.titulo || '').match(SUFIXO); if (s) sufixos.set(s[1], (sufixos.get(s[1]) || 0) + 1); });
    escolhidas.forEach(m => {
      const s = (m.titulo || '').match(SUFIXO);
      if (s && (sufixos.get(s[1]) >= 2 || s[1] === m.site)) m.titulo = m.titulo.replace(SUFIXO, '');
    });

    // Remove linhas repetidas em mais de uma matéria (menus, "mais lidas", rodapés do portal).
    if (escolhidas.length > 1) {
      const contagem = new Map();
      escolhidas.forEach(m => new Set((m.corpo || '').split('\n').map(l => l.trim())).forEach(l => contagem.set(l, (contagem.get(l) || 0) + 1)));
      escolhidas.forEach(m => {
        m.corpo = (m.corpo || '').split('\n').filter(l => (contagem.get(l.trim()) || 0) < 2).join('\n');
      });
    }

    // Detecção
    const detectar = montarDetector({ gentilicos, capitais });
    const paises = new Map(); // idx -> {pais, materias:[{i, mencoes, trecho}], mencoes}
    escolhidas.forEach((m, i) => {
      const texto = soTitulo ? [m.titulo, m.resumo].join('\n') : [m.titulo, m.resumo, m.corpo].join('\n');
      const achados = detectar(texto);
      m.paises = [];
      achados.forEach((a, idx) => {
        const reg = paises.get(idx) || { pais: PAISES[idx], materias: [], mencoes: 0 };
        reg.materias.push({ i, mencoes: a.mencoes, trecho: a.trecho, termos: [...a.termos] });
        reg.mencoes += a.mencoes;
        paises.set(idx, reg);
        m.paises.push({ idx, mencoes: a.mencoes });
      });
      m.paises.sort((a, b) => b.mencoes - a.mencoes);
    });

    const ranking = [...paises.entries()].map(([idx, r]) => ({ idx, ...r, nMaterias: r.materias.length }))
      .sort((a, b) => b.nMaterias - a.nMaterias || b.mencoes - a.mencoes || a.pais.pt.localeCompare(b.pais.pt));

    return { url, origem, aviso, materias: escolhidas, ranking, quando: new Date(), dias, maxMaterias };
  }

  return { analisar, montarDetector, lerMateria, linksDeMaterias, lerFeed };
})();
