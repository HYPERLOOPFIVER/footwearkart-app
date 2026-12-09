Add-Type -AssemblyName System.Drawing

$root = (Get-Location).Path
$manifestPath = Join-Path $root 'tmp\pdfs\catalog_image_manifest.json'
$pdfPath = Join-Path $root 'catalouge and image of product\walkaroo.pdf'
$renderDir = Join-Path $root 'tmp\pdfs\catalog-hires'
$cropDir = Join-Path $root 'tmp\pdfs\invoice-product-crops'
$payloadPath = Join-Path $root 'tmp\pdfs\compact_asset_payload.json'
$pdftoppm = (Get-Command pdftoppm).Source
New-Item -ItemType Directory -Force -Path $renderDir,$cropDir | Out-Null

$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$targets = @($manifest | Where-Object { !$_.missing })
$pageGroups = $targets | Group-Object page
foreach ($group in $pageGroups) {
  $page = [int]$group.Name
  $prefix = Join-Path $renderDir ("catalog-{0:D3}" -f $page)
  $render = "$prefix.jpg"
  if (!(Test-Path -LiteralPath $render)) {
    & $pdftoppm -f $page -l $page -r 150 -jpeg -singlefile $pdfPath $prefix | Out-Null
    if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $render)) { throw "Could not render catalogue page $page" }
  }
  $source = [System.Drawing.Bitmap]::FromFile($render)
  try {
    $scaleX = $source.Width / 841.89
    $scaleY = $source.Height / 595.276
    foreach ($target in $group.Group) {
      $x = [int][Math]::Round(($target.outerX + $target.image.x) * $scaleX)
      $y = [int][Math]::Round($source.Height - (($target.outerY + $target.image.y + $target.image.h) * $scaleY))
      $width = [int][Math]::Round($target.image.w * $scaleX)
      $height = [int][Math]::Round($target.image.h * $scaleY)
      if ($x -lt 0 -or $y -lt 0 -or ($x + $width) -gt $source.Width -or ($y + $height) -gt $source.Height) {
        throw "Crop coordinates exceed page $page for $($target.key): $x,$y,$width,$height"
      }
      $crop = $source.Clone([System.Drawing.Rectangle]::new($x,$y,$width,$height),[System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
      $fileName = ($target.key.ToLower() -replace '[^a-z0-9]+','-') + '.jpg'
      $crop.Save((Join-Path $cropDir $fileName),[System.Drawing.Imaging.ImageFormat]::Jpeg)
      $crop.Dispose()
    }
  } finally { $source.Dispose() }
}

$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg' | Select-Object -First 1
$parameters = [System.Drawing.Imaging.EncoderParameters]::new(1)
$parameters.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality,[long]78)
$productImages = @{}
foreach ($target in $targets) {
  $fileName = ($target.key.ToLower() -replace '[^a-z0-9]+','-') + '.jpg'
  $source = [System.Drawing.Bitmap]::FromFile((Join-Path $cropDir $fileName))
  $canvas = [System.Drawing.Bitmap]::new(180,180)
  $graphics = [System.Drawing.Graphics]::FromImage($canvas)
  $graphics.Clear([System.Drawing.Color]::White)
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $scale = [Math]::Min(164 / $source.Width,164 / $source.Height)
  $w = [int][Math]::Round($source.Width * $scale); $h = [int][Math]::Round($source.Height * $scale)
  $graphics.DrawImage($source,[int][Math]::Floor((180-$w)/2),[int][Math]::Floor((180-$h)/2),$w,$h)
  $stream = [System.IO.MemoryStream]::new()
  $canvas.Save($stream,$codec,$parameters)
  $productImages[$target.key] = 'data:image/jpeg;base64,' + [Convert]::ToBase64String($stream.ToArray())
  $stream.Dispose();$graphics.Dispose();$canvas.Dispose();$source.Dispose()
}

$payload = Get-Content -LiteralPath $payloadPath -Raw | ConvertFrom-Json
$payload | Add-Member -NotePropertyName productImages -NotePropertyValue $productImages -Force
$json = $payload | ConvertTo-Json -Depth 6 -Compress
[System.IO.File]::WriteAllText($payloadPath,$json,[System.Text.UTF8Encoding]::new($false))
"Exact catalogue images embedded: $($productImages.Count) (missing catalogue matches left out). Payload size: $($json.Length) chars"
