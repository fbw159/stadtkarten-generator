# Stadtkarten-Generator – kleiner Webserver nur für diesen Rechner (localhost).
# Wird von "Stadtkarten-Generator starten.bat" aufgerufen. Er liefert index.html aus diesem
# Ordner an den Browser; nur so lädt die OpenStreetMap-Hintergrundkarte (die OSM-Server
# verlangen eine Webadresse als Herkunft). Zum Beenden dieses Fenster schließen.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootFull = [System.IO.Path]::GetFullPath($root).TrimEnd('\') + '\'
try { $Host.UI.RawUI.WindowTitle = 'Stadtkarten-Generator (Fenster offen lassen, schließen = beenden)' } catch { }

$listener = $null
$port = 0
foreach ($p in 8765..8790) {
  try {
    $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $p)
    $l.Start()
    $listener = $l
    $port = $p
    break
  } catch { }
}
if ($null -eq $listener) {
  Write-Host 'Kein freier Port zwischen 8765 und 8790 gefunden.'
  Read-Host 'Eingabetaste zum Schließen'
  exit 1
}
$url = "http://localhost:$port/"
Write-Host ''
Write-Host '  Stadtkarten-Generator läuft unter' $url
Write-Host '  Der Browser öffnet sich gleich. Dieses Fenster offen lassen, solange ihr arbeitet.'
Write-Host '  Zum Beenden das Fenster schließen.'
Write-Host ''
Start-Process $url

$types = @{
  '.html' = 'text/html; charset=utf-8'; '.htm' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'
  '.svg' = 'image/svg+xml'; '.wasm' = 'application/wasm'; '.ico' = 'image/x-icon'; '.txt' = 'text/plain; charset=utf-8'
  '.md' = 'text/plain; charset=utf-8'
}
$ascii = [System.Text.Encoding]::ASCII

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $client.ReceiveTimeout = 1500
    $stream = $client.GetStream()
    $reader = New-Object System.IO.StreamReader($stream, $ascii, $false, 8192, $true)
    $line = $reader.ReadLine()
    while ($true) {
      $h = $reader.ReadLine()
      if ($null -eq $h -or $h -eq '') { break }
    }
    $method = 'GET'
    $path = '/'
    if ($line -match '^(GET|HEAD) (\S+)') {
      $method = $Matches[1]
      $path = [System.Uri]::UnescapeDataString(($Matches[2] -split '\?')[0])
    }
    if ($path -eq '/') { $path = '/index.html' }
    $rel = $path.TrimStart('/').Replace('/', '\')
    $file = [System.IO.Path]::GetFullPath((Join-Path $root $rel))
    if ($file.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $file -PathType Leaf)) {
      $body = [System.IO.File]::ReadAllBytes($file)
      $ext = [System.IO.Path]::GetExtension($file).ToLowerInvariant()
      $ct = $types[$ext]
      if (-not $ct) { $ct = 'application/octet-stream' }
      $head = "HTTP/1.1 200 OK`r`nContent-Type: $ct`r`nContent-Length: $($body.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
    } else {
      $body = [System.Text.Encoding]::UTF8.GetBytes('Nicht gefunden')
      $head = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n"
    }
    $hb = $ascii.GetBytes($head)
    $stream.Write($hb, 0, $hb.Length)
    if ($method -ne 'HEAD') { $stream.Write($body, 0, $body.Length) }
    $stream.Flush()
  } catch {
    # Verbindung abgebrochen o. ä. – nächste Anfrage annehmen
  } finally {
    $client.Close()
  }
}
