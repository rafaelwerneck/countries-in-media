<#
  Servidor de teste local (não precisa instalar nada).
  Serve os arquivos desta pasta e responde em /proxy.php como o proxy do site.

  Uso:  powershell -ExecutionPolicy Bypass -File .\servidor-local.ps1
  Depois abra http://localhost:8765/   (Ctrl+C para parar)
#>
param([int]$Porta = 8765)

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$raiz = (Resolve-Path $PSScriptRoot).Path
$tipos = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'application/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json'; '.svg' = 'image/svg+xml'
  '.md' = 'text/plain; charset=utf-8'; '.png' = 'image/png'; '.ico' = 'image/x-icon'
}

function Send-Bytes($res, [int]$status, [string]$tipo, [byte[]]$bytes) {
  $res.StatusCode = $status
  $res.ContentType = $tipo
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}

function Invoke-Proxy($req, $res) {
  $res.Headers.Add('X-Content-Type-Options', 'nosniff')
  $res.Headers.Add('Content-Security-Policy', "sandbox; default-src 'none'")
  $alvo = $req.QueryString['url']
  if (-not $alvo -or $alvo -notmatch '^https?://') {
    Send-Bytes $res 400 'text/plain; charset=utf-8' ([Text.Encoding]::UTF8.GetBytes('URL inválida'))
    return
  }
  $wr = [Net.HttpWebRequest]::Create($alvo)
  $wr.UserAgent = 'Mozilla/5.0 (compatible; MapaPaisesNoticias/1.0)'
  $wr.Accept = 'text/html,application/xhtml+xml,application/xml,application/rss+xml;q=0.9,*/*;q=0.8'
  $wr.Headers.Add('Accept-Language', 'pt-BR,pt;q=0.9,en;q=0.8')
  $wr.AutomaticDecompression = [Net.DecompressionMethods]::GZip -bor [Net.DecompressionMethods]::Deflate
  $wr.Timeout = 20000
  $wr.ReadWriteTimeout = 20000
  $wr.MaximumAutomaticRedirections = 5
  try { $resp = $wr.GetResponse() }
  catch {
    $ex = $_.Exception; while ($ex.InnerException -and -not ($ex -is [Net.WebException])) { $ex = $ex.InnerException }
    if ($ex -is [Net.WebException] -and $ex.Response) { $resp = $ex.Response } else { throw }
  }
  try {
    $ms = New-Object IO.MemoryStream
    $resp.GetResponseStream().CopyTo($ms)
    $res.Headers.Add('X-Final-Url', $resp.ResponseUri.AbsoluteUri)
    $tipo = if ($resp.ContentType) { $resp.ContentType } else { 'text/html' }
    Send-Bytes $res ([int]$resp.StatusCode) $tipo $ms.ToArray()
  } finally { $resp.Close() }
}

$listener = New-Object Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Porta/")
$listener.Start()
Write-Host "Servidor em http://localhost:$Porta/  (Ctrl+C para parar)"
try {
  while ($listener.IsListening) {
    $tarefa = $listener.GetContextAsync()
    while (-not $tarefa.AsyncWaitHandle.WaitOne(300)) { }
    $ctx = $tarefa.GetAwaiter().GetResult()
    $req = $ctx.Request; $res = $ctx.Response
    try {
      $caminho = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
      if ($caminho -eq '/proxy.php') {
        Write-Host ("proxy  " + $req.QueryString['url'])
        Invoke-Proxy $req $res
      } else {
        if ($caminho.EndsWith('/')) { $caminho += 'index.html' }
        $arquivo = [IO.Path]::GetFullPath((Join-Path $raiz $caminho.TrimStart('/')))
        if ($arquivo.StartsWith($raiz) -and (Test-Path $arquivo -PathType Leaf)) {
          $ext = [IO.Path]::GetExtension($arquivo).ToLower()
          $tipo = if ($tipos[$ext]) { $tipos[$ext] } else { 'application/octet-stream' }
          Send-Bytes $res 200 $tipo ([IO.File]::ReadAllBytes($arquivo))
        } else {
          Send-Bytes $res 404 'text/plain; charset=utf-8' ([Text.Encoding]::UTF8.GetBytes('Não encontrado'))
        }
      }
    } catch {
      Write-Host ("erro   " + $_.Exception.Message)
      try { Send-Bytes $res 502 'text/plain; charset=utf-8' ([Text.Encoding]::UTF8.GetBytes($_.Exception.Message)) } catch { }
    } finally { try { $res.Close() } catch { } }
  }
} finally { $listener.Stop() }
