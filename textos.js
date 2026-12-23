/*
 * Textos da interface gerados pelo JavaScript, em português e inglês.
 * O idioma vem do atributo lang da página. Os textos fixos ficam em
 * index.html (português) e en/index.html (inglês).
 */
const TEXTOS = {
  pt: {
    // app.js
    data: d => d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
    semDataInformada: 'data não informada',
    legenda: 'Matérias que citam o país:',
    dicaMaterias: (n, total) => `${n} de ${total} matéria(s)`,
    dicaMencoes: n => `${n} menção(ões)`,
    semForma: '(sem forma no mapa)',
    nenhumPais: 'Nenhum país encontrado.',
    nenhumCitado: 'Nenhum país citado',
    filtro: (pais, n) => `Matérias que citam ${pais} (${n})`,
    rotPaises: 'países citados',
    rotMaterias: 'matérias analisadas',
    rotMencoes: 'menções no total',
    progresso: 'Progresso: ',
    analisar: 'Analisar',
    analisando: 'Analisando…',
    pronto: (paises, materias) => `Pronto: ${paises} país(es) em ${materias} matéria(s).`,
    // analisador.js
    erroHttp: (status, url) => `HTTP ${status} ao baixar ${url}`,
    erroSemPhp: 'Esta hospedagem não executa PHP, então o proxy.php não funciona. Configure outro proxy em config.js (veja "Publicar no GitHub Pages" no README).',
    erroFeed: 'Feed RSS/Atom inválido',
    erroSemLinks: 'Não encontrei links de matérias nesta página. Tente o endereço do feed RSS da seção.',
    erroNadaLido: 'Não consegui ler nenhuma matéria.',
    baixando: url => `Baixando ${url}`,
    feedEncontrado: url => `Encontrei um feed RSS: ${url}`,
    feedOutraSecao: 'O feed não corresponde à seção; vou ler os links da página.',
    feedIgnorado: msg => `Feed ignorado: ${msg}`,
    linksEncontrados: (n, verificar) => `${n} links de matérias encontrados; verificando datas de ${verificar}…`,
    falhou: (url, msg) => `Falhou: ${url} — ${msg}`,
    origemFeedInformado: 'feed RSS informado',
    origemFeedSecao: 'feed RSS da seção',
    origemLinks: 'links da página',
    avisoSemData: 'O portal não informa a data das matérias; usei as primeiras da página.',
    avisoForaDaJanela: dias => `Nenhuma matéria dos últimos ${dias} dia(s). Mostrando as mais recentes encontradas.`,
    proxy: {}
  },
  en: {
    data: d => d.toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }),
    semDataInformada: 'date not available',
    legenda: 'Articles mentioning the country:',
    dicaMaterias: (n, total) => `${n} of ${total} ${total === 1 ? 'article' : 'articles'}`,
    dicaMencoes: n => `${n} ${n === 1 ? 'mention' : 'mentions'}`,
    semForma: '(no shape on the map)',
    nenhumPais: 'No countries found.',
    nenhumCitado: 'No countries mentioned',
    filtro: (pais, n) => `Articles mentioning ${pais} (${n})`,
    rotPaises: 'countries mentioned',
    rotMaterias: 'articles analyzed',
    rotMencoes: 'total mentions',
    progresso: 'Progress: ',
    analisar: 'Analyze',
    analisando: 'Analyzing…',
    pronto: (paises, materias) => `Done: ${paises} ${paises === 1 ? 'country' : 'countries'} in ${materias} ${materias === 1 ? 'article' : 'articles'}.`,
    erroHttp: (status, url) => `HTTP ${status} while downloading ${url}`,
    erroSemPhp: 'This host does not run PHP, so proxy.php does not work. Set another proxy in config.js (see "Publicar no GitHub Pages" in the README).',
    erroFeed: 'Invalid RSS/Atom feed',
    erroSemLinks: 'No article links found on this page. Try the address of the section\'s RSS feed.',
    erroNadaLido: 'Could not read any articles.',
    baixando: url => `Downloading ${url}`,
    feedEncontrado: url => `Found an RSS feed: ${url}`,
    feedOutraSecao: 'The feed does not match this section; reading the links on the page instead.',
    feedIgnorado: msg => `Feed skipped: ${msg}`,
    linksEncontrados: (n, verificar) => `${n} article links found; checking the dates of ${verificar}…`,
    falhou: (url, msg) => `Failed: ${url} — ${msg}`,
    origemFeedInformado: 'RSS feed provided',
    origemFeedSecao: 'section RSS feed',
    origemLinks: 'links on the page',
    avisoSemData: 'This site does not give article dates; the first ones on the page were used.',
    avisoForaDaJanela: dias => `No articles from the last ${dias === 1 ? 'day' : dias + ' days'}. Showing the most recent ones found.`,
    // Mensagens que o proxy envia em português
    proxy: {
      'Origem não permitida.': 'Origin not allowed.',
      'Endereço não permitido.': 'Address not allowed.',
      'Redirecionamentos demais.': 'Too many redirects.',
      'Erro ao baixar:': 'Download error:'
    }
  }
};

// Nomes que o mapa abrevia ou traz desatualizados (campo "en" de paises.js).
const NOMES_EN = {
  'Antigua and Barb.': 'Antigua and Barbuda', 'Bosnia and Herz.': 'Bosnia and Herzegovina',
  'Cabo Verde': 'Cape Verde', 'Central African Rep.': 'Central African Republic',
  'Congo': 'Republic of the Congo', 'Dem. Rep. Congo': 'DR Congo',
  "Côte d'Ivoire": 'Ivory Coast', 'Dominican Rep.': 'Dominican Republic',
  'Eq. Guinea': 'Equatorial Guinea', 'eSwatini': 'Eswatini', 'Macedonia': 'North Macedonia',
  'Marshall Is.': 'Marshall Islands', 'S. Sudan': 'South Sudan', 'Solomon Is.': 'Solomon Islands',
  'St. Kitts and Nevis': 'Saint Kitts and Nevis', 'St. Vin. and Gren.': 'Saint Vincent and the Grenadines',
  'São Tomé and Principe': 'São Tomé and Príncipe', 'United States of America': 'United States',
  'Vatican': 'Vatican City'
};

const IDIOMA = document.documentElement.lang.startsWith('en') ? 'en' : 'pt';
const T = TEXTOS[IDIOMA];
const nomePais = (p, idioma = IDIOMA) => idioma === 'en' ? (NOMES_EN[p.en] || p.en) : p.pt;
