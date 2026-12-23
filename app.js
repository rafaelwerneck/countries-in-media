/* Interface: formulário, mapa, tabela de países e lista de matérias. */
(() => {
  const $ = id => document.getElementById(id);
  const MAPA_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json';
  const RAIZ = document.currentScript.src;   // endereços relativos valem a partir daqui, não de en/
  let mundo = null;          // GeoJSON dos países
  let resultado = null;      // último resultado
  let selecionado = null;    // idx do país em foco
  let zoomAtual = d3.zoomIdentity;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const css = v => getComputedStyle(document.querySelector('.viz-root')).getPropertyValue(v).trim();
  const fmtData = d => d ? T.data(d) : T.semDataInformada;

  // ------------------------------------------------------------ escala de cor
  function corPara(n, max) {
    const passos = [1, 2, 3, 4, 5, 6].map(i => css('--seq-' + i));
    if (max <= 1) return passos[3];
    const k = Math.round((n - 1) / (max - 1) * (passos.length - 1));
    return passos[Math.max(0, Math.min(passos.length - 1, k))];
  }

  function desenharLegenda(max) {
    const valores = max <= 6 ? d3.range(1, max + 1) : [...new Set([1, Math.round(max / 3), Math.round(2 * max / 3), max])];
    $('legenda').innerHTML = `<span>${T.legenda}</span>` +
      valores.map(v => `<span class="sw" style="background:${corPara(v, max)}"></span><span>${v}</span>`).join('');
  }

  // ------------------------------------------------------------ mapa
  async function carregarMundo() {
    if (mundo) return mundo;
    const topo = await (await fetch(MAPA_URL)).json();
    mundo = topojson.feature(topo, topo.objects.countries).features;
    return mundo;
  }

  function featureDe(pais) {
    return mundo.find(f => pais.id && f.id === pais.id) || mundo.find(f => f.properties.name === pais.en);
  }

  function desenharMapa() {
    if (!resultado || !mundo) return;
    const svg = d3.select('#mapa');
    const largura = svg.node().clientWidth || 900;
    const altura = Math.round(largura * 0.5);
    svg.attr('viewBox', `0 0 ${largura} ${altura}`).attr('height', altura).selectAll('*').remove();

    const proj = d3.geoNaturalEarth1().fitExtent([[6, 6], [largura - 6, altura - 6]], { type: 'Sphere' });
    const caminho = d3.geoPath(proj);
    const g = svg.append('g');
    const max = resultado.ranking.length ? resultado.ranking[0].nMaterias : 1;
    const porFeature = new Map();
    resultado.ranking.forEach(r => { const f = featureDe(r.pais); if (f) porFeature.set(f, r); r.noMapa = !!f; });

    g.append('path').attr('class', 'esfera').attr('d', caminho({ type: 'Sphere' }));
    if ($('contorno').checked) {
      g.append('g').selectAll('path').data(mundo.filter(f => !porFeature.has(f))).join('path')
        .attr('class', 'pais-outro').attr('d', caminho);
    }
    const citados = [...porFeature.entries()];
    g.append('g').selectAll('path').data(citados).join('path')
      .attr('class', d => 'pais-citado' + (d[1].idx === selecionado ? ' ativo' : ''))
      .attr('d', d => caminho(d[0]))
      .attr('fill', d => corPara(d[1].nMaterias, max))
      .on('mousemove', (ev, d) => mostrarDica(ev, d[1]))
      .on('mouseleave', esconderDica)
      .on('click', (ev, d) => selecionar(d[1].idx));

    // Países muito pequenos ganham um ponto para ficarem visíveis.
    const pequenos = citados.filter(([f]) => caminho.area(f) < 40);
    g.append('g').selectAll('circle').data(pequenos).join('circle')
      .attr('class', 'ponto')
      .attr('cx', d => caminho.centroid(d[0])[0]).attr('cy', d => caminho.centroid(d[0])[1])
      .attr('r', 5).attr('fill', d => corPara(d[1].nMaterias, max))
      .on('mousemove', (ev, d) => mostrarDica(ev, d[1]))
      .on('mouseleave', esconderDica)
      .on('click', (ev, d) => selecionar(d[1].idx));

    const zoom = d3.zoom().scaleExtent([1, 12]).translateExtent([[0, 0], [largura, altura]])
      .on('zoom', ev => {
        zoomAtual = ev.transform;
        g.attr('transform', ev.transform);
        g.selectAll('circle').attr('r', 5 / ev.transform.k).style('stroke-width', 2 / ev.transform.k);
      });
    svg.call(zoom).call(zoom.transform, zoomAtual);
    desenharLegenda(max);
  }

  function mostrarDica(ev, r) {
    const tip = $('tip');
    tip.innerHTML = `<b>${esc(nomePais(r.pais))}</b>${T.dicaMaterias(r.nMaterias, resultado.materias.length)}<br><span class="s">${T.dicaMencoes(r.mencoes)}</span>`;
    tip.style.display = 'block';
    const x = Math.min(ev.clientX + 14, window.innerWidth - tip.offsetWidth - 8);
    tip.style.left = x + 'px';
    tip.style.top = (ev.clientY + 14) + 'px';
  }
  const esconderDica = () => { $('tip').style.display = 'none'; };

  // ------------------------------------------------------------ tabela e lista
  function desenharTabela() {
    const max = resultado.ranking.length ? resultado.ranking[0].nMaterias : 1;
    $('tabela').innerHTML = resultado.ranking.length ? resultado.ranking.map(r => `
      <tr class="pais${r.idx === selecionado ? ' sel' : ''}" data-idx="${r.idx}">
        <td><span class="sw-mini" style="background:${corPara(r.nMaterias, max)}"></span>${esc(nomePais(r.pais))}
          ${r.noMapa === false ? `<span class="fora">${T.semForma}</span>` : ''}</td>
        <td class="n">${r.nMaterias}</td><td class="n">${r.mencoes}</td>
      </tr>`).join('') : `<tr><td colspan="3" class="vazio">${T.nenhumPais}</td></tr>`;
    $('tabela').querySelectorAll('tr.pais').forEach(tr => tr.onclick = () => selecionar(+tr.dataset.idx));
  }

  function desenharMaterias() {
    const reg = selecionado != null ? resultado.ranking.find(r => r.idx === selecionado) : null;
    const lista = resultado.materias.map((m, i) => ({ m, i }))
      .filter(({ i }) => !reg || reg.materias.some(x => x.i === i));
    $('filtro').style.display = reg ? 'flex' : 'none';
    if (reg) $('filtroTexto').innerHTML = T.filtro(`<b>${esc(nomePais(reg.pais))}</b>`, reg.nMaterias);

    $('materias').innerHTML = lista.map(({ m, i }) => {
      const chips = m.paises.map(p => `<span class="chip${p.idx === selecionado ? ' sel' : ''}" data-idx="${p.idx}">${esc(nomePais(PAISES[p.idx]))}<span class="c">${p.mencoes}</span></span>`).join('');
      const t = reg && reg.materias.find(x => x.i === i);
      const trecho = t ? `<div class="trecho">${esc(t.trecho).replace('⟦', '<mark>').replace('⟧', '</mark>')}</div>` : '';
      return `<div class="materia">
        <div class="data">${fmtData(m.data)}</div>
        <a class="titulo" href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.titulo || m.url)}</a>
        <div class="chips">${chips || `<span class="vazio">${T.nenhumCitado}</span>`}</div>${trecho}
      </div>`;
    }).join('');
    $('materias').querySelectorAll('.chip').forEach(c => c.onclick = () => selecionar(+c.dataset.idx));
  }

  function selecionar(idx) {
    selecionado = selecionado === idx ? null : idx;
    desenharTabela();
    desenharMaterias();
    d3.selectAll('#mapa .pais-citado').classed('ativo', d => d[1].idx === selecionado);
  }

  function mostrar(res) {
    resultado = res;
    selecionado = null;
    zoomAtual = d3.zoomIdentity;
    $('resultado').style.display = 'block';
    $('aviso').hidden = !res.aviso;
    $('aviso').textContent = res.aviso || '';
    const host = new URL(res.url).hostname.replace(/^www\d?\./, '');
    $('resumo').innerHTML = `
      <div><div class="num">${res.ranking.length}</div><div class="rot">${T.rotPaises}</div></div>
      <div><div class="num">${res.materias.length}</div><div class="rot">${T.rotMaterias}</div></div>
      <div><div class="num">${res.ranking.reduce((s, r) => s + r.mencoes, 0)}</div><div class="rot">${T.rotMencoes}</div></div>
      <div class="fonte">${esc(host)} · ${esc(res.origem)} · ${fmtData(res.quando)}</div>`;
    desenharTabela();
    desenharMaterias();
    desenharMapa();
  }

  // ------------------------------------------------------------ formulário
  function log(msg) {
    $('logBox').hidden = false;
    $('log').textContent += msg + '\n';
    $('log').scrollTop = 1e9;
    $('logResumo').textContent = T.progresso + msg.slice(0, 90);
  }

  async function executar() {
    const url = $('url').value.trim();
    if (!url) return;
    $('botao').disabled = true;
    $('botao').textContent = T.analisando;
    $('erro').hidden = true;
    $('log').textContent = '';
    try {
      const [res] = await Promise.all([
        Analisador.analisar(url, {
          proxy: new URL(window.PROXY_URL || 'proxy.php', RAIZ).href,
          maxMaterias: Math.max(1, +$('max').value || 5),
          dias: Math.max(1, +$('dias').value || 2),
          gentilicos: $('gent').checked,
          capitais: $('cap').checked,
          soTitulo: $('titulo').checked
        }, log),
        carregarMundo()
      ]);
      log(T.pronto(res.ranking.length, res.materias.length));
      mostrar(res);
      const q = new URLSearchParams({ url, materias: $('max').value, dias: $('dias').value });
      history.replaceState(null, '', '?' + q);
    } catch (e) {
      console.error(e);
      $('erro').hidden = false;
      $('erro').textContent = e.message;
    } finally {
      $('botao').disabled = false;
      $('botao').textContent = T.analisar;
    }
  }

  $('form').addEventListener('submit', ev => { ev.preventDefault(); executar(); });
  document.querySelectorAll('.exemplos a').forEach(a => a.onclick = () => { $('url').value = a.dataset.url; executar(); });
  // Ao trocar de idioma, leva a busca atual junto.
  $('idioma').addEventListener('click', ev => { ev.currentTarget.search = location.search; });
  $('contorno').onchange = desenharMapa;
  $('limpar').onclick = () => selecionar(selecionado);
  let redim;
  window.addEventListener('resize', () => { clearTimeout(redim); redim = setTimeout(desenharMapa, 150); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (resultado) mostrar(resultado); });

  // Permite links diretos: index.html?url=https://g1.globo.com/mundo/&materias=5&dias=2
  const p = new URLSearchParams(location.search);
  if (p.get('materias')) $('max').value = p.get('materias');
  if (p.get('dias')) $('dias').value = p.get('dias');
  if (p.get('url')) { $('url').value = p.get('url'); executar(); }
})();
