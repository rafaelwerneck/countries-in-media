<?php
/*
 * Proxy mínimo para o Mapa de Países nas Notícias.
 * Baixa uma página pública (http/https) e devolve o conteúdo para o navegador.
 *
 * Proteções: só http/https, bloqueia IPs internos/privados (inclusive após
 * redirecionamentos), limite de tamanho e de tempo.
 * Opcional: preencha $DOMINIOS_PERMITIDOS para aceitar só alguns portais.
 */

$DOMINIOS_PERMITIDOS = [];          // ex.: ['g1.globo.com', 'folha.uol.com.br', 'bbc.com']
$TAMANHO_MAXIMO      = 5 * 1024 * 1024;
$TEMPO_MAXIMO        = 20;           // segundos
$MAX_REDIRECIONAMENTOS = 5;

header('Access-Control-Expose-Headers: X-Final-Url');
header('X-Content-Type-Options: nosniff');
// Impede que uma página baixada execute scripts como se fosse do seu site.
header("Content-Security-Policy: sandbox; default-src 'none'");

function falhar($codigo, $msg) {
    http_response_code($codigo);
    header('Content-Type: text/plain; charset=utf-8');
    echo $msg;
    exit;
}

function host_permitido($host, $lista) {
    if (!$lista) return true;
    $host = strtolower($host);
    foreach ($lista as $d) {
        $d = strtolower($d);
        if ($host === $d || substr($host, -strlen($d) - 1) === '.' . $d) return true;
    }
    return false;
}

function url_segura($url, $lista) {
    $p = parse_url($url);
    if (!$p || empty($p['host']) || !in_array(strtolower($p['scheme'] ?? ''), ['http', 'https'], true)) return false;
    if (isset($p['port']) && !in_array((int)$p['port'], [80, 443, 8080], true)) return false;
    if (!host_permitido($p['host'], $lista)) return false;
    $ips = gethostbynamel($p['host']);
    if (!$ips) return false;
    foreach ($ips as $ip) {
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return false;
    }
    return $ips[0];
}

$url = $_GET['url'] ?? '';
if (!$url) falhar(400, 'Parâmetro url ausente.');

for ($i = 0; $i <= $MAX_REDIRECIONAMENTOS; $i++) {
    $ip = url_segura($url, $DOMINIOS_PERMITIDOS);
    if (!$ip) falhar(403, 'Endereço não permitido.');

    $p = parse_url($url);
    $porta = $p['port'] ?? (strtolower($p['scheme']) === 'https' ? 443 : 80);
    $corpo = '';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => false,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_TIMEOUT        => $TEMPO_MAXIMO,
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_ENCODING       => '',
        CURLOPT_RESOLVE        => [$p['host'] . ':' . $porta . ':' . $ip],   // usa o IP já verificado
        CURLOPT_PROTOCOLS      => CURLPROTO_HTTP | CURLPROTO_HTTPS,
        CURLOPT_USERAGENT      => 'Mozilla/5.0 (compatible; MapaPaisesNoticias/1.0)',
        CURLOPT_HTTPHEADER     => [
            'Accept: text/html,application/xhtml+xml,application/xml,application/rss+xml;q=0.9,*/*;q=0.8',
            'Accept-Language: pt-BR,pt;q=0.9,en;q=0.8',
        ],
        CURLOPT_WRITEFUNCTION  => function ($ch, $dados) use (&$corpo, $TAMANHO_MAXIMO) {
            $corpo .= $dados;
            return strlen($corpo) > $TAMANHO_MAXIMO ? 0 : strlen($dados);
        },
    ]);
    curl_exec($ch);
    $erro   = curl_error($ch);
    $status = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $tipo   = curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    $destino = curl_getinfo($ch, CURLINFO_REDIRECT_URL);
    curl_close($ch);

    if ($status >= 300 && $status < 400 && $destino) { $url = $destino; continue; }
    if ($erro && strlen($corpo) <= $TAMANHO_MAXIMO) falhar(502, 'Erro ao baixar: ' . $erro);

    http_response_code($status ?: 502);
    header('Content-Type: ' . ($tipo ?: 'text/html'));
    header('X-Final-Url: ' . $url);
    header('Cache-Control: public, max-age=600');
    echo $corpo;
    exit;
}
falhar(508, 'Redirecionamentos demais.');
